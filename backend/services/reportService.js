/** Satu-satunya tempat laporan dibuat dan statusnya diubah: data, riwayat, dan catatan ditulis bersama. */
const prisma = require('../database/prisma');
const { appendEntry } = require('./ledgerService');
const { canUseBlockchain, logReportToBlockchain } = require('./blockchainService');

/** Opsional: titipkan hash catatan ke jaringan uji. Gagal di sini tidak menggagalkan laporan. */
function titipkanKeJaringanUji(entry, simpan) {
  if (!canUseBlockchain()) return;
  logReportToBlockchain(entry.reportId, entry.status, entry.hash)
    .then((txHash) => txHash && simpan(txHash))
    .catch((e) => console.error('[Blockchain] Gagal menitipkan hash:', e.message));
}

async function createReport({ userId, data }) {
  const { report, entry } = await prisma.$transaction(async (tx) => {
    const report = await tx.report.create({ data: { ...data, userId, status: 'pending' } });
    await tx.reportStatusHistory.create({ data: { reportId: report.id, status: 'pending', updatedBy: userId } });
    return { report, entry: await appendEntry(tx, report, userId) };
  });
  titipkanKeJaringanUji(entry, (blockchainTxHash) =>
    prisma.report.update({ where: { id: report.id }, data: { blockchainTxHash } }));
  return report;
}

/** `dari`: status yang boleh diubah. Laporan yang dibatalkan sudah selesai. */
async function changeStatus({ reportId, status, notes, userId, cancellationReason, dari = ['pending', 'in_progress', 'resolved', 'rejected'] }) {
  const { report, history, entry } = await prisma.$transaction(async (tx) => {
    const { count } = await tx.report.updateMany({
      where: { id: reportId, status: { in: dari } }, data: { status, ...(cancellationReason && { cancellationReason }) },
    });
    if (!count) throw new Error('Status laporan ini sudah berubah atau tidak bisa diubah lagi');
    const report = await tx.report.findUnique({ where: { id: reportId } });
    const history = await tx.reportStatusHistory.create({ data: { reportId, status, notes, updatedBy: userId } });
    return { report, history, entry: await appendEntry(tx, report, userId, notes) };
  });
  titipkanKeJaringanUji(entry, (blockchainTxHash) =>
    prisma.reportStatusHistory.update({ where: { id: history.id }, data: { blockchainTxHash } }));
  return report;
}

module.exports = { createReport, changeStatus };
