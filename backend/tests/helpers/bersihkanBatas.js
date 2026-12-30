// Semua berkas test memakai satu database: hitungan batas percobaan dari berkas sebelumnya dibuang.
beforeAll(async () => {
  const { PrismaClient } = require('../../generated/prisma');
  const prisma = new PrismaClient();
  await prisma.rateLimit.deleteMany();
  await prisma.$disconnect();
});
