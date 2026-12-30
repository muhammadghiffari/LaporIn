const fs = require('fs');
const os = require('os');
const path = require('path');
const { Worker } = require('worker_threads');
const request = require('supertest');
const sharp = require('sharp');
const { prisma, buatUser } = require('./helpers/factory');
const { app, server, io } = require('../server');
const { bacaWajah, tutup } = require('../services/faceEngine');

jest.setTimeout(60000);
/** Menunggu satu titik sinkronisasi dengan batas waktu, supaya tes race tidak menggantung. */
const tunggu = (janji, nama, ms = 5000) => {
  let timer;
  return Promise.race([
    Promise.resolve(janji).finally(() => clearTimeout(timer)),
    new Promise((_, gagal) => { timer = setTimeout(() => gagal(new Error(`Waktu menunggu ${nama} habis`)), ms); }),
  ]);
};
app.set('trust proxy', 1); // supaya setiap permintaan bisa datang dari alamat lain dan tidak terkena batas test sebelumnya
afterAll(async () => { await tutup(); await prisma.$disconnect(); });
afterEach(() => jest.restoreAllMocks());

const SANDI = 'uji-coba-123';
const foto = (nama) => `data:image/jpeg;base64,${fs.readFileSync(path.join(__dirname, 'fixtures/wajah', `${nama}.jpg`)).toString('base64')}`;
/** Menjawab tantangan dengan foto yang diminta. `ganti` menukar foto pada satu langkah. */
const jawab = (langkah, orang = 'a', ganti = {}) => langkah.map((arah, i) => foto(ganti[i] ?? `${orang}-${arah}`));

let nomor = 0;
const alamatBaru = () => { nomor += 1; return `10.0.${nomor >> 8}.${nomor & 255}`; };
const kirim = (cara, url, { auth, dari = alamatBaru(), isi = {} } = {}) => {
  const r = request(app)[cara](`/api/auth${url}`).set('X-Forwarded-For', dari);
  if (auth) r.set('Authorization', auth);
  return r.send(isi);
};
const baris = (u) => prisma.faceCredential.findUnique({ where: { userId: u.id } });
const keadaan = async (u) => (await kirim('get', '/face', { auth: u.auth })).body;
const setuju = (lain) => ({ password: SANDI, setuju: true, dewasa: true, versi: '2026-12-24', ...lain });
const mulaiDaftar = async (u, lain) => kirim('post', '/face/enroll/start', { auth: u.auth, isi: setuju(lain) });
async function daftar(u, orang = 'a') {
  const { body: { id, langkah } } = await mulaiDaftar(u);
  return kirim('post', '/face/enroll', { auth: u.auth, isi: { id, gambar: jawab(langkah, orang) } });
}
async function wargaBerwajah() {
  const u = await buatUser();
  expect((await daftar(u)).status).toBe(200);
  return u;
}
const mulaiMasuk = async (dari) => (await kirim('post', '/face/login/start', { dari })).body;
async function masuk(email, { orang = 'a', ganti, dari } = {}) {
  const { id, langkah } = await mulaiMasuk();
  return kirim('post', '/face/login', { dari, isi: { email, id, gambar: jawab(langkah, orang, ganti) } });
}
const masukSandi = (u) => kirim('post', '/login', { isi: { email: u.email, password: SANDI } });
const jamAsli = Date.now;
const majukan = (detik) => jest.spyOn(Date, 'now').mockImplementation(() => jamAsli() + detik * 1000);

