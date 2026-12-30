const express = require('express');
const bcrypt = require('bcryptjs');
const prisma = require('../database/prisma');
const { ipKeyGenerator, rateLimit } = require('express-rate-limit');
const { simpanan } = require('../utils/batasDatabase');
const { authenticate, requireRole, belumDiverifikasi, buatToken, jawabanMasuk, BATAS_COBA, SEHARI, batasiAkun } = require('../middleware/auth');
const { canAccessRtRw, rapikanRtRw } = require('../utils/permissions');
const { ADMIN, PETUGAS, wilayahWhere } = require('../services/reportAccess');
const { canCreateRole, validateRtRwBoundary } = require('../utils/userHierarchy');
const { akunBeremail, cariAkun } = require('../utils/email');
const { deretWaktu } = require('../utils/deretWaktu');
const { isEmailEnabled } = require('../services/emailService');
const { sendVerificationCode, verifyCode } = require('../services/emailVerificationService');

const router = express.Router();
const AKUN_BERUBAH = { error: 'Akun ini baru saja diubah orang lain. Tutup formulir ini, lalu buka lagi.' };
const SALAH_RT_RW = { error: 'RT/RW harus berformat RT001/RW001' };
const PESAN_DAFTAR = 'Registrasi berhasil! Akun Anda akan diverifikasi oleh Admin RT/RW sebelum dapat digunakan.';
// Dibandingkan bila email tidak ada, supaya lama jawaban login tidak membedakan email terdaftar dan tidak.
// Hash acak sekali per proses (biaya 10, sama dengan hash asli), bukan konstanta di kode.
const HASH_PALSU = bcrypt.hashSync(require('crypto').randomBytes(18).toString('base64'), 10);
const batasiPercobaan = rateLimit({ ...BATAS_COBA, limit: 30, skipSuccessfulRequests: true, store: simpanan('masuk') });
const batasiGantiSandi = batasiAkun(30, { skipSuccessfulRequests: true, store: simpanan('ganti-sandi') });
const batasiKode = rateLimit({ ...BATAS_COBA, limit: 10, store: simpanan('kode') }); // setiap permintaan bisa mengirim email
// batasiPercobaan tidak menghitung yang berhasil, padahal setiap pendaftaran berhasil menambah akun.
const batasiDaftar = rateLimit({ ...BATAS_COBA, limit: 30, store: simpanan('daftar') });
// Login password: hitung yang gagal saja per email, dari alamat mana pun. Email tidak disimpan apa adanya (lihat simpanan).
const KUNCI_EMAIL = { keyGenerator: ({ body }) => (typeof body?.email === 'string' ? body.email.trim().toLowerCase().slice(0, 255) : 'bukan-teks') };
const batasiMasukEmail = rateLimit({ ...BATAS_COBA, limit: 10, skipSuccessfulRequests: true, store: simpanan('masuk-email'), ...KUNCI_EMAIL });
const batasiMasukEmailSehari = rateLimit({
  ...BATAS_COBA, windowMs: SEHARI, limit: 50, skipSuccessfulRequests: true, store: simpanan('masuk-email-sehari'), ...KUNCI_EMAIL,
  message: { error: 'Batas 50 percobaan masuk gagal untuk email ini hari ini sudah tercapai. Coba lagi besok.' },
});
// Jatah harian dipisah: pasangan IP+email yang sempit, email saja yang lebih longgar.
// Hanya kiriman yang berhasil dihitung, jadi permintaan yang ditolak tidak menghabiskan jatah.
const alamatKode = (req) => (typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 255) : 'bukan-teks');
const batasiKodeAlamat = rateLimit({
  ...BATAS_COBA, windowMs: SEHARI, limit: 5, store: simpanan('kode-alamat'), skipFailedRequests: true,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip || '', 64)}|${alamatKode(req)}`,
  message: { error: 'Batas kode untuk email ini hari ini sudah tercapai. Coba lagi besok.' },
});
const batasiKodeEmail = rateLimit({
  ...BATAS_COBA, windowMs: SEHARI, limit: 20, store: simpanan('kode-email'), skipFailedRequests: true,
  keyGenerator: alamatKode,
  message: { error: 'Batas kode untuk email ini hari ini sudah tercapai. Coba lagi besok.' },
});

// Statistik warga berdasarkan jenis kelamin
router.get('/stats/warga', authenticate, requireRole(PETUGAS), async (req, res) => {
  try {
    const { period = 'day' } = req.query; // 'day', 'week', 'month'
    const wargaFilter = { role: 'warga', ...wilayahWhere(req.user, req.query) };

    const totalWarga = await prisma.user.count({
      where: wargaFilter
    });
    
    // Get data jenis kelamin menggunakan Prisma (menggunakan wargaFilter yang sama)
    const users = await prisma.user.findMany({
      where: wargaFilter,
      select: {
        jenisKelamin: true
      }
    });
    
    // Count by gender dengan normalisasi
    const genderCounts = {
      laki_laki: 0,
      perempuan: 0,
      tidak_disediakan: 0
    };
    
    users.forEach(user => {
      if (!user.jenisKelamin) {
        genderCounts.tidak_disediakan++;
      } else {
        // Normalisasi: case-insensitive dan handle berbagai format
        const normalized = user.jenisKelamin.toLowerCase().trim();
        if (normalized === 'laki_laki' || normalized === 'laki-laki' || normalized === 'laki laki' || normalized === 'pria') {
          genderCounts.laki_laki++;
        } else if (normalized === 'perempuan' || normalized === 'wanita') {
          genderCounts.perempuan++;
        } else {
          genderCounts.tidak_disediakan++;
        }
      }
    });
    
    const dataJenisKelamin = [
      { jenis_kelamin: 'laki_laki', count: genderCounts.laki_laki },
      { jenis_kelamin: 'perempuan', count: genderCounts.perempuan }
    ].filter(item => item.count > 0); // Hanya tampilkan yang ada datanya
    
    // Data pertumbuhan berdasarkan periode menggunakan Prisma
    const now = new Date();
    let startDate = new Date();
    if (period === 'day') {
      startDate.setDate(now.getDate() - 30);
    } else if (period === 'week') {
      startDate.setDate(now.getDate() - 84); // 12 weeks
    } else { // month
      startDate.setMonth(now.getMonth() - 12);
    }
    
    const growthUsers = await prisma.user.findMany({
      where: {
        ...wargaFilter,
        createdAt: {
          gte: startDate
        }
      },
      select: {
        createdAt: true
      }
    });
    
    const dataPertumbuhan = deretWaktu(growthUsers, period, 'en-GB');
    
    const jumlahLaki = genderCounts.laki_laki;
    const jumlahPerempuan = genderCounts.perempuan;
    res.json({
      total_warga: totalWarga,
      by_gender: dataJenisKelamin,
      persentase: {
        laki_laki: totalWarga ? Math.round((jumlahLaki / totalWarga) * 100) : 0,
        perempuan: totalWarga ? Math.round((jumlahPerempuan / totalWarga) * 100) : 0
      },
      growth: dataPertumbuhan,
    });
  } catch (error) {
    res.status(400).json({ error: 'Permintaan tidak bisa diproses' });
  }
});

// Buat user baru (hierarchical: admin, admin_rw, ketua_rt, sekretaris_rt)
router.post('/users', authenticate, async (req, res) => {
  try {
    const { role: creatorRole, userId: creatorId } = req.user;
    const { shouldAutoVerify } = require('../utils/userHierarchy');
    
    // Cek apakah creator bisa membuat user
    if (!canCreateRole(creatorRole, req.body.role)) {
      return res.status(403).json({ 
        error: `Role ${creatorRole} tidak memiliki permission untuk membuat user dengan role ${req.body.role}` 
      });
    }
    
    const { email, password, name, role, rt_rw, jenis_kelamin } = req.body;
    
    if (!email || !password || !name || !role) {
      return res.status(400).json({ error: 'Email, password, name, dan role wajib diisi' });
    }
    if (String(password).length < 8) return res.status(400).json({ error: 'Password minimal 8 karakter' });
    const rtRw = rt_rw ? rapikanRtRw(rt_rw) : null;
    if (rt_rw && !rtRw) return res.status(400).json(SALAH_RT_RW);
    
    // Validasi role
    const daftarRoleValid = ['warga', 'pengurus', 'sekretaris_rt', 'sekretaris', 'ketua_rt', 'admin_rw', 'admin'];
    if (!daftarRoleValid.includes(role)) {
      return res.status(400).json({ error: 'Role tidak valid' });
    }
    
    // Get creator data untuk validasi RT/RW boundary
    const creator = await prisma.user.findUnique({
      where: { id: creatorId },
      select: { rtRw: true, role: true }
    });
    
    if (!creator) {
      return res.status(404).json({ error: 'Creator user tidak ditemukan' });
    }
    
    // Validasi RT/RW boundary
    const rtRwValidation = validateRtRwBoundary(creatorRole, creator.rtRw, rtRw);
    if (!rtRwValidation.valid) {
      return res.status(403).json({ error: rtRwValidation.error });
    }
    
    // Cek apakah email sudah terdaftar
    if ((await akunBeremail(email)).length) {
      return res.status(400).json({ error: 'Email sudah terdaftar' });
    }
    
    // Hash password
    const hashPassword = await bcrypt.hash(password, 10);
    
    // Tentukan auto-verification
    const autoVerified = shouldAutoVerify(creatorRole, role);
    
    // Buat user baru dengan createdBy dan auto-verification
    const userBaru = await prisma.user.create({
      data: {
        email: email.toLowerCase(),
        passwordHash: hashPassword,
        name,
        role,
        rtRw,
        jenisKelamin: jenis_kelamin || null,
        createdBy: creatorId, // Audit trail
        isVerified: autoVerified, // Auto-verify jika dibuat oleh atasan
        verifiedBy: autoVerified ? creatorId : null,
        verifiedAt: autoVerified ? new Date() : null
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        rtRw: true,
        jenisKelamin: true,
        isVerified: true,
        createdAt: true,
        createdBy: true
      }
    });
    
    console.log(`[User Creation] User ${creatorId} (${creatorRole}) created user ${userBaru.id} (${role}) - Auto-verified: ${autoVerified}`);
    
    res.json({ 
      success: true, 
      message: autoVerified ? 'User berhasil dibuat dan otomatis diverifikasi' : 'User berhasil dibuat',
      user: {
        id: userBaru.id,
        email: userBaru.email,
        name: userBaru.name,
        role: userBaru.role,
        rt_rw: userBaru.rtRw,
        jenis_kelamin: userBaru.jenisKelamin,
        is_verified: userBaru.isVerified,
        created_at: userBaru.createdAt,
        created_by: userBaru.createdBy
      }
    });
  } catch (error) {
    console.error('[User Creation] Error:', error);
    res.status(400).json({ error: 'Permintaan tidak bisa diproses' });
  }
});

// Registrasi user baru (tanpa OTP untuk demo)
router.post('/register', batasiPercobaan, batasiDaftar, async (req, res) => {
  try {
    const { email, password, name, rt_rw, jenis_kelamin, code } = req.body;
    if (!email || !password || !name) {
      return res.status(400).json({ error: 'Email, password, dan name wajib diisi' });
    }
    if (String(password).length < 8) {
      return res.status(400).json({ error: 'Password minimal 8 karakter' });
    }
    const rtRw = rt_rw ? rapikanRtRw(rt_rw) : null;
    if (rt_rw && !rtRw) return res.status(400).json(SALAH_RT_RW);
    // Kode email hanya diwajibkan bila layanan email dikonfigurasi; tanpa itu pendaftaran tetap jalan.
    if (isEmailEnabled) {
      if (typeof code !== 'string' || !/^\d{6}$/.test(code)) {
        return res.status(400).json({ error: 'Kode verifikasi email wajib diisi' });
      }
      const cek = await verifyCode(String(email).trim().toLowerCase(), code, 'registration');
      if (!cek.success) return res.status(400).json({ error: cek.error || 'Kode verifikasi tidak valid' });
    }
    // Jawaban sama untuk email baru dan yang sudah ada. Password tetap dihitung hash-nya supaya lamanya juga sama.
    const [passwordHash, akun] = await Promise.all([bcrypt.hash(password, 10), akunBeremail(email)]);
    if (akun.length) return res.json({ message: PESAN_DAFTAR });

    // Mendaftar sendiri selalu menjadi warga. Peran lain dibuat petugas lewat POST /users.
    await prisma.user.create({
      data: {
        email: email.toLowerCase(), name, role: 'warga', passwordHash,
        rtRw, jenisKelamin: jenis_kelamin || null, isVerified: false,
      },
    });
    // Tanpa token: akun baru bisa dipakai setelah diverifikasi pengurus RT/RW.
    res.json({ message: PESAN_DAFTAR });
  } catch (error) {
    if (error.code === 'P2002') return res.json({ message: PESAN_DAFTAR });
    console.error('[Registration] Error:', error.code ?? error.name);
    res.status(500).json({ error: 'Pendaftaran gagal karena masalah di server. Isian Anda sudah benar, coba lagi beberapa saat lagi.' });
  }
});

router.post('/login', batasiPercobaan, batasiMasukEmail, batasiMasukEmailSehari, async (req, res) => {
  try {
    const { email, password } = req.body;
    if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
      return res.status(400).json({ error: 'Email dan password wajib diisi' });
    }
    const user = await cariAkun(email);
    const cocok = await bcrypt.compare(password, user?.passwordHash ?? HASH_PALSU);
    if (!user || !cocok) {
      return res.status(401).json({ error: 'Email atau password salah.' });
    }
    if (belumDiverifikasi(user)) {
      return res.status(403).json({
        error: 'Akun Anda belum diverifikasi oleh Admin RT/RW. Silakan hubungi Admin RT/RW untuk melakukan verifikasi akun Anda terlebih dahulu.',
        requiresVerification: true,
        isVerified: false,
      });
    }
    res.json(jawabanMasuk(user));
  } catch (error) {
    console.error('[Login] Error:', error.message);
    res.status(500).json({ error: 'Gagal masuk' });
  }
});

// Get current user (untuk validate token)
// GET /api/auth/me - Get current user info
router.get('/me', authenticate, async (req, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.userId },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        rtRw: true,
        jenisKelamin: true,
        isVerified: true,
        verifiedAt: true
      }
    });
    
    if (!user) {
      return res.status(404).json({ error: 'Akun tidak ditemukan.' });
    }
    
    res.json({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      rt_rw: user.rtRw,
      jenis_kelamin: user.jenisKelamin,
      is_verified: user.isVerified,
      verified_at: user.verifiedAt
    });
  } catch (error) {
    res.status(400).json({ error: 'Permintaan tidak bisa diproses' });
  }
});

// Hapus user (dibatasi berdasarkan role). Untuk keamanan, hanya admin/admin_rw/ketua_rt/sekretaris_rt.
router.put('/users/:id', authenticate, requireRole(['admin', 'admin_sistem']), async (req, res) => {
  try {
    const { role: editorRole, userId: editorId } = req.user;
    const { id } = req.params;
    const { name, role, role_awal, rt_rw, rt_rw_awal, jenis_kelamin } = req.body;
    
    if (!name || !req.body.email || !role) {
      return res.status(400).json({ error: 'Nama, email, dan role wajib diisi' });
    }
    const rtRw = rt_rw ? rapikanRtRw(rt_rw) : null;
    if (rt_rw && !rtRw) return res.status(400).json(SALAH_RT_RW);
    
    // Cek apakah user target ada
    const userTarget = await prisma.user.findUnique({
      where: { id: parseInt(id) },
      select: { id: true, email: true, role: true, rtRw: true }
    });
    
    if (!userTarget) {
      return res.status(404).json({ error: 'User tidak ditemukan' });
    }
    
    // Ejaan lama yang tidak diubah tetap disimpan apa adanya
    const email = req.body.email === userTarget.email ? userTarget.email : req.body.email.toLowerCase();

    // Formulirnya dibuka sebelum admin lain mengubah peran atau wilayah ini
    if ((role_awal !== undefined && role_awal !== userTarget.role)
      || (rt_rw_awal !== undefined && (rt_rw_awal || null) !== (userTarget.rtRw || null))) return res.status(409).json(AKUN_BERUBAH);

    // Validasi role. Role yang tidak berubah selalu boleh, supaya admin_sistem bisa mengubah datanya sendiri.
    const daftarRoleValid = ['warga', 'pengurus', 'sekretaris_rt', 'sekretaris', 'ketua_rt', 'admin_rw', 'admin'];
    if (role !== userTarget.role && !daftarRoleValid.includes(role)) {
      return res.status(400).json({ error: 'Role tidak valid' });
    }

    // Cegah edit admin lain kecuali admin sistem
    if (editorRole !== 'admin_sistem' && userTarget.id !== editorId) {
      if (userTarget.role === 'admin' || userTarget.role === 'admin_sistem') {
        return res.status(403).json({ error: 'Tidak dapat mengedit admin lain' });
      }
    }
    
    // Tanpa ini admin bisa diturunkan dulu, lalu dihapus
    if (ADMIN.includes(userTarget.role) && role !== userTarget.role) {
      return res.status(403).json({ error: 'Peran admin tidak dapat diubah' });
    }
    // Mengganti email admin lain sama dengan mengunci akunnya
    if (ADMIN.includes(userTarget.role) && userTarget.id !== editorId && email !== userTarget.email) {
      return res.status(403).json({ error: 'Email admin lain tidak dapat diubah' });
    }

    // Cek apakah email sudah digunakan user lain
    if (email !== userTarget.email) {
      if ((await akunBeremail(email)).some((a) => a.id !== userTarget.id)) {
        return res.status(400).json({ error: 'Email sudah digunakan oleh user lain' });
      }
    }
    
    // Cek apakah editor bisa membuat user dengan role yang dipilih
    if (!canCreateRole(editorRole, role)) {
      return res.status(403).json({ 
        error: `Role ${editorRole} tidak memiliki permission untuk mengubah user menjadi role ${role}` 
      });
    }
    
    // Update user
    const [updatedUser] = await prisma.$transaction([prisma.user.update({
      // Dibandingkan lagi sesudah barisnya terkunci: semua pemeriksaan di atas memakai peran, email, dan RT/RW ini.
      where: { id: userTarget.id, role: userTarget.role, email: userTarget.email, rtRw: userTarget.rtRw },
      data: {
        name,
        email,
        role,
        rtRw,
        jenisKelamin: jenis_kelamin || null,
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        rtRw: true,
        jenisKelamin: true,
        isVerified: true,
        createdAt: true,
      }
    }),
    // Masuk dengan wajah hanya untuk warga
    prisma.faceCredential.deleteMany({ where: { userId: parseInt(id), user: { role: { not: 'warga' } } } })]);
    
    console.log(`[User Update] User ${editorId} (${editorRole}) updated user ${updatedUser.id} (${role})`);
    
    res.json({ 
      success: true, 
      message: 'User berhasil diperbarui',
      user: {
        id: updatedUser.id,
        email: updatedUser.email,
        name: updatedUser.name,
        role: updatedUser.role,
        rt_rw: updatedUser.rtRw,
        jenis_kelamin: updatedUser.jenisKelamin,
        is_verified: updatedUser.isVerified,
        created_at: updatedUser.createdAt
      }
    });
  } catch (error) {
    // Pesan Prisma bisa mengutip email, jadi hanya kodenya yang dicatat.
    if (error.code === 'P2025') return res.status(409).json(AKUN_BERUBAH);
    console.error('[User Update] Error:', error.code ?? error.name);
    res.status(400).json({ error: 'Gagal memperbarui user' });
  }
});

router.delete('/users/:id', authenticate, async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    if (id === req.user.userId) return res.status(403).json({ error: 'Akun sendiri tidak dapat dihapus' });

    const target = await prisma.user.findUnique({ where: { id }, select: { id: true, role: true, rtRw: true } });
    const admin = ADMIN.includes(req.user.role);
    // Untuk petugas wilayah, sasaran di luar cakupan dan akun yang absen mendapat jawaban yang sama.
    if (!admin && (!target || !canCreateRole(req.user.role, target.role)
      || !validateRtRwBoundary(req.user.role, req.user.rtRw, target.rtRw).valid)) {
      return res.status(403).json({ error: 'Anda tidak punya izin untuk tindakan ini.' });
    }
    if (!target) return res.status(404).json({ error: 'User tidak ditemukan' });
    if (ADMIN.includes(target.role)) return res.status(403).json({ error: 'Akun admin tidak dapat dihapus' });
    // Peran dan wilayah yang sudah diperiksa ikut syarat hapus: akun yang berubah bersamaan tidak ikut terhapus.
    await prisma.user.delete({ where: { id: target.id, role: target.role, rtRw: target.rtRw } });
    res.json({ success: true });
  } catch (error) {
    if (error.code === 'P2025') return res.status(409).json(AKUN_BERUBAH);
    if (error.code === 'P2003') {
      return res.status(409).json({ error: 'Akun ini punya laporan atau riwayat, jadi tidak bisa dihapus' });
    }
    res.status(400).json({ error: 'Gagal menghapus user' });
  }
});

// Keluar: semua token akun ini, di semua perangkat, berhenti berlaku.
router.post('/logout', authenticate, async (req, res, next) => {
  try {
    await prisma.user.update({ where: { id: req.user.userId }, data: { tokenVersion: { increment: 1 } } });
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

// Daftar users berdasarkan role (admin: semua, admin_rw: RT dan warga di RW, ketua_rt/sekretaris: warga di RT)
router.get('/users', authenticate, async (req, res) => {
  try {
    const idUser = req.user.userId;
    const roleUser = req.user.role;
    const { role, search, limit = 50, offset = 0, rtFilter } = req.query;
    
    // Hanya role tertentu yang bisa akses
    const allowedRoles = ['admin', 'admin_sistem', 'admin_rw', 'ketua_rt', 'sekretaris_rt', 'sekretaris'];
    if (!allowedRoles.includes(roleUser)) {
      return res.status(403).json({ error: 'Anda tidak punya izin untuk tindakan ini.' });
    }
    
    // Get user RT/RW untuk filter
    const currentUser = await prisma.user.findUnique({
      where: { id: idUser },
      select: { rtRw: true }
    });
    
    // Build filter berdasarkan role
    const kondisiWhere = {};
    
    if (roleUser === 'admin' || roleUser === 'admin_sistem') {
      // Super Admin: lihat semua user (semua role)
      // Tidak ada filter RT/RW - kondisiWhere tetap kosong untuk melihat semua
    } else if (roleUser === 'admin_rw') {
      // Admin RW: lihat RT dan warga di RW mereka
      if (currentUser?.rtRw) {
        const rwPart = currentUser.rtRw.split('/')[1];
        const rwNormalized = rwPart.toUpperCase().startsWith('RW') ? rwPart.toUpperCase() : `RW${rwPart}`;
        
        // Jika ada rtFilter, filter per RT tertentu
        if (rtFilter) {
          const rtNormalized = rtFilter.toUpperCase().startsWith('RT') ? rtFilter.toUpperCase() : `RT${rtFilter}`;
          kondisiWhere.rtRw = {
            equals: `${rtNormalized}/${rwNormalized}`,
            mode: 'insensitive'
          };
        } else {
          kondisiWhere.rtRw = {
            endsWith: `/${rwNormalized}`, // Exact match di akhir string
            mode: 'insensitive'
          };
        }
        
        // Hanya role yang relevan: RT (ketua_rt, sekretaris_rt, sekretaris, pengurus) dan warga
        kondisiWhere.role = {
          in: ['warga', 'ketua_rt', 'sekretaris_rt', 'sekretaris', 'pengurus']
        };
      } else {
        return res.json({ data: [], total: 0, page: 1, limit: Number(limit) });
      }
    } else if (['ketua_rt', 'sekretaris_rt', 'sekretaris'].includes(roleUser)) {
      // Ketua RT/Sekretaris: lihat warga di RT mereka saja
      if (currentUser?.rtRw) {
        kondisiWhere.rtRw = currentUser.rtRw; // Exact match RT/RW
        kondisiWhere.role = 'warga'; // Hanya warga
      } else {
        return res.json({ data: [], total: 0, page: 1, limit: Number(limit) });
      }
    }
    
    // Filter role (jika ada)
    if (role && typeof role !== 'string') return res.status(400).json({ error: 'Filter peran tidak valid' });
    if (role && role !== 'all') {
      if (kondisiWhere.role) {
        // Jika sudah ada filter role, gabungkan dengan AND
        if (Array.isArray(kondisiWhere.role.in)) {
          kondisiWhere.role = {
            in: kondisiWhere.role.in.filter(r => r === role)
          };
        } else if (kondisiWhere.role !== role) {
          kondisiWhere.role = { in: [] }; // saringan hanya boleh mempersempit hak lihat
        }
      } else {
        kondisiWhere.role = role;
      }
    }
    
    // Filter search
    if (search) {
      kondisiWhere.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } }
      ];
    }
    
    // Untuk superadmin, jika kondisiWhere kosong, gunakan {} untuk melihat semua
    // Cek apakah kondisiWhere benar-benar kosong (tidak ada property)
    const isWhereEmpty = Object.keys(kondisiWhere).length === 0;
    const finalWhere = isWhereEmpty ? {} : kondisiWhere;
    
    const [daftarUser, totalUser] = await Promise.all([
      prisma.user.findMany({
        where: finalWhere,
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          rtRw: true,
          jenisKelamin: true,
          createdAt: true
        },
        orderBy: { createdAt: 'desc' },
        take: parseInt(limit),
        skip: parseInt(offset)
      }),
      prisma.user.count({ where: finalWhere })
    ]);
    
    res.json({
      data: daftarUser.map(user => ({
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        rt_rw: user.rtRw,
        jenis_kelamin: user.jenisKelamin,
        created_at: user.createdAt
      })),
      total: totalUser,
      page: Math.floor(Number(offset) / Number(limit)) + 1,
      limit: Number(limit),
    });
  } catch (error) {
    res.status(400).json({ error: 'Permintaan tidak bisa diproses' });
  }
});

// GET /api/auth/warga/pending-verification - List warga yang belum diverifikasi (untuk Admin RT/RW)
router.get('/warga/pending-verification', authenticate, async (req, res) => {
  try {
    const idUser = req.user.userId;
    const roleUser = req.user.role;
    
    // Hanya Admin RT/RW, Ketua RT, Sekretaris RT yang bisa akses
    const allowedRoles = ['admin_rw', 'ketua_rt', 'sekretaris_rt', 'sekretaris', 'admin', 'admin_sistem'];
    if (!allowedRoles.includes(roleUser)) {
      return res.status(403).json({ error: 'Akses ditolak. Hanya Admin RT/RW yang dapat mengakses endpoint ini.' });
    }
    
    // Get user RT/RW untuk filter
    const user = await prisma.user.findUnique({
      where: { id: idUser },
      select: { rtRw: true }
    });
    
    // Build filter: warga yang belum diverifikasi di RT/RW yang sama
    let whereClause = {
      role: 'warga',
      isVerified: false
    };
    
    // Filter berdasarkan RT/RW (kecuali Super Admin)
    if (roleUser === 'admin_rw') {
      whereClause.rtRw = { endsWith: `/${user?.rtRw?.split('/')[1] ?? '-'}` };
    } else if (roleUser !== 'admin' && roleUser !== 'admin_sistem') {
      whereClause.rtRw = user?.rtRw ?? '-';
    }
    
    const pendingWarga = await prisma.user.findMany({
      where: whereClause,
      select: {
        id: true,
        email: true,
        name: true,
        rtRw: true,
        jenisKelamin: true,
        createdAt: true,
        verifiedBy: true,
        verifiedAt: true,
        verificationNotes: true
      },
      orderBy: { createdAt: 'desc' }
    });
    
    // Format response dengan field yang benar
    const formattedWarga = pendingWarga.map(warga => ({
      id: warga.id,
      email: warga.email,
      name: warga.name,
      rt_rw: warga.rtRw || null, // Pastikan null jika tidak ada
      jenis_kelamin: warga.jenisKelamin || null, // Pastikan null jika tidak ada
      created_at: warga.createdAt.toISOString(), // Convert ke ISO string untuk format yang benar
      verified_by: warga.verifiedBy || null,
      verified_at: warga.verifiedAt ? warga.verifiedAt.toISOString() : null,
      verification_notes: warga.verificationNotes || null
    }));
    
    res.json({
      pendingWarga: formattedWarga,
      total: formattedWarga.length
    });
  } catch (error) {
    console.error('Error fetching pending verification:', error);
    res.status(500).json({ error: 'Gagal mengambil daftar warga yang perlu diverifikasi' });
  }
});

// POST /api/auth/warga/:userId/verify - Verifikasi warga (approve/reject)
router.post('/warga/:userId/verify', authenticate, async (req, res) => {
  try {
    const idUser = req.user.userId;
    const roleUser = req.user.role;
    const { userId } = req.params;
    const { approved, notes } = req.body;
    
    // Hanya Admin RT/RW, Ketua RT, Sekretaris RT yang bisa verifikasi
    const allowedRoles = ['admin_rw', 'ketua_rt', 'sekretaris_rt', 'sekretaris', 'admin', 'admin_sistem'];
    if (!allowedRoles.includes(roleUser)) {
      return res.status(403).json({ error: 'Akses ditolak. Hanya Admin RT/RW yang dapat melakukan verifikasi.' });
    }
    
    if (typeof approved !== 'boolean') {
      return res.status(400).json({ error: 'Parameter "approved" harus boolean (true/false)' });
    }
    
    // Get warga yang akan diverifikasi
    const warga = await prisma.user.findUnique({
      where: { id: parseInt(userId) },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        rtRw: true,
        isVerified: true
      }
    });
    
    if (!ADMIN.includes(roleUser)) {
      const verifier = warga && await prisma.user.findUnique({
        where: { id: idUser },
        select: { rtRw: true },
      });
      if (!warga || !canAccessRtRw(roleUser, verifier?.rtRw, warga.rtRw)) {
        return res.status(403).json({
          error: 'Anda hanya dapat memverifikasi warga di RT/RW Anda sendiri'
        });
      }
    }

    if (!warga) {
      return res.status(404).json({ error: 'Warga tidak ditemukan' });
    }
    if (warga.role !== 'warga') {
      return res.status(400).json({ error: 'Hanya warga yang dapat diverifikasi' });
    }
    if (warga.isVerified && approved) {
      return res.status(400).json({ error: 'Warga ini sudah diverifikasi sebelumnya' });
    }

    // Update status verifikasi
    const [updatedWarga] = await prisma.$transaction([prisma.user.update({
      // Peran, wilayah, dan status yang sudah diperiksa ikut syarat update.
      where: { id: parseInt(userId), role: warga.role, rtRw: warga.rtRw, isVerified: warga.isVerified },
      data: {
        isVerified: approved,
        verifiedBy: approved ? idUser : null,
        verifiedAt: approved ? new Date() : null,
        verificationNotes: notes || null
      },
      select: {
        id: true,
        email: true,
        name: true,
        rtRw: true,
        isVerified: true,
        verifiedBy: true,
        verifiedAt: true,
        verificationNotes: true,
        verifier: {
          select: {
            id: true,
            name: true,
            role: true
          }
        }
      }
    }),
    // Warga yang belum diverifikasi tidak bisa masuk, jadi tidak bisa menghapus data wajahnya sendiri
    prisma.faceCredential.deleteMany({ where: { userId: parseInt(userId), user: { isVerified: false } } })]);
    
    console.log(`[User Verification] User ${idUser} (${roleUser}) ${approved ? 'approved' : 'rejected'} verification for warga ${userId}`);
    
    res.json({
      success: true,
      message: approved ? 'Warga berhasil diverifikasi' : 'Verifikasi warga ditolak',
      warga: updatedWarga
    });
  } catch (error) {
    if (error.code === 'P2025') return res.status(409).json(AKUN_BERUBAH);
    console.error('Error verifying warga:', error);
    res.status(500).json({ error: 'Gagal melakukan verifikasi warga' });
  }
});

// Update user profile (untuk user yang sudah login)
router.patch('/profile', authenticate, async (req, res) => {
  try {
    const userId = req.user.userId;
    const { name, jenis_kelamin } = req.body;
    
    // Validasi input
    if (!name || name.trim().length === 0) {
      return res.status(400).json({ error: 'Nama wajib diisi' });
    }
    
    // Update user profile
    const updatedUser = await prisma.user.update({
      where: { id: userId },
      data: {
        name: name.trim(),
        ...(jenis_kelamin && { jenisKelamin: jenis_kelamin }),
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        rtRw: true,
        jenisKelamin: true,
        isVerified: true,
      }
    });
    
    console.log(`[Profile Update] User ${userId} updated profile`);
    
    res.json({
      success: true,
      message: 'Profil berhasil diperbarui',
      user: {
        id: updatedUser.id,
        email: updatedUser.email,
        name: updatedUser.name,
        role: updatedUser.role,
        rt_rw: updatedUser.rtRw,
        jenis_kelamin: updatedUser.jenisKelamin,
        is_verified: updatedUser.isVerified,
      }
    });
  } catch (error) {
    console.error('[Profile Update] Error:', error);
    res.status(400).json({ error: 'Gagal memperbarui profil' });
  }
});

// Change password (untuk user yang sudah login)
router.patch('/password', authenticate, batasiGantiSandi, async (req, res) => {
  try {
    const userId = req.user.userId;
    const { currentPassword, newPassword } = req.body;
    
    // Validasi input
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Password lama dan password baru wajib diisi' });
    }
    
    if (String(newPassword).length < 8) {
      return res.status(400).json({ error: 'Password baru minimal 8 karakter' });
    }
    
    // Get user dengan password hash
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        passwordHash: true,
        tokenVersion: true,
      }
    });
    
    if (!user) {
      return res.status(404).json({ error: 'User tidak ditemukan' });
    }
    
    // Verify current password
    const isPasswordValid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!isPasswordValid) {
      return res.status(400).json({ error: 'Password lama tidak benar' }); // bukan 401: itu tanda sesi habis
    }
    
    // Hash new password
    const newPasswordHash = await bcrypt.hash(newPassword, 10);
    
    // Update password. Wajah ikut dihapus: bisa jadi didaftarkan orang yang tahu password lama.
    await prisma.$transaction([
      prisma.user.update({ where: { id: userId }, data: { passwordHash: newPasswordHash } }),
      prisma.faceCredential.deleteMany({ where: { userId } }),
    ]);
    
    console.log(`[Password Change] User ${userId} changed password`);
    
    res.json({
      success: true,
      message: 'Password berhasil diubah',
      token: buatToken({ ...user, passwordHash: newPasswordHash }), // token lama baru saja berhenti berlaku
    });
  } catch (error) {
    console.error('[Password Change] Error:', error);
    res.status(400).json({ error: 'Gagal mengubah password' });
  }
});

// Send email verification code (OTP)
router.post('/send-verification-code', batasiKode, batasiKodeAlamat, batasiKodeEmail, async (req, res) => {
  try {
    const { email, type = 'registration' } = req.body;
    
    if (!email) {
      return res.status(400).json({ error: 'Email wajib diisi' });
    }
    
    // Hanya alamat polos: bentuk seperti "Nama <a@example.com>" atau daftar alamat sampai ke kotak surat yang sama.
    const alamat = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (alamat.length > 254 || !/^[^\s@<>(),;:"\\[\]]+@[^\s@<>(),;:"\\[\]]+\.[^\s@<>(),;:"\\[\]]+$/.test(alamat)) {
      return res.status(400).json({ error: 'Format email tidak valid' });
    }
    // Belum ada bagian aplikasi yang memakai jenis lain, dan jenis lain melewati pemeriksaan akun.
    if (type !== 'registration') {
      return res.status(400).json({ error: type === 'change_email' ? 'Email hanya bisa diubah oleh admin.' : 'Jenis kode tidak valid' });
    }
    
    const result = await sendVerificationCode(alamat, type, null);
    
    if (!result.success) {
      const jawaban = { error: result.error || 'Gagal mengirim kode verifikasi' };
      if (result.email_disabled) jawaban.email_disabled = true;
      return res.status(result.status || 400).json(jawaban);
    }
    
    res.json({
      success: true,
      message: result.message || 'Kode verifikasi telah dikirim ke email Anda',
      codeId: result.codeId
    });
  } catch (error) {
    console.error('[Send Verification Code] Error:', error);
    res.status(500).json({ error: 'Gagal mengirim kode verifikasi' });
  }
});

// Verify email verification code (OTP)
router.post('/verify-code', batasiKode, async (req, res) => {
  try {
    const { email, code, type = 'registration' } = req.body;
    
    if (!email || !code) {
      return res.status(400).json({ error: 'Email dan kode verifikasi wajib diisi' });
    }
    
    if (typeof email !== 'string' || typeof code !== 'string' || !['registration', 'change_email'].includes(type)) {
      return res.status(400).json({ error: 'Email atau kode verifikasi tidak valid' });
    }

    if (!code.match(/^\d{6}$/)) {
      return res.status(400).json({ error: 'Kode verifikasi harus 6 digit angka' });
    }
    
    const result = await verifyCode(email.trim().toLowerCase(), code, type);
    
    if (!result.success) {
      return res.status(400).json({ error: result.error || 'Kode verifikasi tidak valid' });
    }
    
    res.json({
      success: true,
      message: 'Email berhasil diverifikasi',
      codeId: result.codeId,
      userId: result.userId
    });
  } catch (error) {
    console.error('[Verify Code] Error:', error);
    res.status(500).json({ error: 'Gagal memverifikasi kode' });
  }
});

module.exports = router;
