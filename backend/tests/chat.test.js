const request = require('supertest');
const sharp = require('sharp');
const { startFakeGroq, DRAF } = require('./helpers/fakeGroq');
const { prisma, buatUser, buatLaporan } = require('./helpers/factory');
const { ambilDraft, simpanDraft } = require('../services/draftLaporan');
const { userFromToken } = require('../middleware/auth');
const alamat = require('../services/geocodingService');

let groq, app;
const PESAN = 'tolong buatkan laporan lampu jalan mati di gang melati contoh';

beforeAll(async () => {
  groq = await startFakeGroq();
  process.env.GROQ_API_KEY = 'kunci-tiruan';
  process.env.GROQ_BASE_URL = groq.url;
  ({ app } = require('../server')); // sesudah alamat model tiruan dipasang
});
afterAll(async () => { await groq.stop(); await prisma.$disconnect(); });
beforeEach(() => { groq.state.mati = false; });

const chat = (u, content, lain = {}) => request(app).post('/api/chat').set('Authorization', u.auth)
  .send({ messages: [{ role: 'user', content, ...lain }] });

test('warga bercerita, model menyusun draf, dan belum ada laporan sebelum dikirim', async () => {
  const u = await buatUser();
  const { body } = await chat(u, PESAN);
  expect(body.reportData).toMatchObject({ title: DRAF.title, location: expect.stringContaining('Melati') });
  expect(body.awaitingConfirmation).toBe(true);
  expect(await prisma.report.count({ where: { userId: u.id } })).toBe(0);
});

test('yang diminta ke Groq: model yang masih tersedia, dengan ruang untuk penalarannya', async () => {
  groq.state.diterima.length = 0;
  await chat(await buatUser(), PESAN);
  const diminta = groq.state.diterima.map((b) => JSON.parse(b));
  expect(diminta.length).toBeGreaterThan(0);
  for (const d of diminta) {
    // Daftar model yang dipensiunkan: https://console.groq.com/docs/deprecations
    expect(d).toMatchObject({ model: 'openai/gpt-oss-20b', reasoning_effort: 'low', include_reasoning: false });
    expect(d.max_tokens).toBeGreaterThanOrEqual(800);
  }
});

test('petugas tidak bisa membuat laporan lewat chat', async () => {
  const u = await buatUser({ role: 'pengurus' });
  const { body } = await chat(u, PESAN);
  expect(body.reportData).toBeUndefined();
  expect(await prisma.report.count({ where: { userId: u.id } })).toBe(0);
});

test('model mati: chat tetap menjawab dengan cepat dan formulir tetap bisa mengirim laporan', async () => {
  groq.state.mati = true;
  const u = await buatUser();
  const mulai = Date.now();
  const r = await chat(u, 'halo, apa kabar hari ini?');
  expect(r.status).toBe(200);
  expect(r.body).toMatchObject({ modelMati: true });
  expect(r.body.reply).toMatch(/formulir/i);
  const kirim = await request(app).post('/api/reports').set('Authorization', u.auth)
    .send({ title: 'Got mampet', description: 'Got di depan balai warga mampet sejak kemarin', location: 'Balai warga' });
  expect(kirim.status).toBe(200);
  expect(kirim.body).toMatchObject({ status: 'pending', category: 'infrastruktur' });
  expect(Date.now() - mulai).toBeLessThan(5000);
});

test('foto di chat tidak masuk ke log percakapan', async () => {
  const u = await buatUser();
  const foto = await sharp({ create: { width: 8, height: 8, channels: 3, background: 'red' } }).jpeg().toBuffer();
  await chat(u, 'halo', { imageUrl: `data:image/jpeg;base64,${foto.toString('base64')}` });
  const log = await prisma.chatbotConversation.findMany({ where: { userId: u.id } });
  expect(log.length).toBeGreaterThan(0);
  expect(JSON.stringify(log)).not.toContain('base64');
});

