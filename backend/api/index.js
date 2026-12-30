// Titik masuk untuk Vercel: semua alamat diteruskan ke aplikasi Express yang sama.
module.exports = require('../server').app;

// Tidak pernah dijalankan. Mesin wajah dimuat lewat worker_threads, jadi tanpa baris ini Vercel tidak ikut mengemas dependensinya.
if (process.env.JANGAN_DIISI) require('../services/faceWorker');
