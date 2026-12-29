/** Membuat backend/.env dari .env.example dengan kunci acak. Berkas yang sudah ada tidak disentuh. */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

function isiEnv(contoh, acak = () => crypto.randomBytes(32).toString('hex')) {
  return contoh
    .replace(/^DATABASE_URL=$/m, 'DATABASE_URL=postgresql://postgres:postgres@localhost:5433/laporin')
    .replace(/^(JWT_SECRET|LEDGER_SECRET|FACE_SECRET)=$/gm, (_, k) => `${k}=${acak()}`);
}

module.exports = { isiEnv };

if (require.main === module) {
  const akar = path.join(__dirname, '..');
  const contoh = fs.readFileSync(path.join(akar, '.env.example'), 'utf8');
  try {
    fs.writeFileSync(path.join(akar, '.env'), isiEnv(contoh), { flag: 'wx', mode: 0o600 });
    console.log('backend/.env dibuat dengan kunci acak.');
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    console.log('backend/.env sudah ada, tidak diubah. Isi sendiri kunci yang kurang, misalnya dari:');
    console.log('  node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"');
  }
}