test('alamat rumah, email, dan telepon disamarkan, tetapi masalah di jalan tetap terbaca', () => {
  const { redactPII } = require('../routes/nlp.routes');
  expect(redactPII(`Jl. Mawar Contoh No 12, warga1@example.com, 0812${'0'.repeat(8)}`)).toBe('[alamat], [email], [telp]');
  expect(redactPII('jalan rusak di depan balai warga')).toBe('jalan rusak di depan balai warga');
});

test('laporan memakai kategori dan urgensi draf yang disetujui warga; nilai asing diabaikan', async () => {
  const u = await buatUser();
  const kirim = (lain) => request(app).post('/api/reports').set('Authorization', u.auth).send({ ...DRAF, ...lain });
  expect((await kirim({ category: 'sosial', urgency: 'high' })).body).toMatchObject({ category: 'sosial', urgency: 'high' });
  const asing = (await kirim({ title: 'Lampu taman mati', category: '<b>', urgency: 'gawat' })).body;
  expect(['low', 'medium', 'high']).toContain(asing.urgency);
  expect(asing.category).toBe('infrastruktur');
});

test('yang dikirim ke model: tanpa nama, email, telepon, dan alamat bernomor', async () => {
  const u = await buatUser({ name: 'Nama Karangan' });
  const nomor = `812${'3'.repeat(8)}`;
  const pribadi = [`+62${nomor}`, `62${nomor}`, `0${nomor}`, 'warga9@example.com', 'Mawar Contoh No 12', 'Nama Karangan'];
  const pesan = `lampu jalan mati di Jl. Mawar Contoh No 12, hubungi +62${nomor} atau 62${nomor} atau 0${nomor} atau warga9@example.com, tolong buatkan laporan`;
  groq.state.diterima.length = 0;
  await request(app).post('/api/chat').set('Authorization', u.auth).send({ messages: [
    { role: 'user', content: pesan }, { role: 'assistant', content: `Baik Nama Karangan, ${pesan}` }, { role: 'user', content: pesan },
  ] });
  await request(app).post('/api/nlp/intent').set('Authorization', u.auth).send({ text: `${pesan}!`, context: pesan });
  await request(app).post('/api/reports').set('Authorization', u.auth).send({ title: 'Lampu mati', description: pesan, location: 'Gang Contoh' });
  expect(groq.state.diterima.length).toBeGreaterThan(2);
  for (const p of pribadi) expect(groq.state.diterima.filter((b) => b.includes(p))).toEqual([]);
  const log = JSON.stringify(await prisma.chatbotConversation.findMany({ where: { userId: u.id } }));
  for (const p of pribadi.slice(0, 5)) expect(log).not.toContain(p);
});

test('laporan rahasia dari formulir tidak dikirim ke model', async () => {
  const u = await buatUser();
  groq.state.diterima.length = 0;
  const r = await request(app).post('/api/reports').set('Authorization', u.auth)
    .send({ title: 'Masalah keluarga', description: 'Tetangga saya mengalami masalah di rumahnya', location: 'Gang Contoh', isSensitive: true });
  expect(r.status).toBeLessThan(300);
  expect(groq.state.diterima).toEqual([]);
});

test('sesudah draf dikirim, draf itu tidak ditawarkan lagi', async () => {
  const u = await buatUser();
  const { body } = await chat(u, PESAN);
  await request(app).post('/api/reports').set('Authorization', u.auth).send(body.reportData);
  const lagi = await request(app).post('/api/chat').set('Authorization', u.auth)
    .send({ messages: [{ role: 'user', content: PESAN }, { role: 'assistant', content: 'Terkirim' }, { role: 'user', content: 'terima kasih' }] });
  expect(lagi.body.reportData).toBeUndefined();
});

test('laporan yang memuat kata "sisa" tetap menjadi draf, bukan statistik', async () => {
  const { body } = await chat(await buatUser(), 'sisa lampu pecah berserakan di gang melati contoh, tolong buatkan laporan');
  expect(body.reportData).toBeDefined();
});

