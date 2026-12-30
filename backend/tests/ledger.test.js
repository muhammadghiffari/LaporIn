const crypto = require('crypto');
const request = require('supertest');
const sharp = require('sharp');
const { prisma, buatUser } = require('./helpers/factory');
const { app } = require('../server');
const { createReport } = require('../services/reportService');
const { jalankanAksi } = require('../services/reportWorkflow');

afterAll(() => prisma.$disconnect());
beforeEach(() => prisma.ledgerEntry.deleteMany());

const isi = { title: 'Lampu mati', description: 'Lampu gang mati', location: 'Gang 3', category: 'infrastruktur', urgency: 'medium' };
let FOTO_1, FOTO_2;
beforeAll(async () => {
  const foto = async (warna) => `data:image/png;base64,${(await sharp({ create: { width: 8, height: 8, channels: 3, background: warna } }).png().toBuffer()).toString('base64')}`;
  FOTO_1 = await foto('#aa0000');
  FOTO_2 = await foto('#0000aa');
});

const revisi = async (reportId) => (await prisma.reportStatusHistory.findFirst({ where: { reportId }, orderBy: { id: 'desc' } })).id;

async function laporanSelesai() {
  const warga = await buatUser();
  const ketua = await buatUser({ role: 'ketua_rt' });
  const pengurus = await buatUser({ role: 'pengurus' });
  const laporan = await createReport({ userId: warga.id, data: isi });
  await jalankanAksi({ actorId: ketua.id, reportId: laporan.id, action: 'accept', revision: await revisi(laporan.id) });
  await jalankanAksi({ actorId: pengurus.id, reportId: laporan.id, action: 'work_done', photo: FOTO_1, revision: await revisi(laporan.id) });
  await jalankanAksi({ actorId: ketua.id, reportId: laporan.id, action: 'verify_done', notes: 'Sudah diganti', revision: await revisi(laporan.id) });
  const cek = () => request(app).get(`/api/reports/${laporan.id}/verify`).set('Authorization', warga.auth);
  return { warga, ketua, pengurus, laporan, cek };
}

/** Rantai lengkap dengan eskalasi dan dua putaran bukti. */
async function laporanBergantiBukti() {
  const warga = await buatUser();
  const ketua = await buatUser({ role: 'ketua_rt' });
  const pengurus = await buatUser({ role: 'pengurus' });
  const adminRw = await buatUser({ role: 'admin_rw', rtRw: 'RT000/RW001' });
  const laporan = await createReport({ userId: warga.id, data: isi });
  const aksi = async (actorId, action, lain = {}) => jalankanAksi({
    actorId, reportId: laporan.id, action, revision: await revisi(laporan.id), ...lain,
  });
  await aksi(ketua.id, 'escalate', { notes: 'Perlu bantuan RW' });
  await aksi(ketua.id, 'accept');
  await aksi(pengurus.id, 'work_done', { photo: FOTO_1 });
  await aksi(ketua.id, 'verify_not_done', { notes: 'Belum rapi' });
  await aksi(pengurus.id, 'work_done', { photo: FOTO_2 });
  await aksi(adminRw.id, 'verify_done');
  const cek = () => request(app).get(`/api/reports/${laporan.id}/verify`).set('Authorization', warga.auth);
  return { warga, ketua, pengurus, adminRw, laporan, cek };
}

test('tanpa dompet blockchain: setiap perubahan tercatat dan terverifikasi', async () => {
  const { cek } = await laporanSelesai();
  const { status, body } = await cek();
  expect(status).toBe(200);
  expect(body.valid).toBe(true);
  expect(body.entries.map((e) => e.status)).toEqual(['pending', 'in_progress', 'awaiting_verification', 'resolved']);
});