describe('persetujuan', () => {
  test('awalnya mati, dan teks persetujuan tersedia', async () => {
    expect(await keadaan(await buatUser())).toEqual({
      tersedia: true, aktif: false, disetujui_pada: null, versi: null, sampai: null,
      persetujuan: { versi: '2026-12-24', judul: 'Masuk dengan wajah', isi: Array(5).fill(expect.any(String)) },
    });
  });

  test('teksnya menyebut foto yang dikirim, verifikasi yang dicabut dan tipuan dengan foto', async () => {
    const { persetujuan: { isi } } = await keadaan(await buatUser());
    expect(isi[0]).toMatch('Tiga foto dari kamera dikirim ke server kami, diperiksa di sana, lalu langsung dibuang.');
    expect(isi[2]).toMatch('verifikasi akun Anda dicabut');
    expect(isi[4]).toMatch('foto dari beberapa arah');
  });

  test('teks retensi menyebut masa berlaku, penolakan login dan GET, jadwal pembersihan, serta kemungkinan tertunda', async () => {
    const { persetujuan: { isi } } = await keadaan(await buatUser());
    expect(isi[2]).toMatch('Masa berlaku: 12 bulan; data dapat digunakan sampai 12 bulan.');
    expect(isi[2]).not.toMatch(/Berapa lama|paling lama/);
    expect(isi[2]).toMatch('Setelah lewat 12 bulan, data kedaluwarsa ditolak saat login dan oleh GET /auth/face');
    expect(isi[2]).toMatch('dibersihkan saat server mulai dan setiap 24 jam selama server berjalan');
    expect(isi[2]).toMatch('pembersihan bisa tertunda bila server mati atau database gagal');
  });

  test.each([
    ['tanpa setuju', { setuju: undefined }], ['setuju bukan true', { setuju: 'true' }], ['tanpa dewasa', { dewasa: false }],
    ['versi lama', { versi: '2025-01-01' }], ['password salah', { password: 'salah-sekali' }], ['password bukan teks', { password: 12345678 }],
  ])('%s: 400 dan tidak ada yang disimpan', async (_, lain) => {
    const u = await buatUser();
    const r = await mulaiDaftar(u, lain);
    expect(r.status).toBe(400);
    expect(r.body).toEqual({ error: expect.any(String) });
    expect(await baris(u)).toBeNull();
  });

  test('petugas dan admin ditolak', async () => {
    for (const role of ['pengurus', 'ketua_rt', 'admin_rw', 'admin', 'admin_sistem']) {
      expect((await mulaiDaftar(await buatUser({ role }))).status).toBe(403);
    }
  });
});

describe('mendaftarkan wajah', () => {
  test('waktu, versi, dan batas 12 bulan disimpan; angkanya terkunci', async () => {
    const u = await buatUser();
    const sebelum = Date.now();
    const r = await daftar(u);
    const satu = await baris(u);
    expect(r.body).toEqual({
      aktif: true, disetujui_pada: satu.consentAt.toISOString(), versi: '2026-12-24', sampai: satu.expiresAt.toISOString(),
    });
    expect(await keadaan(u)).toMatchObject(r.body);
    expect(satu.consentAt.getTime()).toBeGreaterThanOrEqual(sebelum);
    const setahun = new Date(satu.consentAt);
    setahun.setMonth(setahun.getMonth() + 12);
    expect(satu.expiresAt).toEqual(setahun);

    const { angka } = await bacaWajah([foto('a-depan')], ['depan']);
    const data = Buffer.from(satu.data);
    for (const x of angka.slice(0, 5)) {
      expect(data.includes(String(x).slice(0, 8))).toBe(false);
      expect(data.includes(Buffer.from(Float32Array.of(x).buffer))).toBe(false);
      expect(data.includes(Buffer.from(Float64Array.of(x).buffer))).toBe(false);
    }
    await daftar(u);
    expect(Buffer.from((await baris(u)).data).equals(data)).toBe(false);
  });

  test('gambar yang salah: 400 dengan petunjuk, tidak ada yang disimpan', async () => {
    const u = await buatUser();
    const { body } = await mulaiDaftar(u);
    const r = await kirim('post', '/face/enroll', { auth: u.auth, isi: { id: body.id, gambar: jawab(body.langkah, 'a', { 0: 'kosong' }) } });
    expect([r.status, r.body.error]).toEqual([400, expect.stringMatching('Wajah tidak terlihat')]);
    expect(await baris(u)).toBeNull();
  });

  test.each([
    ['menjadi pengurus', { role: 'pengurus' }], ['password diganti', { passwordHash: 'lain' }], ['verifikasi dicabut', { isVerified: false }],
  ])('%s saat wajah sedang dibaca: tidak ada data yang tertinggal', async (_, data) => {
    const u = await buatUser();
    const { body: { id, langkah } } = await mulaiDaftar(u);
    // Akun diubah tepat saat pembacaan dimulai: sudah lewat pemeriksaan token, belum disimpan.
    const asli = Worker.prototype.postMessage;
    const mulaiBaca = jest.spyOn(Worker.prototype, 'postMessage').mockImplementation(function kirimNanti(pesan) {
      prisma.user.update({ where: { id: u.id }, data }).then(() => asli.call(this, pesan));
    });
    const r = await kirim('post', '/face/enroll', { auth: u.auth, isi: { id, gambar: jawab(langkah) } });
    expect(mulaiBaca).toHaveBeenCalledTimes(1);
    expect(r.status).toBe(409);
    expect(await baris(u)).toBeNull();
  });
});

