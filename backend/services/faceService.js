const crypto = require('crypto');
const prisma = require('../database/prisma');
const { cariAkun } = require('../utils/email');
const { jarak, BATAS_COCOK } = require('./faceEngine');

const PERSETUJUAN = {
  versi: '2026-12-24',
  judul: 'Masuk dengan wajah',
  isi: [
    'Yang disimpan: 128 angka yang menggambarkan wajah Anda, dalam bentuk terkunci (terenkripsi), beserta waktu dan versi persetujuan ini. Foto tidak disimpan. Tiga foto dari kamera dikirim ke server kami, diperiksa di sana, lalu langsung dibuang.',
    'Untuk apa: hanya untuk memeriksa bahwa Anda yang masuk ke akun ini. Angka itu tidak dikirim ke pihak lain.',
    'Masa berlaku: 12 bulan; data dapat digunakan sampai 12 bulan. Setelah lewat 12 bulan, data kedaluwarsa ditolak saat login dan oleh GET /auth/face, lalu dibersihkan saat server mulai dan setiap 24 jam selama server berjalan; pembersihan bisa tertunda bila server mati atau database gagal. Terhapus lebih cepat bila Anda mematikannya, mengganti password, menjadi pengurus, verifikasi akun Anda dicabut, atau akun Anda dihapus.',
    'Cara menghapus: buka Pengaturan, bagian Masuk dengan wajah, lalu tekan "Matikan dan hapus data wajah".',
    'Batasnya: pemeriksaan ini tidak menghentikan semua penipuan. Video, foto dari beberapa arah, topeng, atau orang yang sangat mirip bisa lolos. Password tetap bisa dipakai kapan saja.',
  ],
};
const LANGKAH = [['depan', 'kiri', 'kanan'], ['depan', 'kanan', 'kiri'], ['depan', 'kiri', 'depan'], ['depan', 'kanan', 'depan']];
const UMUR_TANTANGAN = 90 * 1000;
const TANTANGAN_MAKS = 1000;

const tersedia = () => Boolean(process.env.FACE_SECRET?.trim());

const kunci = () => crypto.createHash('sha256').update(process.env.FACE_SECRET).digest();
/** Terikat pada pemiliknya: data yang disalin ke akun lain tidak bisa dibuka. */
const pemilik = (userId) => Buffer.from(`wajah:${userId}`);

/** Susunan: IV 12 byte, tanda pemeriksa 16 byte, lalu angkanya. */
function kunciAngka(angka, userId) {
  const iv = crypto.randomBytes(12);
  const sandi = crypto.createCipheriv('aes-256-gcm', kunci(), iv).setAAD(pemilik(userId));
  const isi = Buffer.concat([sandi.update(Buffer.from(Float32Array.from(angka).buffer)), sandi.final()]);
  return Buffer.concat([iv, sandi.getAuthTag(), isi]);
}

/** null bila datanya rusak, disalin dari akun lain, atau kuncinya sudah diganti. */
function bukaAngka(data, userId) {
  try {
    const b = Buffer.from(data);
    const sandi = crypto.createDecipheriv('aes-256-gcm', kunci(), b.subarray(0, 12), { authTagLength: 16 })
      .setAAD(pemilik(userId)).setAuthTag(b.subarray(12, 28));
    const isi = Buffer.concat([sandi.update(b.subarray(28)), sandi.final()]);
    return Array.from({ length: isi.length / 4 }, (_, i) => isi.readFloatLE(i * 4));
  } catch {
    return null;
  }
}

// shortcut: tantangan, pembatalan, dan hitungan batas percobaan di face.routes.js hanya ada di memori satu proses server, pindahkan ke database bila servernya lebih dari satu
const tantangan = new Map();
const generasi = new Map();
const generasiSaatIni = (userId) => generasi.get(userId) ?? 0;

function batalkanPendaftaran(userId) {
  for (const [id, isi] of tantangan) {
    if (isi.userId === userId) tantangan.delete(id);
  }
  generasi.set(userId, generasiSaatIni(userId) + 1);
}

function buatTantangan(isi, generasiAwal) {
  if (isi.userId !== undefined && generasiAwal !== generasiSaatIni(isi.userId)) return null;
  for (const [id, { sampai }] of tantangan) {
    if (sampai > Date.now() && tantangan.size < TANTANGAN_MAKS) break;
    tantangan.delete(id);
  }
  const id = crypto.randomUUID();
  const langkah = LANGKAH[crypto.randomInt(LANGKAH.length)];
  const data = { ...isi, langkah, sampai: Date.now() + UMUR_TANTANGAN };
  if (isi.userId !== undefined) data.generasi = generasiAwal;
  tantangan.set(id, data);
  return { id, langkah };
}

/** Langsung dihapus, jadi dua permintaan bersamaan tidak bisa memakai tantangan yang sama. userId kosong berarti untuk masuk. */
function ambilTantangan(id, userId) {
  const isi = tantangan.get(id);
  tantangan.delete(id);
  return isi && isi.sampai > Date.now() && isi.userId === userId ? isi : null;
}

const hapusKedaluwarsa = () => prisma.faceCredential.deleteMany({ where: { expiresAt: { lte: new Date() } } });

/** null bila akunnya berubah atau pendaftaran dibatalkan sejak passwordnya diperiksa. */
function simpanWajah({ userId, passwordHash, disetujui, generasi: generasiTantangan }, angka) {
  const expiresAt = new Date(disetujui);
  expiresAt.setMonth(expiresAt.getMonth() + 12);
  const isi = { data: kunciAngka(angka, userId), consentAt: disetujui, consentVersion: PERSETUJUAN.versi, expiresAt };
  return prisma.$transaction(async (tx) => {
    // Baris akun dikunci supaya ganti password, peran, atau hapus wajah tidak bisa menyelip sebelum data wajah tersimpan.
    const akun = await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} AND role = 'warga' AND is_verified AND password_hash = ${passwordHash} FOR UPDATE`;
    if (!akun.length || generasiTantangan !== generasiSaatIni(userId)) return null;
    return tx.faceCredential.upsert({ where: { userId }, create: { userId, ...isi }, update: isi });
  });
}

async function hapusWajah(userId) {
  batalkanPendaftaran(userId);
  await prisma.$transaction(async (tx) => {
    // Urutan kunci sama dengan simpanWajah: transaksi simpan yang sudah berjalan selesai dulu, lalu barisnya dihapus.
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
    await tx.faceCredential.deleteMany({ where: { userId } });
  });
}

/** Akun yang cocok, atau null tanpa alasan supaya keberadaan akun tidak bocor. */
async function cariPemilik(email, angka) {
  await hapusKedaluwarsa();
  const akun = await cariAkun(email);
  const baris = await prisma.faceCredential.findFirst({
    where: { userId: akun?.id ?? -1, expiresAt: { gt: new Date() }, user: { role: 'warga', isVerified: true } }, include: { user: true },
  });
  const tersimpan = baris && bukaAngka(baris.data, baris.userId);
  return tersimpan && jarak(tersimpan, angka) <= BATAS_COCOK ? baris.user : null;
}

module.exports = { PERSETUJUAN, tersedia, generasiSaatIni, buatTantangan, ambilTantangan, hapusKedaluwarsa, simpanWajah, hapusWajah, cariPemilik };
