/** Satu-satunya tempat laporan dibuat dan statusnya diubah: data, riwayat, dan catatan ditulis bersama. */
const prisma = require('../database/prisma');
const { appendEntry, KUNCI_ANTREAN } = require('./ledgerService');
const { canUseBlockchain, logReportToBlockchain } = require('./blockchainService');
const { processReport } = require('./aiService');
const { runFraudDetection, calculateDistance } = require('./fraudDetectionService');
const { validatePhotoLocation } = require('./photoValidationService');
const { validateLocationForRT, batasRt } = require('./locationValidationService');
const { sendEmailLaporanBaru, sendEmailLocationMismatch } = require('./emailService');
const { hapusDraft } = require('./draftLaporan');
const { cleanPhoto } = require('./photoService');
const diLatar = require('../utils/diLatar');
const { emitReport } = require('./reportAccess');
const { PERMISSIONS, hasPermission } = require('../utils/permissions');

const KATEGORI = ['infrastruktur', 'sosial', 'administrasi', 'bantuan'];
const URGENSI = ['low', 'medium', 'high'];

/** Penolakan yang alasannya boleh dibaca warga. `rincian` ikut dikirim di jawaban. */
class LaporanDitolak extends Error {
  constructor(pesan, status = 400, rincian = {}) {
    super(pesan);
    Object.assign(this, { status, rincian });
  }
}

/** Opsional: titipkan hash catatan ke jaringan uji. Gagal di sini tidak menggagalkan laporan. */
function titipkanKeJaringanUji(entry, simpan) {
  if (!canUseBlockchain()) return;
  logReportToBlockchain(entry.reportId, entry.status, entry.hash)
    .then((txHash) => txHash && simpan(txHash))
    .catch((e) => console.error('[Blockchain] Gagal menitipkan hash:', e.message));
}

const rapi = (teks) => (teks ?? '').trim().toLowerCase();
const adaGps = ({ latitude, longitude }) => latitude != null && longitude != null;
const lokasiKetat = () => process.env.LOCATION_STRICT_MODE === 'true';
const fotoKetat = () => process.env.PHOTO_STRICT_MODE === 'true';
const koordinatSah = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng)
  && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;

/** Hanya ulangan yang sama persis. Yang mirip tetap diterima; runFraudDetection hanya mencatatnya di log pemeriksaan. */
async function tolakUlangan(tx, userId, baru) {
  // Akunnya dikunci, supaya tombol yang ditekan dua kali tidak menyimpan dua laporan.
  await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR NO KEY UPDATE`;
  const lama = await tx.report.findMany({
    where: { userId, isSensitive: baru.isSensitive, status: { not: 'cancelled' }, createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
    select: { title: true, description: true, location: true, latitude: true, longitude: true },
  });
  const sama = lama.some((l) => ['title', 'description', 'location'].every((k) => rapi(l[k]) === rapi(baru[k]))
    && (adaGps(l) || adaGps(baru) ? calculateDistance(l.latitude, l.longitude, baru.latitude, baru.longitude) <= 50 : true));
  if (sama) throw new LaporanDitolak('Laporan yang sama sudah Anda kirim hari ini.');
}

async function createReport({ userId, data, sekaliSaja }) {
  const { report, entry } = await prisma.$transaction(async (tx) => {
    // Penulis status juga mengunci antrean sebelum mengunci akun.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${KUNCI_ANTREAN})`;
    if (sekaliSaja) await tolakUlangan(tx, userId, data);
    const report = await tx.report.create({ data: { ...data, userId, status: 'pending' }, omit: { completionPhoto: true } });
    await tx.reportStatusHistory.create({ data: { reportId: report.id, status: 'pending', updatedBy: userId } });
    return { report, entry: await appendEntry(tx, report, userId) };
  });
  titipkanKeJaringanUji(entry, (blockchainTxHash) =>
    prisma.report.update({ where: { id: report.id }, data: { blockchainTxHash }, omit: { completionPhoto: true } }));
  return report;
}

const formatLaporan = (laporan) => ({
  id: laporan.id,
  user_id: laporan.userId,
  title: laporan.title,
  description: laporan.description,
  category: laporan.category,
  urgency: laporan.urgency,
  status: laporan.status,
  escalated: laporan.escalatedAt != null,
  escalated_at: laporan.escalatedAt ?? null,
  location: laporan.location,
  blockchain_tx_hash: laporan.blockchainTxHash,
  ai_summary: laporan.aiSummary,
  cancellation_reason: laporan.cancellationReason,
  is_sensitive: laporan.isSensitive,
  created_at: laporan.createdAt,
  updated_at: laporan.updatedAt,
  user_name: laporan.user?.name,
  rt_rw: laporan.user?.rtRw ?? null,
});

