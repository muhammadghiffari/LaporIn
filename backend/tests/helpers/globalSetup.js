const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { startLocalDb } = require('../../scripts/local-db');

const portBebas = () => new Promise((resolve) => {
  const s = net.createServer().listen(0, () => {
    const { port } = s.address();
    s.close(() => resolve(port));
  });
});

module.exports = async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'laporin-test-'));
  const db = await startLocalDb({ dir, port: await portBebas(), persistent: false });
  globalThis.__DB__ = db;
  process.env.DATABASE_URL = db.url;
  process.env.DATABASE_URL_UJI = db.url; // bukti untuk test yang menghapus semua data
  process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
  process.env.LEDGER_SECRET = crypto.randomBytes(32).toString('hex');
  process.env.FACE_SECRET = crypto.randomBytes(32).toString('hex');
  // Test tidak boleh memanggil layanan luar walaupun .env pemilik berisi kunci asli.
  for (const k of ['GROQ_API_KEY', 'OPENAI_API_KEY', 'GOOGLE_MAPS_API_KEY', 'EMAIL_USER', 'EMAIL_PASS',
    'BLOCKCHAIN_RPC_URL', 'PRIVATE_KEY', 'CONTRACT_ADDRESS']) process.env[k] = '';
};
