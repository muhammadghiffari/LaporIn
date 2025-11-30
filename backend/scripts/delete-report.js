/**
 * Script untuk menghapus laporan dengan ID tertentu
 * Usage: node backend/scripts/delete-report.js <reportId>
 * Example: node backend/scripts/delete-report.js 57
 */

// Check if Prisma client is available, if not try to generate it
let PrismaClient;
try {
  PrismaClient = require('@prisma/client').PrismaClient;
} catch (error) {
  console.error('❌ Prisma client not found. Attempting to generate...');
  const { execSync } = require('child_process');
  try {
    console.log('🔄 Running prisma generate...');
    execSync('npx prisma generate', { stdio: 'inherit', cwd: __dirname + '/..' });
    console.log('✅ Prisma client generated successfully');
    PrismaClient = require('@prisma/client').PrismaClient;
  } catch (genError) {
    console.error('❌ Failed to generate Prisma client:', genError.message);
    console.error('\n💡 Please run manually:');
    console.error('   cd backend && npx prisma generate');
    process.exit(1);
  }
}

const prisma = new PrismaClient();

async function deleteReport(reportId) {
  try {
    console.log(`\n🗑️  Menghapus laporan dengan ID: ${reportId}\n`);

    // Cek apakah laporan ada
    const report = await prisma.report.findUnique({
      where: { id: parseInt(reportId) },
      select: {
        id: true,
        title: true,
        userId: true,
        status: true,
        createdAt: true,
      },
    });

    if (!report) {
      console.error(`❌ Laporan dengan ID ${reportId} tidak ditemukan!`);
      process.exit(1);
    }

    console.log('📋 Detail Laporan:');
    console.log(`   ID: ${report.id}`);
    console.log(`   Judul: ${report.title}`);
    console.log(`   Status: ${report.status}`);
    console.log(`   User ID: ${report.userId}`);
    console.log(`   Dibuat: ${report.createdAt}\n`);

    // Hapus data terkait terlebih dahulu (foreign key constraints)
    console.log('🗑️  Menghapus data terkait...');

    // 1. Hapus Fraud Detection Logs
    const deletedFraudLogs = await prisma.fraudDetectionLog.deleteMany({
      where: { reportId: parseInt(reportId) },
    });
    console.log(`   ✅ Fraud Detection Logs: ${deletedFraudLogs.count} records`);

    // 2. Hapus AI Processing Logs
    const deletedAiLogs = await prisma.aiProcessingLog.deleteMany({
      where: { reportId: parseInt(reportId) },
    });
    console.log(`   ✅ AI Processing Logs: ${deletedAiLogs.count} records`);

    // 3. Hapus Report Status History
    const deletedStatusHistory = await prisma.reportStatusHistory.deleteMany({
      where: { reportId: parseInt(reportId) },
    });
    console.log(`   ✅ Status History: ${deletedStatusHistory.count} records`);

    // 4. Hapus Report itu sendiri
    const deletedReport = await prisma.report.delete({
      where: { id: parseInt(reportId) },
    });
    console.log(`   ✅ Laporan: ${deletedReport.id}\n`);

    console.log(`✅ Laporan dengan ID ${reportId} berhasil dihapus!\n`);
    console.log('📊 Ringkasan:');
    console.log(`   - Fraud Detection Logs: ${deletedFraudLogs.count}`);
    console.log(`   - AI Processing Logs: ${deletedAiLogs.count}`);
    console.log(`   - Status History: ${deletedStatusHistory.count}`);
    console.log(`   - Laporan: 1\n`);

  } catch (error) {
    console.error('❌ Error menghapus laporan:', error.message);
    if (error.code === 'P2003') {
      console.error('   ⚠️  Foreign key constraint error. Pastikan semua data terkait sudah dihapus.');
    }
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

// Main
const reportId = process.argv[2];

if (!reportId) {
  console.error('❌ Usage: node backend/scripts/delete-report.js <reportId>');
  console.error('   Example: node backend/scripts/delete-report.js 57');
  process.exit(1);
}

if (isNaN(parseInt(reportId))) {
  console.error('❌ Report ID harus berupa angka!');
  process.exit(1);
}

deleteReport(reportId);