/** Foto diambil di tempat kejadian? Hanya memberi tahu, kecuali PHOTO_STRICT_MODE. */
async function periksaFoto(imageUrl, lat, lng) {
  if (lat == null || lng == null) {
    return { photoWarning: 'Foto dilampirkan tetapi lokasi GPS tidak tersedia. Pastikan GPS aktif saat mengambil foto dan melaporkan.' };
  }
  const hasil = await validatePhotoLocation(imageUrl, lat, lng).catch((e) => console.warn('[Laporan] Foto tidak bisa diperiksa:', e.message));
  if (!hasil) return { photoWarning: 'Tidak dapat memvalidasi metadata foto. Pastikan foto diambil langsung dari kamera dengan GPS aktif.' };
  const { isValid, distance, isLocationMatch, isTimestampValid, warning, error, shouldBlock } = hasil;
  if (shouldBlock) {
    throw new LaporanDitolak(error || warning || 'Foto tidak valid. Pastikan foto diambil di tempat kejadian dengan GPS aktif.', 400,
      { photoValidation: { isValid: false, distance, isLocationMatch } });
  }
  return {
    photoWarning: isValid ? null : warning || 'Foto tidak memiliki informasi lokasi GPS atau lokasi tidak sesuai. Pastikan foto diambil langsung dari kamera di tempat kejadian.',
    photoValidation: { isValid, distance, isLocationMatch, isTimestampValid },
  };
}

/** Lokasi di dalam batas RT warga? Hanya memberi tahu, kecuali LOCATION_STRICT_MODE. */
async function periksaLokasi(rtRw, lat, lng) {
  if (lat == null || lng == null || !rtRw) return {};
  let hasil;
  try {
    const batas = await batasRt(rtRw);
    if (batas) hasil = validateLocationForRT(lat, lng, batas);
  } catch (e) {
    console.warn('[Laporan] Lokasi tidak bisa diperiksa:', e.code ?? e.message);
  }
  if (!hasil) return {};
  const locationDistance = hasil.distance || null;
  if (hasil.shouldBlock) {
    throw new LaporanDitolak('Lokasi laporan berada di luar boundary RT/RW Anda. Silakan pastikan lokasi benar atau hubungi Admin RT/RW.', 400,
      { locationMismatch: true, distance: locationDistance });
  }
  return {
    locationDistance,
    ...(hasil.mismatch && {
      locationMismatch: true,
      locationWarning: `Lokasi laporan berada di luar boundary RT/RW Anda (${locationDistance}m dari pusat RT/RW). Pastikan lokasi benar atau hubungi Admin RT/RW jika ini adalah lokasi yang benar.`,
    }),
  };
}

/** Laporannya sudah tersimpan, jadi kegagalan di sini hanya dicatat. Pesan Prisma bisa memuat isi laporan. */
const sesudahTersimpan = (apa, kerja) => diLatar(jalankanSesudahTersimpan(apa, kerja));
const jalankanSesudahTersimpan = async (apa, kerja) => {
  try {
    await kerja();
  } catch (e) {
    console.error(`[Laporan] ${apa} gagal, laporannya tetap tersimpan:`, e.code ?? e.name);
  }
};

