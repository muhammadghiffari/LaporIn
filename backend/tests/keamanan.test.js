/** Temuan audit keamanan: setiap test di sini gagal sebelum celahnya ditutup. */
const transport = [];
jest.mock('nodemailer', () => ({ createTransport: (opsi) => { transport.push(opsi); return { sendMail: async () => ({}) }; } }));
Object.assign(process.env, { EMAIL_HOST: 'localhost', EMAIL_PORT: '587', EMAIL_USER: 'pengirim@example.com', EMAIL_PASS: 'x' });
const fs = require('fs');
const path = require('path');
const axios = require('axios');
const request = require('supertest');
const { startFakeGroq } = require('./helpers/fakeGroq');
const { prisma, buatUser, buatLaporan } = require('./helpers/factory');
const { ambilDraft, simpanDraft } = require('../services/draftLaporan');
const { userFromToken } = require('../middleware/auth');
const { redactPII } = require('../utils/redactPII');

let groq, app, server, io;

beforeAll(async () => {
  groq = await startFakeGroq();
  process.env.GROQ_API_KEY = 'kunci-tiruan';
  process.env.GROQ_BASE_URL = groq.url;
  ({ app, server, io } = require('../server')); // sesudah alamat model tiruan dipasang
  app.set('trust proxy', 1); // supaya tiap permintaan bisa datang dari alamat lain
});
afterAll(async () => {
  for (const k of ['EMAIL_HOST', 'EMAIL_PORT', 'EMAIL_USER', 'EMAIL_PASS']) process.env[k] = '';
  await groq.stop();
  await prisma.$disconnect();
});

const kirim = (u, alamat, isi) => request(app).post(`/api${alamat}`).set('Authorization', u.auth).send(isi);
let nomorIp = 0;
const ipBaru = () => { nomorIp += 1; return `10.90.${Math.floor(nomorIp / 250)}.${nomorIp % 250}`; };
const lama = (kerja) => { const mulai = Date.now(); kerja(); return Date.now() - mulai; };

describe('teks panjang tidak membekukan server', () => {
  test.each([
    ['alamat dengan ribuan spasi', `jalan${' '.repeat(4000)}x`],
    ['mirip email yang tidak selesai', 'a.'.repeat(32000)],
  ])('redactPII: %s', (_, teks) => {
    expect(lama(() => redactPII(teks))).toBeLessThan(500);
  });

  test('redactPII tetap menyamarkan email, telepon, dan alamat bernomor', () => {
    expect(redactPII('budi.s+rt@example.com')).toBe('[email]');
    expect(redactPII('nama%x@example.com')).toBe('[email]');
    expect(redactPII('hubungi 021-5550-1234 ya')).toBe('hubungi [telp] ya');
    expect(redactPII('0812.3456.7890')).toBe('[telp]');
    expect(redactPII('(0812) 3456-7890')).toBe('[telp]');
    expect(redactPII('di Jl. Mawar Indah No. 5')).toBe('di [alamat]');
    expect(redactPII('Jl. Mawar, No. 5')).toBe('[alamat]');
    expect(redactPII('Jalan Melati, No 12A')).toBe('[alamat]');
    expect(redactPII('Jalan Sudirman No. 12/3')).toBe('[alamat]');
    expect(redactPII('-6.2088, 106.8456')).toBe('-6.2088, 106.8456');
    expect(redactPII('0.031234567, 109.33')).toBe('0.031234567, 109.33');
    expect(redactPII('-0.02633031 109.3425123')).toBe('-0.02633031 109.3425123');
    expect(redactPII('lat: 0.12345678')).toBe('lat: 0.12345678');
    expect(redactPII('jalan rusak di depan balai')).toBe('jalan rusak di depan balai');
  });

  test.each(['/nlp/intent', '/nlp/classify', '/nlp/redact'])('%s menolak teks yang terlalu panjang', async (alamat) => {
    const u = await buatUser();
    const isi = 'a'.repeat(5000);
    const r = await kirim(u, alamat, { text: isi, title: isi });
    expect(r.status).toBe(400);
  });

  test('chat: alamat dengan ribuan spasi dijawab cepat', async () => {
    const u = await buatUser();
    const mulai = Date.now();
    await kirim(u, '/chat', { messages: [{ role: 'user', content: `tolong buatkan laporan lampu mati di jl${' '.repeat(3900)}x` }] });
    expect(Date.now() - mulai).toBeLessThan(3000);
  }, 120000);
});

