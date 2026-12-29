const WAJIB = ['DATABASE_URL', 'JWT_SECRET', 'LEDGER_SECRET'];
const KUNCI = ['JWT_SECRET', 'LEDGER_SECRET', 'FACE_SECRET']; // FACE_SECRET boleh kosong
const NILAI_CONTOH = /ganti|change|default|example|your[-_]|secret[-_]?key/i;

/** Aplikasi tidak boleh hidup dengan rahasia kosong, pendek, atau nilai contoh. */
function requireSecrets(env = process.env) {
  const masalah = WAJIB.filter((k) => !env[k]?.trim()).map((k) => `${k} belum diisi`);
  for (const k of KUNCI) {
    const v = env[k]?.trim();
    if (v && (v.length < 32 || NILAI_CONTOH.test(v))) masalah.push(`${k} terlalu pendek (minimal 32 karakter) atau masih nilai contoh`);
  }
  if (masalah.length) {
    throw new Error(`LaporIn tidak dijalankan. Perbaiki backend/.env:\n- ${masalah.join('\n- ')}\nBuat kunci baru dengan: npm run secrets`);
  }
}

module.exports = { requireSecrets };
