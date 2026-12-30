const crypto = require('crypto');
const prisma = require('../database/prisma');
const { cariAkun } = require('../utils/email');
const { sidikSandi } = require('../middleware/auth');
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
const SISA_BACA = 5 * 60 * 1000;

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

const pilihLangkah = () => LANGKAH[crypto.randomInt(LANGKAH.length)];

/**
 * Untuk masuk (tanpa userId) langsung bisa dipakai. Untuk mendaftar, barisnya dibuat sebelum password diperiksa dan
 * baru bisa dipakai setelah terbitkanTantangan, supaya hapusWajah di tengah pemeriksaan membatalkannya.
 */
async function buatTantangan(userId) {
  // Yang baru lewat dibiarkan sebentar: pendaftaran yang gambarnya sedang dibaca masih memerlukan barisnya.
  await prisma.faceChallenge.deleteMany({ where: { expiresAt: { lte: new Date(Date.now() - SISA_BACA) } } });
  const id = crypto.randomUUID();
  const langkah = pilihLangkah();
  await prisma.faceChallenge.create({
    data: { id, userId, langkah: langkah.join(), expiresAt: new Date(Date.now() + UMUR_TANTANGAN) },
  });
  return { id, langkah };
}

/** false bila tantangannya sudah dibatalkan. */
async function terbitkanTantangan(id, userId, passwordHash) {
  const { count } = await prisma.faceChallenge.updateMany({ where: { id }, data: { sidik: sidikSandi({ id: userId, passwordHash }), consentAt: new Date(Date.now()) } });
  return count === 1;
}

const buangTantangan = (id) => prisma.faceChallenge.deleteMany({ where: { id } });

/** Hanya berlaku sekali, juga untuk dua permintaan bersamaan di salinan yang berbeda. userId kosong berarti untuk masuk. */
async function ambilTantangan(id, userId) {
  if (typeof id !== 'string') return null; // objek akan dibaca Prisma sebagai saringan
  let baris;
  try {
    baris = await prisma.faceChallenge.update({ where: { id, used: false }, data: { used: true } });
  } catch (error) {
    if (error.code === 'P2025') return null;
    throw error;
  }
  const sah = baris.expiresAt > Date.now() && baris.userId === (userId ?? null) && (userId === undefined || baris.sidik);
  // Tantangan pendaftaran yang sah disimpan sampai simpanWajah, sebagai tanda belum dibatalkan.
  if (!sah || userId === undefined) await buangTantangan(id);
  if (!sah) return null;
  return { id, userId, sidik: baris.sidik, disetujui: baris.consentAt, langkah: baris.langkah.split(',') };
}

const hapusKedaluwarsa = () => prisma.faceCredential.deleteMany({ where: { expiresAt: { lte: new Date() } } });

/** null bila akunnya berubah atau pendaftaran dibatalkan sejak passwordnya diperiksa. */
function simpanWajah({ id, userId, sidik, disetujui }, angka) {
  const expiresAt = new Date(disetujui);
  expiresAt.setMonth(expiresAt.getMonth() + 12);
  const isi = { data: kunciAngka(angka, userId), consentAt: disetujui, consentVersion: PERSETUJUAN.versi, expiresAt };
  return prisma.$transaction(async (tx) => {
    // Baris akun dikunci supaya ganti password, peran, atau hapus wajah tidak bisa menyelip sebelum data wajah tersimpan.
    const [akun] = await tx.$queryRaw`SELECT password_hash FROM users WHERE id = ${userId} AND role = 'warga' AND is_verified FOR UPDATE`;
    if (!akun || sidikSandi({ id: userId, passwordHash: akun.password_hash }) !== sidik) return null;
    // Barisnya sudah tidak ada bila data wajah dihapus setelah pendaftaran dimulai.
    const { count } = await tx.faceChallenge.deleteMany({ where: { id, userId } });
    if (!count) return null;
    return tx.faceCredential.upsert({ where: { userId }, create: { userId, ...isi }, update: isi });
  });
}

async function hapusWajah(userId) {
  await prisma.$transaction(async (tx) => {
    // Urutan kunci sama dengan simpanWajah: transaksi simpan yang sudah berjalan selesai dulu, lalu barisnya dihapus.
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
    await tx.faceChallenge.deleteMany({ where: { userId } });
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

module.exports = { PERSETUJUAN, tersedia, buatTantangan, terbitkanTantangan, buangTantangan, ambilTantangan, hapusKedaluwarsa, simpanWajah, hapusWajah, cariPemilik };