describe('masukan yang bukan teks', () => {
  test.each([1, { a: 1 }, ['x']])('/nlp/intent dengan text %p ditolak, server tidak mati', async (text) => {
    const u = await buatUser();
    const r = await kirim(u, '/nlp/intent', { text }).timeout(5000);
    expect(r.status).toBe(400);
  });

  test('chat: isi pesan berupa objek tidak membawa teks panjang ke model', async () => {
    const u = await buatUser();
    groq.state.diterima.length = 0;
    const r = await kirim(u, '/chat', {
      messages: [{ imageUrl: 'x', content: { toString: 1, valueOf: 1 } }, { role: 'user', content: `halo ${'x'.repeat(50000)}` }],
    });
    expect(r.status).toBe(200);
    for (const badan of groq.state.diterima) {
      for (const pesan of JSON.parse(badan).messages.filter((m) => m.role === 'user')) expect(pesan.content.length).toBeLessThan(20000);
    }
  });
});

describe('persetujuan dan kerahasiaan di chat', () => {
  const PESAN = 'tolong buatkan laporan lampu jalan mati di gang melati contoh';
  const DRAF_UJI = { title: 'Got mampet', description: 'Got di depan balai warga mampet', location: 'Balai warga', category: 'infrastruktur', urgency: 'low' };
  const chat = (u, content) => kirim(u, '/chat', { messages: [{ role: 'user', content: 'halo' }, { role: 'user', content }] });

  test.each(['jangan kirim laporan', 'jangan kirim laporan itu dulu', 'batal, jangan lanjutkan kirim'])('"%s" tidak mengirim draf', async (kata) => {
    const u = await buatUser();
    await simpanDraft(u.id, DRAF_UJI);
    await chat(u, kata);
    expect(await prisma.report.count({ where: { userId: u.id } })).toBe(0);
  });

  test('"jangan langsung kirim" hanya membuat draf', async () => {
    const u = await buatUser();
    const { body } = await chat(u, `jangan langsung kirim, ${PESAN}`);
    expect(body.reportCreated).toBeUndefined();
    expect(await prisma.report.count({ where: { userId: u.id } })).toBe(0);
  });

  test('cerita rahasia di pesan sebelumnya tidak memanggil model dan diarahkan ke formulir', async () => {
    const u = await buatUser();
    groq.state.diterima.length = 0;
    const { body } = await kirim(u, '/chat', { messages: [
      { role: 'user', content: 'ada kekerasan di rumah tetangga, lampu jalan di gang melati contoh juga mati' },
      { role: 'assistant', content: 'Baik, ada lagi?' },
      { role: 'user', content: PESAN },
    ] });
    expect(groq.state.diterima).toEqual([]);
    expect(body.reportData).toBeUndefined();
    expect(body.reply).toMatch(/formulir/i);
    expect(body.reply).toMatch(/Rahasia/);
    expect(await prisma.report.count({ where: { userId: u.id } })).toBe(0);
  });

  test('pesan rahasia menandai draf yang ada tanpa meneruskan cerita ke model', async () => {
    const u = await buatUser();
    await simpanDraft(u.id, DRAF_UJI);
    groq.state.diterima.length = 0;
    const { body } = await chat(u, 'tolong jangan sebarkan ini, ada masalah keluarga');
    expect(groq.state.diterima).toEqual([]);
    expect((await ambilDraft(u.id)).reportData.isSensitive).toBe(true);
    expect(body).toMatchObject({
      keFormulir: true, drafFormulir: { title: DRAF_UJI.title, description: DRAF_UJI.description, isSensitive: true },
    });
    expect(body.reportData).toBeUndefined();
    expect(await prisma.report.count({ where: { userId: u.id } })).toBe(0);
  });

  test('draf rahasia: cerita tidak menjadi permintaan model walaupun riwayat memuat balasan asisten', async () => {
    const u = await buatUser();
    const isi = 'Tetangga saya mengalami masalah di rumahnya';
    await simpanDraft(u.id, { ...DRAF_UJI, description: isi, isSensitive: true });
    groq.state.diterima.length = 0;
    const { body } = await kirim(u, '/chat', { messages: [
      { role: 'user', content: 'halo' },
      { role: 'assistant', content: `Ini draf: ${isi}` },
      { role: 'user', content: 'apa lagi?' },
    ] });
    expect(groq.state.diterima).toEqual([]);
    expect(body.reply).toMatch(/formulir/i);
    expect((await ambilDraft(u.id)).reportData.isSensitive).toBe(true);
  });

  test.each(['kirim', 'ya kirim', 'kirim aja', 'lanjut', 'oke kirim sekarang', 'iya', 'ya', 'gas', 'kirim laporannya'])(
    'persetujuan "%s" mengirim draf sekali tanpa memanggil model', async (kata) => {
      const u = await buatUser();
      await simpanDraft(u.id, DRAF_UJI);
      groq.state.diterima.length = 0;
      const { body } = await chat(u, kata);
      expect(body.reportCreated).toBe(true);
      expect(await prisma.report.count({ where: { userId: u.id } })).toBe(1);
      expect(await ambilDraft(u.id)).toBeFalsy();
    },
  );

  test.each(['jangan kirim', 'jangan kirim laporan', 'belum', 'tidak', 'nggak jadi', 'tunggu dulu', 'jangan dulu'])(
    'penolakan "%s" menyimpan nol laporan dan mempertahankan draf', async (kata) => {
      const u = await buatUser();
      await simpanDraft(u.id, DRAF_UJI);
      const { body } = await chat(u, kata);
      expect(body.reportCreated).toBeUndefined();
      expect(await prisma.report.count({ where: { userId: u.id } })).toBe(0);
      expect((await ambilDraft(u.id)).reportData).toMatchObject(DRAF_UJI);
    },
  );

  test('"jangan lupa kirim ya" dianggap ambigu: tidak mengirim dan meminta konfirmasi', async () => {
    const u = await buatUser();
    await simpanDraft(u.id, DRAF_UJI);
    const { body } = await chat(u, 'jangan lupa kirim ya');
    expect(await prisma.report.count({ where: { userId: u.id } })).toBe(0);
    expect(body.reportCreated).toBeUndefined();
    expect(body.reply).toMatch(/belum yakin|konfirmasi|"kirim"/i);
    expect(await ambilDraft(u.id)).toBeTruthy();
  });

  test('"batal" eksplisit membuang draf tanpa mengirim', async () => {
    const u = await buatUser();
    await simpanDraft(u.id, DRAF_UJI);
    const { body } = await chat(u, 'batal');
    expect(body.reply).toMatch(/dibatalkan/i);
    expect(await prisma.report.count({ where: { userId: u.id } })).toBe(0);
    expect(await ambilDraft(u.id)).toBeFalsy();
  });

  test('nama pengguna tidak ikut ke model penebak maksud', async () => {
    const u = await buatUser({ name: 'Zulaikha Permatasari' });
    groq.state.diterima.length = 0;
    await chat(u, 'halo, saya Zulaikha Permatasari, apa kabar?');
    const intent = groq.state.diterima.filter((b) => b.includes('INTENTS yang tersedia'));
    expect(intent.length).toBeGreaterThan(0);
    for (const b of intent) expect(b).not.toContain('Zulaikha Permatasari');
  });

  test('hasil tebakan maksud tidak dipakai ulang untuk konteks yang berbeda', async () => {
    const [a, b] = [await buatUser(), await buatUser()];
    const awal = 'x'.repeat(60);
    groq.state.diterima.length = 0;
    await kirim(a, '/nlp/intent', { text: 'cek konteks berbeda', context: `${awal} satu` });
    await kirim(b, '/nlp/intent', { text: 'cek konteks berbeda', context: `${awal} dua` });
    expect(groq.state.diterima).toHaveLength(2);
  });
});

