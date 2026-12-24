/** Isi jawaban, bukan hanya boleh atau ditolak: petugas hanya mendapat angka wilayahnya. */
const request = require('supertest');
const { app } = require('../server');
const { prisma, buatUser, buatLaporan } = require('./helpers/factory');
const { userFromToken } = require('../middleware/auth');
const { emitReport } = require('../services/reportAccess');

const get = async (u, url) => (await request(app).get(`/api${url}`).set('Authorization', u.auth)).body;
afterAll(() => prisma.$disconnect());

beforeAll(async () => {
  for (const [rtRw, n] of [['RT001/RW881', 2], ['RT002/RW881', 1], ['RT001/RW8810', 1]]) {
    for (let i = 0; i < n; i++) await buatLaporan(await buatUser({ rtRw }));
  }
});

test.each([
  ['pengurus', 'RT001/RW881', 2], ['ketua_rt', 'RT001/RW881', 2], ['sekretaris_rt', 'rt002/rw881', 1], ['admin_rw', 'RT001/RW881', 3],
  ['pengurus', null, 0], ['ketua_rt', null, 0], ['admin_rw', null, 0],
])('%s di %s: %i laporan dan warga', async (role, rtRw, jumlah) => {
  const u = await buatUser({ role, rtRw });
  expect((await get(u, '/reports/stats')).totals.total_reports).toBe(jumlah);
  expect((await get(u, '/auth/stats/warga')).total_warga).toBe(jumlah);
});

test('admin bisa menyaring per RW dan per RT', async () => {
  const u = await buatUser({ role: 'admin', rtRw: null });
  expect((await get(u, '/reports/stats?rwFilter=RW881')).totals.total_reports).toBe(3);
  expect((await get(u, '/reports/stats?rwFilter=RW881&rtFilter=RT002')).totals.total_reports).toBe(1);
  expect((await get(u, '/auth/stats/warga?rwFilter=881&rtFilter=001')).total_warga).toBe(2);
});

test('RT/RW harus berformat RT001/RW001, supaya tidak bisa menjadi pola pencarian', async () => {
  const data = { email: `pola${Date.now()}@example.com`, password: 'uji-coba-123', name: 'Pola' };
  for (const rt_rw of ['%', '%/RW881', 'RT00_/RW881']) {
    expect((await request(app).post('/api/auth/register').send({ ...data, rt_rw })).status).toBe(400);
  }
  const admin = await buatUser({ role: 'admin' });
  const buat = (lain) => request(app).post('/api/auth/users').set('Authorization', admin.auth).send({ ...data, role: 'warga', rt_rw: 'RT001/RW001', ...lain });
  expect((await buat({ rt_rw: '%' })).status).toBe(400);
  expect((await buat({ password: 'pendek' })).status).toBe(400);
  expect((await buat({})).status).toBeLessThan(300);
});

test('petugas yang dipindah tidak lagi menerima laporan wilayah lama lewat sambungan yang masih terbuka', async () => {
  const pengurus = await buatUser({ role: 'pengurus', rtRw: 'RT001/RW881' });
  const warga = await buatUser({ rtRw: 'RT001/RW881' });
  const laporan = { ...(await buatLaporan(warga)), user: warga };
  const terkirim = [];
  const viewer = await userFromToken(pengurus.auth.split(' ')[1]);
  const io = { fetchSockets: async () => [{ data: { viewer }, emit: (e) => terkirim.push(e) }] };
  await emitReport(io, 'report:updated', laporan, {});
  expect(terkirim).toHaveLength(1);
  await prisma.user.update({ where: { id: pengurus.id }, data: { rtRw: 'RT002/RW881' } });
  await emitReport(io, 'report:updated', laporan, {});
  expect(terkirim).toHaveLength(1);
});