/** Laporan baru dari warga, dari formulir dan dari chat: diperiksa, disimpan, lalu diumumkan. */
async function kirimLaporan(io, userId, { title, description, location, imageUrl, latitude, longitude, isSensitive, category, urgency }) {
  if (![title, description].every((t) => typeof t === 'string' && t.trim()) || title.length > 255 || description.length > 5000) {
    throw new LaporanDitolak('Judul (maksimal 255 huruf) dan deskripsi (maksimal 5000 huruf) wajib diisi');
  }
  if (location != null && (typeof location !== 'string' || location.length > 255)) throw new LaporanDitolak('Lokasi maksimal 255 huruf');
  // Lokasi di foto dibuang di sini; periksaFoto di bawah membaca foto asli.
  const fotoBersih = imageUrl ? await cleanPhoto(imageUrl) : null;

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new LaporanDitolak('User tidak ditemukan', 404);
  if (!hasPermission(user.role, PERMISSIONS.REPORT_CREATE)) throw new LaporanDitolak('Hanya warga yang dapat membuat laporan', 403);
  if (!user.isVerified) {
    throw new LaporanDitolak('Akun Anda belum diverifikasi oleh Admin RT/RW. Silakan hubungi Admin RT/RW untuk melakukan verifikasi akun Anda terlebih dahulu sebelum dapat membuat laporan.', 403, { requiresVerification: true });
  }

  const kosong = (v) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
  const lat = kosong(latitude) ? null : parseFloat(latitude);
  const lng = kosong(longitude) ? null : parseFloat(longitude);
  // Mode ketat tidak boleh fail-open: tanpa koordinat yang sah, pemeriksaan lokasi/foto tidak bisa dijalankan.
  if ((lokasiKetat() || fotoKetat()) && !koordinatSah(lat, lng)) {
    throw new LaporanDitolak('Koordinat lokasi wajib diisi dan harus berupa angka yang sah (latitude -90 sampai 90, longitude -180 sampai 180).');
  }
  const rahasia = String(isSensitive) === 'true';
  const foto = imageUrl ? await periksaFoto(imageUrl, lat, lng) : {};
  const lokasi = await periksaLokasi(user.rtRw, lat, lng);

  const fraud = await runFraudDetection({ title, description, rahasia, location, latitude: lat, longitude: lng }, userId);

  const originalText = `${title}. ${description}`;
  const ai = await processReport(originalText, rahasia);
  const laporan = await createReport({
    userId,
    sekaliSaja: true,
    data: {
      title, description, location, latitude: lat, longitude: lng, imageUrl: fotoBersih,
      // Draf chat yang sudah disetujui warga menang atas tebakan otomatis.
      category: KATEGORI.includes(category) ? category : ai.category,
      urgency: URGENSI.includes(urgency) ? urgency : ai.urgency,
      aiSummary: ai.summary,
      isSensitive: rahasia,
    },
  });
  await hapusDraft(userId); // draf chat, bila ada, sudah terkirim
  const lengkap = { ...laporan, user };

  await sesudahTersimpan('Log pemeriksaan', () => prisma.fraudDetectionLog.createMany({
    data: Object.entries(fraud.checks).filter(([, hasil]) => hasil.confidence > 0)
      .map(([detectionType, hasil]) => ({ reportId: laporan.id, detectionType, score: hasil.confidence, details: hasil })),
  }));
  await sesudahTersimpan('Log AI', () => prisma.aiProcessingLog.create({
    data: { reportId: laporan.id, originalText, aiSummary: ai.summary, aiCategory: ai.category, aiUrgency: ai.urgency, processingTimeMs: ai.processingTime },
  }));
  sesudahTersimpan('Email', () => sendEmailLaporanBaru(lengkap, user)); // tidak ditunggu
  if (lokasi.locationMismatch && lokasi.locationDistance) {
    sesudahTersimpan('Email lokasi', () => sendEmailLocationMismatch(lengkap, user, lokasi.locationDistance));
  }
  await sesudahTersimpan('Pesan langsung', () => emitReport(io, 'report:created', lengkap, formatLaporan(lengkap)));

  return {
    ...formatLaporan(lengkap),
    is_fraud: fraud.isFraud,
    fraud_score: fraud.fraudScore || null,
    fraud_checked: laporan.fraudChecked,
    fraud_reasons: fraud.overallReasons,
    locationWarning: location?.trim() ? null : 'Lokasi tidak disebutkan. Pastikan untuk menyertakan alamat lengkap.',
    locationMismatch: false,
    locationDistance: null,
    ...lokasi,
    photoWarning: null,
    photoValidation: null,
    ...foto,
  };
}

/** Catatan lama: status apa pun yang belum dibatalkan. Alur baru lewat reportWorkflow.jalankanAksi. */
async function changeStatus({ reportId, status, notes, userId, cancellationReason }) {
  const { report, history, entry } = await prisma.$transaction(async (tx) => {
    const { count } = await tx.report.updateMany({
      where: { id: reportId, status: { in: ['pending', 'in_progress', 'resolved', 'rejected'] } }, data: { status, ...(cancellationReason && { cancellationReason }) },
    });
    if (!count) throw new LaporanDitolak('Status laporan ini sudah berubah atau tidak bisa diubah lagi');
    const report = await tx.report.findUnique({ where: { id: reportId }, omit: { completionPhoto: true } });
    const history = await tx.reportStatusHistory.create({ data: { reportId, status, notes, updatedBy: userId } });
    return { report, history, entry: await appendEntry(tx, report, userId, notes) };
  });
  titipkanKeJaringanUji(entry, (blockchainTxHash) =>
    prisma.reportStatusHistory.update({ where: { id: history.id }, data: { blockchainTxHash } }));
  return report;
}

module.exports = { LaporanDitolak, formatLaporan, kirimLaporan, createReport, changeStatus };
