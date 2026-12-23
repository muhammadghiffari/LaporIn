const sharp = require('sharp');

const BATAS_MB = 5;
const FORMAT = ['jpeg', 'png', 'webp'];

class PhotoError extends Error {}

/**
 * Foto diperiksa dari isinya, bukan dari namanya, lalu ditulis ulang.
 * Penulisan ulang membuang lokasi GPS, data kamera, dan sisa byte lain.
 */
async function cleanPhoto(dataUrl) {
  const cocok = /^data:image\/[\w.+-]+;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl ?? '');
  if (!cocok) throw new PhotoError('Foto harus berupa berkas gambar JPEG, PNG, atau WebP');
  const asli = Buffer.from(cocok[1], 'base64');
  if (asli.length > BATAS_MB * 1024 * 1024) throw new PhotoError(`Ukuran foto maksimal ${BATAS_MB} MB`);
  try {
    const gambar = sharp(asli, { limitInputPixels: 50_000_000 });
    const { format } = await gambar.metadata();
    if (!FORMAT.includes(format)) throw new Error('format');
    const bersih = await gambar.rotate().toFormat(format).toBuffer();
    return `data:image/${format};base64,${bersih.toString('base64')}`;
  } catch {
    throw new PhotoError('Berkas bukan gambar JPEG, PNG, atau WebP yang utuh');
  }
}

module.exports = { cleanPhoto, PhotoError };
