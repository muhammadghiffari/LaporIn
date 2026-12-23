const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const prisma = require('../database/prisma');
const { rateLimit } = require('express-rate-limit');
const { authenticate, requireRole, belumDiverifikasi } = require('../middleware/auth');
const { canAccessRtRw } = require('../utils/permissions');
const { PETUGAS } = require('../services/reportAccess');
const { canCreateRole, validateRtRwBoundary } = require('../utils/userHierarchy');

const router = express.Router();
const BATAS = {
  windowMs: 15 * 60 * 1000, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Terlalu banyak percobaan. Coba lagi 15 menit lagi.' },
};
const batasiPercobaan = rateLimit({ ...BATAS, limit: 30, skipSuccessfulRequests: true });
const batasiKode = rateLimit({ ...BATAS, limit: 10 }); // setiap permintaan bisa mengirim email

// Statistik warga berdasarkan jenis kelamin
router.get('/stats/warga', authenticate, requireRole(PETUGAS), async (req, res) => {
  try {
    const { period = 'day', rtFilter, rwFilter } = req.query; // 'day', 'week', 'month', rtFilter untuk Admin RW, rwFilter untuk Super Admin
    const idUser = req.user?.userId;
    const roleUser = req.user?.role;
    
    // Build filter untuk warga berdasarkan role
    let wargaFilter = {};
    
    if ((roleUser === 'admin' || roleUser === 'admin_sistem') && rtFilter && rwFilter) {
      // Super Admin dengan filter RT dan RW
      const rtNormalized = rtFilter.toUpperCase().startsWith('RT') ? rtFilter.toUpperCase() : `RT${rtFilter}`;
      const rwNormalized = rwFilter.toUpperCase().startsWith('RW') ? rwFilter.toUpperCase() : `RW${rwFilter}`;
      wargaFilter = {
        role: 'warga',
        rtRw: `${rtNormalized}/${rwNormalized}` // Exact match
      };
    } else if ((roleUser === 'admin' || roleUser === 'admin_sistem') && rwFilter) {
      // Super Admin dengan filter RW saja - gunakan exact match
      const rwNormalized = rwFilter.toUpperCase().startsWith('RW') ? rwFilter.toUpperCase() : `RW${rwFilter}`;
      wargaFilter = {
        role: 'warga',
        rtRw: {
          endsWith: `/${rwNormalized}`, // Exact match di akhir string
          mode: 'insensitive'
        }
      };
    } else if (roleUser === 'admin_rw' && rtFilter) {
      // Admin RW dengan filter RT: ambil RW dari user, lalu filter per RT
      const user = await prisma.user.findUnique({
        where: { id: idUser },
        select: { rtRw: true }
      });
      if (user?.rtRw) {
        const rwPart = user.rtRw.split('/')[1];
        const rtNormalized = rtFilter.toUpperCase().startsWith('RT') ? rtFilter.toUpperCase() : `RT${rtFilter}`;
        const rwNormalized = rwPart.toUpperCase().startsWith('RW') ? rwPart.toUpperCase() : `RW${rwPart}`;
        wargaFilter = {
          role: 'warga',
          rtRw: `${rtNormalized}/${rwNormalized}` // Exact match
        };
      } else {
        wargaFilter = { role: 'warga' };
      }
    } else if (roleUser === 'admin_rw' && !rtFilter) {
      // Admin RW tanpa filter: semua RT dalam RW mereka
      const user = await prisma.user.findUnique({
        where: { id: idUser },
        select: { rtRw: true }
      });
      if (user?.rtRw) {
        const rwPart = user.rtRw.split('/')[1];
        const rwNormalized = rwPart.toUpperCase().startsWith('RW') ? rwPart.toUpperCase() : `RW${rwPart}`;
        wargaFilter = {
          role: 'warga',
          rtRw: {
            endsWith: `/${rwNormalized}`, // Exact match di akhir string
            mode: 'insensitive'
          }
        };
      } else {
        wargaFilter = { role: 'warga' };
      }
    } else if (['ketua_rt', 'sekretaris_rt', 'sekretaris'].includes(roleUser)) {
      // Ketua RT/Sekretaris RT: filter berdasarkan RT/RW mereka
      const user = await prisma.user.findUnique({
        where: { id: idUser },
        select: { rtRw: true }
      });
      if (user?.rtRw) {
        wargaFilter = {
          role: 'warga',
          rtRw: user.rtRw
        };
      } else {
        wargaFilter = { role: 'warga' };
      }
    } else if (roleUser === 'admin' || roleUser === 'admin_sistem') {
      // Super Admin tanpa filter: semua warga
      wargaFilter = { role: 'warga' };
    } else {
      // Default: semua warga
      wargaFilter = { role: 'warga' };
    }
    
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
      },
      orderBy: {
        createdAt: 'asc'
      }
    });
    
    // Group by period
    const growthMap = {};
    growthUsers.forEach(user => {
      let key = '';
      const date = new Date(user.createdAt);
      if (period === 'day') {
        key = date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
      } else if (period === 'week') {
        const week = Math.ceil(date.getDate() / 7);
        key = `${week.toString().padStart(2, '0')}/${date.getFullYear()}`;
      } else { // month
        key = date.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
      }
      growthMap[key] = (growthMap[key] || 0) + 1;
    });
    
    const dataPertumbuhan = Object.entries(growthMap).map(([label, count]) => ({
      label,
      date_key: label, // Simplified
      count: Number(count)
    })).sort((a, b) => a.label.localeCompare(b.label));
    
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
    res.status(400).json({ error: error.message });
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
    const rtRwValidation = validateRtRwBoundary(creatorRole, creator.rtRw, rt_rw);
    if (!rtRwValidation.valid) {
      return res.status(403).json({ error: rtRwValidation.error });
    }
    
    // Cek apakah email sudah terdaftar
    const userTerdaftar = await prisma.user.findUnique({
      where: { email },
      select: { id: true }
    });
    if (userTerdaftar) {
      return res.status(400).json({ error: 'Email sudah terdaftar' });
    }
    
    // Hash password
    const hashPassword = await bcrypt.hash(password, 10);
    
    // Tentukan auto-verification
    const autoVerified = shouldAutoVerify(creatorRole, role);
    
    // Buat user baru dengan createdBy dan auto-verification
    const userBaru = await prisma.user.create({
      data: {
        email,
        passwordHash: hashPassword,
        name,
        role,
        rtRw: rt_rw || null,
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
    res.status(400).json({ error: error.message });
  }
});

