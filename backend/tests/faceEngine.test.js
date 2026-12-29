const fs = require('fs');
const path = require('path');
const { Worker } = require('worker_threads');
const sharp = require('sharp');
const { bacaWajah, GagalWajah, jarak, BATAS_COCOK, tutup } = require('../services/faceEngine');

jest.setTimeout(60000);
afterAll(tutup);

const berkas = (nama) => fs.readFileSync(path.join(__dirname, 'fixtures', 'wajah', `${nama}.jpg`));
const dataUrl = (buf, mime = 'image/jpeg') => `data:${mime};base64,${buf.toString('base64')}`;
const foto = (...nama) => nama.map((n) => dataUrl(berkas(n)));
const URUT = ['depan', 'kiri', 'kanan'];
const bacaA = () => bacaWajah(foto('a-depan', 'a-kiri', 'a-kanan'), URUT);
const tolak = (janji, kode) => expect(janji).rejects.toMatchObject({ kode, message: expect.any(String) });

test('tiga foto menghasilkan 128 angka, urutan kiri dan kanan bebas', async () => {
  const { angka } = await bacaA();
  expect(angka).toHaveLength(128);
  expect(angka.every(Number.isFinite)).toBe(true);
  const balik = await bacaWajah(foto('a-depan', 'a-kanan', 'a-kiri'), ['depan', 'kanan', 'kiri']);
  expect(balik.angka).toEqual(angka);
});

test('foto tidak tertinggal di memori sharp setelah dibaca', async () => {
  await bacaA();
  expect(sharp.cache().items.current).toBe(0); // berlaku untuk seluruh proses, jadi juga untuk pekerjanya
});

test('orang yang sama cocok, orang lain tidak', async () => {
  const gelap = await sharp(berkas('a-depan')).modulate({ brightness: 0.9 }).jpeg({ quality: 60 }).toBuffer();
  const a = await bacaA();
  const a2 = await bacaWajah([dataUrl(gelap), ...foto('a-kiri', 'a-kanan')], URUT);
  const b = await bacaWajah(foto('b-depan', 'b-kiri', 'b-kanan'), URUT);
  expect(jarak(a.angka, a2.angka)).toBeLessThan(BATAS_COCOK);
  expect(jarak(a.angka, b.angka)).toBeGreaterThan(BATAS_COCOK);
});

test.each([
  ['tanpa wajah', ['kosong', 'a-kiri', 'a-kanan'], 'TIDAK_ADA_WAJAH'],
  ['dua wajah', ['berdua', 'a-kiri', 'a-kanan'], 'LEBIH_DARI_SATU'],
  ['tidak menoleh', ['a-depan', 'a-depan', 'a-depan'], 'ARAH_SALAH'],
  ['kiri dan kanan tertukar', ['a-depan', 'a-kanan', 'a-kiri'], 'ARAH_SALAH'],
  ['tolehan orang lain', ['a-depan', 'b-kiri', 'b-kanan'], 'ORANG_BERBEDA'],
])('%s ditolak', async (_, nama, kode) => {
  await tolak(bacaWajah(foto(...nama), URUT), kode);
});

const rusak = async (gambar) => {
  const janji = bacaWajah(gambar, URUT);
  await expect(janji).rejects.toBeInstanceOf(GagalWajah);
  await tolak(janji, 'GAMBAR_RUSAK');
};
const denganSatu = (gambar) => [gambar, ...foto('a-kiri', 'a-kanan')];

