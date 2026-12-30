/** Isi jawaban, bukan hanya boleh atau ditolak: petugas hanya mendapat angka wilayahnya. */
const request = require('supertest');
const { app } = require('../server');
const { prisma, buatUser, buatLaporan } = require('./helpers/factory');
const { userFromToken } = require('../middleware/auth');
const { emitReport } = require('../services/reportAccess');

const get = async (u, url) => (await request(app).get(`/api${url}`).set('Authorization', u.auth)).body;
afterAll(() => prisma.$disconnect());

beforeAll(async () => {
  for (const [rtRw, n] of [['RT001/RW881', 2], ['RT002/RW881', 1], ['RT001/RW8810', 1]]) {
    for (let i = 0; i < n; i++) await buatLaporan(await buatUser({ rtRw }));
  }
});

test.each([
  ['pengurus', 'RT001/RW881', 2], ['ketua_rt', 'RT001/RW881', 2], ['sekretaris_rt', 'rt002/rw881', 1], ['admin_rw', 'RT001/RW881', 3],
  ['pengurus', null, 0], ['ketua_rt', null, 0], ['admin_rw', null, 0],
])('%s di %s: %i laporan dan warga', async (role, rtRw, jumlah) => {
  const u = await buatUser({ role, rtRw });
  expect((await get(u, '/reports/stats')).totals.total_reports).toBe(jumlah);
  expect((await get(u, '/auth/stats/warga')).total_warga).toBe(jumlah);
});

test('admin bisa menyaring per RW dan per RT', async () => {
  const u = await buatUser({ role: 'admin', rtRw: null });
  expect((await get(u, '/reports/stats?rwFilter=RW881')).totals.total_reports).toBe(3);
  expect((await get(u, '/reports/stats?rwFilter=RW881&rtFilter=RT002')).totals.total_reports).toBe(1);
  expect((await get(u, '/auth/stats/warga?rwFilter=881&rtFilter=001')).total_warga).toBe(2);
});

test('RT/RW harus berformat RT001/RW001, supaya tidak bisa menjadi pola pencarian', async () => {
  const data = { email: `pola${Date.now()}@example.com`, password: 'uji-coba-123', name: 'Pola' };
  for (const rt_rw of ['%', '%/RW881', 'RT00_/RW881']) {
    expect((await request(app).post('/api/auth/register').send({ ...data, rt_rw })).status).toBe(400);
  }
  const admin = await buatUser({ role: 'admin' });
  const buat = (lain) => request(app).post('/api/auth/users').set('Authorization', admin.auth).send({ ...data, role: 'warga', rt_rw: 'RT001/RW001', ...lain });
  expect((await buat({ rt_rw: '%' })).status).toBe(400);
  expect((await buat({ password: 'pendek' })).status).toBe(400);
  expect((await buat({})).status).toBeLessThan(300);
});

test('petugas yang dipindah tidak lagi menerima laporan wilayah lama lewat sambungan yang masih terbuka', async () => {
  const pengurus = await buatUser({ role: 'pengurus', rtRw: 'RT001/RW881' });
  const warga = await buatUser({ rtRw: 'RT001/RW881' });
  const laporan = { ...(await buatLaporan(warga)), user: warga };
  const terkirim = [];
  const viewer = await userFromToken(pengurus.auth.split(' ')[1]);
  const io = { fetchSockets: async () => [{ data: { viewer }, emit: (e) => terkirim.push(e) }] };
  await emitReport(io, 'report:updated', laporan, {});
  expect(terkirim).toHaveLength(1);
  await prisma.user.update({ where: { id: pengurus.id }, data: { rtRw: 'RT002/RW881' } });
  await emitReport(io, 'report:updated', laporan, {});
  expect(terkirim).toHaveLength(1);
});

test('warga yang verifikasinya dicabut tidak lagi menerima laporan lewat sambungan yang masih terbuka', async () => {
  const [warga, tetangga] = [await buatUser({ rtRw: 'RT001/RW881' }), await buatUser({ rtRw: 'RT001/RW881' })];
  const laporan = { ...(await buatLaporan(tetangga)), user: tetangga };
  const terkirim = [];
  const viewer = await userFromToken(warga.auth.split(' ')[1]);
  const io = { fetchSockets: async () => [{ data: { viewer }, emit: (e) => terkirim.push(e) }] };
  await emitReport(io, 'report:updated', laporan, {});
  expect(terkirim).toHaveLength(1);
  await prisma.user.update({ where: { id: warga.id }, data: { isVerified: false } });
  await emitReport(io, 'report:updated', laporan, {});
  expect(terkirim).toHaveLength(1);
});

