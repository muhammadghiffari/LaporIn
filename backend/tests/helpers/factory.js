const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const prisma = require('../../database/prisma');

let n = 0;
async function buatUser({ role = 'warga', rtRw = 'RT001/RW001', password = 'uji-coba-123', ...lain } = {}) {
  n += 1;
  const user = await prisma.user.create({
    data: {
      email: `uji${Date.now()}-${n}@example.com`, name: `Uji ${n}`, role, rtRw,
      passwordHash: await bcrypt.hash(password, 4), isVerified: true, ...lain,
    },
  });
  return { ...user, auth: `Bearer ${jwt.sign({ userId: user.id, role: user.role }, process.env.JWT_SECRET)}` };
}

const buatLaporan = (user, data = {}) => prisma.report.create({
  data: { userId: user.id, title: 'Lampu jalan mati', description: 'Lampu di depan pos ronda mati', location: 'Pos ronda', ...data },
});

module.exports = { prisma, buatUser, buatLaporan };
