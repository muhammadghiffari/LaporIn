// Try to load Prisma Client from generated folder first, fallback to default
let PrismaClient;
try {
  PrismaClient = require('../generated/prisma').PrismaClient;
} catch (error) {
  // Fallback to default Prisma Client if generated folder doesn't exist
  try {
    PrismaClient = require('@prisma/client').PrismaClient;
  } catch (fallbackError) {
    console.error('❌ Error loading Prisma Client:', fallbackError.message);
    console.error('💡 Please run: npx prisma generate');
    throw new Error('Prisma Client not found. Please run "npx prisma generate" first.');
  }
}

// Inisialisasi Prisma Client
const prisma = new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error'],
});

// Handle graceful shutdown - tutup koneksi saat aplikasi ditutup
process.on('beforeExit', async () => {
  await prisma.$disconnect();
});

module.exports = prisma;