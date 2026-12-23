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
