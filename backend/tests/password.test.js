const request = require('supertest');
const { prisma, buatUser } = require('./helpers/factory');
const { app } = require('../server');

afterAll(() => prisma.$disconnect());
const ganti = (u, body) => request(app).patch('/api/auth/password').set('Authorization', u.auth).send(body);
const masuk = (u, password) => request(app).post('/api/auth/login').send({ email: u.email, password });

test('password lama yang salah ditolak tanpa kode 401, karena 401 berarti sesi habis', async () => {
  const u = await buatUser();
  const r = await ganti(u, { currentPassword: 'salah-sekali', newPassword: 'sandi-baru-123' });
  expect(r.status).toBe(400);
  expect((await masuk(u, 'uji-coba-123')).status).toBe(200);
});

test('password baru minimal 8 karakter', async () => {
  const u = await buatUser();
  expect((await ganti(u, { currentPassword: 'uji-coba-123', newPassword: '1234567' })).status).toBe(400);
});

test('sesudah diganti, hanya password baru yang berlaku', async () => {
  const u = await buatUser();
  expect((await ganti(u, { currentPassword: 'uji-coba-123', newPassword: 'sandi-baru-123' })).status).toBe(200);
  expect((await masuk(u, 'uji-coba-123')).status).toBe(401);
  expect((await masuk(u, 'sandi-baru-123')).status).toBe(200);
});
