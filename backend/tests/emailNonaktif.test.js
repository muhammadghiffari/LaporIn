/** Layanan email tidak dikonfigurasi: 503 dengan penanda tetap email_disabled. */
jest.mock('nodemailer', () => ({ createTransport: () => { throw new Error('tidak boleh dipakai'); } }));
for (const k of ['EMAIL_HOST', 'EMAIL_PORT', 'EMAIL_USER', 'EMAIL_PASS']) delete process.env[k];
const request = require('supertest');
const { prisma } = require('./helpers/factory');

let app;
beforeAll(() => {
  ({ app } = require('../server'));
  app.set('trust proxy', 1);
});
afterAll(async () => {
  await prisma.$disconnect();
});

test('layanan email mati menjawab 503 dengan email_disabled true', async () => {
  const r = await request(app).post('/api/auth/send-verification-code')
    .send({ email: `email-mati-${Date.now()}@example.com` });
  expect(r.status).toBe(503);
  expect(r.body.email_disabled).toBe(true);
  expect(r.body.error).toMatch(/tidak aktif/);
});