describe('masuk dengan wajah', () => {
  let a;
  beforeAll(async () => { a = await wargaBerwajah(); });

  test('wajah yang benar: jawabannya sama dengan masuk memakai password, dan tokennya berlaku', async () => {
    const r = await masuk(a.email);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ ...(await masukSandi(a)).body, token: expect.any(String) });
    expect((await kirim('get', '/me', { auth: `Bearer ${r.body.token}` })).body.id).toBe(a.id);
  });

  test('email dengan huruf besar: akun yang sama', async () => {
    expect((await masuk(a.email.toUpperCase())).body.user?.id).toBe(a.id);
  });

  test.each([
    ['tanpa wajah', { 0: 'kosong' }], ['dua wajah', { 0: 'berdua' }], ['arah salah', { 1: 'a-depan' }],
  ])('%s: 400 tanpa token', async (_, ganti) => {
    const r = await masuk(a.email, { ganti });
    expect(r.status).toBe(400);
    expect(r.body).toEqual({ error: expect.any(String) });
  });

  test('orang lain di satu percobaan: 400 tanpa token', async () => {
    const { id, langkah } = await mulaiMasuk();
    const r = await kirim('post', '/face/login', { isi: { email: a.email, id, gambar: jawab(langkah, 'a', { 1: `b-${langkah[1]}` }) } });
    expect([r.status, r.body]).toEqual([400, { error: 'Wajah di ketiga gambar tidak sama' }]);
  });

  test('email tidak dikenal, tanpa wajah terdaftar, petugas, belum diverifikasi, dan wajah salah dijawab sama', async () => {
    const petugas = await wargaBerwajah();
    await prisma.user.update({ where: { id: petugas.id }, data: { role: 'pengurus' } });
    const belum = await wargaBerwajah();
    await prisma.user.update({ where: { id: belum.id }, data: { isVerified: false } });
    const hasil = [
      await masuk('tidak-ada@example.com'), await masuk((await buatUser()).email), await masuk(petugas.email),
      await masuk(belum.email), await masuk(a.email, { orang: 'b' }),
    ];
    expect(hasil.map((r) => [r.status, r.body])).toEqual(hasil.map(() => [401, { error: hasil[0].body.error }]));
  });

  test('email yang bukan teks: 400', async () => {
    const { id, langkah } = await mulaiMasuk();
    expect((await kirim('post', '/face/login', { isi: { email: { contains: '@' }, id, gambar: jawab(langkah) } })).status).toBe(400);
  });
});

test('sesi dari masuk dengan wajah berakhir saat password diganti', async () => {
  const u = await wargaBerwajah();
  const auth = `Bearer ${(await masuk(u.email)).body.token}`;
  expect((await kirim('get', '/me', { auth })).status).toBe(200);
  await kirim('patch', '/password', { auth: u.auth, isi: { currentPassword: SANDI, newPassword: 'sandi-baru-123' } });
  expect((await kirim('get', '/me', { auth })).status).toBe(401);
});

describe('tantangan', () => {
  let a;
  beforeEach(async () => { a = await wargaBerwajah(); });
  const pakai = (id, langkah, ganti) => kirim('post', '/face/login', { isi: { email: a.email, id, gambar: jawab(langkah, 'a', ganti) } });

  test('langkahnya acak dari empat pilihan', async () => {
    const pilihan = new Set();
    for (let i = 0; i < 40; i += 1) pilihan.add((await mulaiMasuk()).langkah.join());
    expect([...pilihan].sort()).toEqual(['depan,kanan,depan', 'depan,kanan,kiri', 'depan,kiri,depan', 'depan,kiri,kanan']);
  });

  test('hanya berlaku sekali, juga bila yang pertama gagal', async () => {
    const satu = await mulaiMasuk();
    expect((await pakai(satu.id, satu.langkah)).status).toBe(200);
    expect((await pakai(satu.id, satu.langkah)).status).toBe(400);
    const dua = await mulaiMasuk();
    expect((await pakai(dua.id, dua.langkah, { 0: 'kosong' })).status).toBe(400);
    const ulang = await pakai(dua.id, dua.langkah);
    expect([ulang.status, ulang.body.token]).toEqual([400, undefined]);
  });

  test('dua permintaan bersamaan: hanya satu yang masuk', async () => {
    const { id, langkah } = await mulaiMasuk();
    const hasil = await Promise.all([pakai(id, langkah), pakai(id, langkah)]);
    expect(hasil.map((r) => r.status).sort()).toEqual([200, 400]);
  });

  test('berakhir setelah 90 detik', async () => {
    const [satu, dua] = [await mulaiMasuk(), await mulaiMasuk()];
    majukan(85);
    expect((await pakai(satu.id, satu.langkah)).status).toBe(200);
    majukan(91);
    expect((await pakai(dua.id, dua.langkah)).status).toBe(400);
  });

  test('langkah dari pengirim diabaikan', async () => {
    const { id } = await mulaiMasuk();
    const r = await kirim('post', '/face/login', {
      isi: { email: a.email, id, langkah: ['depan', 'depan', 'depan'], gambar: ['a-depan', 'a-depan', 'a-depan'].map(foto) },
    });
    expect([r.status, r.body.error]).toEqual([400, 'Arah kepala belum sesuai petunjuk']);
  });

  test('tantangan pendaftaran tidak bisa untuk masuk atau untuk orang lain, dan sebaliknya', async () => {
    const u = await buatUser();
    const daftarKe = (id, langkah) => kirim('post', '/face/enroll', { auth: u.auth, isi: { id, gambar: jawab(langkah) } });
    let t = (await mulaiDaftar(a)).body;
    expect((await pakai(t.id, t.langkah)).status).toBe(400);
    t = (await mulaiDaftar(a)).body;
    expect((await daftarKe(t.id, t.langkah)).status).toBe(400);
    t = await mulaiMasuk();
    expect((await daftarKe(t.id, t.langkah)).status).toBe(400);
    expect(await baris(u)).toBeNull();
  });
});