describe('angka di chat mengikuti hak lihat', () => {
  const RT = `RT${String(Date.now()).slice(-3)}/RW777`;
  const LAIN = 'RT001/RW778';
  beforeAll(async () => {
    const [a, b, c] = [await buatUser({ rtRw: RT }), await buatUser({ rtRw: LAIN }), await buatUser({ rtRw: RT })];
    await buatLaporan(a); await buatLaporan(a, { isSensitive: true }); await buatLaporan(b); await buatLaporan(c);
  });
  test.each([['warga', 2], ['pengurus', 3], ['ketua_rt', 3], ['admin_rw', 3]])('%s: %i laporan', async (role, jumlah) => {
    const u = await buatUser({ role, rtRw: RT });
    expect((await chat(u, 'berapa total laporan?')).body.reply).toMatch(new RegExp(`\\*\\*${jumlah}\\*\\*`));
  });
  test('jumlah warga hanya dari wilayahnya', async () => {
    const u = await buatUser({ role: 'pengurus', rtRw: LAIN });
    expect((await chat(u, 'berapa warga terdaftar?')).body.reply).toContain('**1** warga');
  });
});

test('pesan tanpa tempat: lokasi draf memakai RT/RW warga', async () => {
  const u = await buatUser({ rtRw: 'RT004/RW779' });
  const { body } = await chat(u, 'tolong buatkan laporan, lampu mati di sekitar sini sejak kemarin');
  expect(body.reportData?.location).toBe('RT004/RW779');
});

test('draf yang baru terdeteksi rahasia tidak memicu model lain saat penyimpanan gagal', async () => {
  const u = await buatUser();
  const gagal = jest.spyOn(prisma.chatDraft, 'upsert').mockRejectedValueOnce(new Error('simpan draf gagal'));
  groq.state.balasanDraf = { ...DRAF, isSensitive: true };
  groq.state.diterima.length = 0;
  try {
    const hasil = await chat(u, `${PESAN}, gang bagian timur`);
    expect(hasil.body).toMatchObject({ keFormulir: true, drafFormulir: { isSensitive: true } });
    const isiModel = groq.state.diterima.map((body) => JSON.parse(body).messages.map((m) => m.content).join(' '));
    expect(isiModel.filter((isi) => isi.includes('struktur data laporan'))).toHaveLength(1);
    expect(isiModel.every((isi) => isi.includes('struktur data laporan') || isi.includes('INTENTS yang tersedia'))).toBe(true);
    expect(await prisma.report.count({ where: { userId: u.id } })).toBe(0);
  } finally {
    delete groq.state.balasanDraf;
    gagal.mockRestore();
  }
});

test('galat membaca draf tidak meneruskan percakapan ke fallback Groq', async () => {
  const u = await buatUser();
  const baca = jest.spyOn(prisma.chatDraft, 'findFirst').mockRejectedValueOnce(new Error('baca draf gagal'));
  groq.state.diterima.length = 0;
  try {
    const hasil = await request(app).post('/api/chat').set('Authorization', u.auth).send({ messages: [
      { role: 'assistant', content: 'Silakan jelaskan.' },
      { role: 'user', content: 'Ini rahasia, ada masalah keluarga.' },
    ] });
    expect(hasil.status).toBe(200);
    expect(hasil.body).toMatchObject({ modelMati: true });
    expect(groq.state.diterima).toEqual([]);
  } finally {
    baca.mockRestore();
  }
});

test.each([
  ['pesan lama', [
    { role: 'user', content: 'Tolong jaga rahasia cerita ini.' },
    ...Array.from({ length: 12 }, () => ({ role: 'assistant', content: 'Baik.' })),
    { role: 'user', content: 'Apa langkah berikutnya?' },
  ]],
  ['akhir pesan panjang', [
    { role: 'user', content: `${'lanjutan cerita '.repeat(300)} Rahasiakan ini, ada masalah keluarga.` },
  ]],
])('penanda rahasia di %s diperiksa sebelum pemotongan konteks', async (_, messages) => {
  const u = await buatUser();
  groq.state.diterima.length = 0;
  const hasil = await request(app).post('/api/chat').set('Authorization', u.auth).send({ messages });
  expect(hasil.status).toBe(200);
  expect(hasil.body.reply).toMatch(/formulir/i);
  expect(groq.state.diterima).toEqual([]);
});

