const { requireSecrets } = require('../config/secrets');

const lengkap = {
  DATABASE_URL: 'postgresql://localhost/x',
  JWT_SECRET: 'a1'.repeat(20),
  LEDGER_SECRET: 'b2'.repeat(20),
};

test('semua rahasia terisi: lolos', () => {
  expect(() => requireSecrets(lengkap)).not.toThrow();
});

test.each(Object.keys(lengkap))('%s kosong: berhenti dan menyebut namanya', (nama) => {
  expect(() => requireSecrets({ ...lengkap, [nama]: '' })).toThrow(nama);
});

test.each([
  ['terlalu pendek', 'rahasia'],
  ['contoh dari .env.example', 'GANTI-DENGAN-HASIL-npm-run-secrets-0000'],
  ['nilai bawaan versi lama', 'default-encryption-key-change-in-production'],
])('JWT_SECRET %s: ditolak tanpa menampilkan nilainya', (_, nilai) => {
  let pesan = '';
  try { requireSecrets({ ...lengkap, JWT_SECRET: nilai }); } catch (e) { pesan = e.message; }
  expect(pesan).toMatch('JWT_SECRET');
  expect(pesan).not.toMatch(nilai);
});

test('FACE_SECRET boleh kosong, tetapi bila diisi aturannya sama', () => {
  expect(() => requireSecrets({ ...lengkap, FACE_SECRET: '' })).not.toThrow();
  expect(() => requireSecrets({ ...lengkap, FACE_SECRET: 'c3'.repeat(20) })).not.toThrow();
  for (const nilai of ['rahasia', 'ganti-dengan-kunci-acak-yang-panjang-sekali']) {
    expect(() => requireSecrets({ ...lengkap, FACE_SECRET: nilai })).toThrow('FACE_SECRET');
  }
});

test('npm run secrets menghasilkan .env yang diterima aplikasi, dengan kunci berbeda', () => {
  const { isiEnv } = require('../scripts/make-env');
  const contoh = require('fs').readFileSync(require('path').join(__dirname, '../.env.example'), 'utf8');
  const env = require('dotenv').parse(isiEnv(contoh));
  expect(() => requireSecrets(env)).not.toThrow();
  expect(new Set([env.JWT_SECRET, env.LEDGER_SECRET, env.FACE_SECRET]).size).toBe(3);
  expect(env.FACE_SECRET).toHaveLength(64);
  expect(() => requireSecrets(require('dotenv').parse(contoh))).toThrow(/DATABASE_URL.*JWT_SECRET.*LEDGER_SECRET/s);
});
