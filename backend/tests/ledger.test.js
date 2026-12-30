const crypto = require('crypto');
const request = require('supertest');
const { prisma, buatUser } = require('./helpers/factory');
const { app } = require('../server');
const { createReport, changeStatus } = require('../services/reportService');

afterAll(() => prisma.$disconnect());
beforeEach(() => prisma.ledgerEntry.deleteMany());

const isi = { title: 'Lampu mati', description: 'Lampu gang mati', location: 'Gang 3', category: 'infrastruktur', urgency: 'medium' };
async function laporanSelesai() {
  const warga = await buatUser();
  const pengurus = await buatUser({ role: 'pengurus' });
  const laporan = await createReport({ userId: warga.id, data: isi });
  await changeStatus({ reportId: laporan.id, status: 'in_progress', userId: pengurus.id });
  await changeStatus({ reportId: laporan.id, status: 'resolved', userId: pengurus.id, notes: 'Sudah diganti' });
  const cek = () => request(app).get(`/api/reports/${laporan.id}/verify`).set('Authorization', warga.auth);
  return { warga, laporan, cek };
}

test('tanpa dompet blockchain: setiap perubahan tercatat dan terverifikasi', async () => {
  const { cek } = await laporanSelesai();
  const { status, body } = await cek();
  expect(status).toBe(200);
  expect(body.valid).toBe(true);
  expect(body.entries.map((e) => e.status)).toEqual(['pending', 'in_progress', 'resolved']);
});

const hashIsiLama = (r, status, catatan) => crypto.createHash('sha256').update(JSON.stringify([
  r.userId, r.title, r.description, r.location ?? null, r.imageUrl ?? null, r.category ?? null, r.urgency ?? null,
  r.isSensitive, r.latitude ?? null, r.longitude ?? null, catatan ?? null, status === 'cancelled' ? r.cancellationReason : null,
])).digest('hex');
const hashBarisLama = (e) => crypto.createHmac('sha256', process.env.LEDGER_SECRET)
  .update(JSON.stringify([e.reportId, e.status, e.actorId, e.dataHash, e.prevHash, e.createdAt.toISOString()])).digest('hex');

test.each([
  ['ringkasan AI', { aiSummary: 'Ringkasan palsu' }],
  ['waktu laporan dibuat', { createdAt: new Date('2020-01-01T00:00:00.000Z') }],
])('%s diubah langsung di database: ketahuan', async (_, data) => {
  const { laporan, cek } = await laporanSelesai();
  await prisma.report.update({ where: { id: laporan.id }, data });
  expect((await cek()).body.valid).toBe(false);
});

test('versi hash tidak bisa diturunkan untuk menutupi perubahan ringkasan', async () => {
  const { laporan, cek } = await laporanSelesai();
  await prisma.ledgerEntry.updateMany({ where: { reportId: laporan.id }, data: { hashVersion: 0 } });
  await prisma.report.update({ where: { id: laporan.id }, data: { aiSummary: 'Ringkasan palsu' } });
  expect((await cek()).body.valid).toBe(false);
});

test('catatan format lama tanpa versi tetap lolos periksa', async () => {
  const { laporan, cek } = await laporanSelesai();
  const report = await prisma.report.findUnique({ where: { id: laporan.id } });
  const riwayat = await prisma.reportStatusHistory.findMany({ where: { reportId: laporan.id }, orderBy: { id: 'asc' } });
  const entries = await prisma.ledgerEntry.findMany({ where: { reportId: laporan.id }, orderBy: { id: 'asc' } });
  let prev = '0'.repeat(64);
  for (const [i, e] of entries.entries()) {
    const dataHash = hashIsiLama(report, e.status, riwayat[i].notes);
    const hash = hashBarisLama({ ...e, dataHash, prevHash: prev });
    await prisma.ledgerEntry.update({ where: { id: e.id }, data: { dataHash, prevHash: prev, hash, hashVersion: 0 } });
    prev = hash;
  }
  expect((await cek()).body).toMatchObject({ valid: true });
});

test('isi laporan diubah langsung di database: ketahuan', async () => {
  const { laporan, cek } = await laporanSelesai();
  await prisma.report.update({ where: { id: laporan.id }, data: { description: 'Tidak ada masalah' } });
  expect((await cek()).body).toMatchObject({ valid: false, reason: expect.stringMatching(/isi laporan/i) });
});

