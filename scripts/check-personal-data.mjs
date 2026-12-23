// Gagal bila berkas di repo berisi email selain @example.com, nomor HP Indonesia, kunci 64 hex, atau kata sandi yang ditulis utuh.
// Hanya mencetak nama berkas, baris, dan jenisnya: nilainya tidak boleh masuk log CI.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const POLA = {
  email: /[\w.%+-]+@(?!example\.com\b)[a-z0-9-]+(\.[a-z0-9-]+)*\.(com|net|org|id|io|dev|co|test)\b/i,
  telepon: /(?<![\d.])(\+62|62|0)8[1-9]\d(?:[ -]?\d){6,9}(?![\d.])/,
  // Bentuk kata sandi demo lama (Kata + angka + tanda baca), dan "Password: nilai" di dokumen.
  'kata sandi': /\b[A-Z][A-Za-z]{3,}\d{3,}[!@#$](?![\w{])|password["*`]*\s*:\s*["*`]*(?=[^\s"`]*\d)[^\s"`<${}()\[\],;]{8,}/i,
  'kunci 64 hex': /(?<![0-9a-f])(0x)?[0-9a-f]{64}(?![0-9a-f])/i,
};
const ABAIKAN = /^(\.claude|laporin_app\/(android|ios|macos|linux|windows|web))\/|(^|\/)(package-lock\.json|pubspec\.lock)$/;

export function periksa(teks) {
  return teks.split('\n').flatMap((baris, i) =>
    Object.entries(POLA).filter(([, p]) => p.test(baris)).map(([jenis]) => ({ baris: i + 1, jenis })));
}

if (import.meta.main ?? process.argv[1]?.endsWith('check-personal-data.mjs')) {
  const berkas = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { encoding: 'utf8' }).split('\n')
    .filter((f) => f && !ABAIKAN.test(f));
  let jumlah = 0;
  for (const f of berkas) {
    let isi;
    try { isi = readFileSync(f); } catch { continue; } // baru dihapus
    if (isi.includes(0)) continue; // berkas biner
    for (const { baris, jenis } of periksa(isi.toString('utf8'))) {
      if (jenis === 'kata sandi' && f.startsWith('backend/tests/')) continue; // akun karangan di database sementara
      jumlah++; console.error(`${f}:${baris} ${jenis}`); }
  }
  console.log(jumlah ? `${jumlah} temuan` : `Bersih: ${berkas.length} berkas diperiksa`);
  process.exitCode = jumlah ? 1 : 0;
}
