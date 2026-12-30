const prisma = require('../database/prisma');
const { sendVerificationCodeEmail } = require('./emailService');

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

    // Email yang sudah terdaftar tetap diberi kode dan jawaban yang sama, supaya keberadaan akun tidak bocor.
    const oneMinuteAgo = new Date(Date.now() - 60 * 1000);
    const existingCode = await prisma.emailVerificationCode.findFirst({
      where: {
        email,
        type,
        verified: false,
        expiresAt: { gte: new Date() }
      },
      orderBy: { createdAt: 'desc' }
    });

    if (existingCode) {
      if (existingCode.createdAt >= oneMinuteAgo) {
        return { 
          success: false, 
          error: 'Kode verifikasi sudah dikirim. Silakan cek email Anda. Tunggu 1 menit sebelum meminta kode baru.' 
        };
      }
      // Selama kode lama masih berlaku, kirim ulang kode yang sama supaya kode yang sudah diterima tidak batal.
      const kirimUlang = await sendVerificationCodeEmail(email, existingCode.code, type);
      if (!kirimUlang.success) {
        if (kirimUlang.reason === 'Email service not configured') {
          return { success: false, status: 503, email_disabled: true, error: 'Layanan email sedang tidak aktif. Anda tetap bisa mendaftar tanpa kode.' };
        }
        return { success: false, status: 503, error: 'Gagal mengirim email' };
      }
      return {
        success: true,
        codeId: existingCode.id,
        message: 'Kode verifikasi telah dikirim ke email Anda'
      };
    }

    // Generate code
    const code = generateVerificationCode();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    // Invalidate old codes for this email+type
    await prisma.emailVerificationCode.updateMany({
      where: {
        email,
        type,
        verified: false
      },
      data: {
        verified: true // Mark as used/invalid
      }
    });

    // Create new verification code
    const verificationCode = await prisma.emailVerificationCode.create({
      data: {
        email,
        code,
        type,
        userId,
        expiresAt,
        verified: false
      }
    });

    // Send email
    const emailSent = await sendVerificationCodeEmail(email, code, type);

    if (!emailSent.success) {
      // Delete code if email failed
      await prisma.emailVerificationCode.delete({
        where: { id: verificationCode.id }
      });
      if (emailSent.reason === 'Email service not configured') {
        return { success: false, status: 503, email_disabled: true, error: 'Layanan email sedang tidak aktif. Anda tetap bisa mendaftar tanpa kode.' };
      }
      return { success: false, status: 503, error: 'Gagal mengirim email' };
    }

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
    // Find valid code
    const verificationCode = await prisma.emailVerificationCode.findFirst({
      where: {
        email,
        code,
        type,
        verified: false,
        expiresAt: { gte: new Date() }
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

      if (expiredCode && expiredCode.expiresAt < new Date()) {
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

