const prisma = require('../database/prisma');

/** Akun yang emailnya sama tanpa membedakan huruf besar dan kecil. */
async function akunBeremail(email) {
  const kecil = email.toLowerCase();
  // Prisma mencari dengan ILIKE, jadi _ dan % di email harus dibaca sebagai huruf biasa.
  const akun = await prisma.user.findMany({ where: { email: { equals: email.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' } } });
  return akun.filter((a) => a.email.toLowerCase() === kecil);
}

/** Untuk masuk. Dua akun lama bisa hanya berbeda huruf: yang ditulis persis menang, selain itu tidak menebak. */
async function cariAkun(email) {
  const akun = await akunBeremail(email);
  return akun.find((a) => a.email === email) ?? (akun.length === 1 ? akun[0] : null);
}

module.exports = { akunBeremail, cariAkun };
