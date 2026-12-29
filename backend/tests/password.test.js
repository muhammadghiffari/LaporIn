const jwt = require('jsonwebtoken');
const request = require('supertest');
const { prisma, buatUser, buatLaporan } = require('./helpers/factory');
const { app, server, io } = require('../server');
const { emitReport } = require('../services/reportAccess');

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

describe('sesi lama', () => {
  const BARU = { currentPassword: 'uji-coba-123', newPassword: 'sandi-baru-123' };
  const saya = async (auth) => (await request(app).get('/api/auth/me').set('Authorization', auth)).status;

  test('berakhir saat password diganti; yang mengganti mendapat token baru dan orang lain tidak terganggu', async () => {
    const [u, lain] = [await buatUser(), await buatUser()];
    const dariPassword = `Bearer ${(await masuk(u, 'uji-coba-123')).body.token}`;
    expect([await saya(u.auth), await saya(dariPassword)]).toEqual([200, 200]);
    const { body } = await ganti(u, BARU);
    expect([await saya(u.auth), await saya(dariPassword)]).toEqual([401, 401]);
    expect([await saya(`Bearer ${body.token}`), await saya(lain.auth)]).toEqual([200, 200]);
  });

  test('token tanpa sidik password ditolak, dan sidiknya bukan bagian dari hash', async () => {
    const u = await buatUser();
    expect(await saya(`Bearer ${jwt.sign({ userId: u.id }, process.env.JWT_SECRET)}`)).toBe(401);
    const { sandi } = jwt.decode(u.auth.split(' ')[1]);
    expect(sandi).toEqual(expect.any(String));
    expect(u.passwordHash).not.toContain(sandi);
  });

  test('soket: token lama ditolak, dan sambungan lama yang masih terbuka tidak menerima laporan lagi', async () => {
    await new Promise((ok) => { server.listen(0, '127.0.0.1', ok); });
    const alamat = `http://127.0.0.1:${server.address().port}/socket.io/?EIO=4&transport=polling`;
    /** Socket.io lewat HTTP biasa: 40 menyambung, 44 ditolak, 42 berisi kejadian. */
    const sambung = async (auth) => {
      const { sid } = JSON.parse((await (await fetch(alamat)).text()).slice(1));
      const url = `${alamat}&sid=${sid}`;
      await fetch(url, { method: 'POST', body: `40${JSON.stringify({ token: auth.split(' ')[1] })}` });
      const baca = async () => (await fetch(url)).text();
      return { awal: (await baca()).slice(0, 2), baca };
    };
    try {
      const u = await buatUser();
      const lama = await sambung(u.auth);
      const auth = `Bearer ${(await ganti(u, BARU)).body.token}`;
      const baru = await sambung(auth);
      expect([lama.awal, baru.awal, (await sambung(u.auth)).awal]).toEqual(['40', '40', '44']);

      const [diLama, diBaru] = [lama.baca().catch(() => ''), baru.baca()];
      await emitReport(io, 'report:updated', { ...(await buatLaporan(u)), user: u }, {});
      expect(await diBaru).toMatch('report:updated');
      expect(await Promise.race([diLama, new Promise((ok) => { setTimeout(ok, 500, 'diam'); })])).toBe('diam');
    } finally {
      await new Promise((ok) => { io.close(ok); });
    }
  });
});

test('30 kali salah menebak password lama: 429 untuk akun itu saja, yang berhasil tidak dihitung', async () => {
  const [u, lain] = [await buatUser(), await buatUser()];
  const { body: { token } } = await ganti(u, { currentPassword: 'uji-coba-123', newPassword: 'uji-coba-123' });
  const sesi = { auth: `Bearer ${token}` };
  const tebak = async (x) => (await ganti(x, { currentPassword: 'salah-sekali', newPassword: 'sandi-baru-123' })).status;
  for (let i = 0; i < 30; i += 1) expect(await tebak(sesi)).toBe(400);
  expect(await tebak(sesi)).toBe(429);
  expect(await tebak(lain)).toBe(400);
  expect((await masuk(u, 'uji-coba-123')).status).toBe(200);
});