describe('batas percobaan', () => {
  // Percobaan yang dihitung: tantangan sah dan wajah terbaca, lalu pencocokan gagal.
  const gagal = async (email, dari) => {
    const { id, langkah } = await mulaiMasuk(dari);
    return kirim('post', '/face/login', { dari, isi: { email, id, gambar: jawab(langkah, 'b') } });
  };

  test('tantangan palsu dan wajah tidak terbaca tidak mengurangi jatah email', async () => {
    const a = await wargaBerwajah();
    for (let i = 0; i < 8; i += 1) {
      expect((await kirim('post', '/face/login', { isi: { email: a.email, id: 'tidak-ada', gambar: [] } })).status).toBe(400);
    }
    for (let i = 0; i < 8; i += 1) {
      const { id, langkah } = await mulaiMasuk();
      expect((await kirim('post', '/face/login', { isi: { email: a.email, id, gambar: langkah.map(() => foto('kosong')) } })).status).toBe(400);
    }
    for (let i = 0; i < 5; i += 1) expect((await gagal(a.email)).status).toBe(401);
    expect((await gagal(a.email)).status).toBe(429);
  });

  test('percobaan gagal ke-6 untuk satu email ditolak dari alamat mana pun; password tetap bisa', async () => {
    const a = await wargaBerwajah();
    for (let i = 0; i < 4; i += 1) expect((await gagal(a.email)).status).toBe(401);
    expect((await masuk(a.email)).status).toBe(200); // yang berhasil tidak dihitung
    expect((await gagal(a.email.toUpperCase())).status).toBe(401);
    const r = await gagal(a.email.toUpperCase());
    expect(r.status).toBe(429);
    expect((await masuk(a.email)).status).toBe(429);
    expect((await masukSandi(a)).status).toBe(200);

    const kosong = `tidak-ada-${Date.now()}@example.com`;
    for (let i = 0; i < 5; i += 1) expect((await gagal(kosong)).status).toBe(401);
    const r2 = await gagal(kosong);
    expect([r2.status, r2.body]).toEqual([429, r.body]);
  });

  test('20 percobaan gagal dalam 24 jam untuk satu email, walaupun dibagi per 15 menit; password tetap bisa', async () => {
    const a = await wargaBerwajah();
    const SEPEREMPAT = 15 * 60 + 1;
    for (let i = 0; i < 20; i += 1) {
      majukan(Math.floor(i / 5) * SEPEREMPAT);
      expect((await gagal(a.email)).status).toBe(401);
    }
    majukan(4 * SEPEREMPAT);
    const r = await gagal(a.email.toUpperCase());
    expect([r.status, r.body.error]).toEqual([429, expect.stringMatching('besok')]);
    expect((await masukSandi(a)).status).toBe(200);
    majukan(24 * 60 * 60 + 1);
    expect((await gagal(a.email)).status).toBe(401);
  });

  test('30 percobaan gagal dari satu alamat, juga menebak password di pendaftaran', async () => {
    const dari = alamatBaru();
    const u = await buatUser();
    for (let i = 0; i < 29; i += 1) expect((await gagal(`x${i}@example.com`, dari)).status).toBe(401);
    const tebak = async () => (await kirim('post', '/face/enroll/start', { auth: u.auth, dari, isi: setuju({ password: 'salah' }) })).status;
    expect(await tebak()).toBe(400);
    expect(await tebak()).toBe(429);
    expect((await gagal('y@example.com', dari)).status).toBe(429);
  });

  test('10 kali mulai mendaftar untuk satu akun, juga bila semuanya berhasil dan alamatnya berganti', async () => {
    const [u, lain] = [await buatUser(), await buatUser()];
    for (let i = 0; i < 10; i += 1) expect((await mulaiDaftar(u)).status).toBe(200);
    expect((await mulaiDaftar(u)).status).toBe(429);
    expect((await mulaiDaftar(lain)).status).toBe(200);
  });

  test('server sibuk tidak dihitung sebagai percobaan gagal', async () => {
    const a = await wargaBerwajah();
    const dari = alamatBaru();
    const tahan = jest.spyOn(Worker.prototype, 'postMessage').mockImplementation(() => {}); // antrean penuh dan tidak bergerak
    const antre = Promise.allSettled(Array.from({ length: 10 }, () => bacaWajah([foto('a-depan')], ['depan'])));
    try {
      for (let i = 0; i < 31; i += 1) expect((await masuk(a.email, { dari })).status).toBe(503);
    } finally {
      tahan.mockRestore();
      await tutup();
      await antre;
    }
    expect((await masuk(a.email, { dari })).status).toBe(200);
  });

  test('email yang bukan teks tidak merusak pembatas', async () => {
    const r = await gagal({ toString: 1, valueOf: 1 });
    expect([r.status, r.body]).toEqual([400, { error: 'Email wajib diisi' }]);
  });

  test('60 tantangan masuk dari satu alamat', async () => {
    const dari = alamatBaru();
    for (let i = 0; i < 60; i += 1) expect((await kirim('post', '/face/login/start', { dari })).status).toBe(200);
    expect((await kirim('post', '/face/login/start', { dari })).status).toBe(429);
  });
});

