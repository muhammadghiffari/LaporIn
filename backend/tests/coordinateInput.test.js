const request = require('supertest');
const { app } = require('../server');
const { prisma, buatUser } = require('./helpers/factory');
const { validateLocationForRT } = require('../services/locationValidationService');

const RT = 'RT001/RW982';
const ISI = { title: 'Lampu mati', description: 'Lampu mati di gang', location: 'Gang' };
const post = (akun, url, body) => request(app).post(`/api${url}`).set('Authorization', akun.auth).send(body);

afterAll(() => prisma.$disconnect());

test.each([
  ['LOCATION_STRICT_MODE', { latitude: '0.25 derajat', longitude: 0 }],
  ['LOCATION_STRICT_MODE', { latitude: 0, longitude: [0.25] }],
  ['PHOTO_STRICT_MODE', { latitude: 0, longitude: '0.25 derajat' }],
])('%s menolak koordinat yang bukan angka lengkap (%j)', async (mode, koordinat) => {
  const sebelumnya = process.env[mode];
  process.env[mode] = 'true';
  try {
    const warga = await buatUser({ rtRw: RT });
    const hasil = await post(warga, '/reports', { ...ISI, ...koordinat });
    expect(hasil.status).toBe(400);
    expect(hasil.body.error).toMatch(/koordinat/i);
    expect(await prisma.report.count({ where: { userId: warga.id } })).toBe(0);
  } finally {
    if (sebelumnya === undefined) delete process.env[mode];
    else process.env[mode] = sebelumnya;
  }
});

test('pusat nol dapat disetel dan tetap memblokir laporan di luar radius saat ketat', async () => {
  const ketua = await buatUser({ role: 'ketua_rt', rtRw: RT });
  const warga = await buatUser({ rtRw: RT });
  const url = '/reports/admin/rt-rw/set-location';
  const salah = await post(ketua, url, { latitude: '0.25 derajat', longitude: 0.25, radius: 100 });
  expect(salah.status).toBe(400);
  const disimpan = await post(ketua, url, { latitude: 0, longitude: 0, radius: 100 });
  expect(disimpan.status).toBe(200);
  expect(disimpan.body.boundary.center).toEqual({ lat: 0, lng: 0 });
  expect(await prisma.user.findUnique({ where: { id: ketua.id } })).toMatchObject({ rtRwLatitude: 0, rtRwLongitude: 0 });

  const sebelumnya = process.env.LOCATION_STRICT_MODE;
  process.env.LOCATION_STRICT_MODE = 'true';
  try {
    const jauh = await post(warga, '/reports', { ...ISI, latitude: 0, longitude: 0.01 });
    expect(jauh.status).toBe(400);
    expect(jauh.body.error).toMatch(/di luar boundary RT\/RW/i);
    const dekat = await post(warga, '/reports', { ...ISI, latitude: '0', longitude: '1e-5' });
    expect(dekat.status).toBe(200);
  } finally {
    if (sebelumnya === undefined) delete process.env.LOCATION_STRICT_MODE;
    else process.env.LOCATION_STRICT_MODE = sebelumnya;
  }
});

test('titik poligon pada lintang atau bujur nol tetap dipakai', () => {
  const batas = {
    rtRwLatitude: 0,
    rtRwLongitude: 0,
    rtRwPolygon: [
      { lat: 0, lng: 0 }, { lat: 0, lng: 0.001 },
      { lat: 0.001, lng: 0.001 }, { lat: 0.001, lng: 0 },
    ],
  };
  const cek = (lat, lng) => validateLocationForRT(lat, lng, batas, { strictMode: true, toleranceMeters: 0 });
  expect(cek(0.0005, 0.0005)).toMatchObject({ method: 'polygon', shouldBlock: false });
  expect(cek(0.002, 0.002)).toMatchObject({ method: 'polygon', shouldBlock: true });
});