// Registrasi user baru (tanpa OTP untuk demo)
router.post('/register', batasiPercobaan, async (req, res) => {
  try {
    const { email, password, name, rt_rw, jenis_kelamin } = req.body;
    if (!email || !password || !name) {
      return res.status(400).json({ error: 'Email, password, dan name wajib diisi' });
    }
    if (String(password).length < 8) {
      return res.status(400).json({ error: 'Password minimal 8 karakter' });
    }
    if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) {
      return res.status(400).json({ error: 'Email sudah terdaftar' });
    }

    // Mendaftar sendiri selalu menjadi warga. Peran lain dibuat petugas lewat POST /users.
    const user = await prisma.user.create({
      data: {
        email, name, role: 'warga', passwordHash: await bcrypt.hash(password, 10),
        rtRw: rt_rw || null, jenisKelamin: jenis_kelamin || null, isVerified: false,
      },
    });
    // Tanpa token: akun baru bisa dipakai setelah diverifikasi pengurus RT/RW.
    res.json({
      user: { id: user.id, email: user.email, name: user.name, role: user.role, rt_rw: user.rtRw, is_verified: false },
      message: 'Registrasi berhasil! Akun Anda akan diverifikasi oleh Admin RT/RW sebelum dapat digunakan.',
    });
  } catch (error) {
    console.error('[Registration] Error:', error.message);
    res.status(400).json({ error: 'Gagal melakukan registrasi' });
  }
});

router.post('/login', batasiPercobaan, async (req, res) => {
  try {
    const { email, password } = req.body;
    if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
      return res.status(400).json({ error: 'Email dan password wajib diisi' });
    }
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    if (belumDiverifikasi(user)) {
      return res.status(403).json({
        error: 'Akun Anda belum diverifikasi oleh Admin RT/RW. Silakan hubungi Admin RT/RW untuk melakukan verifikasi akun Anda terlebih dahulu.',
        requiresVerification: true,
        isVerified: false,
      });
    }
    res.json({
      token: jwt.sign({ userId: user.id }, process.env.JWT_SECRET, { expiresIn: '7d' }),
      user: { id: user.id, email: user.email, name: user.name, role: user.role, rt_rw: user.rtRw },
    });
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
      return res.status(404).json({ error: 'User not found' });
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
    res.status(400).json({ error: error.message });
  }
});

