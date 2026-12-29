/** Backend untuk test browser: database sementara, data demo fiktif, model dengan jawaban tetap. */
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const backend = path.join(__dirname, '..', 'backend');
const { startLocalDb } = require(path.join(backend, 'scripts/local-db'));
const { startFakeGroq } = require(path.join(backend, 'tests/helpers/fakeGroq'));

const AWALAN = path.join(os.tmpdir(), 'laporin-e2e-');
const portKosong = () => new Promise((selesai) => {
  const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => selesai(port)); });
});
/** Playwright mematikan proses ini dengan paksa, jadi database lama dibersihkan di awal run berikutnya. */
function bersihkanSisa() {
  for (const nama of fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('laporin-e2e-'))) {
    try { fs.rmSync(path.join(os.tmpdir(), nama), { recursive: true, force: true }); } catch { /* masih dipakai */ }
  }
}

(async () => {
  bersihkanSisa();
  const groq = await startFakeGroq();
  const dir = fs.mkdtempSync(AWALAN);
  const db = await startLocalDb({ dir, port: await portKosong(), persistent: false });
  const acak = () => crypto.randomBytes(32).toString('hex');
  Object.assign(process.env, {
    DATABASE_URL: db.url, JWT_SECRET: acak(), LEDGER_SECRET: acak(), FACE_SECRET: acak(), GROQ_API_KEY: 'kunci-tiruan', GROQ_BASE_URL: groq.url,
    OPENAI_API_KEY: '', GOOGLE_MAPS_API_KEY: '', EMAIL_USER: '', EMAIL_PASS: '', BLOCKCHAIN_RPC_URL: '', PRIVATE_KEY: '', CONTRACT_ADDRESS: '',
  });
  await require(path.join(backend, 'scripts/seed')).seed(process.env.E2E_PASSWORD);
  const { server } = require(path.join(backend, 'server'));
  // Test menyalakan dan mematikan model lewat alamat ini.
  http.createServer((req, res) => { groq.state.mati = req.url === '/mati'; res.end('ok'); }).listen(3012, '127.0.0.1');
  server.listen(3011, '127.0.0.1', () => console.log('backend e2e siap'));
})().catch((e) => { console.error(e); process.exit(1); });