test('satu pesan tidak mereset draf rahasia tanpa newSession yang eksplisit', async () => {
  const u = await buatUser();
  await simpanDraft(u.id, { ...DRAF, isSensitive: true });
  groq.state.diterima.length = 0;
  const lanjutan = await chat(u, 'Bagaimana lanjutan cerita tadi?');
  expect(lanjutan.body.reply).toMatch(/formulir/i);
  expect(groq.state.diterima).toEqual([]);
  expect((await ambilDraft(u.id)).reportData.isSensitive).toBe(true);

  const baru = await request(app).post('/api/chat').set('Authorization', u.auth).send({
    newSession: true, messages: [{ role: 'user', content: 'Halo, bagaimana kabar hari ini?' }],
  });
  expect(baru.status).toBe(200);
  expect(groq.state.diterima.length).toBeGreaterThan(0);
  expect(await ambilDraft(u.id)).toBeFalsy();
});

test.each([
  ['pertanyaan pengiriman', 'Kirim?', 'user', /belum yakin/i],
  ['dua instruksi yang bertentangan', 'kirim atau batal', 'user', /belum yakin/i],
  ['pembatalan yang dinegasikan', 'Jangan batal', 'user', /belum dikirim/i],
  ['kata kirim dari asisten', 'kirim', 'assistant', /balas "kirim"/i],
  ['koreksi isi disertai pengiriman yang ambigu', 'Mungkin kirim, tapi tolong buatkan laporan lampu mati di Gang Melati Contoh', 'user', /belum yakin/i],
])('%s tidak mengirim atau membuang draf', async (_, content, role, balasan) => {
  const u = await buatUser();
  await simpanDraft(u.id, DRAF);
  groq.state.diterima.length = 0;
  const hasil = await request(app).post('/api/chat').set('Authorization', u.auth).send({ messages: [
    { role: 'user', content: 'Halo' },
    { role: 'assistant', content: 'Silakan tinjau draf.' },
    { role, content },
  ] });
  expect(hasil.body.reply).toMatch(balasan);
  expect(await prisma.report.count({ where: { userId: u.id } })).toBe(0);
  expect((await ambilDraft(u.id)).reportData).toMatchObject(DRAF);
  expect(groq.state.diterima).toEqual([]);
});

test.each(['langsung kirim', 'kirim langsung', 'segera kirim'])(
  'dengan draf aktif, "%s" mengikuti alur konfirmasi yang sama', async (content) => {
    const u = await buatUser();
    await simpanDraft(u.id, DRAF);
    const hasil = await chat(u, content);
    expect(hasil.body.reportCreated).toBe(true);
    expect(await prisma.report.count({ where: { userId: u.id } })).toBe(1);
  },
);

test('permintaan langsung kirim tanpa melihat draf tidak membuat laporan', async () => {
  const u = await buatUser();
  const hasil = await chat(u, `${PESAN}, langsung kirim`);
  expect(hasil.body.awaitingConfirmation).toBe(true);
  expect(hasil.body.reportCreated).toBeUndefined();
  expect(await prisma.report.count({ where: { userId: u.id } })).toBe(0);
});

test('perintah singkat tanpa draf ditangani lokal', async () => {
  const u = await buatUser();
  groq.state.diterima.length = 0;
  const hasil = await chat(u, 'langsung kirim');
  expect(hasil.body.reply).toMatch(/belum ada draf/i);
  expect(groq.state.diterima).toEqual([]);
  expect(await prisma.report.count({ where: { userId: u.id } })).toBe(0);
});

