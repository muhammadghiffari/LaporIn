/** SMTP aktif tapi gagal mengirim harus 503 tanpa penanda layanan mati. */
jest.mock('nodemailer', () => ({ createTransport: () => ({ sendMail: async () => { throw new Error('SMTP mati'); } }) }));
Object.assign(process.env, { EMAIL_HOST: 'localhost', EMAIL_PORT: '587', EMAIL_USER: 'pengirim@example.com', EMAIL_PASS: 'x' });
const request = require('supertest');
const { prisma } = require('./helpers/factory');

let app;
beforeAll(() => {
  ({ app } = require('../server'));
  app.set('trust proxy', 1);
});
afterAll(async () => {
  for (const k of ['EMAIL_HOST', 'EMAIL_PORT', 'EMAIL_USER', 'EMAIL_PASS']) process.env[k] = '';
  await prisma.$disconnect();
});

test('gagal kirim SMTP menjawab 503 tanpa email_disabled', async () => {
  const r = await request(app).post('/api/auth/send-verification-code')
    .send({ email: `smtp-gagal-${Date.now()}@example.com` });
  expect(r.status).toBe(503);
  expect(r.body.email_disabled).toBeUndefined();
  expect(r.body.error).toBe('Gagal mengirim email');
});
