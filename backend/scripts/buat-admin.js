/**
 * Membuat admin pertama di database baru, tanpa akun contoh.
 * ADMIN_EMAIL=... ADMIN_NAME=... ADMIN_PASSWORD=... node scripts/buat-admin.js
 */
require('dotenv').config({ quiet: true });
const bcrypt = require('bcryptjs');
const prisma = require('../database/prisma');
const { akunBeremail } = require('../utils/email');

async function buatAdmin({ email, name, password }) {
  if (!email?.trim() || !name?.trim()) throw new Error('ADMIN_EMAIL dan ADMIN_NAME wajib diisi');
  if (!password || password.length < 12) throw new Error('ADMIN_PASSWORD minimal 12 karakter');
  if ((await akunBeremail(email.trim())).length) throw new Error('Akun dengan email itu sudah ada, tidak diubah');
  return prisma.user.create({
    data: {
      email: email.trim().toLowerCase(), name: name.trim(), role: 'admin',
      passwordHash: await bcrypt.hash(password, 10), isVerified: true,
    },
  });
}

module.exports = { buatAdmin };

if (require.main === module) {
  buatAdmin({ email: process.env.ADMIN_EMAIL, name: process.env.ADMIN_NAME, password: process.env.ADMIN_PASSWORD })
    .then(() => console.log('Admin pertama dibuat.'))
    .catch((e) => { console.error('Gagal:', e.message); process.exitCode = 1; })
    .finally(() => prisma.$disconnect());
}
