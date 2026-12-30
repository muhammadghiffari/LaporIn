/** Posisi alamat, batas RT/RW, dan pemeriksaan lokasi. Google tidak pernah dipanggil: axios.get diganti. */
const axios = require('axios');
const request = require('supertest');
const { app } = require('../server');
const { prisma, buatUser, buatLaporan } = require('./helpers/factory');
const { forwardGeocode } = require('../services/geocodingService');
const { validateLocationForRT } = require('../services/locationValidationService');

const PUSAT = { rtRwLatitude: -6.2, rtRwLongitude: 106.8 };
const JAUH = -6.21; // sekitar 1,1 km dari pusat
const get = async (u, url) => (await request(app).get(`/api${url}`).set('Authorization', u.auth)).body;
const ketemu = { data: { status: 'OK', results: [{ formatted_address: 'x', place_id: 'x', geometry: { location: { lat: -6.2, lng: 106.8 }, location_type: 'ROOFTOP' } }] } };
const kosong = { data: { status: 'ZERO_RESULTS', results: [] } };

let google;
beforeEach(() => {
  process.env.GOOGLE_MAPS_API_KEY = 'kunci-tiruan';
  google = jest.spyOn(axios, 'get').mockResolvedValue(ketemu);
});
afterEach(() => { process.env.GOOGLE_MAPS_API_KEY = ''; jest.restoreAllMocks(); });
afterAll(() => prisma.$disconnect());

describe('posisi alamat', () => {
  test('alamat yang sama ditanyakan sekali, juga bila diminta bersamaan', async () => {
    const hasil = await Promise.all([forwardGeocode('Gang Satu'), forwardGeocode('Gang Satu')]);
    expect(hasil.map((h) => h.lat)).toEqual([-6.2, -6.2]);
    await forwardGeocode('Gang Satu');
    expect(google).toHaveBeenCalledTimes(1);
  });

  test('yang tidak ditemukan tidak ditanyakan lagi seketika, tetapi dicoba lagi sesudah satu jam', async () => {
    google.mockResolvedValue(kosong);
    expect([await forwardGeocode('Gang Hilang'), await forwardGeocode('Gang Hilang')]).toEqual([null, null]);
    expect(google).toHaveBeenCalledTimes(1);
    google.mockResolvedValue(ketemu);
    const nanti = Date.now() + 61 * 60 * 1000;
    jest.spyOn(Date, 'now').mockReturnValue(nanti);
    expect(await forwardGeocode('Gang Hilang')).toMatchObject({ lat: -6.2 });
    expect(google).toHaveBeenCalledTimes(2);
  });

  test('paling banyak 1000 alamat disimpan: yang terlama keluar', async () => {
    for (let i = 0; i <= 1000; i += 1) await forwardGeocode(`Gang ${i}`);
    google.mockClear();
    await forwardGeocode('Gang 1000');
    expect(google).toHaveBeenCalledTimes(0);
    await forwardGeocode('Gang 0');
    expect(google).toHaveBeenCalledTimes(1);
  });
});

test('peta dibuka dua kali: satu pertanyaan per alamat, satu pembacaan batas per RT, dan posisinya tidak ditulis ke laporan', async () => {
  const ketua = await buatUser({ role: 'ketua_rt', rtRw: 'RT001/RW871', ...PUSAT, rtRwRadius: 300 });
  const warga = await buatUser({ rtRw: 'RT001/RW871' });
  for (let i = 0; i < 5; i += 1) await buatLaporan(warga, { location: 'Pos ronda peta' });
  const batas = jest.spyOn(prisma.user, 'findFirst');
  await get(ketua, '/reports/map');
  const { reports } = await get(ketua, '/reports/map');
  expect(reports.map((r) => [r.lat, r.locationMismatch])).toEqual(Array(5).fill([-6.2, false]));
  expect(google).toHaveBeenCalledTimes(1);
  expect(batas.mock.calls.length).toBeLessThanOrEqual(4); // tiap pembukaan: batas RT laporan dan batas yang digambar
  expect(await prisma.report.count({ where: { userId: warga.id, latitude: null } })).toBe(5);
});

test('RW871 tidak ikut memuat RW8710: laporan, batas yang digambar, dan batas yang disimpan', async () => {
  const lain = await buatUser({ role: 'admin_rw', rtRw: 'RT001/RW8720', ...PUSAT, rtRwRadius: 900 });
  await buatLaporan(await buatUser({ rtRw: 'RT001/RW8720' }));
  await buatLaporan(await buatUser({ rtRw: 'RT001/RW872' }));
  const admin = await buatUser({ role: 'admin', rtRw: null });
  const peta = await get(admin, '/reports/map?rwFilter=RW872');
  expect([peta.reports.map((r) => r.rtRw), peta.rtRwBoundary]).toEqual([['RT001/RW872'], null]);
  const simpan = await request(app).post('/api/reports/admin/rt-rw/set-location').set('Authorization', admin.auth)
    .send({ latitude: -7, longitude: 107, radius: 500, targetLevel: 'rw', targetRw: 'RW872' });
  expect(simpan.status).toBe(404);
  expect((await prisma.user.findUnique({ where: { id: lain.id } })).rtRwLatitude).toBe(-6.2);
});

