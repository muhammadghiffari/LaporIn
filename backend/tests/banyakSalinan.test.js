/** Di Vercel dua permintaan bisa dilayani dua salinan server: keadaannya harus ada di database. */
const request = require('supertest');
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const { prisma, buatUser } = require('./helpers/factory');

// Setiap salinan punya koneksi database sendiri, jadi semuanya harus ditutup.
const koneksi = [];
afterAll(() => Promise.all([prisma, ...koneksi].map((k) => k.$disconnect())));

function salinan(modul) {
  let hasil;
  jest.isolateModules(() => {
    hasil = require(modul);
    koneksi.push(require('../database/prisma'));
  });
  return hasil;
}
const angka = Array.from({ length: 128 }, (_, i) => i / 128);
async function tantanganDaftar(layanan, u) {
  const t = await layanan.buatTantangan(u.id);
  const { passwordHash } = await prisma.user.findUnique({ where: { id: u.id } });
  expect(await layanan.terbitkanTantangan(t.id, u.id, passwordHash)).toBe(true);
  return t;
}

test('tantangan dari satu salinan bisa dipakai sekali di salinan lain', async () => {
  const [a, b] = [salinan('../services/faceService'), salinan('../services/faceService')];
  const { id, langkah } = await a.buatTantangan();
  expect((await b.ambilTantangan(id)).langkah).toEqual(langkah);
  expect(await a.ambilTantangan(id)).toBeNull();
});

test('hapus di salinan lain membatalkan pendaftaran yang sedang berjalan', async () => {
  const [a, b] = [salinan('../services/faceService'), salinan('../services/faceService')];
  const u = await buatUser();
  const { id } = await tantanganDaftar(a, u);
  const diambil = await a.ambilTantangan(id, u.id);
  await b.hapusWajah(u.id);
  expect(await a.simpanWajah(diambil, angka)).toBeNull();
  expect(await prisma.faceCredential.count({ where: { userId: u.id } })).toBe(0);
});

test('id tantangan yang bukan teks ditolak, tidak dibaca sebagai saringan', async () => {
  const layanan = salinan('../services/faceService');
  const { id } = await layanan.buatTantangan();
  expect(await layanan.ambilTantangan({ not: 'x' })).toBeNull();
  expect(await layanan.ambilTantangan(id)).not.toBeNull();
});

test('batas percobaan dihitung bersama oleh semua salinan', async () => {
  const buat = () => {
    const { SimpananDatabase } = salinan('../utils/batasDatabase');
    const app = express();
    app.get('/', rateLimit({ windowMs: 60_000, limit: 3, store: new SimpananDatabase('uji'), keyGenerator: () => 'orang@example.com' }), (req, res) => res.send('ok'));
    return app;
  };
  const [a, b] = [buat(), buat()];
  const status = [];
  for (const app of [a, b, a, b]) status.push((await request(app).get('/')).status);
  expect(status).toEqual([200, 200, 200, 429]);
  expect(JSON.stringify(await prisma.rateLimit.findMany())).not.toContain('orang@example.com');
});

test('jendela yang lewat dihitung dari nol, dan permintaan berhasil bisa dikembalikan', async () => {
  const { SimpananDatabase } = salinan('../utils/batasDatabase');
  const s = new SimpananDatabase('jendela');
  s.init({ windowMs: 60_000 });
  await s.increment('k');
  expect((await s.increment('k')).totalHits).toBe(2);
  await s.decrement('k');
  expect((await s.increment('k')).totalHits).toBe(2);
  await prisma.rateLimit.updateMany({ data: { resetAt: new Date(Date.now() - 1000) } });
  expect((await s.increment('k')).totalHits).toBe(1);
});

test('draf chat dari satu salinan bisa dikirim dari salinan lain, dan hanya sekali', async () => {
  const [a, b] = [salinan('../services/draftLaporan'), salinan('../services/draftLaporan')];
  const u = await buatUser();
  await a.simpanDraft(u.id, { title: 'Lampu mati' });
  expect((await b.ambilDraft(u.id)).reportData).toEqual({ title: 'Lampu mati' });
  expect([await a.hapusDraft(u.id), await b.hapusDraft(u.id)]).toEqual([true, false]);
  await a.simpanDraft(u.id, { title: 'Lama' }, -1000);
  expect(await b.ambilDraft(u.id)).toBeNull();
});

// Vercel bisa membekukan server setelah jawaban terkirim. Transaksi yang terpotong akan terus mengunci barisnya.
test('mengurangi hitungan tidak membuka transaksi', async () => {
  const { PrismaClient } = require('../generated/prisma');
  const pencatat = new PrismaClient({ log: [{ emit: 'event', level: 'query' }] });
  koneksi.push(pencatat);
  const perintah = [];
  pencatat.$on('query', (e) => perintah.push(e.query));
  let SimpananDatabase;
  jest.isolateModules(() => {
    jest.doMock('../database/prisma', () => pencatat);
    ({ SimpananDatabase } = require('../utils/batasDatabase'));
  });
  jest.dontMock('../database/prisma');
  const s = new SimpananDatabase('kunci');
  s.init({ windowMs: 60_000 });
  await s.increment('k');
  perintah.length = 0;
  await s.decrement('k');
  await new Promise((selesai) => setTimeout(selesai, 200)); // catatan perintah datang belakangan
  expect(perintah).toHaveLength(1);
  expect(perintah[0]).toMatch(/^\s*UPDATE/);
  expect((await s.increment('k')).totalHits).toBe(1);
});

describe('pembersihan terjadwal', () => {
  const { app } = require('../server');
  const panggil = (kunci) => request(app).get('/api/cron/bersihkan').set('Authorization', `Bearer ${kunci}`);
  afterEach(() => { delete process.env.CRON_SECRET; });

  test('tanpa kunci yang benar ditolak, juga bila kuncinya belum diisi', async () => {
    expect((await panggil('undefined')).status).toBe(401);
    process.env.CRON_SECRET = 'k'.repeat(40);
    expect((await panggil('salah')).status).toBe(401);
  });

  test('menghapus data wajah, tantangan, dan hitungan yang kedaluwarsa', async () => {
    process.env.CRON_SECRET = 'k'.repeat(40);
    const u = await buatUser();
    const lewat = new Date(Date.now() - 1000);
    await prisma.faceCredential.create({ data: { userId: u.id, data: Buffer.from('x'), consentAt: lewat, consentVersion: 'x', expiresAt: lewat } });
    await prisma.faceChallenge.create({ data: { id: 'lewat', langkah: 'depan', expiresAt: lewat } });
    await prisma.rateLimit.create({ data: { key: 'lewat', hits: 1, resetAt: lewat } });
    expect((await panggil(process.env.CRON_SECRET)).status).toBe(200);
    expect(await prisma.faceCredential.count({ where: { userId: u.id } })).toBe(0);
    expect(await prisma.faceChallenge.count({ where: { id: 'lewat' } })).toBe(0);
    expect(await prisma.rateLimit.count({ where: { key: 'lewat' } })).toBe(0);
  });
});
