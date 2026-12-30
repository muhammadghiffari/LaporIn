const request = require('supertest');
const sharp = require('sharp');
const exifr = require('exifr');
const { prisma, buatUser } = require('./helpers/factory');
const { app } = require('../server');
const { validatePhotoLocation } = require('../services/photoValidationService');

afterAll(() => prisma.$disconnect());
const kirim = async (imageUrl, lain = {}) => {
  const warga = await buatUser();
  const res = await request(app).post('/api/reports').set('Authorization', warga.auth)
    .send({ title: 'Jalan berlubang', description: 'Lubang besar di jalan utama', location: 'Jalan utama', imageUrl, ...lain });
  return { res, simpan: res.body.id && await prisma.report.findUnique({ where: { id: res.body.id } }) };
};
const dataUrl = (buf, mime = 'image/jpeg') => `data:${mime};base64,${buf.toString('base64')}`;
const bytes = (url) => Buffer.from(url.split(',')[1], 'base64');
const jpegDenganLokasi = () => sharp({ create: { width: 40, height: 30, channels: 3, background: '#888' } })
  .withExif({ IFD0: { Make: 'KameraUji' }, IFD3: { GPSLatitudeRef: 'S', GPSLatitude: '6/1 12/1 0/1', GPSLongitudeRef: 'E', GPSLongitude: '106/1 48/1 0/1' } })
  .jpeg().toBuffer();

test('lokasi dan data kamera dihapus dari foto yang disimpan', async () => {
  const asli = await jpegDenganLokasi();
  expect(await exifr.gps(asli)).toMatchObject({ latitude: expect.any(Number) }); // foto uji memang berisi lokasi
  const { res, simpan } = await kirim(dataUrl(asli));
  expect(res.status).toBe(200);
  const hasil = bytes(simpan.imageUrl);
  expect(await exifr.parse(hasil)).toBeUndefined();
  expect(hasil.includes('KameraUji')).toBe(false);
  expect(await sharp(hasil).metadata()).toMatchObject({ width: 40, height: 30 });
});

test.each([
  ['HTML yang mengaku JPEG', dataUrl(Buffer.from('<script>alert(1)</script>'))],
  ['SVG', dataUrl(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><script/></svg>'), 'image/svg+xml')],
  ['alamat web', 'https://example.com/foto.jpg'],
  ['potongan JPEG rusak', dataUrl(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 1, 2]))],
])('%s ditolak', async (_, imageUrl) => {
  expect((await kirim(imageUrl)).res.status).toBe(400);
});

test('foto lebih dari 5 MB ditolak', async () => {
  const { res } = await kirim(dataUrl(Buffer.alloc(5 * 1024 * 1024 + 1, 0xff)));
  expect(res.status).toBe(400);
  expect(res.body.error).toMatch('5 MB');
});

describe('umur foto', () => {
  const WIB = 7 * 60 * 60 * 1000;
  /** Foto yang diambil `menit` yang lalu; jam di foto adalah jam setempat. */
  const cek = async (menit, { zona, geser = WIB } = {}) => {
    const jam = new Date(Date.now() - menit * 60_000 + geser).toISOString().slice(0, 19).replaceAll('-', ':').replace('T', ' ');
    const foto = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#888' } }).withExif({
      IFD2: { DateTimeOriginal: jam, ...(zona && { OffsetTimeOriginal: zona }) },
      IFD3: { GPSLatitudeRef: 'S', GPSLatitude: '6/1 12/1 0/1', GPSLongitudeRef: 'E', GPSLongitude: '106/1 48/1 0/1' },
    }).jpeg().toBuffer();
    return validatePhotoLocation(foto, -6.2, 106.8, { maxAgeMinutes: 60, strictMode: true });
  };
  test('foto lama diberi tahu dan ditolak pada mode ketat, foto baru tidak', async () => {
    expect(await cek(180)).toMatchObject({ isLocationMatch: true, isTimestampValid: false, shouldBlock: true, warning: expect.stringContaining('menit yang lalu') });
    expect(await cek(5)).toMatchObject({ isLocationMatch: true, isTimestampValid: true, shouldBlock: false });
  });
  test('zona waktu di foto dipakai bila ada', async () => {
    const WIT = { zona: '+09:00', geser: 9 * 60 * 60 * 1000 };
    expect((await cek(5, WIT)).isTimestampValid).toBe(true);
    expect((await cek(90, WIT)).isTimestampValid).toBe(false);
  });
  test('mode ketat: foto tanpa waktu pengambilan ditolak', async () => {
    const foto = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#888' } }).withExif({
      IFD3: { GPSLatitudeRef: 'S', GPSLatitude: '6/1 12/1 0/1', GPSLongitudeRef: 'E', GPSLongitude: '106/1 48/1 0/1' },
    }).jpeg().toBuffer();
    expect(await validatePhotoLocation(foto, -6.2, 106.8, { maxAgeMinutes: 60, strictMode: true }))
      .toMatchObject({ isValid: false, isTimestampValid: false, shouldBlock: true });
    process.env.PHOTO_STRICT_MODE = 'true';
    try {
      const { res } = await kirim(dataUrl(foto), { latitude: -6.2, longitude: 106.8 });
      expect(res.status).toBe(400);
    } finally {
      delete process.env.PHOTO_STRICT_MODE;
    }
  });
  test('mode ketat: waktu pengambilan di masa depan melewati skew kecil ditolak, skew kecil diterima', async () => {
    expect(await cek(-1, { zona: '+07:00', geser: WIB })).toMatchObject({ isTimestampValid: true, shouldBlock: false });
    expect(await cek(-30, { zona: '+07:00', geser: WIB })).toMatchObject({ isTimestampValid: false, shouldBlock: true });
  });
});