describe('RT/RW ditulis dengan cara lain', () => {
  const kirim = (u, cara, url, isi) => request(app)[cara](`/api${url}`).set('Authorization', u.auth).send(isi);
  const RTRW = 'RT001/RW079';
  let admin, warga;
  /** Dibuat lewat server, supaya tulisannya melewati jalan yang sama dengan akun asli. */
  const buat = async (role, rt_rw) => {
    const email = `cara${Math.random()}@example.com`;
    const { body } = await kirim(admin, 'post', '/auth/users', { email, password: 'uji-coba-123', name: 'Cara Lain', role, rt_rw });
    const masuk = await request(app).post('/api/auth/login').send({ email, password: 'uji-coba-123' });
    return { id: body.user.id, rt_rw: body.user.rt_rw, auth: `Bearer ${masuk.body.token}` };
  };
  beforeAll(async () => {
    admin = await buatUser({ role: 'admin', rtRw: null });
    const email = `cara${Math.random()}@example.com`;
    expect((await request(app).post('/api/auth/register')
      .send({ email, password: 'uji-coba-123', name: 'Pendaftar', rt_rw: 'rt1/rw79' })).status).toBe(200);
    const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    warga = { ...user, rt_rw: user.rtRw };
  });

  test('mendaftar, dibuat, dan diubah: selalu disimpan sebagai RT001/RW079', async () => {
    expect(warga.rt_rw).toBe(RTRW);
    const u = await buat('warga', 'Rt01/rW079');
    expect(u.rt_rw).toBe(RTRW);
    const { body } = await kirim(admin, 'put', `/auth/users/${u.id}`, { name: 'Cara Lain', email: `cara${Math.random()}@example.com`, role: 'warga', rt_rw: 'RT1/RW79' });
    expect(body.user.rt_rw).toBe(RTRW);
  });

  test('ketua RT dan admin RW menemukan, memverifikasi, dan melihat laporannya; wilayah lain tidak', async () => {
    const ketua = await buat('ketua_rt', 'RT1/RW79');
    const rw = await buat('admin_rw', 'rt0/rw79');
    const lain = [await buat('ketua_rt', 'RT10/RW79'), await buat('ketua_rt', 'RT1/RW7'), await buat('admin_rw', 'RT0/RW7')];
    const ada = async (u, url, kunci) => (await get(u, url))[kunci].some((x) => x.id === warga.id);
    for (const u of [ketua, rw]) {
      expect(await ada(u, '/auth/warga/pending-verification', 'pendingWarga')).toBe(true);
      expect(await ada(u, '/auth/users', 'data')).toBe(true);
    }
    for (const u of lain) {
      expect(await ada(u, '/auth/warga/pending-verification', 'pendingWarga')).toBe(false);
      expect(await ada(u, '/auth/users', 'data')).toBe(false);
      expect((await kirim(u, 'post', `/auth/warga/${warga.id}/verify`, { approved: true })).status).toBe(403);
    }
    expect((await kirim(ketua, 'post', `/auth/warga/${warga.id}/verify`, { approved: true })).status).toBe(200);

    const laporan = await buatLaporan(warga);
    const tetangga = await buat('warga', 'rt001/rw79');
    const terlihat = async (u) => [
      (await get(u, '/reports')).data.some((r) => r.id === laporan.id),
      (await get(u, '/reports/map')).reports.some((r) => r.id === laporan.id),
      (await get(u, '/reports/realtime-feed')).reports.some((r) => r.id === laporan.id),
      (await get(u, `/reports/${laporan.id}`)).id === laporan.id,
    ];
    for (const u of [ketua, rw, tetangga]) expect(await terlihat(u)).toEqual([true, true, true, true]);
    for (const u of [...lain, await buat('warga', 'RT1/RW7')]) expect(await terlihat(u)).toEqual([false, false, false, false]);
    expect((await get(ketua, '/reports/stats')).totals.total_reports).toBe(1);
    expect((await get(rw, '/reports/stats/by-rt')).rtStats.find((r) => r.rtRw === RTRW).totalReports).toBe(1);
    expect((await kirim(ketua, 'post', '/auth/users', { email: `cara${Math.random()}@example.com`, password: 'uji-coba-123', name: 'Baru', role: 'warga', rt_rw: 'rt01/rw79' })).status).toBe(200);
    expect((await kirim(ketua, 'post', '/auth/users', { email: `cara${Math.random()}@example.com`, password: 'uji-coba-123', name: 'Baru', role: 'warga', rt_rw: 'rt1/rw7' })).status).toBe(403);
  });

  test('merapikan baris lama tidak pernah memberi hak baru', async () => {
    const { rapikanBarisLama } = require('../scripts/rapikan-rt-rw');
    const dekat = await buatLaporan(await buatUser({ rtRw: 'RT003/RW078' }));
    const huruf = await buatUser({ rtRw: 'rt003/rw078' });
    const menunggu = await buatUser({ rtRw: 'RT3/RW78', isVerified: false });
    const terverifikasi = await buatUser({ rtRw: 'RT3/RW78' });
    const petugas = await buatUser({ role: 'pengurus', rtRw: 'RT3/RW78' });
    // Daftar akun membedakan huruf besar kecil, jadi petugas ini akan melihat akun baru bila dirapikan.
    const ketua = await buatUser({ role: 'ketua_rt', rtRw: 'rt003/rw078' });
    const sisa = await rapikanBarisLama();
    const wilayah = async (u) => (await prisma.user.findUnique({ where: { id: u.id } })).rtRw;
    expect([await wilayah(huruf), await wilayah(menunggu)]).toEqual(['RT003/RW078', 'RT003/RW078']);
    expect([await wilayah(terverifikasi), await wilayah(petugas), await wilayah(ketua)]).toEqual(['RT3/RW78', 'RT3/RW78', 'rt003/rw078']);
    expect(sisa.map((u) => u.id)).toEqual(expect.arrayContaining([terverifikasi.id, petugas.id, ketua.id]));
    for (const u of [terverifikasi, petugas]) {
      expect((await request(app).get(`/api/reports/${dekat.id}`).set('Authorization', u.auth)).status).toBe(403);
    }
  });
});

