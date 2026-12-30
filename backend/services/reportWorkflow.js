/**
 * Satu tempat aturan alur laporan: siapa boleh berbuat apa, dari status mana, dan penulisannya.
 * Semua mutasi memakai kunci antrean yang sama dengan penulis catatan anti-ubah.
 */
const crypto = require('crypto');
const prisma = require('../database/prisma');
const { rapikanRtRw } = require('../utils/permissions');
const { appendEntry, KUNCI_ANTREAN } = require('./ledgerService');
const { cleanPhoto, PhotoError } = require('./photoService');
const { canUseBlockchain, logReportToBlockchain } = require('./blockchainService');
const { LaporanDitolak } = require('./reportService');

const ADMIN = ['admin', 'admin_sistem'];
const RT = ['ketua_rt', 'sekretaris_rt', 'sekretaris'];
const PENGURUS = ['pengurus'];

const AKSI = {
  accept: { dari: ['pending'], ke: 'in_progress', peran: [...RT, 'admin_rw', ...ADMIN], wajibCatatan: false },
  reject: { dari: ['pending', 'in_progress'], ke: 'rejected', peran: [...RT, 'admin_rw', ...ADMIN], wajibCatatan: true },
  escalate: { dari: ['pending', 'in_progress'], ke: null, peran: [...RT, ...ADMIN], wajibCatatan: true },
  work_done: { dari: ['in_progress'], ke: 'awaiting_verification', peran: [...PENGURUS, ...ADMIN], wajibCatatan: false },
  verify_done: { dari: ['awaiting_verification'], ke: 'resolved', peran: [...RT, 'admin_rw', ...ADMIN], wajibCatatan: false },
  verify_not_done: { dari: ['awaiting_verification'], ke: 'in_progress', peran: [...RT, 'admin_rw', ...ADMIN], wajibCatatan: true },
};
const AKSI_SAH = Object.keys(AKSI);
const MAKS_CATATAN = 1000;
const MAKS_FOTO_BERSIH = 3 * 1024 * 1024;

const galat = (pesan, status = 400, rincian = {}) => new LaporanDitolak(pesan, status, rincian);
const rtPelapor = (laporan) => laporan?.user?.rtRw ?? laporan?.rtRw ?? null;
const rtSama = (a, b) => {
  const rapiA = rapikanRtRw(a);
  const rapiB = rapikanRtRw(b);
  return !!rapiA && !!rapiB && rapiA === rapiB;
};
const rwSama = (a, b) => {
  const rapiA = rapikanRtRw(a);
  const rapiB = rapikanRtRw(b);
  return !!rapiA && !!rapiB && rapiA.split('/')[1] === rapiB.split('/')[1];
};
const idAktor = (aktor) => aktor?.id ?? aktor?.userId;

/** Hak bertindak TIDAK memakai jalan pintas pemilik; hak lihat tetap di reportAccess.js. */
function bolehBertindak(aktor, laporan) {
  if (!aktor || !laporan) return false;
  if (ADMIN.includes(aktor.role)) return true;
  const rtLaporan = rtPelapor(laporan);
  if (!aktor.rtRw || !rtLaporan) return false;
  if (RT.includes(aktor.role) || PENGURUS.includes(aktor.role)) return rtSama(aktor.rtRw, rtLaporan);
  if (aktor.role === 'admin_rw') return rwSama(aktor.rtRw, rtLaporan) && laporan.escalatedAt != null;
  return false;
}

/** Pembatalan punya aturannya sendiri, tidak ikut melebar ke RT/RW. */
function bolehBatal(aktor, laporan) {
  if (!aktor || !laporan) return false;
  if (ADMIN.includes(aktor.role)) return true;
  if (aktor.role === 'warga') return laporan.userId === idAktor(aktor);
  if (aktor.role === 'pengurus') return rtSama(aktor.rtRw, rtPelapor(laporan));
  return false;
}

/** Daftar aksi yang boleh ditampilkan untuk aktor pada keadaan laporan ini. */
function allowedActions(aktor, laporan) {
  if (!bolehBertindak(aktor, laporan)) return [];
  return AKSI_SAH.filter((nama) => {
    const aturan = AKSI[nama];
    if (!aturan.peran.includes(aktor.role)) return false;
    if (!aturan.dari.includes(laporan.status)) return false;
    if (nama === 'escalate' && laporan.escalatedAt != null) return false;
    return true;
  });
}

