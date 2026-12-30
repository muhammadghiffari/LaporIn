require('dotenv').config({ quiet: true });
const readline = require('readline');
const prisma = require('../database/prisma');

/**
 * Mengosongkan SEMUA tabel, juga percakapan chat, data latihan, serta catatan AI dan pemeriksaan kecurangan:
 * tabel itu menunjuk ke akun dan laporan, jadi tidak bisa tinggal sendiri.
 */
const TABEL = [
  'report_status_history',
  'bantuan',
  'reports',
  'email_verification_codes',
  'ledger_entries',
  'face_credentials',
  'face_challenges',
  'rate_limits',
  'chat_drafts',
  'chatbot_conversations',
  'chatbot_training_data',
  'ai_processing_log',
  'fraud_detection_logs',
  'users',
];

async function main() {
  const { hostname, pathname } = new URL(process.env.DATABASE_URL);
  console.log(`Semua isi tabel ini akan dihapus dan tidak bisa dikembalikan: ${TABEL.join(', ')}.`);
  console.log(`Database: ${pathname.slice(1)} di ${hostname}`);
  process.stdout.write(`Ketik "${hostname}" untuk menghapus: `);
  const { value: jawaban } = await readline.createInterface({ input: process.stdin })[Symbol.asyncIterator]().next();
  if (jawaban?.trim() !== hostname) {
    console.log('\nDibatalkan. Tidak ada yang dihapus.');
    process.exitCode = 1;
    return;
  }
  // Tanpa CASCADE: tabel baru yang belum tertulis di atas membuat perintah ini gagal, bukan ikut terhapus diam-diam.
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${TABEL.join(', ')} RESTART IDENTITY`);
  console.log('Selesai. Semua tabel di atas sekarang kosong.');
}

main()
  .catch((err) => {
    console.error('Gagal menghapus data:', err.code ?? err.name);
    process.exitCode = 1;
  })
  .finally(() => {
    process.stdin.destroy();
    return prisma.$disconnect();
  });
