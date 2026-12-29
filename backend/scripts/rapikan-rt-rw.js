/**
 * Sekali jalan untuk database lama: menulis RT/RW sebagai RT001/RW005.
 * Yang diubah hanya baris yang tidak mendapat hak baru: warga yang belum diverifikasi, dan warga yang hanya beda huruf besar kecil.
 * RT1/RW5 dan RT001/RW005 selama ini dua wilayah berbeda, dan daftar akun petugas membedakan huruf besar kecil.
 * Jadi petugas dan warga aktif yang lain diperiksa admin satu per satu.
 */
require('dotenv').config({ quiet: true });
const prisma = require('../database/prisma');
const { rapikanRtRw } = require('../utils/permissions');

/** Mengembalikan akun yang harus diperiksa admin. */
async function rapikanBarisLama() {
  const users = await prisma.user.findMany({ where: { rtRw: { not: null } }, select: { id: true, role: true, rtRw: true, isVerified: true } });
  const sisa = [];
  for (const u of users) {
    const rtRw = rapikanRtRw(u.rtRw);
    if (rtRw === u.rtRw) continue;
    if (rtRw && u.role === 'warga' && (!u.isVerified || rtRw === u.rtRw.toUpperCase())) {
      // Syaratnya diulang: akunnya bisa diverifikasi atau dipindah sejak dibaca.
      await prisma.user.updateMany({ where: u, data: { rtRw } });
    } else sisa.push(u);
  }
  return sisa;
}

module.exports = { rapikanBarisLama };

if (require.main === module) {
  rapikanBarisLama()
    .then((sisa) => {
      console.log(`Selesai. ${sisa.length} akun harus diperiksa admin:`);
      for (const { id, role, rtRw } of sisa) console.log(`  id ${id}, ${role}, ${rtRw}`);
    })
    .catch((e) => { console.error('Gagal:', e.code ?? e.name); process.exitCode = 1; })
    .finally(() => prisma.$disconnect());
}