// Hapus user (dibatasi berdasarkan role). Untuk keamanan, hanya admin/admin_rw/ketua_rt/sekretaris_rt.
router.put('/users/:id', authenticate, requireRole(['admin', 'admin_sistem']), async (req, res) => {
  try {
    const { role: editorRole, userId: editorId } = req.user;
    const { id } = req.params;
    const { name, email, role, rt_rw, jenis_kelamin } = req.body;
    
    if (!name || !email || !role) {
      return res.status(400).json({ error: 'Nama, email, dan role wajib diisi' });
    }
    
    // Validasi role
    const daftarRoleValid = ['warga', 'pengurus', 'sekretaris_rt', 'sekretaris', 'ketua_rt', 'admin_rw', 'admin'];
    if (!daftarRoleValid.includes(role)) {
      return res.status(400).json({ error: 'Role tidak valid' });
    }
    
    // Cek apakah user target ada
    const userTarget = await prisma.user.findUnique({
      where: { id: parseInt(id) },
      select: { id: true, email: true, role: true }
    });
    
    if (!userTarget) {
      return res.status(404).json({ error: 'User tidak ditemukan' });
    }
    
    // Cegah edit admin lain kecuali admin sistem
    if (editorRole !== 'admin_sistem') {
      if (userTarget.role === 'admin' || userTarget.role === 'admin_sistem') {
        return res.status(403).json({ error: 'Tidak dapat mengedit admin lain' });
      }
    }
    
    // Cek apakah email sudah digunakan user lain
    if (email !== userTarget.email) {
      const emailExists = await prisma.user.findUnique({
        where: { email },
        select: { id: true }
      });
      if (emailExists && emailExists.id !== parseInt(id)) {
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
    const updatedUser = await prisma.user.update({
      where: { id: parseInt(id) },
      data: {
        name,
        email,
        role,
        rtRw: rt_rw || null,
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
    });
    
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
    console.error('[User Update Error]', error);
    res.status(400).json({ error: error.message });
  }
});

router.delete('/users/:id', authenticate, async (req, res) => {
  try {
    const target = await prisma.user.findUnique({ where: { id: parseInt(req.params.id) }, select: { id: true, role: true, rtRw: true } });
    if (!target) return res.status(404).json({ error: 'User tidak ditemukan' });
    // Aturan yang sama dengan membuat akun: hanya peran di bawahnya, di wilayahnya sendiri.
    if (!canCreateRole(req.user.role, target.role) || !validateRtRwBoundary(req.user.role, req.user.rtRw, target.rtRw).valid) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    await prisma.user.delete({ where: { id: target.id } });
    res.json({ success: true });
  } catch (error) {
    if (error.code === 'P2003') {
      return res.status(409).json({ error: 'Akun ini punya laporan atau riwayat, jadi tidak bisa dihapus' });
    }
    res.status(400).json({ error: 'Gagal menghapus user' });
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
      return res.status(403).json({ error: 'Insufficient permissions' });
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
    if (role && role !== 'all') {
      if (kondisiWhere.role) {
        // Jika sudah ada filter role, gabungkan dengan AND
        if (Array.isArray(kondisiWhere.role.in)) {
          kondisiWhere.role = {
            in: kondisiWhere.role.in.filter(r => r === role)
          };
        } else {
          kondisiWhere.role = role;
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
    res.status(400).json({ error: error.message });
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
    
    if (!warga) {
      return res.status(404).json({ error: 'Warga tidak ditemukan' });
    }
    
    if (warga.role !== 'warga') {
      return res.status(400).json({ error: 'Hanya warga yang dapat diverifikasi' });
    }
    
    // Cek apakah warga sudah diverifikasi
    if (warga.isVerified && approved) {
      return res.status(400).json({ error: 'Warga ini sudah diverifikasi sebelumnya' });
    }
    
    // Get verifier RT/RW untuk validasi
    const verifier = await prisma.user.findUnique({
      where: { id: idUser },
      select: { rtRw: true }
    });
    
    // Validasi: Admin RT/RW hanya bisa verifikasi warga di RT/RW mereka (kecuali Super Admin)
    if (roleUser !== 'admin' && roleUser !== 'admin_sistem') {
      if (!canAccessRtRw(roleUser, verifier?.rtRw, warga.rtRw)) {
        return res.status(403).json({ 
          error: 'Anda hanya dapat memverifikasi warga di RT/RW Anda sendiri',
          yourRtRw: verifier?.rtRw,
          wargaRtRw: warga.rtRw
        });
      }
    }
    
    // Update status verifikasi
    const updatedWarga = await prisma.user.update({
      where: { id: parseInt(userId) },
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
    });
    
    console.log(`[User Verification] User ${idUser} (${roleUser}) ${approved ? 'approved' : 'rejected'} verification for warga ${userId}`);
    
    res.json({
      success: true,
      message: approved ? 'Warga berhasil diverifikasi' : 'Verifikasi warga ditolak',
      warga: updatedWarga
    });
  } catch (error) {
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
    res.status(400).json({ error: error.message || 'Gagal memperbarui profil' });
  }
});

// Change password (untuk user yang sudah login)
router.patch('/password', authenticate, async (req, res) => {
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
    
    // Update password
    await prisma.user.update({
      where: { id: userId },
      data: {
        passwordHash: newPasswordHash,
      }
    });
    
    console.log(`[Password Change] User ${userId} changed password`);
    
    res.json({
      success: true,
      message: 'Password berhasil diubah'
    });
  } catch (error) {
    console.error('[Password Change] Error:', error);
    res.status(400).json({ error: error.message || 'Gagal mengubah password' });
  }
});

// Send email verification code (OTP)
router.post('/send-verification-code', batasiKode, async (req, res) => {
  try {
    const { email, type = 'registration' } = req.body;
    
    if (!email) {
      return res.status(400).json({ error: 'Email wajib diisi' });
    }
    
    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({ error: 'Format email tidak valid' });
    }
    
    const { sendVerificationCode } = require('../services/emailVerificationService');
    const result = await sendVerificationCode(email, type, null);
    
    if (!result.success) {
      return res.status(400).json({ error: result.error || 'Gagal mengirim kode verifikasi' });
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
    
    if (!code.match(/^\d{6}$/)) {
      return res.status(400).json({ error: 'Kode verifikasi harus 6 digit angka' });
    }
    
    const { verifyCode } = require('../services/emailVerificationService');
    const result = await verifyCode(email, code, type);
    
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