describe('menghapus', () => {
  test('dimatikan sendiri: barisnya hilang dan wajah tidak bisa dipakai lagi', async () => {
    const u = await wargaBerwajah();
    const r = await kirim('delete', '/face', { auth: u.auth });
    expect([r.status, r.body]).toEqual([200, { aktif: false }]);
    expect(await baris(u)).toBeNull();
    expect((await masuk(u.email)).status).toBe(401);
    expect((await kirim('delete', '/face', { auth: u.auth })).status).toBe(200);
  });

  test('akun dihapus, password diganti, atau menjadi petugas: barisnya hilang', async () => {
    const admin = await buatUser({ role: 'admin' });
    const isi = (u, role) => ({ name: u.name, email: u.email, role, rt_rw: u.rtRw });
    const u = await wargaBerwajah();
    const simpan = await baris(u);
    const pasang = (x) => prisma.faceCredential.create({ data: { ...simpan, userId: x.id } });

    expect((await kirim('put', `/users/${u.id}`, { auth: admin.auth, isi: isi(u, 'warga') })).status).toBe(200);
    expect(await baris(u)).not.toBeNull();
    expect((await kirim('put', `/users/${u.id}`, { auth: admin.auth, isi: isi(u, 'pengurus') })).status).toBe(200);
    expect(await baris(u)).toBeNull();

    const v = await buatUser();
    await pasang(v);
    const ganti = { currentPassword: SANDI, newPassword: 'sandi-baru-123' };
    expect((await kirim('patch', '/password', { auth: v.auth, isi: { ...ganti, currentPassword: 'salah-sekali' } })).status).toBe(400);
    expect(await baris(v)).not.toBeNull();
    expect((await kirim('patch', '/password', { auth: v.auth, isi: ganti })).status).toBe(200);
    expect(await baris(v)).toBeNull();

    const w = await buatUser();
    await pasang(w);
    expect((await kirim('delete', `/users/${w.id}`, { auth: admin.auth })).status).toBe(200);
    expect(await baris(w)).toBeNull();
  });

  test('verifikasi dicabut: barisnya hilang, dan diverifikasi lagi tidak menghidupkannya', async () => {
    const admin = await buatUser({ role: 'admin' });
    const u = await wargaBerwajah();
    const verifikasi = async (approved) => (await kirim('post', `/warga/${u.id}/verify`, { auth: admin.auth, isi: { approved } })).status;
    expect(await verifikasi(false)).toBe(200);
    expect(await baris(u)).toBeNull();
    expect(await verifikasi(true)).toBe(200);
    expect((await masuk(u.email)).status).toBe(401);
  });

  const habis = { expiresAt: new Date(Date.now() - 1000) };
  test('lewat 12 bulan: ditolak dan dihapus', async () => {
    const u = await wargaBerwajah();
    await prisma.faceCredential.update({ where: { userId: u.id }, data: habis });
    expect((await masuk(u.email)).status).toBe(401);
    expect(await baris(u)).toBeNull();
  });

  test('baris kedaluwarsa ditolak walau pembersihan belum berjalan', async () => {
    const u = await wargaBerwajah();
    await prisma.faceCredential.update({ where: { userId: u.id }, data: habis });
    const bersihkan = jest.spyOn(prisma.faceCredential, 'deleteMany').mockResolvedValue({ count: 0 });
    try {
      expect((await keadaan(u)).aktif).toBe(false);
      expect((await masuk(u.email)).status).toBe(401);
    } finally {
      bersihkan.mockRestore();
    }
  });

  test('yang lewat batas dihapus saat server mulai', async () => {
    const u = await buatUser();
    await prisma.faceCredential.create({ data: { userId: u.id, data: Buffer.from('x'), consentAt: new Date(), consentVersion: 'x', ...habis } });
    await new Promise((ok) => { server.listen(0, '127.0.0.1', ok); });
    for (let i = 0; i < 50 && await baris(u); i += 1) await new Promise((ok) => { setTimeout(ok, 50); });
    await new Promise((ok) => { io.close(ok); });
    expect(await baris(u)).toBeNull();
  });
});

