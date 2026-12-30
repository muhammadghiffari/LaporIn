const express = require('express');
const cors = require('cors');
const http = require('http');
const { Server } = require('socket.io');
require('dotenv').config();
require('./config/secrets').requireSecrets();

const authRoutes = require('./routes/auth.routes');
const faceRoutes = require('./routes/face.routes');
const reportsRoutes = require('./routes/reports.routes');
const chatRoutes = require('./routes/chat.routes');
const { router: nlpRoutes } = require('./routes/nlp.routes');
const { authenticate, userFromToken, belumDiverifikasi } = require('./middleware/auth');
const { bersihkanData } = require('./services/bersihkan');

const app = express();
// Jumlah proxy di depan server (Railway/Render: 1). Tanpa ini semua orang terhitung satu alamat oleh pembatas login.
app.set('trust proxy', Number(process.env.TRUST_PROXY ?? 0));
const server = http.createServer(app);

// Setup Socket.io dengan CORS - Allow semua origin untuk mobile app
const io = new Server(server, {
  cors: {
    origin: "*", // Allow semua origin untuk mobile app
    methods: ["GET", "POST"],
    credentials: true,
    allowedHeaders: ["authorization"]
  }
});

// Middleware - CORS dengan konfigurasi lebih lengkap
// Allow semua origin untuk mobile app (Flutter)
app.use(cors({
  origin: "*", // Allow semua origin untuk mobile app
  methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
  credentials: true,
  allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],
  exposedHeaders: ["Content-Range", "X-Content-Range"]
}));

// Tiga gambar 400 KB sebagai base64. Kesalahannya dijawab di sini karena jawaban bawaan bisa mengutip isi permintaan.
app.use('/api/auth/face', express.json({ limit: '1610kb' }), (err, req, res, next) => {
  res.status(err.status ?? 400).json({ error: 'Permintaan terlalu besar atau tidak bisa dibaca' });
});
// Foto dikirim sebagai base64 (maksimal 5 MB, lihat photoService). Hanya dua alamat ini yang menerimanya, dan baru sesudah masuk.
app.post(['/api/reports', '/api/chat'], authenticate, express.json({ limit: '10mb' }));
app.patch('/api/reports/:id/status', authenticate, express.json({ limit: '10mb' })); // foto bukti selesai
app.use(express.json({ limit: '100kb' }));

// Socket hanya untuk akun aktif. Perubahan laporan dikirim lewat emitReport (services/reportAccess.js),
// yang memeriksa hak lihat setiap soket.
const MAKS_SOKET_PER_AKUN = 5;
const slotSoket = new Map();
io.use(async (socket, next) => {
  const user = await userFromToken(socket.handshake.auth.token).catch(() => null);
  if (!user || belumDiverifikasi(user)) return next(new Error('Authentication error'));
  // Transport bisa sudah tutup saat pemeriksaan akun selesai.
  if (socket.conn.readyState !== 'open') return next(new Error('Sambungan sudah ditutup'));
  const id = user.userId;
  const terpakai = slotSoket.get(id) ?? 0;
  if (terpakai >= MAKS_SOKET_PER_AKUN) return next(new Error('Terlalu banyak sambungan untuk akun ini'));

  slotSoket.set(id, terpakai + 1);
  let dilepas = false;
  const lepas = () => {
    // Tutup transport juga memicu disconnect Socket.IO.
    if (dilepas) return;
    dilepas = true;
    socket.off('disconnect', lepas);
    socket.conn.off('close', lepas);
    const sisa = slotSoket.get(id) - 1;
    if (sisa === 0) slotSoket.delete(id);
    else slotSoket.set(id, sisa);
  };
  socket.once('disconnect', lepas);
  socket.conn.once('close', lepas);
  socket.data.viewer = user;
  next();
});

// Export io untuk digunakan di routes
app.set('io', io);

// Routes
app.use('/api/auth/face', faceRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/reports', reportsRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/nlp', nlpRoutes);

// Dipanggil Vercel Cron sekali sehari. Di server biasa pembersihan berjalan sendiri (lihat di bawah).
app.get('/api/cron/bersihkan', async (req, res, next) => {
  const kunci = process.env.CRON_SECRET;
  if (!kunci || req.headers.authorization !== `Bearer ${kunci}`) return res.status(401).json({ error: 'Ditolak' });
  try {
    await bersihkanData();
    res.json({ status: 'ok' });
  } catch (error) {
    next(error);
  }
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'LaporIn API is running' });
});

// Jawaban bawaan Express berisi nama berkas server bila NODE_ENV bukan production.
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.status ?? 500;
  if (status >= 500) console.error('[Server] Error:', err.code ?? err.name);
  res.status(status).json({ error: status < 500 ? 'Permintaan terlalu besar atau tidak bisa dibaca' : 'Terjadi kesalahan di server' });
});

// Data wajah kedaluwarsa ditolak saat login dan GET; dibersihkan saat server mulai dan setiap 24 jam selama berjalan, bisa tertunda bila server mati atau database gagal
server.on('listening', () => {
  const bersihkan = () => bersihkanData().catch((e) => console.error('[Wajah] Gagal menghapus data lama:', e.code ?? e.name));
  bersihkan();
  setInterval(bersihkan, 24 * 60 * 60 * 1000).unref();
});

const PORT = process.env.PORT || 3001;
const HOST = process.env.HOST || '0.0.0.0'; // Listen di semua interface untuk akses dari device fisik
if (require.main === module) {
  server.listen(PORT, HOST, () => {
    console.log(`🚀 Server running on http://${HOST}:${PORT}`);
    console.log(`📡 Socket.io ready for real-time updates`);
    // Get local IP address for mobile app access
    const os = require('os');
    const networkInterfaces = os.networkInterfaces();
    let localIP = 'localhost';
    for (const interfaceName in networkInterfaces) {
      const interfaces = networkInterfaces[interfaceName];
      for (const iface of interfaces) {
        if (iface.family === 'IPv4' && !iface.internal) {
          localIP = iface.address;
          break;
        }
      }
      if (localIP !== 'localhost') break;
    }
    console.log(`📱 Mobile app dapat mengakses: http://${localIP}:${PORT}/api`);
  });
}

module.exports = { app, server, io };
