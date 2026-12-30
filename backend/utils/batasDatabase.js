/** Simpanan express-rate-limit di database, supaya hitungannya sama di semua salinan server. */
const crypto = require('crypto');
const prisma = require('../database/prisma');
const diLatar = require('./diLatar');

class SimpananDatabase {
  localKeys = false;

  constructor(nama) {
    this.prefix = `${nama}:`;
  }

  init({ windowMs }) {
    this.windowMs = windowMs;
  }

  /** Email dan alamat IP tidak disimpan apa adanya. */
  kunci(key) {
    return this.prefix + crypto.createHmac('sha256', process.env.JWT_SECRET).update(key).digest('base64url');
  }

  async increment(key) {
    const sekarang = new Date(Date.now());
    const habis = new Date(Date.now() + this.windowMs);
    // Satu perintah, jadi permintaan bersamaan tidak saling menimpa.
    const [baris] = await prisma.$queryRaw`
      INSERT INTO rate_limits AS r (key, hits, reset_at) VALUES (${this.kunci(key)}, 1, ${habis})
      ON CONFLICT (key) DO UPDATE SET
        hits = CASE WHEN r.reset_at <= ${sekarang} THEN 1 ELSE r.hits + 1 END,
        reset_at = CASE WHEN r.reset_at <= ${sekarang} THEN ${habis} ELSE r.reset_at END
      RETURNING hits, reset_at`;
    return { totalHits: baris.hits, resetTime: baris.reset_at };
  }

  /** Satu perintah tanpa transaksi: ini berjalan setelah jawaban terkirim, saat Vercel bisa membekukan server. */
  decrement(key) {
    return diLatar(prisma.$executeRaw`UPDATE rate_limits SET hits = hits - 1 WHERE key = ${this.kunci(key)} AND hits > 0`.then(() => {}));
  }

  resetKey(key) {
    return prisma.rateLimit.deleteMany({ where: { key: this.kunci(key) } });
  }
}

const simpanan = (nama) => new SimpananDatabase(nama);

module.exports = { SimpananDatabase, simpanan };