test.each([
  ['jumlah foto salah', foto('a-depan', 'a-kiri')],
  ['bukan daftar', 'a-depan'],
  ['bukan teks', denganSatu({ toString: 'x' })],
  ['bukan data URL', denganSatu('https://example.com/foto.jpg')],
  ['teks yang mengaku JPEG', denganSatu(dataUrl(Buffer.from('bukan gambar')))],
  ['SVG', denganSatu(dataUrl(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'), 'image/svg+xml'))],
  ['SVG yang mengaku JPEG', denganSatu(dataUrl(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>')))],
  ['lebih dari 400 KB', denganSatu(dataUrl(Buffer.concat([berkas('a-depan'), Buffer.alloc(400 * 1024)])))],
])('gambar rusak: %s', (_, gambar) => rusak(gambar));

test('gambar rusak: 8000 x 8000 piksel', async () => {
  const besar = await sharp({ create: { width: 8000, height: 8000, channels: 3, background: '#888' }, limitInputPixels: false }).png().toBuffer();
  expect(besar.length).toBeLessThan(400 * 1024); // yang menolak harus batas piksel, bukan batas ukuran
  await rusak(denganSatu(dataUrl(besar, 'image/png')));
});

test('antrean penuh ditolak dan server tetap menjawab', async () => {
  await bacaA();
  let lalu = Date.now();
  let telat = 0;
  let detakan = 0;
  const ukur = () => {
    telat = Math.max(telat, Date.now() - lalu - 20);
    lalu = Date.now();
    detakan += 1;
  };
  const detak = setInterval(ukur, 20);
  const hasil = await Promise.allSettled(Array.from({ length: 11 }, bacaA));
  clearInterval(detak);
  ukur(); // tanpa ini, server yang macet sampai akhir tidak terukur
  const gagal = hasil.filter((h) => h.status === 'rejected');
  expect(gagal.length).toBeGreaterThanOrEqual(1);
  expect(gagal.map((h) => h.reason.kode)).toEqual(gagal.map(() => 'SIBUK'));
  expect(gagal.length).toBeLessThan(11);
  expect(telat).toBeLessThan(200);
  expect(detakan).toBeGreaterThan(10);
});

test('setelah pekerja mati, bacaan berikutnya memakai pekerja baru', async () => {
  const terputus = tolak(bacaA(), 'SIBUK');
  await tutup();
  await terputus;
  expect((await bacaA()).angka).toHaveLength(128);
});

test('pekerja yang berhenti karena kesalahan menjawab SIBUK lalu diganti', async () => {
  const catat = jest.spyOn(console, 'error').mockImplementation(() => {});
  // arah yang tidak dikenal membuat pekerja melempar kesalahan sungguhan
  await tolak(bacaWajah(foto('a-depan', 'a-kiri', 'a-kanan'), ['depan', 'atas', 'kanan']), 'SIBUK');
  expect(catat).toHaveBeenCalled();
  catat.mockRestore();
  expect((await bacaA()).angka).toHaveLength(128);
});

test('bacaan yang macet 30 detik menghentikan pekerja, menunggu giliran tidak dihitung', async () => {
  await bacaA();
  const catat = jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate'] });
  try {
    const [pertama, kedua] = [bacaA(), bacaA()];
    jest.advanceTimersByTime(20000);
    await pertama;
    jest.advanceTimersByTime(20000);
    expect((await kedua).angka).toHaveLength(128);

    const macet = tolak(bacaA(), 'SIBUK');
    expect(catat).not.toHaveBeenCalled();
    jest.advanceTimersByTime(30000);
    await macet;
    expect(catat).toHaveBeenCalledTimes(1);
  } finally {
    jest.useRealTimers();
    catat.mockRestore();
  }
  expect((await bacaA()).angka).toHaveLength(128);
});

test('tanpa wasm pekerja berhenti, tidak memakai cara lain yang lambat', async () => {
  const utas = new Worker(`
    require('sharp');
    const { tf } = require('@vladmandic/face-api/dist/face-api.node-wasm.js');
    const mesin = tf.engine();
    const asli = mesin.setBackend;
    mesin.setBackend = async () => { await asli.call(mesin, 'cpu'); return false; };
    require(${JSON.stringify(require.resolve('../services/faceWorker'))});
  `, { eval: true });
  const hasil = await new Promise((selesai) => {
    utas.once('error', selesai);
    utas.once('message', selesai);
    setTimeout(() => selesai({ message: 'pekerja tetap jalan' }), 15000).unref();
    utas.postMessage({ id: 1, berkas: [berkas('kosong')], langkah: ['depan'] });
  });
  await utas.terminate();
  expect(hasil.message).toMatch('wasm');
});
