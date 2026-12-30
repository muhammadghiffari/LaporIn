/** Draf laporan dari chat yang menunggu persetujuan warga. Di database, supaya semua salinan server melihat draf yang sama. */
const prisma = require('../database/prisma');

const UMUR_DRAF = 10 * 60 * 1000;

async function ambilDraft(userId) {
  const baris = await prisma.chatDraft.findFirst({ where: { userId, expiresAt: { gt: new Date() } } });
  return baris && { reportData: baris.data };
}

async function simpanDraft(userId, reportData, umur = UMUR_DRAF) {
  // Draf bisa memuat foto, jadi yang ditinggalkan warga tidak boleh menumpuk.
  await prisma.chatDraft.deleteMany({ where: { expiresAt: { lte: new Date() } } });
  // Sekali draf ditandai rahasia, revisi isi tidak menurunkannya diam-diam.
  const lama = await prisma.chatDraft.findUnique({ where: { userId } });
  const data = lama?.data?.isSensitive && reportData && typeof reportData === 'object'
    ? { ...reportData, isSensitive: true }
    : reportData;
  const isi = { data, expiresAt: new Date(Date.now() + umur) };
  await prisma.chatDraft.upsert({ where: { userId }, create: { userId, ...isi }, update: isi });
  return data;
}

/** true hanya untuk pemanggil yang benar-benar menghapusnya, jadi draf tidak terkirim dua kali. */
async function hapusDraft(userId) {
  return (await prisma.chatDraft.deleteMany({ where: { userId } })).count === 1;
}

module.exports = { ambilDraft, simpanDraft, hapusDraft };
