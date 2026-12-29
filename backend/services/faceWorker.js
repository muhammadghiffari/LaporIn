const path = require('path');
const { parentPort } = require('worker_threads');
const sharp = require('sharp');
const wasm = require('@tensorflow/tfjs-backend-wasm');
const faceapi = require('@vladmandic/face-api/dist/face-api.node-wasm.js');

// Tanpa ini sharp menyimpan hasil bacaan terakhir di memori, padahal warga dijanjikan fotonya langsung dibuang.
sharp.cache(false);

const { tf } = faceapi;
const ARAH = {
  depan: (putar) => Math.abs(putar) <= 0.2,
  kiri: (putar) => putar >= 0.3,
  kanan: (putar) => putar <= -0.3,
};

async function muat() {
  const folder = (paket) => path.dirname(require.resolve(`${paket}/package.json`));
  wasm.setWasmPaths(`${folder('@tensorflow/tfjs-backend-wasm')}/dist/`);
  if (!(await tf.setBackend('wasm'))) throw new Error('wasm tidak bisa dipakai');
  await tf.ready();
  const model = path.join(folder('@vladmandic/face-api'), 'model');
  for (const jaringan of ['tinyFaceDetector', 'faceLandmark68Net', 'faceRecognitionNet']) {
    await faceapi.nets[jaringan].loadFromDisk(model);
  }
}

async function piksel(berkas) {
  try {
    const gambar = sharp(berkas, { limitInputPixels: 4096 * 4096 });
    const { format } = await gambar.metadata();
    if (!['jpeg', 'png', 'webp'].includes(format)) return null;
    return await gambar.rotate().resize(640, 640, { fit: 'inside', withoutEnlargement: true })
      .toColourspace('srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true });
  } catch {
    return null;
  }
}

async function baca(berkas, arah) {
  const hasil = await piksel(berkas);
  if (!hasil) return { kode: 'GAMBAR_RUSAK' };
  const { data, info } = hasil;
  const tensor = tf.tensor3d(new Uint8Array(data), [info.height, info.width, 3], 'int32');
  try {
    const semua = await faceapi
      .detectAllFaces(tensor, new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.3 }))
      .withFaceLandmarks()
      .withFaceDescriptors();
    if (semua.length === 0) return { kode: 'TIDAK_ADA_WAJAH' };
    if (semua.length > 1) return { kode: 'LEBIH_DARI_SATU' };
    const p = semua[0].landmarks.positions;
    const putar = ((p[30].x - p[0].x) - (p[16].x - p[30].x)) / (p[16].x - p[0].x);
    if (!ARAH[arah](putar)) return { kode: 'ARAH_SALAH' };
    return { angka: Array.from(semua[0].descriptor) };
  } finally {
    tensor.dispose();
  }
}

async function periksa({ id, berkas, langkah }) {
  const wajah = [];
  for (const [i, isi] of berkas.entries()) {
    const { angka, kode } = await baca(Buffer.from(isi), langkah[i]);
    if (kode) return parentPort.postMessage({ id, kode });
    wajah.push(angka);
  }
  parentPort.postMessage({ id, wajah });
}

// Satu per satu. Kesalahan tak terduga sengaja tidak ditangkap: pekerja mati dan diganti yang baru.
let antrean = muat();
parentPort.on('message', (pesan) => {
  antrean = antrean.then(() => periksa(pesan));
});