test('batas RT tidak diambil dari admin RW yang alamatnya di RT itu', async () => {
  await buatUser({ role: 'admin_rw', rtRw: 'RT001/RW873', ...PUSAT, rtRwRadius: 5000 });
  await buatUser({ role: 'ketua_rt', rtRw: 'RT001/RW873', ...PUSAT, rtRwRadius: 100 });
  const warga = await buatUser({ rtRw: 'RT001/RW873' });
  const kirim = await request(app).post('/api/reports').set('Authorization', warga.auth)
    .send({ title: 'Lampu mati', description: 'Lampu mati di ujung gang', location: 'Ujung gang', latitude: JAUH, longitude: 106.8 });
  expect(kirim.body.locationMismatch).toBe(true);
  const peta = await get(warga, '/reports/map');
  expect([peta.reports[0].locationMismatch, peta.rtRwBoundary.radius]).toEqual([true, 100]);
});

test('mode ketat: koordinat kosong atau tidak sah diblokir', () => {
  const batas = { ...PUSAT, rtRwRadius: 100 };
  for (const [lat, lng] of [[null, null], [NaN, 106.8], [Infinity, 106.8], [95, 106.8], [-6.2, 181]]) {
    expect(validateLocationForRT(lat, lng, batas, { strictMode: true })).toMatchObject({ isValid: false, shouldBlock: true });
  }
});

test('batas berbentuk garis: di luar dilaporkan di luar, toleransi dihitung dari tepinya', () => {
  const kotak = [[-6.2, 106.8], [-6.2, 106.801], [-6.201, 106.801], [-6.201, 106.8]].map(([lat, lng]) => ({ lat, lng }));
  const cek = (lng, lain) => validateLocationForRT(-6.2005, lng, { ...PUSAT, rtRwPolygon: kotak }, { toleranceMeters: 50, strictMode: true, ...lain });
  expect(cek(106.8005)).toMatchObject({ isValid: true, mismatch: false, shouldBlock: false, method: 'polygon' });
  expect(cek(106.8012)).toMatchObject({ isValid: true, mismatch: false, toleranceApplied: true }); // 22 m dari tepi
  expect(cek(106.803)).toMatchObject({ isValid: false, mismatch: true, shouldBlock: true, method: 'polygon' }); // 221 m
});

describe('grafik waktu', () => {
  const JANGAN = ['hrtime', 'nextTick', 'performance', 'queueMicrotask', 'setImmediate', 'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'];
  const HARI = ['2026-10-30', '2026-11-02', '2026-11-30', '2026-12-28', '2027-01-02', '2027-01-04', '2027-01-04'];
  let ketua;
  beforeAll(async () => {
    jest.useFakeTimers({ now: new Date('2027-01-06T12:00:00'), doNotFake: JANGAN });
    ketua = await buatUser({ role: 'ketua_rt', rtRw: 'RT001/RW874' });
    // Ditulis terbalik: urutannya tidak boleh bergantung pada urutan baris
    for (const hari of [...HARI].reverse()) {
      const createdAt = new Date(`${hari}T12:00:00`);
      await buatLaporan(await buatUser({ rtRw: 'RT001/RW874', createdAt }), { createdAt });
    }
  });
  afterAll(() => jest.useRealTimers());

  test.each([
    ['day', ['28 Des 2026', '02 Jan 2027', '04 Jan 2027'], ['28 Dec 2026', '02 Jan 2027', '04 Jan 2027'], [1, 1, 2]],
    // Minggu 53 tahun 2026 berlangsung sampai 3 Januari 2027
    ['week', ['44/2026', '45/2026', '49/2026', '53/2026', '1/2027'], null, [1, 1, 1, 2, 2]],
    ['month', ['Okt 2026', 'Nov 2026', 'Des 2026', 'Jan 2027'], ['Oct 2026', 'Nov 2026', 'Dec 2026', 'Jan 2027'], [1, 2, 1, 3]],
  ])('%s: berurutan melewati bulan dan tahun', async (period, laporan, warga, jumlah) => {
    const { timeSeries } = await get(ketua, `/reports/stats?period=${period}`);
    const { growth } = await get(ketua, `/auth/stats/warga?period=${period}`);
    expect([timeSeries.map((t) => t.label), timeSeries.map((t) => t.count)]).toEqual([laporan, jumlah]);
    expect([growth.map((t) => t.label), growth.map((t) => t.count)]).toEqual([warga ?? laporan, jumlah]);
  });
});