describe('batas masukan', () => {
  const besar = { email: 'a@example.com', password: 'x'.repeat(500000) };

  test('badan permintaan besar tanpa masuk ditolak sebelum diproses', async () => {
    expect((await request(app).post('/api/auth/login').send(besar)).status).toBe(413);
    expect((await request(app).post('/api/reports').send(besar)).status).toBe(401);
    expect((await request(app).post('/api/chat').send(besar)).status).toBe(401);
    expect((await request(app).post('/api/reports').set('Authorization', 'Bearer palsu').send(besar)).status).toBe(401);
  });

  test('deskripsi laporan dibatasi', async () => {
    const u = await buatUser();
    const r = await kirim(u, '/reports', { title: 'Got', description: 'a'.repeat(6000), location: 'Balai warga' });
    expect(r.status).toBe(400);
  });

  test.each(['x'.repeat(5000), { a: 1 }])('alasan pembatalan %# yang tidak wajar ditolak', async (reason) => {
    const u = await buatUser();
    const laporan = await buatLaporan(u);
    expect((await kirim(u, `/reports/${laporan.id}/cancel`, { reason })).status).toBe(400);
    expect((await prisma.report.findUnique({ where: { id: laporan.id } })).status).toBe('pending');
  });

  test('batas wilayah harus berupa titik yang wajar', async () => {
    const u = await buatUser({ role: 'ketua_rt', rtRw: 'RT001/RW611' });
    const set = (polygon) => kirim(u, '/reports/admin/rt-rw/set-location', { latitude: -6.2, longitude: 106.8, radius: 500, polygon });
    const titik = { lat: -6.2, lng: 106.8 };
    expect((await set([1, 2, 3])).status).toBe(400);
    expect((await set(Array(600).fill(titik))).status).toBe(400);
    expect((await set([titik, { lat: 'a', lng: 1 }, titik])).status).toBe(400);
    expect((await set([titik, { lat: -6.21, lng: 106.8 }, { lat: -6.2, lng: 106.81 }])).status).toBe(200);
    expect((await set(null)).status).toBe(200);
  });

  test('koordinat yang bukan angka tidak dikirim ke layanan peta', async () => {
    const { reverseGeocode, reverseGeocodeOSM } = require('../services/geocodingService');
    const get = jest.spyOn(axios, 'get').mockResolvedValue({ data: {} });
    process.env.GOOGLE_MAPS_API_KEY = 'kunci-tiruan';
    try {
      expect(await reverseGeocode('1&result_type=x', '2')).toBeNull();
      expect(await reverseGeocodeOSM('1&zoom=3', '2')).toBeNull();
      expect(get).not.toHaveBeenCalled();
    } finally {
      process.env.GOOGLE_MAPS_API_KEY = '';
      get.mockRestore();
    }
  });
});

