const request = require('supertest');
const { prisma } = require('./helpers/factory');
const { app } = require('../server');
const { buatAdmin } = require('../scripts/buat-admin');

afterAll(() => prisma.$disconnect());
const isi = (lain) => ({ email: `Admin${Date.now()}@Example.com`, name: 'Admin Pertama', password: 'sandi-panjang-sekali', ...lain });

test('admin pertama bisa masuk dan memverifikasi warga yang mendaftar', async () => {
  const data = isi();
  await buatAdmin(data);
  const { body: admin } = await request(app).post('/api/auth/login').send({ email: data.email, password: data.password });
  expect(admin.user.role).toBe('admin');
  const warga = { email: `w${Date.now()}@example.com`, password: 'sandi-uji-123', name: 'Warga Baru', rt_rw: 'RT009/RW990' };
  await request(app).post('/api/auth/register').send(warga).expect(200);
  const baru = await prisma.user.findUnique({ where: { email: warga.email.toLowerCase() } });
  await request(app).post(`/api/auth/warga/${baru.id}/verify`).set('Authorization', `Bearer ${admin.token}`).send({ approved: true }).expect(200);
  await request(app).post('/api/auth/login').send(warga).expect(200);
});

test('email yang sudah ada tidak diubah', async () => {
  const data = isi();
  await buatAdmin(data);
  await expect(buatAdmin({ ...data, email: data.email.toLowerCase(), password: 'sandi-lain-yang-panjang' })).rejects.toThrow('sudah ada');
  await request(app).post('/api/auth/login').send({ email: data.email, password: data.password }).expect(200);
});

test.each([
  ['tanpa email', { email: '' }], ['tanpa nama', { name: ' ' }], ['password pendek', { password: 'pendek-123' }], ['tanpa password', { password: undefined }],
])('%s: ditolak', async (_, lain) => {
  await expect(buatAdmin(isi(lain))).rejects.toThrow();
});
