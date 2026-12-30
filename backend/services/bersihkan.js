const prisma = require('../database/prisma');
const { hapusKedaluwarsa } = require('./faceService');

/** Data wajah, tantangan, dan hitungan batas percobaan yang sudah lewat waktunya. */
async function bersihkanData() {
  const lewat = { lte: new Date() };
  await hapusKedaluwarsa();
  await prisma.faceChallenge.deleteMany({ where: { expiresAt: lewat } });
  await prisma.chatDraft.deleteMany({ where: { expiresAt: lewat } });
  await prisma.rateLimit.deleteMany({ where: { resetAt: lewat } });
}

module.exports = { bersihkanData };
