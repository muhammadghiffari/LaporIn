/**
 * Catatan tahan-ubah (tamper-evident) lokal: tidak butuh dompet atau jaringan blockchain.
 *
 * Setiap baris menyimpan HMAC atas isinya dan HMAC baris sebelumnya, jadi mengubah atau
 * menghapus baris lama memutus rantai. Kuncinya (LEDGER_SECRET) tidak ada di database.
 * Isi laporan tidak pernah berubah sesudah dibuat, jadi setiap baris harus cocok dengan isi sekarang.
 * Batas: orang yang memegang kunci sekaligus akses database bisa menulis ulang semuanya, dan
 * menghapus kejadian paling akhir dari ketiga tabel sekaligus tidak terlihat dari sini.
 */
const crypto = require('crypto');
const prisma = require('../database/prisma');

const AWAL = '0'.repeat(64);
const KUNCI_ANTREAN = 721001; // satu penulis rantai pada satu waktu
const VERSI_HASH = 1; // versi 0: format lama; versi 1: + ringkasan AI dan waktu laporan
const VERSI_HASH_AKSI = 2; // versi 2: + data aksi { aksi, fotoHash, waktu } di elemen terakhir
const AKSI = ['accept', 'reject', 'escalate', 'work_done', 'verify_done', 'verify_not_done', 'cancel'];
const HEX64 = /^[0-9a-f]{64}$/;

const isiDasar = (r, status, catatan) => [
  r.userId, r.title, r.description, r.location ?? null, r.imageUrl ?? null, r.category ?? null, r.urgency ?? null,
  r.isSensitive, r.latitude ?? null, r.longitude ?? null, catatan ?? null, status === 'cancelled' ? r.cancellationReason : null,
];

/** Versi 0 dihitung persis seperti catatan lama. Versi 1 menambah ringkasan AI dan waktu laporan bila ada. */
const hashIsi = (r, status, catatan, versi = VERSI_HASH, aksi = null) => {
  const isi = isiDasar(r, status, catatan);
  if (versi >= 1) {
    if (r.aiSummary !== undefined && r.aiSummary !== null) isi.push(r.aiSummary);
    if (r.createdAt !== undefined && r.createdAt !== null) isi.push(new Date(r.createdAt).toISOString());
  }
  if (versi >= VERSI_HASH_AKSI) {
    isi.push({
      aksi: aksi?.action ?? null,
      fotoHash: aksi?.photoHash ?? null,
      waktu: aksi?.createdAt ? new Date(aksi.createdAt).toISOString() : null,
    });
  }
  return crypto.createHash('sha256').update(JSON.stringify(isi)).digest('hex');
};

const hashBaris = (e) => {
  const versi = e.hashVersion ?? 0;
  const isi = [e.reportId, e.status, e.actorId, e.dataHash, e.prevHash, e.createdAt.toISOString()];
  if (versi >= 1) isi.push(versi); // versi ikut dikunci, supaya baris baru tidak bisa diturunkan ke format lama
  return crypto.createHmac('sha256', process.env.LEDGER_SECRET).update(JSON.stringify(isi)).digest('hex');
};