test.each([
  ['konfirmasi ketik', { role: 'user', content: 'kirim laporan' }, false],
  ['foto saat menunggu bukti', { role: 'user', content: '[Gambar terlampir]', imageUrl: 'data:image/png;base64,AAAA' }, true],
])('draf rahasia saat %s hanya diarahkan ke formulir', async (_, pesan, pendingPhoto) => {
  const u = await buatUser();
  const description = 'Tetangga saya mengalami masalah di rumahnya';
  await simpanDraft(u.id, { ...DRAF, description, isSensitive: true, pendingPhoto });
  groq.state.diterima.length = 0;
  const { body } = await request(app).post('/api/chat').set('Authorization', u.auth)
    .send({ messages: [{ role: 'user', content: 'halo' }, { role: 'assistant', content: 'Ini drafnya' }, pesan] });
  expect(body).toMatchObject({
    keFormulir: true,
    drafFormulir: { title: DRAF.title, description, location: DRAF.location, isSensitive: true },
    reply: expect.stringMatching(/formulir/i),
  });
  expect(body.reportData).toBeUndefined();
  expect(body.awaitingConfirmation).toBeUndefined();
  expect(body.reportCreated).toBeUndefined();
  expect((await ambilDraft(u.id)).reportData).toMatchObject({ isSensitive: true, description });
  expect(await prisma.report.count({ where: { userId: u.id } })).toBe(0);
  expect(groq.state.diterima).toEqual([]);
});