describe('menghapus saat pendaftaran berjalan', () => {
  test('hapus saat password sedang diperiksa: tantangan tidak diterbitkan', async () => {
    const u = await buatUser();
    const asliFind = prisma.user.findUnique.bind(prisma.user);
    let tandaiDibaca;
    const sudahDibaca = new Promise((ok) => { tandaiDibaca = ok; });
    let lepas;
    const tahan = new Promise((ok) => { lepas = ok; });
    let tertahan = false;
    const tanya = jest.spyOn(prisma.user, 'findUnique').mockImplementation(async (...args) => {
      const [q, ...rest] = args;
      const hanyaHash = q?.select?.passwordHash === true && Object.keys(q.select).length === 1;
      if (hanyaHash && !tertahan) {
        tertahan = true;
        tandaiDibaca();
        await tahan;
      }
      return asliFind(...args);
    });
    let mulai;
    let hapus;
    let res;
    try {
      // Supertest baru mengirim permintaan saat .then dipanggil.
      mulai = kirim('post', '/face/enroll/start', { auth: u.auth, isi: setuju() }).then((r) => r);
      await tunggu(sudahDibaca, 'pemeriksaan password dimulai');
      hapus = await tunggu(kirim('delete', '/face', { auth: u.auth }).then((r) => r), 'jawaban hapus');
      lepas();
      res = await tunggu(mulai, 'jawaban mulai pendaftaran');
    } finally {
      lepas();
      tanya.mockRestore();
      if (mulai && !res) await tunggu(mulai, 'jawaban mulai pendaftaran sesudah gagal', 2000).catch(() => {});
      // Bersihkan tantangan yang mungkin sudah terbit pada implementasi yang masih bug.
      await kirim('delete', '/face', { auth: u.auth });
    }
    expect(hapus.status).toBe(200);
    expect(res.status).toBe(409);
    expect(res.body).not.toHaveProperty('id');
    expect(await baris(u)).toBeNull();
  });

  test('hapus membatalkan tantangan pendaftaran yang belum dikirim', async () => {
    const u = await buatUser();
    const { body: { id, langkah } } = await mulaiDaftar(u);
    expect((await kirim('delete', '/face', { auth: u.auth })).status).toBe(200);
    const r = await kirim('post', '/face/enroll', { auth: u.auth, isi: { id, gambar: jawab(langkah) } });
    expect(r.status).toBe(400);
    expect(await baris(u)).toBeNull();
  });

  test('hapus saat gambar sedang diproses: tidak menyimpan sesudah penghapusan selesai', async () => {
    const u = await buatUser();
    const { body: { id, langkah } } = await mulaiDaftar(u);
    const asli = Worker.prototype.postMessage;
    let hapus;
    const mulaiBaca = jest.spyOn(Worker.prototype, 'postMessage').mockImplementation(function kirimNanti(pesan) {
      const utas = this;
      hapus = (async () => {
        const r = await kirim('delete', '/face', { auth: u.auth });
        asli.call(utas, pesan);
        return r;
      })();
    });
    const r = await kirim('post', '/face/enroll', { auth: u.auth, isi: { id, gambar: jawab(langkah) } });
    const d = await hapus;
    expect(mulaiBaca).toHaveBeenCalledTimes(1);
    expect([d.status, r.status]).toEqual([200, 409]);
    expect(await baris(u)).toBeNull();
  });

  test('transaksi simpan yang baru mulai sesudah hapus selesai ditolak', async () => {
    const u = await buatUser();
    const { body: { id, langkah } } = await mulaiDaftar(u);
    const asliTx = prisma.$transaction.bind(prisma);
    let hapus;
    let sedangHapus = false;
    jest.spyOn(prisma, '$transaction').mockImplementation((arg, ...rest) => {
      if (!hapus && !sedangHapus && typeof arg === 'function') {
        sedangHapus = true;
        return (async () => {
          hapus = await kirim('delete', '/face', { auth: u.auth });
          return asliTx(arg, ...rest);
        })();
      }
      return asliTx(arg, ...rest);
    });
    const r = await kirim('post', '/face/enroll', { auth: u.auth, isi: { id, gambar: jawab(langkah) } });
    const d = await hapus;
    expect([d.status, r.status]).toEqual([200, 409]);
    expect(await baris(u)).toBeNull();
  });

  test('hapus bersamaan dengan transaksi simpan: baris tetap terhapus sesudah keduanya selesai', async () => {
    const u = await buatUser();
    const { body: { id, langkah } } = await mulaiDaftar(u);
    const asliTx = prisma.$transaction.bind(prisma);
    const deleteManyAsli = prisma.faceCredential.deleteMany.bind(prisma.faceCredential);
    let lepasUpsert;
    const tahanUpsert = new Promise((ok) => { lepasUpsert = ok; });
    let tandaiSiap;
    const upsertSiap = new Promise((ok) => { tandaiSiap = ok; });
    let tandaiHapus;
    const hapusDimulai = new Promise((ok) => { tandaiHapus = ok; });
    let transaksi = 0;
    jest.spyOn(prisma, '$transaction').mockImplementation((arg, ...rest) => {
      transaksi += 1;
      if (transaksi === 2) tandaiHapus();
      if (typeof arg !== 'function') return asliTx(arg, ...rest);
      return asliTx((tx) => {
        const dibungkus = new Proxy(tx, {
          get(target, prop) {
            if (prop === 'faceCredential') {
              return new Proxy(target.faceCredential, {
                get(t, p) {
                  if (p === 'upsert') {
                    return async (...args) => {
                      tandaiSiap();
                      await tahanUpsert;
                      return t.upsert(...args);
                    };
                  }
                  const nilai = t[p];
                  return typeof nilai === 'function' ? nilai.bind(t) : nilai;
                },
              });
            }
            const nilai = target[prop];
            return typeof nilai === 'function' ? nilai.bind(target) : nilai;
          },
        });
        return arg(dibungkus);
      }, ...rest);
    });
    jest.spyOn(prisma.faceCredential, 'deleteMany').mockImplementation((...args) => {
      tandaiHapus();
      return deleteManyAsli(...args);
    });
    let pendaftaran;
    let penghapusan;
    try {
      // Supertest baru mengirim permintaan saat .then dipanggil.
      pendaftaran = kirim('post', '/face/enroll', { auth: u.auth, isi: { id, gambar: jawab(langkah) } }).then((r) => r);
      await tunggu(upsertSiap, 'transaksi simpan mencapai upsert');
      penghapusan = kirim('delete', '/face', { auth: u.auth }).then((r) => r);
      await tunggu(hapusDimulai, 'permintaan hapus mulai berjalan');
    } finally {
      lepasUpsert();
    }
    const [r, d] = await Promise.all([
      tunggu(pendaftaran ?? Promise.resolve({ status: 0 }), 'jawaban pendaftaran'),
      tunggu(penghapusan ?? Promise.resolve({ status: 0 }), 'jawaban penghapusan'),
    ]);
    expect(d.status).toBe(200);
    expect(r.status).toBeLessThan(300);
    expect(await baris(u)).toBeNull();
  });
});