/** Harus dipanggil di dalam transaksi yang sama dengan perubahan laporannya. */
async function appendEntry(tx, report, actorId, catatan, opsi = {}) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${KUNCI_ANTREAN})`;
  const terakhir = await tx.ledgerEntry.findFirst({ orderBy: { id: 'desc' }, select: { hash: true } });
  const action = opsi.action ?? null;
  const photoHash = opsi.photoHash ?? null;
  const versi = action ? VERSI_HASH_AKSI : VERSI_HASH;
  const createdAt = opsi.createdAt ? new Date(opsi.createdAt) : new Date();
  const e = {
    reportId: report.id, status: report.status, actorId,
    dataHash: hashIsi(report, report.status, catatan, versi, { action, photoHash, createdAt }),
    prevHash: terakhir?.hash ?? AWAL, createdAt, hashVersion: versi,
  };
  return tx.ledgerEntry.create({ data: { ...e, hash: hashBaris(e) } });
}

const sha256 = (teks) => crypto.createHash('sha256').update(teks).digest('hex');

/** Baris versi 0/1 tidak boleh membawa data aksi; versi 2 wajib membawa aksi yang sah. */
function metadataAksiSah(versi, riwayat) {
  if (versi < VERSI_HASH_AKSI) return riwayat.action == null && riwayat.photoHash == null;
  if (!AKSI.includes(riwayat.action)) return false;
  if (riwayat.action === 'work_done') return typeof riwayat.photoHash === 'string' && HEX64.test(riwayat.photoHash);
  return riwayat.photoHash == null;
}

async function verifyReport({ id }) {
  // Satu potret database, supaya perubahan status yang sedang berjalan tidak terbaca setengah.
  // Membaca seluruh rantai setiap kali; simpan titik periksa kalau barisnya sudah puluhan ribu.
  const [report, riwayat, rantai] = await prisma.$transaction([
    prisma.report.findUnique({ where: { id } }),
    prisma.reportStatusHistory.findMany({ where: { reportId: id }, orderBy: { id: 'asc' } }),
    prisma.ledgerEntry.findMany({ orderBy: { id: 'asc' } }),
  ], { isolationLevel: 'RepeatableRead' });
  const entries = rantai.filter((e) => e.reportId === report.id);
  const hasil = (reason) => ({
    valid: !reason, reason: reason ?? null,
    entries: entries.map(({ status, hash, createdAt }) => ({ status, hash, created_at: createdAt })),
  });

  let prev = AWAL;
  for (const e of rantai) {
    const versi = e.hashVersion ?? 0;
    if (![0, VERSI_HASH, VERSI_HASH_AKSI].includes(versi) || e.prevHash !== prev || e.hash !== hashBaris(e)) {
      return hasil('Rantai catatan terputus: ada baris yang diubah atau dihapus');
    }
    prev = e.hash;
  }
  const akhir = entries.at(-1);
  if (!akhir) return hasil('Laporan ini belum punya catatan');
  if (akhir.status !== report.status) return hasil('Status laporan berbeda dari yang tercatat');
  if (entries.length !== riwayat.length) return hasil('Riwayat laporan berbeda dari yang tercatat');
  for (const [i, e] of entries.entries()) {
    const r = riwayat[i];
    const versi = e.hashVersion ?? 0;
    if (e.status !== r.status || e.actorId !== r.updatedBy || !metadataAksiSah(versi, r)) {
      return hasil('Isi laporan atau riwayat berbeda dari yang tercatat');
    }
    const dataHash = hashIsi(report, e.status, r.notes, versi,
      versi >= VERSI_HASH_AKSI ? { action: r.action, photoHash: r.photoHash, createdAt: r.createdAt } : null);
    if (e.dataHash !== dataHash) return hasil('Isi laporan atau riwayat berbeda dari yang tercatat');
  }

  // Proyeksi dua arah: kolom laporan harus sama dengan kejadian di riwayat.
  const eskalasi = riwayat.filter((r) => r.action === 'escalate');
  if (eskalasi.length > 1) return hasil('Eskalasi tercatat lebih dari sekali');
  if (eskalasi.length === 1) {
    if (!report.escalatedAt || new Date(report.escalatedAt).getTime() !== new Date(eskalasi[0].createdAt).getTime()) {
      return hasil('Waktu eskalasi berbeda dari yang tercatat');
    }
  } else if (report.escalatedAt != null) {
    return hasil('Tanda eskalasi tidak tercatat');
  }
  const bukti = riwayat.filter((r) => r.action === 'work_done');
  if (!bukti.length) {
    if (report.completionPhoto != null) return hasil('Foto bukti tidak tercatat');
  } else {
    if (report.completionPhoto == null) return hasil('Foto bukti hilang');
    if (sha256(report.completionPhoto) !== bukti.at(-1).photoHash) {
      return hasil('Foto bukti berbeda dari yang tercatat');
    }
  }
  return hasil();
}

module.exports = { appendEntry, verifyReport, hashIsi, VERSI_HASH, VERSI_HASH_AKSI, KUNCI_ANTREAN };