test('status diubah langsung di database: ketahuan', async () => {
  const { laporan, cek } = await laporanSelesai();
  await prisma.report.update({ where: { id: laporan.id }, data: { status: 'pending' } });
  expect((await cek()).body.valid).toBe(false);
});

test.each([
  ['diubah', (e) => prisma.ledgerEntry.update({ where: { id: e.id }, data: { status: 'rejected' } })],
  ['dihapus', (e) => prisma.ledgerEntry.delete({ where: { id: e.id } })],
])('catatan di tengah rantai %s: ketahuan', async (_, rusak) => {
  const { laporan, cek } = await laporanSelesai();
  const entries = await prisma.ledgerEntry.findMany({ where: { reportId: laporan.id }, orderBy: { id: 'asc' } });
  await rusak(entries[1]);
  expect((await cek()).body.valid).toBe(false);
});

test('laporan yang dibuat bersamaan tidak memutus rantai', async () => {
  const warga = await buatUser();
  const semua = await Promise.all(Array.from({ length: 8 }, (_, i) => createReport({ userId: warga.id, data: { ...isi, title: `L${i}` } })));
  for (const l of semua) {
    const { body } = await request(app).get(`/api/reports/${l.id}/verify`).set('Authorization', warga.auth);
    expect(body).toMatchObject({ valid: true });
  }
});

describe('perubahan diam-diam di database', () => {
  test('tetap ketahuan sesudah petugas mengubah status lagi', async () => {
    const warga = await buatUser();
    const pengurus = await buatUser({ role: 'pengurus' });
    const laporan = await createReport({ userId: warga.id, data: isi });
    await prisma.report.update({ where: { id: laporan.id }, data: { description: 'Tidak ada masalah' } });
    await changeStatus({ reportId: laporan.id, status: 'in_progress', userId: pengurus.id });
    const { body } = await request(app).get(`/api/reports/${laporan.id}/verify`).set('Authorization', warga.auth);
    expect(body.valid).toBe(false);
  });

  test.each([
    ['urgensi', { urgency: 'low' }], ['kategori', { category: 'sosial' }], ['kerahasiaan', { isSensitive: true }],
    ['koordinat', { latitude: -6.2, longitude: 106.8 }],
  ])('%s', async (_, data) => {
    const { laporan, cek } = await laporanSelesai();
    await prisma.report.update({ where: { id: laporan.id }, data });
    expect((await cek()).body.valid).toBe(false);
  });

  test('catatan petugas di riwayat', async () => {
    const { laporan, cek } = await laporanSelesai();
    await prisma.reportStatusHistory.updateMany({ where: { reportId: laporan.id, status: 'resolved' }, data: { notes: 'Belum diganti' } });
    expect((await cek()).body.valid).toBe(false);
  });

  test('baris terakhir catatan dihapus dan status dikembalikan', async () => {
    const { laporan, cek } = await laporanSelesai();
    const akhir = await prisma.ledgerEntry.findFirst({ where: { reportId: laporan.id }, orderBy: { id: 'desc' } });
    await prisma.ledgerEntry.delete({ where: { id: akhir.id } });
    await prisma.report.update({ where: { id: laporan.id }, data: { status: 'in_progress' } });
    expect((await cek()).body.valid).toBe(false);
  });
});

test('laporan yang dibatalkan: catatan cocok, dan statusnya tidak bisa diubah lagi', async () => {
  const warga = await buatUser();
  const pengurus = await buatUser({ role: 'pengurus' });
  const laporan = await createReport({ userId: warga.id, data: isi });
  const batal = await request(app).post(`/api/reports/${laporan.id}/cancel`).set('Authorization', warga.auth).send({ reason: 'Sudah menyala' });
  expect(batal.status).toBe(200);
  expect((await request(app).get(`/api/reports/${laporan.id}/verify`).set('Authorization', warga.auth)).body.valid).toBe(true);
  const ubah = await request(app).patch(`/api/reports/${laporan.id}/status`).set('Authorization', pengurus.auth).send({ status: 'in_progress' });
  expect(ubah.status).toBe(400);
  expect((await prisma.report.findUnique({ where: { id: laporan.id } })).status).toBe('cancelled');
});