test('daftar dan grafik tidak membaca foto dari database; daftar dibatasi 1000 per halaman tanpa menyembunyikan sisanya', async () => {
  const warga = await buatUser({ rtRw: 'RT001/RW882' });
  await prisma.report.createMany({ data: Array.from({ length: 1001 }, () => ({
    userId: warga.id, title: 'Lampu mati', description: 'Lampu mati', imageUrl: 'data:image/jpeg;base64,AAAA',
  })) });
  const u = await buatUser({ role: 'pengurus', rtRw: 'RT001/RW882' });
  const { findMany } = prisma.report;
  const dibaca = [];
  prisma.report.findMany = async (q) => { const r = await findMany.call(prisma.report, q); dibaca.push(...r); return r; };
  try {
    const semua = await get(u, '/reports');
    expect([semua.data.length, semua.total]).toEqual([1000, 1001]);
    expect((await get(u, '/reports?limit=5000')).data).toHaveLength(1000);
    const sisa = (await get(u, '/reports?offset=1000')).data;
    expect(new Set([...semua.data, ...sisa].map((r) => r.id)).size).toBe(1001);
    await get(u, '/reports/stats');
  } finally {
    prisma.report.findMany = findMany;
  }
  expect(dibaca.length).toBeGreaterThan(3000);
  expect(dibaca.filter((r) => 'imageUrl' in r)).toHaveLength(0);
});

describe('pendaftaran gagal karena server', () => {
  const data = () => ({ email: `gagal${Date.now()}@example.com`, password: 'sandi-uji-123', name: 'Warga Uji', rt_rw: 'RT001/RW001' });
  afterEach(() => jest.restoreAllMocks());

  test.each([
    ['database bermasalah', Object.assign(new Error('rahasia internal'), { code: 'P1001' }), 500, { error: 'Pendaftaran gagal karena masalah di server. Isian Anda sudah benar, coba lagi beberapa saat lagi.' }],
    ['email keduluan dipakai', Object.assign(new Error('unik'), { code: 'P2002' }), 200, { message: 'Registrasi berhasil! Akun Anda akan diverifikasi oleh Admin RT/RW sebelum dapat digunakan.' }],
  ])('%s: alasannya jelas tanpa rincian internal', async (_, galat, status, badan) => {
    jest.spyOn(prisma.user, 'create').mockRejectedValue(galat);
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const r = await request(app).post('/api/auth/register').send(data());
    expect([r.status, r.body]).toEqual([status, badan]);
  });
});
