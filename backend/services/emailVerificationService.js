const prisma = require('../database/prisma');
const { isEmailEnabled, sendVerificationCodeEmail } = require('./emailService');
const { simpanan } = require('../utils/batasDatabase');

const JEDA_KIRIM = 60_000;
const UMUR_KODE = 10 * JEDA_KIRIM;
const UMUR_RESERVASI = 15 * JEDA_KIRIM;
const simpananJeda = simpanan('kode-jeda');

/**
 * Generate random 6-digit verification code
 */
function generateVerificationCode() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

/**
 * Send verification code via email
 * @param {string} email - Email address
 * @param {string} type - 'registration' | 'change_email'
 * @param {number|null} userId - User ID (null for registration, set for change email)
 * @returns {Promise<{success: boolean, codeId?: number, error?: string}>}
 */
async function sendVerificationCode(email, type = 'registration', userId = null) {
  try {
    // Validate type
    if (!['registration', 'change_email'].includes(type)) {
      return { success: false, error: 'Invalid verification type' };
    }

    if (!isEmailEnabled) {
      return { success: false, status: 503, email_disabled: true, error: 'Layanan email sedang tidak aktif. Anda tetap bisa mendaftar tanpa kode.' };
    }

    // Cadangkan satu giliran untuk alamat dan jenis kode di semua salinan server.
    const key = simpananJeda.kunci(`${type}|${email}`);
    const sekarang = new Date(Date.now());
    const cadanganSampai = new Date(sekarang.getTime() + UMUR_RESERVASI);
    const verificationCode = await prisma.$transaction(async (tx) => {
      const [giliran] = await tx.$queryRaw`
        INSERT INTO rate_limits AS r (key, hits, reset_at) VALUES (${key}, 1, ${cadanganSampai})
        ON CONFLICT (key) DO UPDATE SET reset_at = EXCLUDED.reset_at
        WHERE r.reset_at <= ${sekarang}
        RETURNING key`;
      if (!giliran) return null;

      const kodeAktif = await tx.emailVerificationCode.findFirst({
        where: { email, type, verified: false, expiresAt: { gt: sekarang } },
        orderBy: { id: 'desc' },
      });
      return kodeAktif ?? tx.emailVerificationCode.create({
        data: {
          email, type, userId,
          code: generateVerificationCode(),
          createdAt: sekarang,
          expiresAt: new Date(sekarang.getTime() + UMUR_KODE),
        },
      });
    });

    if (!verificationCode) {
      return {
        success: false,
        error: 'Pengiriman kode sedang berlangsung atau baru selesai. Silakan cek email Anda atau coba lagi setelah 1 menit.',
      };
    }

    // SMTP berjalan di luar transaksi. Syarat resetAt mencegah kiriman lama mengubah giliran baru.
    const milikKirimanIni = { key, resetAt: cadanganSampai };
    let emailSent;
    try {
      emailSent = await sendVerificationCodeEmail(email, verificationCode.code, type, verificationCode.expiresAt);
    } finally {
      if (emailSent?.success) {
        await prisma.rateLimit.updateMany({
          where: milikKirimanIni,
          data: { resetAt: new Date(Date.now() + JEDA_KIRIM) },
        });
      } else {
        // Pertahankan kode yang masih aktif, termasuk bila SMTP sempat menerima pesan sebelum melaporkan galat.
        await prisma.rateLimit.deleteMany({ where: milikKirimanIni });
      }
    }
    if (!emailSent.success) return { success: false, status: 503, error: 'Gagal mengirim email' };

    console.log(`[Email Verification] Code sent (${type}) - Code ID: ${verificationCode.id}`);

    return { 
      success: true, 
      codeId: verificationCode.id,
      message: 'Kode verifikasi telah dikirim ke email Anda'
    };

  } catch (error) {
    console.error('[Email Verification] Error sending code:', error);
    return { success: false, error: 'Gagal mengirim kode verifikasi' };
  }
}

/**
 * Verify code
 * @param {string} email - Email address
 * @param {string} code - 6-digit code
 * @param {string} type - 'registration' | 'change_email'
 * @returns {Promise<{success: boolean, codeId?: number, error?: string}>}
 */
async function verifyCode(email, code, type = 'registration') {
  try {
    const sekarang = new Date(Date.now());
    // Find valid code
    const verificationCode = await prisma.emailVerificationCode.findFirst({
      where: {
        email,
        code,
        type,
        verified: false,
        expiresAt: { gt: sekarang }
      },
      orderBy: { createdAt: 'desc' }
    });

    if (!verificationCode) {
      // Check if code exists but expired
      const expiredCode = await prisma.emailVerificationCode.findFirst({
        where: {
          email,
          code,
          type
        },
        orderBy: { createdAt: 'desc' }
      });

      if (expiredCode && expiredCode.expiresAt <= sekarang) {
        return { success: false, error: 'Kode verifikasi sudah kedaluwarsa. Silakan minta kode baru.' };
      }

      return { success: false, error: 'Kode verifikasi tidak valid' };
    }

    // Tandai terpakai hanya bila belum dipakai orang lain; dua permintaan bersamaan tidak boleh sama-sama berhasil.
    const pakai = await prisma.emailVerificationCode.updateMany({
      where: { id: verificationCode.id, verified: false },
      data: { verified: true }
    });
    if (pakai.count !== 1) {
      return { success: false, error: 'Kode verifikasi tidak valid' };
    }

    console.log(`[Email Verification] Code verified (${type}) - Code ID: ${verificationCode.id}`);

    return { 
      success: true, 
      codeId: verificationCode.id,
      userId: verificationCode.userId
    };

  } catch (error) {
    console.error('[Email Verification] Error verifying code:', error);
    return { success: false, error: 'Gagal memverifikasi kode' };
  }
}

/**
 * Clean up expired codes (cron job)
 */
async function cleanupExpiredCodes() {
  try {
    const result = await prisma.emailVerificationCode.deleteMany({
      where: {
        expiresAt: { lt: new Date() },
        verified: false
      }
    });

    if (result.count > 0) {
      console.log(`[Email Verification] Cleaned up ${result.count} expired codes`);
    }

    return { success: true, deleted: result.count };
  } catch (error) {
    console.error('[Email Verification] Error cleaning up codes:', error);
    return { success: false, error: error.message };
  }
}

module.exports = {
  generateVerificationCode,
  sendVerificationCode,
  verifyCode,
  cleanupExpiredCodes
};

