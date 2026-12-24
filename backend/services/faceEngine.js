const path = require('path');
const { Worker } = require('worker_threads');
// Utas utama harus memuat sharp dulu, kalau tidak pekerja bisa gagal memuatnya lagi setelah dimatikan.
require('sharp');

const BATAS_COCOK = 0.5;
const BATAS_PUTAR = 0.6;
const BATAS_KB = 400;
const BATAS_ANTRE = 10;
const BATAS_WAKTU = 30 * 1000;

const PESAN = {
  GAMBAR_RUSAK: 'Gambar dari kamera tidak bisa dibaca',
  TIDAK_ADA_WAJAH: 'Wajah tidak terlihat. Pastikan cahaya cukup dan wajah ada di tengah',
  LEBIH_DARI_SATU: 'Terlihat lebih dari satu wajah. Pastikan hanya Anda di depan kamera',
  ARAH_SALAH: 'Arah kepala belum sesuai petunjuk',
  ORANG_BERBEDA: 'Wajah di ketiga gambar tidak sama',
  SIBUK: 'Pemeriksaan wajah sedang sibuk. Coba lagi atau masuk dengan kata sandi',
};

class GagalWajah extends Error {
  constructor(kode) {
    super(PESAN[kode]);
    this.kode = kode;
  }
}

const jarak = (a, b) => Math.hypot(...a.map((x, i) => x - b[i]));

let pekerja = null;

function mulai() {
  const utas = new Worker(path.join(__dirname, 'faceWorker.js'));
  const menunggu = new Map();
  let batas;
  // Dihitung ulang setiap satu bacaan selesai, supaya waktu menunggu giliran tidak ikut terhitung.
  const awasi = () => {
    clearTimeout(batas);
    if (menunggu.size) {
      batas = setTimeout(() => {
        console.error('Mesin wajah dihentikan: satu bacaan lebih dari 30 detik');
        utas.terminate();
      }, BATAS_WAKTU);
    }
  };
  utas.on('message', ({ id, wajah, kode }) => {
    const { resolve, reject } = menunggu.get(id);
    menunggu.delete(id);
    awasi();
    if (kode) reject(new GagalWajah(kode));
    else resolve(wajah);
  });
  utas.on('error', (err) => console.error('Mesin wajah berhenti:', err.message));
  utas.on('exit', () => {
    clearTimeout(batas);
    if (pekerja?.utas === utas) pekerja = null;
    for (const { reject } of menunggu.values()) reject(new GagalWajah('SIBUK'));
  });
  utas.unref(); // harus setelah on('message'), yang membuat utas menahan proses lagi
  return { utas, menunggu, awasi, nomor: 0 };
}

async function bacaWajah(gambar, langkah) {
  if (!Array.isArray(gambar) || gambar.length !== langkah.length) throw new GagalWajah('GAMBAR_RUSAK');
  const berkas = gambar.map((url) => {
    const cocok = typeof url === 'string' && /^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(url);
    const isi = cocok && Buffer.from(cocok[1], 'base64');
    if (!isi || isi.length > BATAS_KB * 1024) throw new GagalWajah('GAMBAR_RUSAK');
    return isi;
  });

  pekerja ??= mulai();
  const { utas, menunggu, awasi } = pekerja;
  if (menunggu.size >= BATAS_ANTRE) throw new GagalWajah('SIBUK');
  const id = ++pekerja.nomor;
  const wajah = await new Promise((resolve, reject) => {
    menunggu.set(id, { resolve, reject });
    if (menunggu.size === 1) awasi();
    utas.postMessage({ id, berkas, langkah });
  });

  const [depan, ...putar] = wajah;
  if (putar.some((angka) => jarak(depan, angka) > BATAS_PUTAR)) throw new GagalWajah('ORANG_BERBEDA');
  return { angka: depan };
}

async function tutup() {
  const lama = pekerja;
  pekerja = null;
  await lama?.utas.terminate();
}

module.exports = { bacaWajah, GagalWajah, jarak, BATAS_COCOK, BATAS_PUTAR, tutup };