const hashIsiLama = (r, status, catatan) => crypto.createHash('sha256').update(JSON.stringify([
  r.userId, r.title, r.description, r.location ?? null, r.imageUrl ?? null, r.category ?? null, r.urgency ?? null,
  r.isSensitive, r.latitude ?? null, r.longitude ?? null, catatan ?? null, status === 'cancelled' ? r.cancellationReason : null,
])).digest('hex');
const hashBarisLama = (e) => crypto.createHmac('sha256', process.env.LEDGER_SECRET)
  .update(JSON.stringify([e.reportId, e.status, e.actorId, e.dataHash, e.prevHash, e.createdAt.toISOString()])).digest('hex');

const AWAL = '0'.repeat(64);

/** Laporan lama dengan riwayat dan catatan format versi 0 (sebelum fitur hash berversi). */
async function laporanLamaV0(warga, actor, judul = 'Laporan lama') {
  const report = await prisma.report.create({
    data: { userId: warga.id, title: judul, description: 'Lama sekali', location: 'Gang lama', status: 'pending' },
  });
  const createdAt = new Date();
  await prisma.reportStatusHistory.create({ data: { reportId: report.id, status: 'pending', updatedBy: warga.id, createdAt } });
  const terakhir = await prisma.ledgerEntry.findFirst({ orderBy: { id: 'desc' } });
  const dataHash = hashIsiLama(report, 'pending', null);
  const e = { reportId: report.id, status: 'pending', actorId: warga.id, dataHash, prevHash: terakhir?.hash ?? AWAL, createdAt };
  await prisma.ledgerEntry.create({ data: { ...e, hash: hashBarisLama(e), hashVersion: 0 } });
  return report;
}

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
  let prev = AWAL;
  for (const [i, e] of entries.entries()) {
    const dataHash = hashIsiLama(report, e.status, riwayat[i].notes);
    const hash = hashBarisLama({ ...e, dataHash, prevHash: prev });
    await prisma.ledgerEntry.update({ where: { id: e.id }, data: { dataHash, prevHash: prev, hash, hashVersion: 0 } });
    prev = hash;
  }
  await prisma.reportStatusHistory.updateMany({ where: { reportId: laporan.id }, data: { action: null, photoHash: null } });
  await prisma.report.update({ where: { id: laporan.id }, data: { completionPhoto: null, escalatedAt: null } });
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
    const ketua = await buatUser({ role: 'ketua_rt' });
    const laporan = await createReport({ userId: warga.id, data: isi });
    await prisma.report.update({ where: { id: laporan.id }, data: { description: 'Tidak ada masalah' } });
    await jalankanAksi({ actorId: ketua.id, reportId: laporan.id, action: 'accept', revision: await revisi(laporan.id) });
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
    await prisma.report.update({ where: { id: laporan.id }, data: { status: 'awaiting_verification' } });
    expect((await cek()).body.valid).toBe(false);
  });

  test('baris versi 1 tidak boleh membawa action atau photoHash', async () => {
    const { laporan, cek } = await laporanSelesai();
    await prisma.reportStatusHistory.updateMany({ where: { reportId: laporan.id, status: 'resolved' }, data: { action: null, photoHash: null } });
    expect((await cek()).body.valid).toBe(false);
    const satu = await laporanSelesai();
    await prisma.reportStatusHistory.updateMany({ where: { reportId: satu.laporan.id, status: 'pending' }, data: { photoHash: 'a'.repeat(64) } });
    expect((await satu.cek()).body.valid).toBe(false);
  });
});

