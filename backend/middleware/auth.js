const crypto = require('crypto');
const { rateLimit } = require('express-rate-limit');
const { simpanan } = require('../utils/batasDatabase');
const jwt = require('jsonwebtoken');
const prisma = require('../database/prisma');

/** Ikut berubah saat password diganti atau pemiliknya keluar, jadi token lama berhenti berlaku. Hash passwordnya tidak bisa dibaca dari sini. */
const sidikSandi = ({ id, passwordHash, tokenVersion }) => crypto.createHmac('sha256', process.env.JWT_SECRET)
  .update(`sandi:${id}:${passwordHash}${tokenVersion ? `:${tokenVersion}` : ''}`).digest('base64url'); // versi 0 ditulis kosong: token lama tetap berlaku

/** Token -> { userId, role, rtRw, isVerified, sandi } dari database, atau null. Peran di dalam token tidak dipercaya. */
async function userFromToken(token) {
  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return null;
  }
  const user = await prisma.user.findUnique({
    where: { id: decoded.userId }, select: { id: true, role: true, rtRw: true, isVerified: true, passwordHash: true, tokenVersion: true },
  });
  if (!user || decoded.sandi !== sidikSandi(user)) return null;
  return { userId: user.id, role: user.role, rtRw: user.rtRw, isVerified: user.isVerified, sandi: decoded.sandi, exp: decoded.exp };
}

const belumDiverifikasi = (user) => user.role === 'warga' && !user.isVerified;

const buatToken = (user) => jwt.sign({ userId: user.id, sandi: sidikSandi(user) }, process.env.JWT_SECRET, { expiresIn: '7d' });

/** Jawaban yang sama untuk masuk dengan password dan dengan wajah. */
const jawabanMasuk = (user) => ({
  token: buatToken(user),
  user: { id: user.id, email: user.email, name: user.name, role: user.role, rt_rw: user.rtRw },
});

const BATAS_COBA = {
  windowMs: 15 * 60 * 1000, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Terlalu banyak percobaan. Coba lagi 15 menit lagi.' },
};

/** Batas per akun, jadi dipasang sesudah authenticate. */
const batasiAkun = (limit, lain) => rateLimit({ ...BATAS_COBA, limit, keyGenerator: (req) => String(req.user.userId), ...lain });
const SEHARI = 24 * 60 * 60 * 1000;
/** Dihitung bersama untuk formulir dan chat: satu laporan bisa menyimpan foto 5 MB. */
const batasiLaporan = [
  batasiAkun(20, { store: simpanan('laporan-15m') }),
  batasiAkun(50, { windowMs: SEHARI, store: simpanan('laporan-hari'), message: { error: 'Batas 50 laporan hari ini sudah tercapai. Coba lagi besok.' } }),
];

const authenticate = async (req, res, next) => {
  try {
    const token = req.headers.authorization?.split(' ')[1];
    if (!token) return res.status(401).json({ error: 'Sesi Anda berakhir. Silakan masuk lagi.' });
    const user = await userFromToken(token);
    if (!user) return res.status(401).json({ error: 'Sesi Anda berakhir. Silakan masuk lagi.' });
    if (belumDiverifikasi(user)) {
      return res.status(403).json({ error: 'Akun Anda belum diverifikasi oleh Admin RT/RW.', requiresVerification: true });
    }
    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
};

const requireRole = (roles) => {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Anda tidak punya izin untuk tindakan ini.' });
    }
    next();
  };
};

module.exports = { authenticate, requireRole, userFromToken, sidikSandi, buatToken, belumDiverifikasi, jawabanMasuk, BATAS_COBA, batasiAkun, batasiLaporan, SEHARI };