test('data yang disalin ke akun lain tidak bisa dibuka', async () => {
  const { data } = await baris(await wargaBerwajah());
  const lain = await wargaBerwajah();
  await prisma.faceCredential.update({ where: { userId: lain.id }, data: { data } });
  expect((await masuk(lain.email)).status).toBe(401);
});

test('tanpa FACE_SECRET: tidak tersedia, password tetap bisa, dan data lama tetap bisa dihapus', async () => {
  const u = await wargaBerwajah();
  const kunci = process.env.FACE_SECRET;
  delete process.env.FACE_SECRET;
  try {
    expect(await keadaan(u)).toMatchObject({ tersedia: false, aktif: true });
    for (const [url, auth] of [['/enroll/start', u.auth], ['/enroll', u.auth], ['/login/start'], ['/login']]) {
      expect([url, (await kirim('post', `/face${url}`, { auth })).status]).toEqual([url, 503]);
    }
    expect((await masukSandi(u)).status).toBe(200);
    expect((await kirim('delete', '/face', { auth: u.auth })).status).toBe(200);
    expect(await baris(u)).toBeNull();
  } finally {
    process.env.FACE_SECRET = kunci;
  }
});

test('tiga gambar 400 KB muat, lebih dari itu 413, dan isi yang rusak tidak dikutip di jawaban', async () => {
  const besar = `data:image/jpeg;base64,${Buffer.alloc(400 * 1024).toString('base64')}`;
  const { id } = await mulaiMasuk();
  const coba = (gambar) => kirim('post', '/face/login', { isi: { email: 'x@example.com', id, gambar } });
  expect((await coba([besar, besar, besar])).body).toEqual({ error: 'Gambar dari kamera tidak bisa dibaca' });
  const r = await coba([besar, besar, besar, 'x'.repeat(20 * 1024)]);
  expect([r.status, r.body]).toEqual([413, { error: expect.any(String) }]);
  const rusak = await request(app).post('/api/auth/face/login').type('json').send('{"email":"rahasia@example.com" "gambar"');
  expect([rusak.status, rusak.body]).toEqual([400, { error: expect.any(String) }]);
  expect(rusak.text).not.toMatch('rahasia');
});