describe('ledger versi 2 dan proyeksi', () => {
  test('rantai global campuran v0, v1, dan v2 semuanya valid', async () => {
    const warga = await buatUser();
    const ketua = await buatUser({ role: 'ketua_rt' });
    const pengurus = await buatUser({ role: 'pengurus' });
    const lama = await laporanLamaV0(warga, warga, 'Laporan v0');
    const baru = await createReport({ userId: warga.id, data: isi });
    await jalankanAksi({ actorId: ketua.id, reportId: baru.id, action: 'accept', revision: await revisi(baru.id) });
    await jalankanAksi({ actorId: pengurus.id, reportId: baru.id, action: 'work_done', photo: FOTO_1, revision: await revisi(baru.id) });
    const versi = await prisma.ledgerEntry.findMany({ orderBy: { id: 'asc' }, select: { reportId: true, hashVersion: true } });
    expect(versi.filter((e) => e.reportId === lama.id).map((e) => e.hashVersion)).toEqual([0]);
    expect(versi.filter((e) => e.reportId === baru.id).map((e) => e.hashVersion)).toEqual([1, 2, 2]);
    expect((await request(app).get(`/api/reports/${lama.id}/verify`).set('Authorization', warga.auth)).body.valid).toBe(true);
    expect((await request(app).get(`/api/reports/${baru.id}/verify`).set('Authorization', warga.auth)).body.valid).toBe(true);
  });

  test('laporan lama yang mendapat aksi baru valid, laporan lama lain tetap valid', async () => {
    const warga = await buatUser();
    const ketua = await buatUser({ role: 'ketua_rt' });
    const lamaAksi = await laporanLamaV0(warga, warga, 'Lama dapat aksi');
    const lamaDiam = await laporanLamaV0(warga, warga, 'Lama diam');
    await jalankanAksi({ actorId: ketua.id, reportId: lamaAksi.id, action: 'accept', revision: await revisi(lamaAksi.id) });
    for (const l of [lamaAksi, lamaDiam]) {
      const { body } = await request(app).get(`/api/reports/${l.id}/verify`).set('Authorization', warga.auth);
      expect(body).toMatchObject({ valid: true });
    }
  });

  test('eskalasi + dua kali bukti + belum beres + selesai tetap valid', async () => {
    const { laporan, cek } = await laporanBergantiBukti();
    const report = await prisma.report.findUnique({ where: { id: laporan.id } });
    const riwayat = await prisma.reportStatusHistory.findMany({ where: { reportId: laporan.id }, orderBy: { id: 'asc' } });
    expect(riwayat.map((r) => r.action)).toEqual([null, 'escalate', 'accept', 'work_done', 'verify_not_done', 'work_done', 'verify_done']);
    expect(report.escalatedAt.toISOString()).toBe(riwayat[1].createdAt.toISOString());
    expect(report.completionPhoto).toBeTruthy();
    expect(riwayat[5].photoHash).toBe(crypto.createHash('sha256').update(report.completionPhoto).digest('hex'));
    expect((await cek()).body.valid).toBe(true);
  });

  test.each([
    ['escalated_at digeser', async (laporan) => prisma.report.update({ where: { id: laporan.id }, data: { escalatedAt: new Date(Date.now() + 1000) } })],
    ['escalated_at dihapus', async (laporan) => prisma.report.update({ where: { id: laporan.id }, data: { escalatedAt: null } })],
    ['completion_photo diganti', async (laporan) => prisma.report.update({ where: { id: laporan.id }, data: { completionPhoto: FOTO_1 } })],
    ['completion_photo dihapus', async (laporan) => prisma.report.update({ where: { id: laporan.id }, data: { completionPhoto: null } })],
    ['action diubah', async (laporan) => prisma.reportStatusHistory.updateMany({ where: { reportId: laporan.id, action: 'accept' }, data: { action: 'reject' } })],
    ['photo_hash diubah', async (laporan) => prisma.reportStatusHistory.updateMany({ where: { reportId: laporan.id, action: 'work_done' }, data: { photoHash: 'b'.repeat(64) } })],
  ])('%s langsung di database: ketahuan', async (_, rusak) => {
    const { laporan, cek } = await laporanBergantiBukti();
    await rusak(laporan);
    expect((await cek()).body.valid).toBe(false);
  });

  test.each([
    ['completion_photo diisi tanpa work_done', { completionPhoto: 'data:image/png;base64,AAAA' }],
    ['escalated_at diisi tanpa baris eskalasi', { escalatedAt: new Date() }],
  ])('%s: ketahuan', async (_, data) => {
    const { laporan, cek } = await laporanSelesai();
    await prisma.report.update({ where: { id: laporan.id }, data });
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
