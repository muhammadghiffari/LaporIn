const express = require('express');
const bcrypt = require('bcryptjs');
const { rateLimit } = require('express-rate-limit');
const prisma = require('../database/prisma');
const { authenticate, requireRole, jawabanMasuk, BATAS_COBA, batasiAkun } = require('../middleware/auth');
const { bacaWajah, GagalWajah } = require('../services/faceEngine');
const { PERSETUJUAN, tersedia, generasiSaatIni, buatTantangan, ambilTantangan, hapusKedaluwarsa, simpanWajah, hapusWajah, cariPemilik } = require('../services/faceService');

const router = express.Router();
const hanyaWarga = [authenticate, requireRole(['warga'])];
const HABIS = { error: 'Waktu pemeriksaan wajah habis. Mulai lagi.' };

// Server yang sibuk (503) bukan kesalahan orang yang mencoba.
const BATAS_GAGAL = { ...BATAS_COBA, skipSuccessfulRequests: true, requestWasSuccessful: (req, res) => res.statusCode < 400 || res.statusCode === 503 };
const batasiAlamat = rateLimit({ ...BATAS_GAGAL, limit: 30 });
// Dihitung juga untuk email tanpa akun, supaya jawabannya tidak membedakan. Kolom email paling panjang 255.
const PER_EMAIL = {
  ...BATAS_GAGAL, limit: 5,
  keyGenerator: ({ body: { email } }) => (typeof email === 'string' ? email.toLowerCase().slice(0, 255) : 'bukan-teks'),
};
const batasiEmail = rateLimit(PER_EMAIL);
// Tanpa ini 5 kali per 15 menit masih berarti 480 tebakan sehari.
const batasiEmailSehari = rateLimit({
  ...PER_EMAIL, limit: 20, windowMs: 24 * 60 * 60 * 1000,
  message: { error: 'Terlalu banyak percobaan dengan wajah. Gunakan password, atau coba lagi besok.' },
});
const batasiMulai = rateLimit({ ...BATAS_COBA, limit: 60 });
// Yang berhasil juga dihitung: satu akun tidak boleh memenuhi antrean atau menggusur tantangan orang lain.
const batasiDaftar = batasiAkun(10);

const perluKunci = (req, res, next) => (tersedia() ? next() : res.status(503).json({ error: 'Masuk dengan wajah tidak tersedia. Gunakan password.' }));

const jalankan = (kerja) => async (req, res) => {
  try {
    await kerja(req, res);
  } catch (error) {
    if (error instanceof GagalWajah) return res.status(error.kode === 'SIBUK' ? 503 : 400).json({ error: error.message });
    // Pesan Prisma bisa memuat email atau data wajah, jadi hanya kodenya yang dicatat.
    console.error('[Wajah] Error:', error.code ?? error.name);
    res.status(500).json({ error: 'Pemeriksaan wajah gagal. Gunakan password.' });
  }
};

const keadaan = (baris) => ({
  aktif: Boolean(baris),
  disetujui_pada: baris?.consentAt ?? null,
  versi: baris?.consentVersion ?? null,
  sampai: baris?.expiresAt ?? null,
});

router.get('/', hanyaWarga, jalankan(async (req, res) => {
  await hapusKedaluwarsa();
  const baris = await prisma.faceCredential.findFirst({
    where: { userId: req.user.userId, expiresAt: { gt: new Date() } },
  });
  res.json({ tersedia: tersedia(), ...keadaan(baris), persetujuan: PERSETUJUAN });
}));

router.post('/enroll/start', hanyaWarga, perluKunci, batasiAlamat, batasiDaftar, jalankan(async (req, res) => {
  const { password, setuju, dewasa, versi } = req.body;
  if (setuju !== true) return res.status(400).json({ error: 'Persetujuan wajib diberikan' });
  if (dewasa !== true) return res.status(400).json({ error: 'Masuk dengan wajah hanya untuk usia 18 tahun ke atas' });
  if (versi !== PERSETUJUAN.versi) return res.status(400).json({ error: 'Teks persetujuan sudah berubah. Muat ulang halaman dan baca lagi.' });
  const { userId } = req.user;
  // Generasi dicatat sebelum menunggu database dan bcrypt, supaya hapusWajah di tengah pemeriksaan tidak lolos.
  const generasiAwal = generasiSaatIni(userId);
  const { passwordHash } = await prisma.user.findUnique({ where: { id: userId }, select: { passwordHash: true } });
  if (typeof password !== 'string' || !(await bcrypt.compare(password, passwordHash))) {
    return res.status(400).json({ error: 'Password tidak benar' }); // bukan 401: itu tanda sesi habis
  }
  const tantangan = buatTantangan({ userId, passwordHash, disetujui: new Date() }, generasiAwal);
  if (!tantangan) return res.status(409).json({ error: 'Akun Anda berubah saat wajah didaftarkan. Mulai lagi.' });
  res.json(tantangan);
}));

router.post('/enroll', hanyaWarga, perluKunci, jalankan(async (req, res) => {
  const tantangan = ambilTantangan(req.body.id, req.user.userId);
  if (!tantangan) return res.status(400).json(HABIS);
  const { angka } = await bacaWajah(req.body.gambar, tantangan.langkah);
  const baris = await simpanWajah(tantangan, angka);
  if (!baris) return res.status(409).json({ error: 'Akun Anda berubah saat wajah didaftarkan. Mulai lagi.' });
  res.json(keadaan(baris));
}));

// Tanpa perluKunci: data wajah harus selalu bisa dihapus.
router.delete('/', hanyaWarga, jalankan(async (req, res) => {
  await hapusWajah(req.user.userId);
  res.json({ aktif: false });
}));

router.post('/login/start', perluKunci, batasiMulai, (req, res) => res.json(buatTantangan({})));

router.post('/login', perluKunci, batasiAlamat, batasiEmail, batasiEmailSehari, jalankan(async (req, res) => {
  const { email, id, gambar } = req.body;
  if (typeof email !== 'string' || !email) return res.status(400).json({ error: 'Email wajib diisi' });
  const tantangan = ambilTantangan(id);
  if (!tantangan) return res.status(400).json(HABIS);
  // Gambar dibaca sebelum akun dicari, supaya lamanya jawaban tidak menunjukkan apakah akun itu ada.
  const { angka } = await bacaWajah(gambar, tantangan.langkah);
  const user = await cariPemilik(email, angka);
  if (!user) return res.status(401).json({ error: 'Wajah tidak cocok atau masuk dengan wajah belum aktif. Gunakan password.' });
  res.json(jawabanMasuk(user));
}));

module.exports = router;