test('tidak ada gambar, angka wajah, atau email di log dan jawaban', async () => {
  const catatan = [];
  for (const cara of ['log', 'error', 'warn']) {
    jest.spyOn(console, cara).mockImplementation((...isi) => { catatan.push(require('util').inspect(isi, { depth: 9 })); });
  }
  const u = await buatUser();
  const jawaban = [await daftar(u), await masuk(u.email), await masuk(u.email, { orang: 'b' }), await masuk(u.email, { ganti: { 0: 'kosong' } })];
  await prisma.faceCredential.update({ where: { userId: u.id }, data: { data: Buffer.from('rusak') } });
  jawaban.push(await masuk(u.email));
  const transaksi = jest.spyOn(prisma, '$transaction').mockRejectedValue(new Error(`database mati untuk ${u.email}`));
  const mati = await daftar(u);
  transaksi.mockRestore();
  jawaban.push(mati, await kirim('delete', '/face', { auth: u.auth }));
  expect(jawaban.map((r) => r.status)).toEqual([200, 200, 401, 400, 401, 500, 200]);

  const { angka } = await bacaWajah([foto('a-depan')], ['depan']);
  const rahasia = ['base64', foto('a-depan').slice(-60), ...angka.slice(0, 5).map((x) => String(x).slice(0, 8))];
  for (const teks of [catatan.join('\n'), jawaban.map((r) => r.text).join('\n')]) {
    for (const isi of rahasia) expect(teks.includes(isi)).toBe(false);
  }
  expect(catatan.join('\n').includes(u.email)).toBe(false);
  expect(mati.text.includes(u.email)).toBe(false);
});

describe('npm run wajah:ukur', () => {
  const { ukur } = require('../scripts/ukur-wajah');

  test('menghitung jarak orang yang sama dan orang lain', async () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'laporin-ukur-'));
    try {
      for (const orang of ['a', 'b']) {
        const asli = path.join(__dirname, 'fixtures/wajah', `${orang}-depan.jpg`);
        fs.mkdirSync(path.join(folder, orang));
        fs.copyFileSync(asli, path.join(folder, orang, 'satu.jpg'));
        await sharp(asli).modulate({ brightness: 0.9 }).toFile(path.join(folder, orang, 'dua.jpg'));
      }
      fs.writeFileSync(path.join(folder, 'a', 'catatan.txt'), 'bukan gambar');
      const hasil = (await ukur(folder)).join('\n');
      expect(hasil).toMatch(/^a: 2 terbaca, 1 dilewati$/m);
      expect(hasil).toMatch(/^b: 2 terbaca, 0 dilewati$/m);
      expect(hasil).toMatch(/^Orang yang sama: 2 pasang, terkecil 0\.\d{3}, tengah 0\.\d{3}, terbesar 0\.\d{3}, lolos di 0\.5: 2$/m);
      expect(hasil).toMatch(/^Orang berbeda: 4 pasang, .*, lolos di 0\.5: 0$/m);
      expect(hasil).not.toMatch(/satu|dua\.jpg|catatan/);
    } finally {
      fs.rmSync(folder, { recursive: true });
    }
  });

  test('menolak folder di dalam repo, kecuali wajah karangan', async () => {
    await expect(ukur(path.join(__dirname, '..'))).rejects.toThrow('di dalam repo');
    await expect(ukur(path.join(__dirname, 'fixtures/wajah'))).resolves.toEqual(expect.any(Array));
  });
});
