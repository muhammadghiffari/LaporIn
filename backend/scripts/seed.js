/**
 * Data demo fiktif: semua orang, alamat, dan kejadian di sini karangan.
 * Kata sandinya acak, dibuat ulang setiap kali dijalankan, dan hanya tampil sekali di layar.
 */
require('dotenv').config({ quiet: true });
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const prisma = require('../database/prisma');
const { createReport } = require('../services/reportService');
const { jalankanAksi } = require('../services/reportWorkflow');

// PNG 1x1 contoh, cukup untuk foto bukti demo.
const FOTO_BUKTI = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const RW = 'RW001';
const PUSAT = { lat: -6.1754, lng: 106.8272 }; // Monas: tempat umum, bukan alamat orang
const AKUN = [
  { email: 'admin@example.com', name: 'Admin Demo', role: 'admin', rtRw: null },
  { email: 'admin.rw@example.com', name: 'Admin RW Demo', role: 'admin_rw', rtRw: `RT000/${RW}` },
  ...['RT001', 'RT002'].flatMap((rt, i) => [
    { email: `ketua${i + 1}@example.com`, name: `Ketua ${rt} Demo`, role: 'ketua_rt', rtRw: `${rt}/${RW}` },
    { email: `pengurus${i + 1}@example.com`, name: `Pengurus ${rt} Demo`, role: 'pengurus', rtRw: `${rt}/${RW}` },
  ]),
  ...Array.from({ length: 10 }, (_, i) => ({
    email: `warga${i + 1}@example.com`, name: `Warga Contoh ${i + 1}`, role: 'warga', rtRw: `RT00${(i % 2) + 1}/${RW}`,
    jenisKelamin: i % 2 ? 'perempuan' : 'laki_laki',
  })),
];
const LAPORAN = [
  ['Lampu jalan mati', 'Tiga lampu di Gang Melati Contoh mati sejak kemarin malam.', 'Gang Melati Contoh', 'infrastruktur', 'medium', ['accept', 'work_done', 'verify_done']],
  ['Got mampet', 'Air got meluap ke jalan setiap hujan karena tersumbat sampah.', 'Depan Balai Warga Contoh', 'infrastruktur', 'high', ['accept']],
  ['Sampah menumpuk', 'Sampah di TPS belum diangkut selama satu minggu.', 'TPS Contoh', 'infrastruktur', 'medium', []],
  ['Musik keras tengah malam', 'Ada suara musik keras sampai lewat tengah malam.', 'Blok B Contoh', 'sosial', 'medium', ['reject']],
  ['Surat pengantar domisili', 'Mohon informasi syarat surat pengantar domisili.', 'Sekretariat RT Contoh', 'administrasi', 'low', ['accept', 'work_done', 'verify_done']],
  ['Bantuan sembako belum diterima', 'Bantuan bulan ini belum sampai ke rumah kami.', 'Blok C Contoh', 'bantuan', 'medium', []],
];

async function seed(password) {
  const passwordHash = await bcrypt.hash(password, 10);
  const users = {};
  for (const [i, akun] of AKUN.entries()) {
    const data = {
      ...akun, passwordHash, isVerified: true,
      ...(akun.role === 'ketua_rt' && { rtRwLatitude: PUSAT.lat + i * 0.001, rtRwLongitude: PUSAT.lng, rtRwRadius: 300 }),
    };
    users[akun.email] = await prisma.user.upsert({ where: { email: akun.email }, update: { passwordHash }, create: data });
    await prisma.faceCredential.deleteMany({ where: { userId: users[akun.email].id } });
  }
  if (await prisma.report.count()) return { users, laporan: 0 };
  for (const [i, [title, description, location, category, urgency, langkah]] of LAPORAN.entries()) {
    const warga = users[`warga${i + 1}@example.com`];
    const pengurus = users[`pengurus${(i % 2) + 1}@example.com`];
    const ketua = users[`ketua${(i % 2) + 1}@example.com`];
    const { id } = await createReport({
      userId: warga.id,
      data: {
        title, description, location, category, urgency, aiSummary: description,
        latitude: PUSAT.lat + i * 0.0007, longitude: PUSAT.lng + i * 0.0005,
        isSensitive: category === 'sosial', createdAt: new Date(Date.now() - (LAPORAN.length - i) * 2 * 864e5),
      },
    });
    for (const action of langkah) {
      const terakhir = await prisma.reportStatusHistory.findFirst({ where: { reportId: id }, orderBy: { id: 'desc' }, select: { id: true } });
      const aktor = action === 'work_done' ? pengurus : ketua;
      await jalankanAksi({
        actorId: aktor.id, reportId: id, action, revision: terakhir.id,
        ...(action === 'work_done' ? { photo: FOTO_BUKTI } : {}),
        ...(action === 'reject' ? { notes: 'Contoh tindak lanjut' } : {}),
      });
    }
  }
  return { users, laporan: LAPORAN.length };
}

module.exports = { seed };

if (require.main === module) {
  if (process.env.NODE_ENV === 'production') throw new Error('Data demo tidak boleh dipasang di production');
  require('../config/secrets').requireSecrets();
  const password = crypto.randomBytes(12).toString('base64url');
  seed(password)
    .then(({ users, laporan }) => {
      console.log(`${Object.keys(users).length} akun demo siap, ${laporan} laporan dibuat.`);
      console.log('Akun: admin@example.com, pengurus1@example.com, warga1@example.com (daftar lengkap di scripts/seed.js)');
      console.log(`Kata sandi semua akun demo (hanya tampil sekali): ${password}`);
    })
    .catch((e) => { console.error('Seed gagal:', e.message); process.exitCode = 1; })
    .finally(() => prisma.$disconnect());
}
