jest.mock('nodemailer', () => ({ createTransport: () => ({ sendMail: jest.fn() }) }));
Object.assign(process.env, {
  EMAIL_HOST: 'localhost', EMAIL_PORT: '587', EMAIL_USER: 'pengirim@example.com', EMAIL_PASS: 'x',
});

const request = require('supertest');
const nodemailer = require('nodemailer');
const buatTransport = jest.spyOn(nodemailer, 'createTransport');
const { prisma } = require('./helpers/factory');
const { sendVerificationCode, verifyCode } = require('../services/emailVerificationService');
const kirimEmail = buatTransport.mock.results[0].value.sendMail;
const MENIT = 60_000;

beforeEach(() => kirimEmail.mockReset());
afterEach(() => jest.restoreAllMocks());
afterAll(async () => {
  for (const key of ['EMAIL_HOST', 'EMAIL_PORT', 'EMAIL_USER', 'EMAIL_PASS']) process.env[key] = '';
  await prisma.$disconnect();
});

test('pengiriman ulang memakai kode awal dan memulai jeda satu menit dari kiriman sukses terakhir', async () => {
  const email = 'jeda-kode@example.com';
  const mulai = Date.now();
  const jam = jest.spyOn(Date, 'now').mockReturnValue(mulai);
  const pertama = await sendVerificationCode(email);
  expect(pertama.success).toBe(true);
  const baris = await prisma.emailVerificationCode.findUnique({ where: { id: pertama.codeId } });

  jam.mockReturnValue(mulai + MENIT + 1000);
  expect(await sendVerificationCode(email)).toMatchObject({ success: true, codeId: pertama.codeId });

  jam.mockReturnValue(mulai + MENIT + 2000);
  expect(await sendVerificationCode(email)).toMatchObject({ success: false, error: expect.stringContaining('1 menit') });
  expect(kirimEmail).toHaveBeenCalledTimes(2);
  expect(kirimEmail.mock.calls[1][0].text).toContain(baris.code);

  jam.mockReturnValue(mulai + 2 * MENIT + 1000);
  expect(await sendVerificationCode(email)).toMatchObject({ success: true, codeId: pertama.codeId });
  expect(await verifyCode(email, baris.code)).toMatchObject({ success: true, codeId: pertama.codeId });
});

test('permintaan awal bersamaan menghasilkan satu kode dan satu email', async () => {
  const email = 'awal-bersamaan@example.com';
  const baca = prisma.emailVerificationCode.findFirst.bind(prisma.emailVerificationCode);
  let jumlah = 0;
  let lanjut;
  const keduanyaMembaca = new Promise((resolve) => { lanjut = resolve; });
  // Pada alur lama, sinkronkan pembacaan di luar transaksi agar keduanya melihat belum ada kode.
  const pembacaanLama = jest.spyOn(prisma.emailVerificationCode, 'findFirst').mockImplementation(async (args) => {
    const hasil = await baca(args);
    jumlah += 1;
    if (jumlah === 2) lanjut();
    await keduanyaMembaca;
    return hasil;
  });
  let hasil;
  try {
    hasil = await Promise.all([sendVerificationCode(email), sendVerificationCode(email)]);
  } finally {
    pembacaanLama.mockRestore();
  }

  expect(hasil.filter(({ success }) => success)).toHaveLength(1);
  expect(kirimEmail).toHaveBeenCalledTimes(1);
  const baris = await prisma.emailVerificationCode.findMany({ where: { email } });
  expect(baris).toHaveLength(1);
  expect(kirimEmail.mock.calls[0][0].text).toContain(baris[0].code);
  expect(await verifyCode(email, baris[0].code)).toMatchObject({ success: true });
});

test('kegagalan SMTP melepas giliran tanpa membatalkan kode yang sudah diterima', async () => {
  const email = 'ulang-smtp@example.com';
  const mulai = Date.now();
  const jam = jest.spyOn(Date, 'now').mockReturnValue(mulai);
  const pertama = await sendVerificationCode(email);
  expect(pertama.success).toBe(true);
  const baris = await prisma.emailVerificationCode.findUnique({ where: { id: pertama.codeId } });

  jam.mockReturnValue(mulai + MENIT + 1000);
  kirimEmail.mockRejectedValueOnce(new Error('SMTP uji gagal'));
  expect(await sendVerificationCode(email)).toMatchObject({ success: false, status: 503 });
  expect(await sendVerificationCode(email)).toMatchObject({ success: true, codeId: pertama.codeId });
  expect(await verifyCode(email, baris.code)).toMatchObject({ success: true });
});

test('rotasi IPv6 dalam satu prefix /64 memakai satu jatah pasangan email', async () => {
  const { app } = require('../server');
  const sebelumnya = app.get('trust proxy');
  app.set('trust proxy', 1);
  const email = 'kuota-ipv6@example.com';
  const mulai = Date.now();
  const jam = jest.spyOn(Date, 'now');
  const minta = (ip) => request(app).post('/api/auth/send-verification-code')
    .set('X-Forwarded-For', ip).send({ email });
  try {
    for (let i = 1; i <= 5; i += 1) {
      jam.mockReturnValue(mulai + i * (MENIT + 1000));
      expect((await minta(`2001:db8:0:1::${i}`)).status).toBe(200);
    }
    jam.mockReturnValue(mulai + 6 * (MENIT + 1000));
    expect((await minta('2001:db8:0:1::6')).status).toBe(429);
    expect((await minta('2001:db8:0:2::1')).status).toBe(200);
    expect(kirimEmail).toHaveBeenCalledTimes(6);
  } finally {
    app.set('trust proxy', sebelumnya);
  }
});

test('email kirim ulang menunjukkan waktu kedaluwarsa kode yang sama', async () => {
  const email = 'kedaluwarsa-kode@example.com';
  const mulai = Date.UTC(2027, 5, 15, 0, 0, 0);
  const jam = jest.spyOn(Date, 'now').mockReturnValue(mulai);
  const pertama = await sendVerificationCode(email);
  expect(pertama.success).toBe(true);

  jam.mockReturnValue(mulai + 9 * MENIT);
  expect(await sendVerificationCode(email)).toMatchObject({ success: true, codeId: pertama.codeId });
  expect(kirimEmail).toHaveBeenCalledTimes(2);
  for (const [{ text, html }] of kirimEmail.mock.calls) {
    expect(text).toMatch(/15 Juni 2027.*07[.:]10[.:]00 WIB/);
    expect(html).toMatch(/15 Juni 2027.*07[.:]10[.:]00 WIB/);
  }
});