describe('hak akses dan kebocoran data', () => {
  test('saringan peran tidak bisa memperluas daftar akun ketua RT', async () => {
    const rtRw = 'RT001/RW612';
    const ketua = await buatUser({ role: 'ketua_rt', rtRw });
    await buatUser({ role: 'admin', rtRw });
    await buatUser({ rtRw });
    const daftar = (q) => request(app).get(`/api/auth/users?${q}`).set('Authorization', ketua.auth);
    expect((await daftar('role=admin')).body.data).toEqual([]);
    expect((await daftar('role[not]=warga')).status).toBe(400);
    expect((await daftar('role=warga')).body.data.map((x) => x.role)).toEqual(['warga']);
  });

  test('penolakan verifikasi tidak menyebut RT/RW warga di luar wilayah', async () => {
    const ketua = await buatUser({ role: 'ketua_rt', rtRw: 'RT001/RW613' });
    const warga = await buatUser({ rtRw: 'RT002/RW613', isVerified: false });
    const r = await kirim(ketua, `/auth/warga/${warga.id}/verify`, { approved: false });
    expect(r.status).toBe(403);
    expect(JSON.stringify(r.body)).not.toContain('RT002/RW613');
  });

  test('rwFilter di peta hanya berlaku untuk admin', async () => {
    const titik = { rtRwLatitude: -6.2, rtRwLongitude: 106.8, rtRwRadius: 500 };
    await buatUser({ role: 'ketua_rt', rtRw: 'RT001/RW614', ...titik });
    await buatUser({ role: 'admin_rw', rtRw: 'RT000/RW615', ...titik });
    const warga = await buatUser({ rtRw: 'RT001/RW614' });
    const { body } = await request(app).get('/api/reports/map?rwFilter=RW615').set('Authorization', warga.auth);
    expect(JSON.stringify(body)).not.toContain('RW615');
  });

  test.each([
    ['daftar laporan', (u) => request(app).get('/api/reports?status[ngawur]=1').set('Authorization', u.auth)],
    ['ubah profil', (u) => request(app).patch('/api/auth/profile').set('Authorization', u.auth).send({ name: 'Uji', jenis_kelamin: { ngawur: 1 } })],
  ])('%s: pesan galat database tidak dikirim ke pengguna', async (_, panggil) => {
    const r = await panggil(await buatUser());
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(r.body.error).not.toMatch(/prisma|invocation|\/routes\//i);
  });

  test('soket dengan token kedaluwarsa tidak lagi menerima perubahan', async () => {
    const { emitReport } = require('../services/reportAccess');
    const u = await buatUser();
    const viewer = await userFromToken(u.auth.split(' ')[1]);
    const laporan = await buatLaporan(u);
    const soket = (exp) => ({ data: { viewer: { ...viewer, exp } }, emit: jest.fn(), disconnect: jest.fn() });
    const [hidup, mati] = [soket(viewer.exp), soket(Math.floor(Date.now() / 1000) - 1)];
    await emitReport({ fetchSockets: async () => [hidup, mati] }, 'report:updated', { ...laporan, user: u }, {});
    expect(hidup.emit).toHaveBeenCalled();
    expect(mati.emit).not.toHaveBeenCalled();
    expect(mati.disconnect).toHaveBeenCalled();
  });
});

describe('pendaftaran, kode email, dan konfigurasi', () => {
  test('pendaftaran yang berhasil juga dibatasi', async () => {
    const daftar = async (i) => {
      const email = `banyak${Date.now()}-${i}@example.com`;
      await prisma.emailVerificationCode.create({
        data: { email, code: '123456', type: 'registration', expiresAt: new Date(Date.now() + 600000) },
      });
      return (await request(app).post('/api/auth/register')
        .send({ email, password: 'uji-coba-123', name: 'Banyak', code: '123456' })).status;
    };
    const status = [];
    for (let i = 0; i < 31; i += 1) status.push(await daftar(i));
    expect(status[0]).toBe(200);
    expect(status[30]).toBe(429);
  }, 60000);

  test('bila email aktif, daftar tanpa kode ditolak dan kode hanya bisa dipakai sekali', async () => {
    const email = `wajib-kode-${Date.now()}@example.com`;
    await prisma.emailVerificationCode.create({
      data: { email, code: '654321', type: 'registration', expiresAt: new Date(Date.now() + 600000) },
    });
    const daftar = (isi) => request(app).post('/api/auth/register').set('X-Forwarded-For', ipBaru())
      .send({ email, password: 'uji-coba-123', name: 'Wajib Kode', ...isi });
    expect((await daftar({})).status).toBe(400);
    expect(await prisma.user.findUnique({ where: { email } })).toBeNull();
    expect((await daftar({ code: '654321' })).status).toBe(200);
    expect(await prisma.user.findUnique({ where: { email } })).not.toBeNull();
    expect((await daftar({ code: '654321' })).status).toBe(400);
    expect(await prisma.user.count({ where: { email } })).toBe(1);
  });

  test.each([
    [{ email: 'baru@example.com', type: 'change_email' }],
    [{ email: 'a<korban@example.com>', type: 'registration' }],
    [{ email: 'a,korban@example.com', type: 'registration' }],
  ])('kode email tidak dikirim untuk %p', async (isi) => {
    expect((await request(app).post('/api/auth/send-verification-code').send(isi)).status).toBe(400);
  });

  test('APK lama yang meminta ganti email diberi tahu caranya', async () => {
    const r = await request(app).post('/api/auth/send-verification-code').send({ email: 'ganti@example.com', type: 'change_email' });
    expect(r.body.error).toBe('Email hanya bisa diubah oleh admin.');
  });

  test('variasi huruf besar tidak melewati jeda pengiriman kode', async () => {
    const minta = (email) => request(app).post('/api/auth/send-verification-code').send({ email });
    expect((await minta('jeda@example.com')).status).toBe(200);
    expect((await minta('JEDA@example.com')).status).toBe(400);
  });

  test.each([
    [{ email: { contains: '' }, code: '123456' }],
    [{ email: 'a@example.com', code: 123456 }],
    [{ email: 'a@example.com', code: '123456', type: { not: 'x' } }],
  ])('verify-code menolak %p', async (isi) => {
    const r = await request(app).post('/api/auth/verify-code').send(isi);
    expect(r.status).toBe(400);
    expect(r.body.error).toBe('Email atau kode verifikasi tidak valid');
  });

  test('SMTP wajib memakai TLS', () => {
    require('../services/emailService');
    expect(transport.at(-1)).toMatchObject({ requireTLS: true });
  });

  test('konfigurasi: proxy di Render dan task affinity Android', () => {
    const baca = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
    expect(baca('render.yaml')).toMatch(/key: TRUST_PROXY\s+value: 1/);
    expect(baca('../laporin_app/android/app/src/main/AndroidManifest.xml')).toContain('android:taskAffinity=""');
  });
});

describe('batas login password per email', () => {
  const masuk = (email, password) => request(app).post('/api/auth/login').set('X-Forwarded-For', ipBaru()).send({ email, password });
  const jeda = (ms) => new Promise((ok) => { setTimeout(ok, ms); });

  test('10 gagal dalam 15 menit untuk satu email; yang berhasil tidak dihitung dan akun lain tidak terganggu', async () => {
    const [u, lain] = [await buatUser(), await buatUser()];
    for (let i = 0; i < 9; i += 1) expect((await masuk(u.email, 'salah-sekali')).status).toBe(401);
    expect((await masuk(u.email, 'uji-coba-123')).status).toBe(200);
    await jeda(100); // penurunan hitungan yang berhasil berjalan sesudah jawaban
    expect((await masuk(u.email, 'salah-lagi')).status).toBe(401);
    const r = await masuk(u.email, 'salah-sekali');
    expect(r.status).toBe(429);
    expect(r.body.error).toMatch(/15 menit/);
    expect((await masuk(lain.email, 'salah-sekali')).status).toBe(401);
  });

  test('50 gagal dalam sehari untuk satu email, walaupun dibagi per 15 menit; akun lain tidak terganggu', async () => {
    const [u, lain] = [await buatUser(), await buatUser()];
    const jam = jest.spyOn(Date, 'now');
    const mulai = Date.now();
    try {
      for (let i = 0; i < 50; i += 1) {
        jam.mockReturnValue(mulai + Math.floor(i / 10) * 16 * 60 * 1000);
        expect((await masuk(u.email, 'salah-sekali')).status).toBe(401);
      }
      jam.mockReturnValue(mulai + 5 * 16 * 60 * 1000);
      const r = await masuk(u.email, 'salah-sekali');
      expect([r.status, r.body.error]).toEqual([429, expect.stringMatching(/besok/)]);
      expect((await masuk(lain.email, 'salah-sekali')).status).toBe(401);
    } finally {
      jam.mockRestore();
    }
  }, 60000);
});

describe('batas per akun disimpan di database', () => {
  const awalan = async () => (await prisma.rateLimit.findMany()).map((b) => b.key.split(':')[0]);

  test('laporan, AI, dan cari alamat memakai simpanan database dengan nama sendiri-sendiri', async () => {
    const u = await buatUser();
    await prisma.rateLimit.deleteMany();
    await kirim(u, '/reports', {});
    expect(await awalan()).toEqual(expect.arrayContaining(['laporan-15m', 'laporan-hari']));

    await prisma.rateLimit.deleteMany();
    await kirim(u, '/nlp/intent', { text: 'halo' });
    expect(await awalan()).toEqual(expect.arrayContaining(['ai-15m', 'ai-hari']));

    await prisma.rateLimit.deleteMany();
    expect((await kirim(u, '/reports/reverse-geocode', {})).status).toBe(400);
    expect(await awalan()).toEqual(expect.arrayContaining(['alamat']));
  });
});

describe('mode ketat menolak koordinat kosong atau tidak sah', () => {
  afterEach(() => { delete process.env.LOCATION_STRICT_MODE; delete process.env.PHOTO_STRICT_MODE; });
  test.each([
    ['tanpa koordinat', {}],
    ['latitude bukan angka', { latitude: 'abc', longitude: 106.8 }],
    ['latitude tak hingga', { latitude: '1e999', longitude: 106.8 }],
    ['latitude di luar jangkauan', { latitude: 95, longitude: 106.8 }],
    ['longitude di luar jangkauan', { latitude: -6.2, longitude: 181 }],
  ])('LOCATION_STRICT_MODE: %s ditolak dan tidak tersimpan', async (_, koord) => {
    process.env.LOCATION_STRICT_MODE = 'true';
    const u = await buatUser();
    const r = await kirim(u, '/reports', { title: 'Lampu mati', description: 'Lampu mati di gang', location: 'Gang', ...koord });
    expect(r.status).toBe(400);
    expect(await prisma.report.count({ where: { userId: u.id } })).toBe(0);
  });

  test('PHOTO_STRICT_MODE: koordinat kosong juga ditolak; koordinat 0 dianggap angka sah', async () => {
    process.env.PHOTO_STRICT_MODE = 'true';
    const u = await buatUser();
    const tolak = await kirim(u, '/reports', { title: 'Lampu mati', description: 'Lampu mati di gang', location: 'Gang' });
    expect(tolak.status).toBe(400);
    const nol = await kirim(u, '/reports', { title: 'Lampu mati nol', description: 'Lampu mati di titik nol', location: 'Titik nol', latitude: 0, longitude: 0 });
    expect(nol.status).toBe(200);
  });
});

describe('jumlah soket per akun', () => {
  test('paling banyak 5 sambungan; sambungan ke-6 ditolak, akun lain tetap bisa', async () => {
    await new Promise((ok) => { server.listen(0, '127.0.0.1', ok); });
    const alamat = `http://127.0.0.1:${server.address().port}/socket.io/?EIO=4&transport=polling`;
    const sambung = async (auth) => {
      const { sid } = JSON.parse((await (await fetch(alamat)).text()).slice(1));
      const url = `${alamat}&sid=${sid}`;
      await fetch(url, { method: 'POST', body: `40${JSON.stringify({ token: auth.split(' ')[1] })}` });
      return (await (await fetch(url)).text()).slice(0, 2);
    };
    try {
      const [u, lain] = [await buatUser(), await buatUser()];
      const hasil = [];
      for (let i = 0; i < 6; i += 1) hasil.push(await sambung(u.auth));
      expect(hasil).toEqual(['40', '40', '40', '40', '40', '44']);
      expect(await sambung(lain.auth)).toBe('40');
    } finally {
      await new Promise((ok) => { io.close(ok); });
    }
  });
});

describe('periksa catatan tahan-ubah dibatasi', () => {
  test('30 kali per 15 menit per akun; akun lain tidak terganggu', async () => {
    const [u, lain] = [await buatUser(), await buatUser()];
    const laporan = await buatLaporan(u);
    const cek = (akun) => request(app).get(`/api/reports/${laporan.id}/verify`).set('Authorization', akun.auth);
    for (let i = 0; i < 30; i += 1) expect((await cek(u)).status).toBe(200);
    expect((await cek(u)).status).toBe(429);
    expect((await cek(lain)).status).toBe(200);
  });
});

describe('email tidak bisa ditebak dari jawaban', () => {
  test('login email yang tidak ada tetap membandingkan hash palsu', async () => {
    const bcrypt = require('bcryptjs');
    const banding = jest.spyOn(bcrypt, 'compare');
    try {
      const r = await request(app).post('/api/auth/login').set('X-Forwarded-For', ipBaru())
        .send({ email: `tidak-ada-${Date.now()}@example.com`, password: 'salah-sekali' });
      expect(r.status).toBe(401);
      expect(banding).toHaveBeenCalled();
    } finally {
      banding.mockRestore();
    }
  });

  test('jawaban pendaftaran sama untuk email baru dan yang sudah terdaftar', async () => {
    const lama = await buatUser();
    const daftar = async (email) => {
      await prisma.emailVerificationCode.create({
        data: { email, code: '111222', type: 'registration', expiresAt: new Date(Date.now() + 600000) },
      });
      return request(app).post('/api/auth/register').set('X-Forwarded-For', ipBaru())
        .send({ email, password: 'uji-coba-123', name: 'Pendaftar', rt_rw: 'RT001/RW001', code: '111222' });
    };
    const baru = await daftar(`baru-${Date.now()}@example.com`);
    const ulang = await daftar(lama.email);
    expect([baru.status, ulang.status]).toEqual([200, 200]);
    expect(baru.body).toEqual(ulang.body);
    expect(await prisma.user.findUnique({ where: { id: lama.id } })).toMatchObject({ email: lama.email });
  });

  test('jawaban kirim kode sama untuk email baru dan yang sudah terdaftar', async () => {
    const lama = await buatUser();
    const minta = (email) => request(app).post('/api/auth/send-verification-code').set('X-Forwarded-For', ipBaru()).send({ email });
    const baru = await minta(`kode-baru-${Date.now()}@example.com`);
    const ulang = await minta(lama.email);
    expect([baru.status, ulang.status]).toEqual([200, 200]);
    expect({ ...baru.body, codeId: undefined }).toEqual({ ...ulang.body, codeId: undefined });
  });
});

describe('akun pengurus', () => {
  const buatPengurus = (pembuat, rtRw) => kirim(pembuat, '/auth/users', {
    email: `petugas${Date.now()}-${Math.random()}@example.com`, password: 'uji-coba-123', name: 'Petugas', role: 'pengurus', rt_rw: rtRw,
  });

  test.each(['ketua_rt', 'sekretaris_rt', 'sekretaris'])('%s tidak bisa membuat akun yang boleh mengubah status', async (role) => {
    const rtRw = 'RT001/RW616';
    expect((await buatPengurus(await buatUser({ role, rtRw }), rtRw)).status).toBe(403);
  });

  test('admin RW tetap bisa membuat akun pengurus di RW-nya', async () => {
    const rw = await buatUser({ role: 'admin_rw', rtRw: 'RT000/RW616' });
    expect((await buatPengurus(rw, 'RT001/RW616')).status).toBe(200);
  });
});

describe('keluar mematikan token di server', () => {
  const saya = (auth) => request(app).get('/api/auth/me').set('Authorization', auth);
  const masuk = async (email) => `Bearer ${(await request(app).post('/api/auth/login').send({ email, password: 'uji-coba-123' })).body.token}`;

  test('sesudah keluar, token lama di semua perangkat ditolak dan masuk lagi tetap bisa', async () => {
    const u = await buatUser();
    const [ponsel, laptop] = [await masuk(u.email), await masuk(u.email)];
    expect((await request(app).post('/api/auth/logout').set('Authorization', ponsel)).status).toBe(200);
    expect((await saya(ponsel)).status).toBe(401);
    expect((await saya(laptop)).status).toBe(401);
    expect((await saya(await masuk(u.email))).status).toBe(200);
  });

  test('ganti password sesudah pernah keluar tetap memberi token yang berlaku', async () => {
    const u = await buatUser();
    await request(app).post('/api/auth/logout').set('Authorization', u.auth);
    const r = await request(app).patch('/api/auth/password').set('Authorization', await masuk(u.email))
      .send({ currentPassword: 'uji-coba-123', newPassword: 'uji-coba-456' });
    expect((await saya(`Bearer ${r.body.token}`)).status).toBe(200);
  });

  test('soket dengan token yang sudah keluar tidak menerima perubahan', async () => {
    const { emitReport } = require('../services/reportAccess');
    const u = await buatUser();
    const soket = { data: { viewer: await userFromToken(u.auth.split(' ')[1]) }, emit: jest.fn(), disconnect: jest.fn() };
    const laporan = await buatLaporan(u);
    await request(app).post('/api/auth/logout').set('Authorization', u.auth);
    await emitReport({ fetchSockets: async () => [soket] }, 'report:updated', { ...laporan, user: u }, {});
    expect(soket.emit).not.toHaveBeenCalled();
  });

  test('token yang dibuat sebelum fitur ini ada tetap berlaku', async () => {
    const crypto = require('crypto');
    const jwt = require('jsonwebtoken');
    const u = await buatUser();
    const sandi = crypto.createHmac('sha256', process.env.JWT_SECRET).update(`sandi:${u.id}:${u.passwordHash}`).digest('base64url');
    const lamaToken = jwt.sign({ userId: u.id, sandi }, process.env.JWT_SECRET, { expiresIn: '7d' });
    expect((await saya(`Bearer ${lamaToken}`)).status).toBe(200);
  });
});

describe('jatah kode email tidak bisa dihabiskan orang lain', () => {
  const jeda = (ms) => new Promise((ok) => { setTimeout(ok, ms); });

  test('pemohon A habis jatah pasangan IP+email; pemohon B dari IP lain tetap mendapat kode yang sama dan kode pemilik tetap sah', async () => {
    const jam = jest.spyOn(Date, 'now');
    const mulai = Date.now();
    const email = `kuota-pasangan-${Date.now()}@example.com`;
    const minta = (ip) => request(app).post('/api/auth/send-verification-code').set('X-Forwarded-For', ip).send({ email });
    try {
      for (let i = 0; i < 5; i += 1) {
        jam.mockReturnValue(mulai + i * 61000);
        expect((await minta('10.88.1.1')).status).toBe(200);
      }
      jam.mockReturnValue(mulai + 5 * 61000);
      const habis = await minta('10.88.1.1');
      expect([habis.status, habis.body.error]).toEqual([429, expect.stringMatching(/email ini/)]);
      await jeda(100);
      const lain = await minta('10.88.1.2');
      expect(lain.status).toBe(200);
      const baris = await prisma.emailVerificationCode.findMany({ where: { email, type: 'registration' } });
      expect(baris).toHaveLength(1);
      const cek = await request(app).post('/api/auth/verify-code').set('X-Forwarded-For', ipBaru())
        .send({ email, code: baris[0].code });
      expect(cek.status).toBe(200);
    } finally {
      jam.mockRestore();
    }
  });

  test('satu email dibatasi 20 kiriman berhasil sehari walau dari banyak IP', async () => {
    const jam = jest.spyOn(Date, 'now');
    const mulai = Date.now();
    const email = `kuota-email-${Date.now()}@example.com`;
    const minta = (ip) => request(app).post('/api/auth/send-verification-code').set('X-Forwarded-For', ip).send({ email });
    try {
      for (let i = 0; i < 20; i += 1) {
        jam.mockReturnValue(mulai + i * 61000);
        expect((await minta(ipBaru())).status).toBe(200);
      }
      jam.mockReturnValue(mulai + 20 * 61000);
      const habis = await minta(ipBaru());
      expect([habis.status, habis.body.error]).toEqual([429, expect.stringMatching(/besok/)]);
    } finally {
      jam.mockRestore();
    }
  }, 60000);

  test('permintaan yang ditolak tidak menghabiskan jatah pasangan', async () => {
    const email = `kuota-gagal-${Date.now()}@example.com`;
    const ip = ipBaru();
    const minta = (isi = {}) => request(app).post('/api/auth/send-verification-code').set('X-Forwarded-For', ip).send({ email, ...isi });
    for (let i = 0; i < 4; i += 1) expect((await minta({ type: 'change_email' })).status).toBe(400);
    const jam = jest.spyOn(Date, 'now');
    const mulai = Date.now();
    try {
      for (let i = 0; i < 5; i += 1) {
        jam.mockReturnValue(mulai + i * 61000);
        expect((await minta()).status).toBe(200);
      }
    } finally {
      jam.mockRestore();
    }
  });
});