describe('laporan yang dikirim dengan mengetik di chat mengikuti aturan formulir', () => {
  const RT = 'RT001/RW780';
  const ISI = { title: 'Lampu mati', description: 'Lampu di ujung gang mati sejak kemarin', location: 'Ujung gang', category: 'infrastruktur', urgency: 'low' };
  const JAUH = { latitude: -6.21, longitude: 106.8 }; // 1,1 km dari pusat RT
  const formulir = (u, isi) => request(app).post('/api/reports').set('Authorization', u.auth).send(isi);
  const ketik = async (u, draf, lain) => {
    if (draf) await simpanDraft(u.id, draf);
    return request(app).post('/api/chat').set('Authorization', u.auth)
      .send({ messages: [{ role: 'user', content: 'halo' }, { role: 'assistant', content: 'Ini drafnya' }, { role: 'user', content: 'kirim laporan' }], ...lain });
  };
  const jumlah = (u) => prisma.report.count({ where: { userId: u.id } });
  beforeAll(() => buatUser({ role: 'ketua_rt', rtRw: RT, rtRwLatitude: -6.2, rtRwLongitude: 106.8, rtRwRadius: 100 }));
  beforeEach(() => {
    jest.spyOn(alamat, 'reverseGeocode').mockResolvedValue('Ujung gang');
    jest.spyOn(alamat, 'reverseGeocodeOSM').mockResolvedValue(null);
  });
  afterEach(() => { jest.restoreAllMocks(); delete process.env.LOCATION_STRICT_MODE; });

  test('lokasi diperiksa dan disimpan, warga diberi tahu', async () => {
    const u = await buatUser({ rtRw: RT });
    const { body } = await ketik(u, ISI, JAUH);
    expect(body).toMatchObject({ reportCreated: true, report: { locationMismatch: true }, reply: expect.stringContaining('di luar') });
    expect(await prisma.report.findUnique({ where: { id: body.reportId } })).toMatchObject(JAUH);
  });

  test('mode ketat: lokasi di luar RT ditolak dengan alasannya, drafnya tetap ada', async () => {
    process.env.LOCATION_STRICT_MODE = 'true';
    const u = await buatUser({ rtRw: RT });
    const { body } = await ketik(u, ISI, JAUH);
    expect(body).toMatchObject({ reply: expect.stringContaining('di luar'), reportData: ISI });
    expect(body.reportCreated).toBeUndefined();
    expect([await jumlah(u), Boolean(await ambilDraft(u.id))]).toEqual([0, true]);
    expect((await formulir(u, { ...ISI, ...JAUH })).status).toBe(400);
  });

  test('petugas yang halamannya terbuka menerima laporan itu', async () => {
    const petugas = await buatUser({ role: 'pengurus', rtRw: RT });
    const terkirim = [];
    const viewer = await userFromToken(petugas.auth.split(' ')[1]);
    jest.spyOn(app.get('io'), 'fetchSockets').mockResolvedValue([{ data: { viewer }, emit: (...a) => terkirim.push(a) }]);
    const { body } = await ketik(await buatUser({ rtRw: RT }), ISI);
    expect(terkirim).toEqual([['report:created', expect.objectContaining({ id: body.reportId, title: ISI.title })]]);
  });

  test('judul dan lokasi paling panjang 255 huruf, kategori asing diabaikan', async () => {
    const u = await buatUser({ rtRw: RT });
    expect((await ketik(u, { ...ISI, title: 'x'.repeat(256) })).body.reply).toContain('maksimal 255 huruf');
    expect((await ketik(u, { ...ISI, location: 'x'.repeat(256) })).body.reply).toContain('maksimal 255 huruf');
    expect(await jumlah(u)).toBe(0);
    expect((await ketik(u, { ...ISI, category: '<b>', urgency: 'gawat' })).body.report).toMatchObject({ category: 'infrastruktur' });
  });

  test('batas 20 laporan dalam 15 menit dihitung bersama formulir', async () => {
    const u = await buatUser({ rtRw: RT });
    for (let i = 0; i < 20; i += 1) await formulir(u, {});
    const r = await ketik(u, ISI);
    expect([r.status, r.body.error]).toEqual([429, expect.stringContaining('Terlalu banyak')]);
    expect([await jumlah(u), Boolean(await ambilDraft(u.id))]).toEqual([0, true]);
  });

  test('catatan anti-ubah cocok', async () => {
    const u = await buatUser({ rtRw: RT });
    const { body } = await ketik(u, ISI, JAUH);
    const cek = await request(app).get(`/api/reports/${body.reportId}/verify`).set('Authorization', u.auth);
    expect(cek.body).toMatchObject({ valid: true });
  });

  describe.each([
    ['formulir', async (u, isi) => (await formulir(u, isi)).body.id],
    ['chat', async (u, { latitude, longitude, ...draf }) => (await ketik(u, draf, { latitude, longitude })).body.reportId],
  ])('laporan kedua lewat %s', (_, kirim) => {
    const DI_BLOK_A = { ...ISI, title: 'Lampu jalan mati di Blok A' };
    test.each([
      ['sesudah yang salah tempat dibatalkan', { ...ISI, ...JAUH }, { ...ISI, ...JAUH }, 'cancelled'],
      ['yang sama sebagai rahasia', { ...ISI, ...JAUH }, { ...ISI, ...JAUH, isSensitive: true }, 'pending'],
      ['untuk lampu lain 150 meter dari sana', { ...ISI, ...JAUH }, { ...ISI, ...JAUH, latitude: JAUH.latitude + 150 / 111195 }, 'pending'],
      ['untuk Blok B dari titik yang sama', { ...DI_BLOK_A, ...JAUH }, { ...DI_BLOK_A, ...JAUH, title: 'Lampu jalan mati di Blok B' }, 'pending'],
      ['dengan GPS, yang pertama tanpa GPS', ISI, { ...ISI, ...JAUH }, 'pending'],
    ])('%s: diterima', async (_nama, pertama, kedua, status) => {
      const u = await buatUser({ rtRw: RT });
      const id = await kirim(u, pertama);
      expect(id).toEqual(expect.any(Number));
      await prisma.report.update({ where: { id }, data: { status } });
      if (_ === 'chat' && kedua.isSensitive) {
        // Draf rahasia tidak dikirim lewat chat; warga diarahkan ke formulir dengan tanda Rahasia.
        expect(await kirim(u, kedua)).toBeUndefined();
        expect(await jumlah(u)).toBe(1);
        return;
      }
      expect(await kirim(u, kedua)).toEqual(expect.any(Number));
      expect(await jumlah(u)).toBe(2);
    });
  });

  test.each([['dengan GPS', JAUH], ['tanpa GPS', {}]])('ulangan yang sama persis ditolak di formulir dan di chat, %s', async (_, gps) => {
    const u = await buatUser({ rtRw: RT });
    const PESAN_ULANG = 'Laporan yang sama sudah Anda kirim hari ini.';
    expect((await formulir(u, { ...ISI, ...gps })).status).toBe(200);
    const kedua = await formulir(u, { ...ISI, ...gps, title: ` ${ISI.title.toUpperCase()} ` });
    expect([kedua.status, kedua.body.error]).toEqual([400, PESAN_ULANG]);
    expect((await ketik(u, ISI, gps)).body.reply).toBe(PESAN_ULANG);
    expect(await jumlah(u)).toBe(1);
  });

  test('tombol ditekan dua kali: satu laporan', async () => {
    const u = await buatUser({ rtRw: RT });
    const hasil = await Promise.all([formulir(u, { ...ISI, ...JAUH }), formulir(u, { ...ISI, ...JAUH })]);
    expect(hasil.map((r) => r.status).sort()).toEqual([200, 400]);
    expect(await jumlah(u)).toBe(1);
  });

  test('log yang gagal sesudah laporan tersimpan tidak membuat laporan tampak gagal', async () => {
    jest.spyOn(prisma.aiProcessingLog, 'create').mockRejectedValue(new Error('penuh'));
    jest.spyOn(app.get('io'), 'fetchSockets').mockRejectedValue(new Error('putus'));
    const u = await buatUser({ rtRw: RT });
    expect((await formulir(u, ISI)).status).toBe(200);
    expect((await ketik(u, { ...ISI, title: 'Got mampet' })).body.reportCreated).toBe(true);
    expect(await jumlah(u)).toBe(2);
  });
});