function periksaCatatan(notes, wajib) {
  if (notes != null && typeof notes !== 'string') throw galat('Catatan harus berupa teks');
  const catatan = typeof notes === 'string' ? notes.trim() : '';
  if (catatan.length > MAKS_CATATAN) throw galat('Catatan maksimal 1000 huruf');
  if (wajib && !catatan) throw galat('Alasan atau catatan wajib diisi');
  return catatan || null;
}

function titipkanKeJaringanUji(entry, historyId) {
  if (!canUseBlockchain()) return;
  logReportToBlockchain(entry.reportId, entry.status, entry.hash)
    .then((txHash) => txHash && prisma.reportStatusHistory.update({ where: { id: historyId }, data: { blockchainTxHash: txHash } }))
    .catch((e) => console.error('[Blockchain] Gagal menitipkan hash:', e.message));
}

async function kunciAkunLaporan(tx, actorId, reportId) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${KUNCI_ANTREAN})`;
  const pemilik = await tx.report.findUnique({ where: { id: reportId }, select: { userId: true } });
  if (!pemilik) throw galat('Laporan tidak ditemukan.', 404);
  await tx.$queryRaw`
    SELECT id FROM users WHERE id IN (${actorId}, ${pemilik.userId}) ORDER BY id FOR SHARE
  `;
}

/**
 * Menjalankan satu aksi alur. `revision` = id riwayat terakhir yang dilihat klien (kecuali adaptor lama).
 * Foto diproses SEBELUM transaksi, sesudah pemeriksaan awal peran dan wilayah lulus.
 */
async function jalankanAksi({ actorId, reportId, action, notes, photo, revision, tanpaRevisi = false }) {
  if (!AKSI_SAH.includes(action)) throw galat('Aksi tidak dikenal');
  const aturan = AKSI[action];
  if (!tanpaRevisi && (!Number.isInteger(revision) || revision < 0)) {
    throw galat('revision wajib dikirim sebagai id riwayat terakhir');
  }

  let fotoBersih = null;
  if (action === 'work_done') {
    const aktor = await prisma.user.findUnique({ where: { id: actorId }, select: { role: true, rtRw: true } });
    if (!aktor || !aturan.peran.includes(aktor.role)) throw galat('Anda tidak memiliki izin untuk aksi ini', 403);
    const laporan = await prisma.report.findUnique({
      where: { id: reportId }, select: { escalatedAt: true, user: { select: { rtRw: true } } },
    });
    if (!laporan) throw galat('Laporan tidak ditemukan.', 404);
    if (!bolehBertindak(aktor, laporan)) throw galat('Anda tidak memiliki akses ke laporan ini', 403);
    if (typeof photo !== 'string' || !photo) throw galat('Foto bukti wajib dilampirkan');
    try {
      fotoBersih = await cleanPhoto(photo);
    } catch (e) {
      if (e instanceof PhotoError) throw galat(e.message, e.status ?? 400);
      throw e;
    }
    const ukuran = Buffer.from(fotoBersih.slice(fotoBersih.indexOf(',') + 1), 'base64').length;
    if (ukuran > MAKS_FOTO_BERSIH) throw galat('Ukuran foto bukti maksimal 3 MB', 413);
  } else if (photo != null && photo !== '') {
    throw galat('Foto hanya boleh dilampirkan pada aksi work_done');
  }

  const hasil = await prisma.$transaction(async (tx) => {
    await kunciAkunLaporan(tx, actorId, reportId);
    const aktor = await tx.user.findUnique({
      where: { id: actorId }, select: { id: true, role: true, rtRw: true, isVerified: true },
    });
    if (!aktor) throw galat('Sesi Anda berakhir. Silakan masuk lagi.', 401);
    if (aktor.role === 'warga' && !aktor.isVerified) {
      throw galat('Akun Anda belum diverifikasi oleh Admin RT/RW.', 403, { requiresVerification: true });
    }
    const laporan = await tx.report.findUnique({
      where: { id: reportId }, omit: { completionPhoto: true }, include: { user: { select: { id: true, name: true, email: true, rtRw: true } } },
    });
    if (!laporan) throw galat('Laporan tidak ditemukan.', 404);
    if (!bolehBertindak(aktor, laporan)) throw galat('Anda tidak memiliki akses ke laporan ini', 403);
    const terakhir = await tx.reportStatusHistory.findFirst({
      where: { reportId }, orderBy: { id: 'desc' }, select: { id: true },
    });
    if (!tanpaRevisi && revision !== (terakhir?.id ?? 0)) throw galat('Laporan sudah berubah, muat ulang.', 409);
    if (!aturan.dari.includes(laporan.status)) {
      throw galat(`Aksi ${action} tidak bisa dijalankan pada status ${laporan.status}`, 400);
    }
    if (!aturan.peran.includes(aktor.role)) throw galat('Anda tidak memiliki izin untuk aksi ini', 403);
    if (action === 'escalate' && laporan.escalatedAt != null) throw galat('Laporan sudah pernah diteruskan ke RW', 409);
    const catatan = periksaCatatan(notes, aturan.wajibCatatan);

    const waktu = new Date();
    const statusBaru = aturan.ke ?? laporan.status;
    const data = { status: statusBaru };
    let photoHash = null;
    if (action === 'escalate') data.escalatedAt = waktu;
    if (action === 'work_done') {
      if (!fotoBersih) throw galat('Foto bukti wajib dilampirkan');
      data.completionPhoto = fotoBersih;
      photoHash = crypto.createHash('sha256').update(fotoBersih).digest('hex');
    }
    const baru = await tx.report.update({
      where: { id: reportId }, data,
      omit: { completionPhoto: true },
      include: { user: { select: { id: true, name: true, email: true, rtRw: true } } },
    });
    const history = await tx.reportStatusHistory.create({
      data: { reportId, status: statusBaru, action, notes: catatan, photoHash, updatedBy: actorId, createdAt: waktu },
    });
    const entry = await appendEntry(tx, baru, actorId, catatan, { action, photoHash, createdAt: waktu });
    return { laporan: baru, aktor, history, entry, oldStatus: laporan.status, action, revision: history.id };
  });
  titipkanKeJaringanUji(hasil.entry, hasil.history.id);
  return hasil;
}

/** Pembatalan: aturan sendiri, transaksi dan kunci yang sama dengan aksi alur. */
async function batalkanLaporan({ actorId, reportId, reason }) {
  if (reason != null && (typeof reason !== 'string' || reason.trim().length > MAKS_CATATAN)) {
    throw galat('Alasan pembatalan maksimal 1000 huruf');
  }
  const alasan = typeof reason === 'string' ? reason.trim() : '';
  const hasil = await prisma.$transaction(async (tx) => {
    await kunciAkunLaporan(tx, actorId, reportId);
    const aktor = await tx.user.findUnique({
      where: { id: actorId }, select: { id: true, role: true, rtRw: true, isVerified: true },
    });
    if (!aktor) throw galat('Sesi Anda berakhir. Silakan masuk lagi.', 401);
    if (aktor.role === 'warga' && !aktor.isVerified) {
      throw galat('Akun Anda belum diverifikasi oleh Admin RT/RW.', 403, { requiresVerification: true });
    }
    const laporan = await tx.report.findUnique({
      where: { id: reportId }, omit: { completionPhoto: true }, include: { user: { select: { id: true, name: true, email: true, rtRw: true } } },
    });
    if (!laporan) throw galat('Laporan tidak ditemukan.', 404);
    if (!bolehBatal(aktor, laporan)) throw galat('Anda tidak memiliki izin untuk membatalkan laporan ini', 403);
    if (laporan.status !== 'pending') {
      throw galat(`Laporan tidak bisa dibatalkan karena status sudah ${laporan.status}. Hanya laporan dengan status "pending" yang bisa dibatalkan.`, 400);
    }
    const waktu = new Date();
    const catatan = alasan || 'Laporan dibatalkan oleh pengguna';
    const pembatalan = alasan || 'Dibatalkan oleh pengguna';
    const baru = await tx.report.update({
      where: { id: reportId },
      data: { status: 'cancelled', cancellationReason: pembatalan },
      omit: { completionPhoto: true },
      include: { user: { select: { id: true, name: true, email: true, rtRw: true } } },
    });
    const history = await tx.reportStatusHistory.create({
      data: { reportId, status: 'cancelled', action: 'cancel', notes: catatan, updatedBy: actorId, createdAt: waktu },
    });
    const entry = await appendEntry(tx, baru, actorId, catatan, { action: 'cancel', photoHash: null, createdAt: waktu });
    return { laporan: baru, aktor, history, entry, oldStatus: laporan.status, action: 'cancel', revision: history.id };
  });
  titipkanKeJaringanUji(hasil.entry, hasil.history.id);
  return hasil;
}

module.exports = {
  ADMIN, RT, PENGURUS, AKSI, AKSI_SAH,
  bolehBertindak, bolehBatal, allowedActions, jalankanAksi, batalkanLaporan,
};
