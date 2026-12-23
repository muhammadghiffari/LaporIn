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

const hashIsi = (r, status, catatan) => crypto.createHash('sha256').update(JSON.stringify([
  r.userId, r.title, r.description, r.location ?? null, r.imageUrl ?? null, r.category ?? null, r.urgency ?? null,
  r.isSensitive, r.latitude ?? null, r.longitude ?? null, catatan ?? null, status === 'cancelled' ? r.cancellationReason : null,
])).digest('hex');

const hashBaris = (e) => crypto.createHmac('sha256', process.env.LEDGER_SECRET)
  .update(JSON.stringify([e.reportId, e.status, e.actorId, e.dataHash, e.prevHash, e.createdAt.toISOString()])).digest('hex');

/** Harus dipanggil di dalam transaksi yang sama dengan perubahan laporannya. */
async function appendEntry(tx, report, actorId, catatan) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${KUNCI_ANTREAN})`;
  const terakhir = await tx.ledgerEntry.findFirst({ orderBy: { id: 'desc' }, select: { hash: true } });
  const e = {
    reportId: report.id, status: report.status, actorId,
    dataHash: hashIsi(report, report.status, catatan), prevHash: terakhir?.hash ?? AWAL, createdAt: new Date(),
  };
  return tx.ledgerEntry.create({ data: { ...e, hash: hashBaris(e) } });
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
    if (e.prevHash !== prev || e.hash !== hashBaris(e)) return hasil('Rantai catatan terputus: ada baris yang diubah atau dihapus');
    prev = e.hash;
  }
  const akhir = entries.at(-1);
  if (!akhir) return hasil('Laporan ini belum punya catatan');
  if (akhir.status !== report.status) return hasil('Status laporan berbeda dari yang tercatat');
  if (entries.length !== riwayat.length) return hasil('Riwayat laporan berbeda dari yang tercatat');
  if (entries.some((e, i) => e.status !== riwayat[i].status || e.actorId !== riwayat[i].updatedBy
    || e.dataHash !== hashIsi(report, e.status, riwayat[i].notes))) return hasil('Isi laporan atau riwayat berbeda dari yang tercatat');
  return hasil();
}

module.exports = { appendEntry, verifyReport };