test('draf yang kedaluwarsa milik orang lain dihapus saat draf baru disimpan', async () => {
  const [lama, masih] = [await buatUser(), await buatUser()];
  await simpanDraft(lama.id, {}, -1000);
  await simpanDraft(masih.id, {});
  expect((await prisma.chatDraft.findMany({ where: { userId: { in: [lama.id, masih.id] } } })).map((d) => d.userId)).toEqual([masih.id]);
});

describe('batas per akun', () => {
  const POLA = /^(Terlalu banyak|Batas)/;
  const kirim = (u, url, isi) => request(app).post(`/api${url}`).set('Authorization', u.auth).send(isi);
  test.each([
    ['chat dan tebakan maksud', 60, (u, i) => (i % 2 ? kirim(u, '/chat', { messages: [] }) : kirim(u, '/nlp/intent', {}))],
    ['mencari alamat', 30, (u) => kirim(u, '/reports/reverse-geocode', {})],
    ['membuat laporan', 20, (u) => kirim(u, '/reports', {})],
  ])('%s: %i kali dalam 15 menit, akun lain tidak terganggu', async (_, batas, minta) => {
    const [u, lain] = [await buatUser(), await buatUser()];
    for (let i = 0; i < batas; i += 1) expect((await minta(u, i)).status).not.toBe(429);
    const r = await minta(u, 0);
    expect([r.status, r.body.error]).toEqual([429, expect.stringMatching(POLA)]);
    expect((await minta(lain, 0)).status).not.toBe(429);
  });
  test('sehari: 300 chat dan 50 laporan, walaupun dibagi per 15 menit', async () => {
    const jam = jest.spyOn(Date, 'now');
    const mulai = Date.now();
    try {
      for (const [batas, per, minta] of [[300, 50, (u) => kirim(u, '/chat', { messages: [] })], [50, 10, (u) => kirim(u, '/reports', {})]]) {
        const u = await buatUser();
        for (let i = 0; i < batas; i += 1) {
          jam.mockReturnValue(mulai + Math.floor(i / per) * 16 * 60 * 1000);
          expect((await minta(u)).status).not.toBe(429);
        }
        const r = await minta(u);
        expect([r.status, r.body.error]).toEqual([429, expect.stringContaining('hari ini')]);
      }
    } finally {
      jam.mockRestore();
    }
  });
});


test('tanda rahasia draf lengket saat isi draf direvisi', async () => {
  const { ambilDraft, simpanDraft } = require('../services/draftLaporan');
  const u = await buatUser();
  await simpanDraft(u.id, { ...DRAF, description: 'cerita rahasia', isSensitive: true });
  await simpanDraft(u.id, { ...DRAF, title: 'Judul revisi', description: 'isi diubah', isSensitive: false });
  expect((await ambilDraft(u.id)).reportData).toMatchObject({ title: 'Judul revisi', isSensitive: true });
});
