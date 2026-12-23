const request = require('supertest');
const { prisma } = require('./helpers/factory');
const { app } = require('../server');
const { seed } = require('../scripts/seed');

afterAll(() => prisma.$disconnect());
const masuk = (email, password) => request(app).post('/api/auth/login').send({ email, password });

test('data demo: hanya @example.com, bisa masuk, dan laporannya terverifikasi', async () => {
  await prisma.$executeRaw`TRUNCATE users, ledger_entries CASCADE`;
  await seed('sandi-pertama');
  const users = await prisma.user.findMany();
  expect(users.every((u) => u.email.endsWith('@example.com'))).toBe(true);
  const { body } = await masuk('warga1@example.com', 'sandi-pertama');
  const { body: daftar } = await request(app).get('/api/reports?my_reports=true').set('Authorization', `Bearer ${body.token}`);
  const { body: cek } = await request(app).get(`/api/reports/${daftar.data[0].id}/verify`).set('Authorization', `Bearer ${body.token}`);
  expect(cek).toMatchObject({ valid: true });
});

test('dijalankan lagi: kata sandi diganti, laporan tidak dobel', async () => {
  const sebelum = await prisma.report.count();
  await seed('sandi-kedua');
  expect((await masuk('warga1@example.com', 'sandi-pertama')).status).toBe(401);
  expect((await masuk('warga1@example.com', 'sandi-kedua')).status).toBe(200);
  expect(await prisma.report.count()).toBe(sebelum);
});
