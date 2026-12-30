const express = require('express');
const prisma = require('../database/prisma');
const { authenticate, requireRole, batasiAkun, batasiLaporan, belumDiverifikasi } = require('../middleware/auth');
const { simpanan } = require('../utils/batasDatabase');
const { requirePermission } = require('../middleware/permissions');
const { PERMISSIONS, hasPermission } = require('../utils/permissions');
const { canUseBlockchain, getReportBlockchainLogs, getAllBlockchainLogs } = require('../services/blockchainService');
const { kirimLaporan, LaporanDitolak, formatLaporan } = require('../services/reportService');
const { jalankanAksi, batalkanLaporan, allowedActions } = require('../services/reportWorkflow');
const { verifyReport } = require('../services/ledgerService');
const { PhotoError } = require('../services/photoService');
const { PETUGAS, canViewReport, visibleReportsWhere, wilayahWhere, emitReport } = require('../services/reportAccess');
const { forwardGeocode } = require('../services/geocodingService'); // Untuk convert alamat ke koordinat di map
const { validateLocationForRT, batasRt, angkaKoordinat, koordinatSah } = require('../services/locationValidationService');
const { deretWaktu } = require('../utils/deretWaktu');
const diLatar = require('../utils/diLatar');

const router = express.Router();
const LAPORAN_MAKS = 1000; // per permintaan; halaman web meminta sisanya sendiri (semuaLaporan di lib/api.ts)
const STATUS_LAPORAN = new Set(['pending', 'in_progress', 'awaiting_verification', 'resolved', 'completed', 'rejected', 'cancelled']);
const batasiAlamat = batasiAkun(30, { store: simpanan('alamat') });
const batasiVerifikasi = batasiAkun(30, { store: simpanan('verifikasi') });
const batasiAksi = batasiAkun(60, { store: simpanan('aksi') });
const batasiFotoBukti = batasiAkun(60, { store: simpanan('foto-bukti') });
const jawabGalat = (res, error) => {
  if (error instanceof LaporanDitolak) {
    const rincian = Object.keys(error.rincian ?? {}).length ? error.rincian : {};
    return res.status(error.status ?? 400).json({ error: error.message, ...rincian });
  }
  return res.status(400).json({ error: 'Permintaan tidak bisa diproses' });
};

/** Memuat laporan ke req.laporan, atau menjawab 404/403. Dipakai oleh rute yang tidak membaca snapshot sendiri. Foto bukti tidak ikut dimuat. */
const muatLaporan = async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const laporan = Number.isInteger(id) && await prisma.report.findUnique({
      where: { id }, omit: { completionPhoto: true },
      include: { user: { select: { id: true, name: true, email: true, rtRw: true } } },
    });
    if (!laporan) return res.status(404).json({ error: 'Laporan tidak ditemukan.' });
    if (!canViewReport(req.user, laporan)) return res.status(403).json({ error: 'Anda tidak memiliki akses ke laporan ini' });
    req.laporan = laporan;
    next();
  } catch (error) {
    next(error);
  }
};

// Reverse geocoding: Convert lat/lng to address
router.post('/reverse-geocode', authenticate, batasiAlamat, async (req, res) => {
  try {
    const { latitude, longitude } = req.body;
    
    if (!latitude || !longitude) {
      return res.status(400).json({ error: 'Latitude dan longitude diperlukan' });
    }
    
    // Try Google Maps API first, fallback to OSM
    const { reverseGeocode, reverseGeocodeOSM } = require('../services/geocodingService');
    let address = await reverseGeocode(latitude, longitude);
    if (!address) {
      address = await reverseGeocodeOSM(latitude, longitude);
    }
    
    if (!address) {
      return res.status(404).json({ error: 'Alamat tidak ditemukan untuk koordinat tersebut' });
    }
    
    res.json({ address, latitude, longitude });
  } catch (error) {
    console.error('Reverse geocoding error:', error);
    res.status(500).json({ error: 'Gagal melakukan reverse geocoding' });
  }
});

// Buat laporan baru
router.post('/', authenticate, requirePermission(PERMISSIONS.REPORT_CREATE), batasiLaporan, async (req, res) => {
  try {
    res.json(await kirimLaporan(req.app.get('io'), req.user.userId, req.body));
  } catch (error) {
    const ditolak = error instanceof LaporanDitolak || error instanceof PhotoError;
    if (!ditolak) console.error('[Report] Gagal membuat laporan:', error.code ?? error.name);
    res.status(error.status ?? 400).json({ error: ditolak ? error.message : 'Gagal membuat laporan', ...error.rincian });
  }
});

// Ambil semua laporan (dengan filter)
router.get('/', authenticate, async (req, res) => {
  try {
    const { status, category, urgency, limit, offset, search, escalated } = req.query;
    const idUser = req.user.userId;
    const roleUser = req.user.role;
    
    // Bangun kondisi where
    const kondisiWhere = {};
    const kondisiDan = [];
    
    // my_reports=true: hanya laporan sendiri (halaman /laporan). Selain itu: semua yang boleh dilihat.
    const myReportsOnly = req.query.my_reports === 'true';
    kondisiDan.push(myReportsOnly ? { userId: idUser } : visibleReportsWhere(req.user));
    
    // Validasi limit dan offset untuk mencegah error
    const parsedLimit = Math.min(limit ? parseInt(limit) : LAPORAN_MAKS, LAPORAN_MAKS);
    const parsedOffset = offset ? parseInt(offset) : undefined;
    
    if (limit && (isNaN(parsedLimit) || parsedLimit < 0)) {
      return res.status(400).json({ error: 'Parameter limit harus berupa angka positif' });
    }
    if (offset && (isNaN(parsedOffset) || parsedOffset < 0)) {
      return res.status(400).json({ error: 'Parameter offset harus berupa angka positif' });
    }
    
    if (status !== undefined) {
      const daftarStatus = Array.isArray(status) ? status : [status];
      if (!daftarStatus.length || daftarStatus.some((nilai) => !STATUS_LAPORAN.has(nilai))) {
        return res.status(400).json({ error: 'Parameter status tidak sah.' });
      }
      if (daftarStatus.includes('resolved') && !daftarStatus.includes('completed')) daftarStatus.push('completed');
      kondisiWhere.status = daftarStatus.length > 1 ? { in: daftarStatus } : daftarStatus[0];
    }
    if (escalated === '1' || escalated === 'true') {
      kondisiWhere.escalatedAt = { not: null };
    }

    for (const [nama, nilai] of Object.entries({ category, urgency })) {
      if (nilai !== undefined && typeof nilai !== 'string') {
        return res.status(400).json({ error: `Parameter ${nama} harus berupa teks.` });
      }
      if (nilai) kondisiWhere[nama] = nilai;
    }

    // Filter pencarian
    if (search) {
      kondisiDan.push({
        OR: [
          { title: { contains: search, mode: 'insensitive' } },
          { description: { contains: search, mode: 'insensitive' } },
          { location: { contains: search, mode: 'insensitive' } },
          { user: { name: { contains: search, mode: 'insensitive' } } }
        ]
      });
    }
    
    // Gabungkan semua kondisi
    if (kondisiDan.length > 0) {
      kondisiWhere.AND = kondisiDan;
    }
    
    // Ambil laporan dengan info user
    // Pastikan kondisiWhere valid sebelum query
    let finalWhere = {};
    if (Object.keys(kondisiWhere).length > 0) {
      finalWhere = kondisiWhere;
    }
    
    const [daftarLaporan, totalLaporan] = await Promise.all([
      prisma.report.findMany({
        where: finalWhere,
        omit: { imageUrl: true, completionPhoto: true }, // foto tersimpan sebagai teks besar dan tidak pernah dikirim di daftar
        include: {
          user: {
            select: {
              name: true,
              email: true,
              rtRw: true  // Tambahkan rtRw untuk debugging
            }
          }
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: parsedLimit,
        skip: parsedOffset
      }),
      prisma.report.count({ where: finalWhere })
    ]);
    
    // Email pelapor hanya untuk petugas, bukan untuk sesama warga
    const data = daftarLaporan.map((laporan) => ({
      ...formatLaporan(laporan),
      ...(PETUGAS.includes(roleUser) && { user_email: laporan.user.email }),
    }));
    
    res.json({
      data,
      total: totalLaporan,
      page: parsedOffset ? Math.floor(parsedOffset / (parsedLimit || 10)) + 1 : 1,
      limit: parsedLimit || 10,
    });
  } catch (error) {
    console.error('[Reports API] Error fetching reports:', error);
    // Return error yang lebih informatif
    let errorMessage = 'Gagal mengambil data laporan';
    let statusCode = 400;
    
    // Handle Prisma errors
    if (error.code && error.code.startsWith('P')) {
      if (error.code === 'P2002') {
        statusCode = 409;
        errorMessage = 'Konflik data';
      } else if (error.code === 'P2025') {
        statusCode = 404;
        errorMessage = 'Data tidak ditemukan';
      } else {
        errorMessage = 'Database error';
      }
    }
    
    res.status(statusCode).json({ 
      error: errorMessage,
    });
  }
});

// Statistik analitik (admin/pengurus)
// GET /api/reports/map - Data laporan untuk peta (dengan lat/lng)
router.get('/map', authenticate, async (req, res) => {
  try {
    const idUser = req.user.userId;
    const roleUser = req.user.role;
    const { rtFilter, rwFilter } = req.query; // Filter RT/RW untuk Admin RW & Super Admin
    
    // Get user untuk filter RT/RW
    const user = await prisma.user.findUnique({
      where: { id: idUser },
      select: { rtRw: true, role: true }
    });
    
    // Helper untuk format boundary response
    const formatBoundary = (boundaryUser) => ({
      center: {
        lat: boundaryUser.rtRwLatitude,
        lng: boundaryUser.rtRwLongitude
      },
      radius: boundaryUser.rtRwRadius || null,
      polygon: boundaryUser.rtRwPolygon || null
    });
    
    const fetchBoundaryForRtRw = async (rtRwValue) => {
      if (!rtRwValue) return null;
      const boundaryUser = await batasRt(rtRwValue);
      return boundaryUser ? formatBoundary(boundaryUser) : null;
    };
    
    const fetchBoundaryForRw = async (rwValue) => {
      if (!rwValue) return null;
      const candidates = await prisma.user.findMany({
        where: {
          rtRw: {
            endsWith: `/${rwValue}`,
            mode: 'insensitive'
          },
          rtRwLatitude: { not: null },
          rtRwLongitude: { not: null },
          role: {
            in: ['admin_rw', 'ketua_rt', 'sekretaris_rt', 'sekretaris']
          }
        },
        select: {
          rtRwLatitude: true,
          rtRwLongitude: true,
          rtRwRadius: true,
          rtRwPolygon: true,
          role: true
        },
        take: 10
      });
      
      if (!candidates.length) return null;
      const preferred = candidates.find((c) => c.role === 'admin_rw') || candidates[0];
      return formatBoundary(preferred);
    };
    
    // Build query berdasarkan role
    let whereClause = {};
    let boundaryRtRw = null;
    let boundaryRw = null;
    let boundaryInfo = null;
    let boundaryType = null;
    let boundaryLabel = null;
    let parentBoundaryInfo = null;
    let parentBoundaryLabel = null;
    
    if (roleUser === 'warga') {
      if (user?.rtRw) {
        whereClause = {
          user: {
            rtRw: user.rtRw
          }
        };
        boundaryRtRw = user.rtRw;
      } else {
        whereClause = { userId: idUser };
      }
    } else if (roleUser === 'admin_rw') {
      const rwPart = user?.rtRw?.split('/')[1];
      if (rtFilter && rwPart) {
        const fullRt = `${rtFilter}/${rwPart}`;
        whereClause = { user: { rtRw: fullRt } };
        boundaryRtRw = fullRt;
      } else if (rwPart) {
        whereClause = {
          user: {
            rtRw: {
              endsWith: `/${rwPart}`,
              mode: 'insensitive'
            }
          }
        };
        boundaryRw = rwPart;
      }
    } else if (['ketua_rt', 'sekretaris_rt', 'sekretaris', 'pengurus'].includes(roleUser)) {
      if (user?.rtRw) {
        whereClause = {
          user: {
            rtRw: user.rtRw
          }
        };
        boundaryRtRw = user.rtRw;
      }
    } else if (roleUser === 'admin' || roleUser === 'admin_sistem') {
      if (rtFilter && rwFilter) {
        const fullRt = `${rtFilter}/${rwFilter}`;
        whereClause = { user: { rtRw: fullRt } };
        boundaryRtRw = fullRt;
      } else if (rwFilter) {
        whereClause = {
          user: {
            rtRw: {
              endsWith: `/${rwFilter}`,
              mode: 'insensitive'
            }
          }
        };
        boundaryRw = rwFilter;
      }
    }
    // Role lain (admin pusat tanpa filter) akan melihat semua data (whereClause tetap {})
    
    // Get reports
    const reports = await prisma.report.findMany({
      where: { AND: [visibleReportsWhere(req.user), whereClause] },
      select: {
        id: true,
        title: true,
        description: true,
        location: true,
        latitude: true,
        longitude: true,
        category: true,
        urgency: true,
        status: true,
        createdAt: true,
        user: {
          select: {
            name: true,
            rtRw: true
          }
        }
      },
      orderBy: {
        createdAt: 'desc'
      },
      take: 500 // Limit untuk performa
    });
    
    // Sekali per RT, bukan sekali per laporan
    const daftarRt = [...new Set(reports.map((r) => r.user.rtRw).filter(Boolean))];
    const batasPerRt = new Map(await Promise.all(daftarRt.map(async (rtRw) => [rtRw, await batasRt(rtRw)])));

    // Format data untuk map (gunakan koordinat tersimpan terlebih dahulu, fallback ke geocoding)
    const mapDataPromises = reports.map(async (report) => {
      let lat = report.latitude;
      let lng = report.longitude;
      let geocodeConfidence = null;
      
      // Jika belum ada koordinat, lakukan forward geocoding
      if ((!lat || !lng) && report.location) {
        const locationLower = report.location.toLowerCase().trim();
        const genericKeywords = ['alamat', 'lokasi', 'tempat', 'tidak disebutkan', 'unknown', '[alamat]', '[lokasi]'];
        const isGeneric = genericKeywords.some(keyword => locationLower === keyword || locationLower.startsWith(`${keyword} `));
        
        if (isGeneric || report.location.trim().length < 3) {
          console.log(`[Map] Skipping geocoding for report ${report.id}: location too generic or short`);
        } else {
          try {
            let enhancedLocation = report.location;
            if (report.user.rtRw) {
              enhancedLocation = `${report.location}, ${report.user.rtRw}, Jakarta, Indonesia`;
            } else {
              enhancedLocation = `${report.location}, Jakarta, Indonesia`;
            }
            
            const geocodeResult = await forwardGeocode(enhancedLocation);
            if (geocodeResult) {
              lat = geocodeResult.lat;
              lng = geocodeResult.lng;
              geocodeConfidence = geocodeResult.confidence;
              console.log(`[Map] ✅ Geocoded report ${report.id} [${geocodeResult.confidence}]`);
            } else {
              console.log(`[Map] ❌ No geocoding result for report ${report.id}`);
            }
          } catch (error) {
            console.warn(`[Map] Failed to geocode location for report ${report.id}:`, error.message);
          }
        }
      }
      
      // Validasi jarak terhadap RT/RW boundary (jika ada)
      let locationMismatch = false;
      let locationDistance = null;
      
      if (lat && lng && report.user.rtRw) {
        try {
          const rtRwUser = batasPerRt.get(report.user.rtRw);
          if (rtRwUser) {
            const validation = validateLocationForRT(lat, lng, rtRwUser);
            locationMismatch = validation.mismatch || false;
            locationDistance = validation.distance || null;
            
            if (locationMismatch) {
              console.log(`[Map] ⚠️ Report ${report.id} location mismatch: ${locationDistance}m dari center RT/RW`);
            }
          }
        } catch (error) {
          console.warn(`[Map] Failed to validate location for report ${report.id}:`, error.message);
        }
      }
      
      return {
        id: report.id,
        title: report.title,
        description: report.description,
        location: report.location,
        lat,
        lng,
        geocodeConfidence,
        category: report.category,
        urgency: report.urgency,
        status: report.status,
        createdAt: report.createdAt,
        userName: report.user.name,
        rtRw: report.user.rtRw,
        locationMismatch,
        locationDistance
      };
    });
    
    const mapData = await Promise.all(mapDataPromises);
    const reportsWithCoords = mapData.filter(r => r.lat && r.lng);
    
    // Tentukan boundary yang tepat berdasarkan filter/role
    if (boundaryRtRw) {
      boundaryInfo = await fetchBoundaryForRtRw(boundaryRtRw);
      if (boundaryInfo) {
        boundaryType = 'rt';
        boundaryLabel = boundaryRtRw;
      }
    }
    if (!boundaryInfo && boundaryRw) {
      boundaryInfo = await fetchBoundaryForRw(boundaryRw);
      if (boundaryInfo) {
        boundaryType = 'rw';
        boundaryLabel = boundaryRw;
      }
    }
    if (!boundaryInfo && user?.rtRw) {
      boundaryInfo = await fetchBoundaryForRtRw(user.rtRw);
      if (boundaryInfo) {
        const userRole = user?.role || '';
        boundaryType = userRole === 'admin_rw' ? 'rw' : 'rt';
        boundaryLabel = user.rtRw;
      }
    }
    
    // Jika boundary RT terpilih, coba ambil boundary RW (parent) agar bisa ditampilkan bersamaan
    if (boundaryType === 'rt') {
      let parentLabelCandidate = null;
      if (rwFilter && ['admin', 'admin_sistem'].includes(roleUser)) {
        parentLabelCandidate = rwFilter;
      } else if (boundaryLabel?.includes('/')) {
        const parts = boundaryLabel.split('/');
        parentLabelCandidate = parts[1];
      }
      if (parentLabelCandidate) {
        const parentBoundary = await fetchBoundaryForRw(parentLabelCandidate);
        if (parentBoundary) {
          parentBoundaryInfo = {
            ...parentBoundary,
            type: 'rw',
            label: parentLabelCandidate.startsWith('RW') ? parentLabelCandidate : parentLabelCandidate
          };
          parentBoundaryLabel = parentBoundaryInfo.label;
        }
      }
    }
    
    // Kumpulan boundary global untuk super admin (lihat semua RW/RT sekaligus)
    let allBoundaries = null;
    const includeAllBoundaries = (roleUser === 'admin' || roleUser === 'admin_sistem') && !rtFilter && !rwFilter;
    if (includeAllBoundaries) {
      const [rwBoundaryUsers, rtBoundaryUsers] = await Promise.all([
        prisma.user.findMany({
          where: {
            role: 'admin_rw',
            rtRwLatitude: { not: null },
            rtRwLongitude: { not: null },
          },
          select: {
            rtRw: true,
            rtRwLatitude: true,
            rtRwLongitude: true,
            rtRwRadius: true,
            rtRwPolygon: true,
          },
        }),
        prisma.user.findMany({
          where: {
            role: { in: ['ketua_rt', 'sekretaris_rt', 'sekretaris', 'pengurus'] },
            rtRwLatitude: { not: null },
            rtRwLongitude: { not: null },
          },
          select: {
            rtRw: true,
            rtRwLatitude: true,
            rtRwLongitude: true,
            rtRwRadius: true,
            rtRwPolygon: true,
          },
        }),
      ]);
      
      const formatBoundary = (boundaryUser, type) => ({
        type,
        label: boundaryUser.rtRw,
        center: {
          lat: boundaryUser.rtRwLatitude,
          lng: boundaryUser.rtRwLongitude,
        },
        radius: boundaryUser.rtRwRadius,
        polygon: boundaryUser.rtRwPolygon,
      });
      
      allBoundaries = [
        ...rwBoundaryUsers.map((u) => formatBoundary(u, 'rw')),
        ...rtBoundaryUsers.map((u) => formatBoundary(u, 'rt')),
      ];
    }
    
    res.json({
      reports: mapData,
      reportsWithCoords,
      rtRwBoundary: boundaryInfo
        ? {
            ...boundaryInfo,
            type: boundaryType,
            label: boundaryLabel,
          }
        : null,
      parentBoundary: parentBoundaryInfo,
      allBoundaries,
      total: mapData.length,
      totalWithCoords: reportsWithCoords.length
    });
  } catch (error) {
    console.error('Error fetching map data:', error);
    res.status(500).json({ error: 'Gagal mengambil data peta' });
  }
});

// GET /api/reports/realtime-feed - Fetch recent reports for realtime feed (filtered by role)
router.get('/realtime-feed', authenticate, async (req, res) => {
  try {
    // Get recent reports (last 10, ordered by created_at desc)
    const reports = await prisma.report.findMany({
      where: visibleReportsWhere(req.user),
      take: 10,
      orderBy: {
        createdAt: 'desc'
      },
      select: {
        id: true,
        title: true,
        location: true,
        status: true,
        category: true,
        urgency: true,
        createdAt: true,
        user: {
          select: {
            name: true,
            rtRw: true
          }
        }
      }
    });
    
    // Format data untuk frontend
    const formattedReports = reports.map(report => ({
      id: report.id,
      title: report.title,
      location: report.location,
      status: report.status,
      category: report.category,
      urgency: report.urgency,
      user_name: report.user.name,
      rt_rw: report.user.rtRw,
      created_at: report.createdAt
    }));
    
    res.json({
      reports: formattedReports,
      total: formattedReports.length
    });
  } catch (error) {
    console.error('Error fetching realtime feed:', error);
    res.status(500).json({ error: 'Gagal mengambil data feed' });
  }
});

// POST /api/reports/admin/rt-rw/set-location - Set RT/RW boundary (untuk Admin RT/RW)
router.post('/admin/rt-rw/set-location', authenticate, requirePermission(PERMISSIONS.RT_RW_SET_LOCATION), async (req, res) => {
  try {
    const idUser = req.user.userId;
    const roleUser = req.user.role;
    const {
      latitude,
      longitude,
      radius,
      polygon,
      targetLevel,
      targetRw,
      targetRt,
    } = req.body;
    
    if (latitude == null || longitude == null) {
      return res.status(400).json({ error: 'Latitude dan longitude diperlukan' });
    }
    const lat = angkaKoordinat(latitude);
    const lng = angkaKoordinat(longitude);
    if (!koordinatSah(lat, lng)) {
      return res.status(400).json({ error: 'Latitude dan longitude harus berupa angka dalam rentang yang sah' });
    }
    
    if (radius && (isNaN(radius) || radius < 100 || radius > 10000)) {
      return res.status(400).json({ error: 'Radius harus antara 100-10000 meter' });
    }
    
    const titikWajar = (t) => {
      const [lat, lng] = [t?.lat ?? t?.latitude, t?.lng ?? t?.longitude];
      return typeof lat === 'number' && Math.abs(lat) <= 90 && typeof lng === 'number' && Math.abs(lng) <= 180;
    };
    if (polygon != null && !(Array.isArray(polygon) && polygon.length >= 3 && polygon.length <= 500 && polygon.every(titikWajar))) {
      return res.status(400).json({ error: 'Batas wilayah harus 3 sampai 500 titik koordinat' });
    }

    const parsedRadius = radius ? parseInt(radius, 10) : null;
    const isSuperAdmin = roleUser === 'admin' || roleUser === 'admin_sistem';
    
    let targetUserId = idUser;
    let effectiveLevel = null;
    let targetLabel = null;
    
    if (targetLevel) {
      if (!isSuperAdmin) {
        return res.status(403).json({ error: 'Hanya Super Admin yang dapat menyetel lokasi untuk RT/RW lain' });
      }
      
      if (targetLevel === 'rw') {
        if (!targetRw) {
          return res.status(400).json({ error: 'targetRw diperlukan untuk menyetel lokasi RW' });
        }
        const adminRw = await prisma.user.findFirst({
          where: {
            role: 'admin_rw',
            rtRw: {
              endsWith: `/${targetRw}`,
              mode: 'insensitive'
            }
          },
          orderBy: { createdAt: 'asc' }
        });
        
        if (!adminRw) {
          return res.status(404).json({ error: `Admin RW untuk ${targetRw} tidak ditemukan` });
        }
        
        targetUserId = adminRw.id;
        targetLabel = adminRw.rtRw;
        effectiveLevel = 'rw';
      } else if (targetLevel === 'rt') {
        if (!targetRw || !targetRt) {
          return res.status(400).json({ error: 'targetRw dan targetRt diperlukan untuk menyetel lokasi RT' });
        }
        const targetRtRw = `${targetRt}/${targetRw}`;
        const rtManagers = await prisma.user.findMany({
          where: {
            rtRw: {
              equals: targetRtRw,
              mode: 'insensitive'
            },
            role: {
              in: ['ketua_rt', 'sekretaris_rt', 'sekretaris']
            }
          },
          orderBy: { createdAt: 'asc' },
          take: 5
        });
        
        const rolePriority = { ketua_rt: 1, sekretaris_rt: 2, sekretaris: 3 };
        const sorted = rtManagers.sort((a, b) => (rolePriority[a.role] || 99) - (rolePriority[b.role] || 99));
        const targetUser = sorted[0];
        
        if (!targetUser) {
          return res.status(404).json({ error: `Pengelola RT ${targetRtRw} tidak ditemukan` });
        }
        
        targetUserId = targetUser.id;
        targetLabel = targetUser.rtRw;
        effectiveLevel = 'rt';
      } else {
        return res.status(400).json({ error: 'targetLevel tidak valid. Gunakan "rw" atau "rt"' });
      }
    }
    
    const updatedUser = await prisma.user.update({
      where: { id: targetUserId },
      data: {
        rtRwLatitude: lat,
        rtRwLongitude: lng,
        rtRwRadius: parsedRadius,
        rtRwPolygon: polygon || null
      },
      select: {
        id: true,
        rtRw: true,
        role: true,
        rtRwLatitude: true,
        rtRwLongitude: true,
        rtRwRadius: true,
        rtRwPolygon: true
      }
    });
    
    if (!targetLabel) {
      targetLabel = updatedUser.rtRw;
    }
    if (!effectiveLevel) {
      effectiveLevel = ['admin_rw'].includes(updatedUser.role) ? 'rw' : 'rt';
    }
    
    res.json({ 
      success: true,
      message: `Lokasi ${effectiveLevel.toUpperCase()} berhasil disimpan`,
      target: targetLabel,
      targetLevel: effectiveLevel,
      boundary: {
        center: { lat, lng },
        radius: parsedRadius,
        polygon: polygon || null
      }
    });
  } catch (error) {
    console.error('Error setting RT/RW location:', error);
    res.status(500).json({ error: 'Gagal menyimpan lokasi RT/RW' });
  }
});

// GET /api/reports/stats/warga - Statistik laporan untuk warga (laporan mereka sendiri)
router.get('/stats/warga', authenticate, async (req, res) => {
  try {
    const idUser = req.user.userId;
    const roleUser = req.user.role;
    
    // Hanya untuk warga
    if (roleUser !== 'warga') {
      return res.status(403).json({ error: 'Endpoint ini hanya untuk warga' });
    }
    
    // Statistik laporan user sendiri
    const [total, pending, inProgress, awaiting, resolved, rejected, cancelled] = await Promise.all([
      prisma.report.count({ where: { userId: idUser } }),
      prisma.report.count({ where: { userId: idUser, status: 'pending' } }),
      prisma.report.count({ where: { userId: idUser, status: 'in_progress' } }),
      prisma.report.count({ where: { userId: idUser, status: 'awaiting_verification' } }),
      prisma.report.count({ where: { userId: idUser, status: { in: ['resolved', 'completed'] } } }),
      prisma.report.count({ where: { userId: idUser, status: 'rejected' } }),
      prisma.report.count({ where: { userId: idUser, status: 'cancelled' } })
    ]);
    
    res.json({
      totals: {
        total_reports: total,
        pending_reports: pending,
        in_progress_reports: inProgress,
        awaiting_verification_reports: awaiting,
        awaiting_verification: awaiting,
        resolved_reports: resolved,
        rejected_reports: rejected,
        cancelled_reports: cancelled
      }
    });
  } catch (error) {
    console.error('Error fetching warga stats:', error);
    res.status(500).json({ error: 'Gagal mengambil statistik' });
  }
});

// GET /api/reports/stats/rw-list - Daftar RW dengan ringkasan (untuk Super Admin)
router.get('/stats/rw-list', authenticate, async (req, res) => {
  try {
    const roleUser = req.user.role;
    
    if (roleUser !== 'admin' && roleUser !== 'admin_sistem') {
      return res.status(403).json({ error: 'Endpoint ini hanya untuk Super Admin' });
    }
    
    // Get all unique RW
    const rwList = await prisma.user.findMany({
      where: {
        rtRw: {
          not: null
        }
      },
      select: {
        rtRw: true
      },
      distinct: ['rtRw']
    });
    
    // Extract RW numbers
    const uniqueRWs = [...new Set(rwList.map(u => {
      const parts = u.rtRw?.split('/');
      return parts?.[1] || null;
    }).filter(Boolean))].sort((a, b) => {
      const numA = parseInt(a.replace('RW', '')) || 0;
      const numB = parseInt(b.replace('RW', '')) || 0;
      return numA - numB;
    });
    
    // Get ringkasan per RW (jumlah RT dan warga)
    const rwSummary = await Promise.all(uniqueRWs.map(async (rw) => {
      // Normalize RW format untuk exact match (RW001, RW002, dll)
      const rwNormalized = rw.toUpperCase().startsWith('RW') ? rw.toUpperCase() : `RW${rw}`;
      
      // Get unique RT dalam RW dengan exact match pattern
      // Pattern: RT001/RW001, RT002/RW001, dll (harus exact match dengan RW)
      const rtUsers = await prisma.user.findMany({
        where: {
          rtRw: {
            endsWith: `/${rwNormalized}`, // Exact match di akhir string
            mode: 'insensitive'
          }
        },
        select: {
          rtRw: true
        },
        distinct: ['rtRw']
      });
      
      // Extract unique RT numbers (filter RT000 atau RT yang tidak valid)
      const uniqueRTs = [...new Set(rtUsers.map(u => {
        if (!u.rtRw) return null;
        const parts = u.rtRw.split('/');
        if (parts.length !== 2) return null;
        const rtPart = parts[0]?.trim();
        const rwPart = parts[1]?.trim();
        // Verify RW matches
        if (rwPart?.toUpperCase() !== rwNormalized) return null;
        // Filter RT000 atau RT yang tidak valid (RT dengan angka 0 setelah RT)
        const rtNumber = parseInt(rtPart.replace(/RT/i, '').replace(/^0+/, '')) || 0;
        if (rtNumber === 0) {
          // Hanya log di development mode
          if (process.env.NODE_ENV === 'development') {
            console.log(`[RW Summary] ${rwNormalized}: Filtering out invalid RT: ${rtPart}`);
          }
          return null; // Filter RT000 atau RT yang tidak valid
        }
        return rtPart || null;
      }).filter(Boolean))].sort((a, b) => {
        // Sort by RT number
        const numA = parseInt(a.replace(/RT/i, '').replace(/^0+/, '')) || 0;
        const numB = parseInt(b.replace(/RT/i, '').replace(/^0+/, '')) || 0;
        return numA - numB;
      });
      
      // Hanya log di development mode untuk mengurangi noise
      if (process.env.NODE_ENV === 'development') {
        console.log(`[RW Summary] ${rwNormalized}: Found ${uniqueRTs.length} RT(s):`, uniqueRTs);
      }
      
      // Count total warga di RW dengan exact match
      const totalWarga = await prisma.user.count({
        where: {
          rtRw: {
            endsWith: `/${rwNormalized}`, // Exact match di akhir string
            mode: 'insensitive'
          },
          role: 'warga'
        }
      });
      
      // Count total laporan di RW dengan exact match
      const totalReports = await prisma.report.count({
        where: {
          user: {
            rtRw: {
              endsWith: `/${rwNormalized}`, // Exact match di akhir string
              mode: 'insensitive'
            }
          }
        }
      });
      const awaitingVerificationReports = await prisma.report.count({
        where: {
          status: 'awaiting_verification',
          user: { rtRw: { endsWith: `/${rwNormalized}`, mode: 'insensitive' } }
        }
      });
      
      // Hanya log di development mode
      if (process.env.NODE_ENV === 'development') {
        console.log(`[RW Summary] ${rwNormalized}: ${totalWarga} warga, ${totalReports} laporan`);
      }
      
      return {
        rw: rwNormalized,
        label: rwNormalized,
        rtCount: uniqueRTs.length,
        totalWarga: totalWarga,
        totalReports: totalReports,
        awaitingVerificationReports,
        awaiting_verification: awaitingVerificationReports,
        rtList: uniqueRTs // Tambahkan daftar RT untuk debugging
      };
    }));
    
    res.json({
      rwList: rwSummary,
      totalRW: uniqueRWs.length,
      totalRT: rwSummary.reduce((sum, rw) => sum + rw.rtCount, 0)
    });
  } catch (error) {
    console.error('Error fetching RW list:', error);
    res.status(500).json({ error: 'Gagal mengambil daftar RW' });
  }
});

// GET /api/reports/stats/rt-list - Daftar RT dalam RW (untuk Admin RW atau Super Admin dengan RW filter)
router.get('/stats/rt-list', authenticate, requireRole(PETUGAS), async (req, res) => {
  try {
    const idUser = req.user.userId;
    const roleUser = req.user.role;
    const { rwFilter } = req.query; // Untuk Super Admin: filter RT berdasarkan RW
    
    let rwPart = null;
    
    if (roleUser === 'admin_rw') {
      // Admin RW: ambil RT dalam RW mereka
      // Get user RT/RW
      const user = await prisma.user.findUnique({
        where: { id: idUser },
        select: { rtRw: true }
      });
      
      if (!user?.rtRw) {
        return res.json({ rtList: [] });
      }
      
      // Extract RW part
      rwPart = user.rtRw.split('/')[1];
    } else if ((roleUser === 'admin' || roleUser === 'admin_sistem') && rwFilter) {
      // Super Admin dengan RW filter: ambil RT dalam RW tertentu
      rwPart = rwFilter;
    } else if (roleUser === 'admin' || roleUser === 'admin_sistem') {
      // Super Admin tanpa RW filter: return empty (harus pilih RW dulu)
      return res.json({ rtList: [], rw: null });
    } else {
      return res.status(403).json({ error: 'Endpoint ini hanya untuk Admin RW atau Super Admin' });
    }
    
    // Normalize RW format
    const rwNormalized = rwPart.toUpperCase().startsWith('RW') ? rwPart.toUpperCase() : `RW${rwPart}`;
    
    // Get all unique RT/RW yang memiliki RW yang sama dengan exact match
    const rtList = await prisma.user.findMany({
      where: {
        rtRw: {
          endsWith: `/${rwNormalized}`, // Exact match di akhir string
          mode: 'insensitive'
        },
        role: {
          in: ['warga', 'ketua_rt', 'sekretaris_rt', 'sekretaris']
        }
      },
      select: {
        rtRw: true
      },
      distinct: ['rtRw']
    });
    
    console.log(`[RT List] Role: ${roleUser}, RW Part: ${rwNormalized}, Found ${rtList.length} RT/RW entries`);
    
    // Extract RT numbers and format dengan verifikasi RW
    const uniqueRTs = [...new Set(rtList.map(u => {
      if (!u.rtRw) return null;
      const parts = u.rtRw.split('/');
      if (parts.length !== 2) return null;
      const rtPart = parts[0]?.trim();
      const rwPart = parts[1]?.trim();
      // Verify RW matches
      if (rwPart?.toUpperCase() !== rwNormalized) return null;
      return rtPart || null;
    }).filter(Boolean))].sort((a, b) => {
      // Sort RT numbers naturally (RT001, RT002, etc)
      const numA = parseInt(a.replace(/RT/i, '').replace(/^0+/, '')) || 0;
      const numB = parseInt(b.replace(/RT/i, '').replace(/^0+/, '')) || 0;
      return numA - numB;
    });
    
    console.log(`[RT List] Unique RTs:`, uniqueRTs);
    
    const result = {
      rtList: uniqueRTs.map(rt => ({
        rt: rt,
        rtRw: `${rt}/${rwNormalized}`,
        label: `${rt}/${rwNormalized}`
      })),
      rw: rwNormalized
    };
    
    console.log(`[RT List] Response:`, result);
    
    res.json(result);
  } catch (error) {
    console.error('Error fetching RT list:', error);
    res.status(500).json({ error: 'Gagal mengambil daftar RT' });
  }
});

router.get('/stats', authenticate, requireRole(PETUGAS), async (req, res) => {
  try {
    const { period = 'day', rtFilter, rwFilter } = req.query; // 'day', 'week', 'month', rtFilter untuk Admin RW, rwFilter untuk Super Admin
    const rtRwUser = req.user.rtRw;
    const whereClause = { user: wilayahWhere(req.user, req.query) };

    // Jendela waktu dinamis berdasarkan periode
    const timeWindowDays = period === 'day' ? 30 : period === 'week' ? 84 : 365;
    const timeWindowMs = timeWindowDays * 24 * 60 * 60 * 1000;
    
    // Time series dengan filter RT/RW
    const reportsForTimeSeries = await prisma.report.findMany({
      where: {
        ...whereClause,
        createdAt: {
          gte: new Date(Date.now() - timeWindowMs)
        }
      },
      select: { createdAt: true }
    });

    const seriWaktu = deretWaktu(reportsForTimeSeries, period, 'id-ID');

    // Status distribution dengan filter
    const dataStatusMentah = await prisma.report.groupBy({
      by: ['status'],
      where: whereClause,
      _count: { id: true }
    });
    const statusTergabung = new Map();
    for (const baris of dataStatusMentah) {
      const status = baris.status === 'completed' ? 'resolved' : baris.status;
      statusTergabung.set(status, (statusTergabung.get(status) || 0) + Number(baris._count.id));
    }
    const berdasarkanStatus = [...statusTergabung].map(([status, count]) => ({ status, count }));

    // Category distribution dengan filter
    const dataKategoriMentah = await prisma.report.groupBy({
      by: ['category'],
      where: whereClause,
      _count: { id: true }
    });
    const berdasarkanKategori = dataKategoriMentah.map(baris => ({
      category: baris.category || 'unknown',
      count: Number(baris._count.id)
    }));

    // Urgency distribution dengan filter
    const dataUrgensiMentah = await prisma.report.groupBy({
      by: ['urgency'],
      where: whereClause,
      _count: { id: true }
    });
    const berdasarkanUrgensi = dataUrgensiMentah.map(baris => ({
      urgency: baris.urgency || 'unknown',
      count: Number(baris._count.id)
    }));

    // Totals dengan filter
    const totalReports = await prisma.report.count({ where: whereClause });
    const resolvedReports = await prisma.report.count({ 
      where: { ...whereClause, status: { in: ['resolved', 'completed'] } }
    });
    const awaitingReports = await prisma.report.count({
      where: { ...whereClause, status: 'awaiting_verification' }
    });
    const inProgressReports = await prisma.report.count({ 
      where: { ...whereClause, status: 'in_progress' } 
    });
    const pendingReports = await prisma.report.count({ 
      where: { ...whereClause, status: 'pending' } 
    });
    const cancelledReports = await prisma.report.count({ 
      where: { ...whereClause, status: 'cancelled' } 
    });

    const total = {
      total_reports: totalReports,
      resolved_reports: resolvedReports,
      awaiting_verification_reports: awaitingReports,
      awaiting_verification: awaitingReports,
      in_progress_reports: inProgressReports,
      pending_reports: pendingReports,
      cancelled_reports: cancelledReports
    };

    res.json({
      timeSeries: seriWaktu,
      byStatus: berdasarkanStatus,
      byCategory: berdasarkanKategori,
      byUrgency: berdasarkanUrgensi,
      totals: total,
      filter: {
        rtFilter: rtFilter || null,
        rwFilter: rwFilter || null,
        rtRw: rtRwUser || null
      }
    });
  } catch (error) {
    res.status(400).json({ error: error instanceof LaporanDitolak ? error.message : 'Permintaan tidak bisa diproses' });
  }
});

// GET /api/reports/stats/by-rt - Statistik per RT dalam RW (untuk Admin RW atau Super Admin dengan RW filter)
router.get('/stats/by-rt', authenticate, async (req, res) => {
  try {
    const idUser = req.user.userId;
    const roleUser = req.user.role;
    const { rwFilter } = req.query;
    
    let rwPart = null;
    
    if (roleUser === 'admin_rw') {
      const user = await prisma.user.findUnique({
        where: { id: idUser },
        select: { rtRw: true }
      });
      if (!user?.rtRw) {
        return res.json({ rtStats: [] });
      }
      rwPart = user.rtRw.split('/')[1];
    } else if ((roleUser === 'admin' || roleUser === 'admin_sistem') && rwFilter) {
      rwPart = rwFilter;
    } else {
      return res.status(403).json({ error: 'Endpoint ini hanya untuk Admin RW atau Super Admin dengan RW filter' });
    }
    
    // Normalize RW format
    const rwNormalized = rwPart.toUpperCase().startsWith('RW') ? rwPart.toUpperCase() : `RW${rwPart}`;
    
    // Get all RT dalam RW dengan exact match
    const rtUsers = await prisma.user.findMany({
      where: {
        rtRw: {
          endsWith: `/${rwNormalized}`, // Exact match di akhir string
          mode: 'insensitive'
        },
        role: {
          in: ['warga', 'ketua_rt', 'sekretaris_rt', 'sekretaris']
        }
      },
      select: {
        rtRw: true
      },
      distinct: ['rtRw']
    });
    
    // Extract unique RT numbers dengan verifikasi RW (filter RT000 atau RT yang tidak valid)
    const uniqueRTs = [...new Set(rtUsers.map(u => {
      if (!u.rtRw) return null;
      const parts = u.rtRw.split('/');
      if (parts.length !== 2) return null;
      const rtPart = parts[0]?.trim();
      const rwPart = parts[1]?.trim();
      // Verify RW matches
      if (rwPart?.toUpperCase() !== rwNormalized) return null;
      // Filter RT000 atau RT yang tidak valid (RT dengan angka 0 setelah RT)
      const rtNumber = parseInt(rtPart.replace(/RT/i, '').replace(/^0+/, '')) || 0;
      if (rtNumber === 0) {
        console.log(`[By-RT] ${rwNormalized}: Filtering out invalid RT: ${rtPart}`);
        return null; // Filter RT000 atau RT yang tidak valid
      }
      return rtPart || null;
    }).filter(Boolean))].sort((a, b) => {
      const numA = parseInt(a.replace(/RT/i, '').replace(/^0+/, '')) || 0;
      const numB = parseInt(b.replace(/RT/i, '').replace(/^0+/, '')) || 0;
      return numA - numB;
    });
    
    console.log(`[By-RT] RW: ${rwNormalized}, Found ${uniqueRTs.length} RT(s):`, uniqueRTs);
    
    // Get statistik per RT
    const rtStats = await Promise.all(uniqueRTs.map(async (rt) => {
      // Normalize RT format
      const rtNormalized = rt.toUpperCase().startsWith('RT') ? rt.toUpperCase() : `RT${rt}`;
      const rtRw = `${rtNormalized}/${rwNormalized}`;
      
      // Count warga per RT dengan exact match
      const wargaCount = await prisma.user.count({
        where: {
          rtRw: rtRw, // Exact match
          role: 'warga'
        }
      });
      
      // Count reports per RT dengan exact match
      const reportsData = await prisma.report.groupBy({
        by: ['status'],
        where: {
          user: {
            rtRw: rtRw // Exact match
          }
        },
        _count: {
          id: true
        }
      });
      
      const totalReports = reportsData.reduce((sum, item) => sum + item._count.id, 0);
      const hitung = (status) => reportsData.find(r => r.status === status)?._count.id || 0;
      const pendingReports = hitung('pending');
      const inProgressReports = hitung('in_progress');
      const awaitingVerificationReports = hitung('awaiting_verification');
      const resolvedReports = hitung('resolved') + hitung('completed');
      
      return {
        rt: rtNormalized,
        rtRw: rtRw,
        label: rtRw,
        wargaCount,
        totalReports,
        pendingReports,
        inProgressReports,
        awaitingVerificationReports,
        awaiting_verification: awaitingVerificationReports,
        resolvedReports
      };
    }));
    
    res.json({
      rw: rwNormalized,
      rtStats: rtStats.sort((a, b) => {
        const numA = parseInt(a.rt.replace(/RT/i, '').replace(/^0+/, '')) || 0;
        const numB = parseInt(b.rt.replace(/RT/i, '').replace(/^0+/, '')) || 0;
        return numA - numB;
      })
    });
  } catch (error) {
    console.error('Error fetching RT stats:', error);
    res.status(500).json({ error: 'Gagal mengambil statistik per RT' });
  }
});

// GET /api/reports/stats/rw-summary - Ringkasan statistik RW untuk Super Admin (default RW 1)
router.get('/stats/rw-summary', authenticate, async (req, res) => {
  try {
    const roleUser = req.user.role;
    const { rwFilter = 'RW001' } = req.query; // Default RW001 untuk Super Admin
    
    if (roleUser !== 'admin' && roleUser !== 'admin_sistem') {
      return res.status(403).json({ error: 'Endpoint ini hanya untuk Super Admin' });
    }
    
    // Normalize RW format
    const rwNormalized = rwFilter.toUpperCase().startsWith('RW') ? rwFilter.toUpperCase() : `RW${rwFilter}`;
    
    // Get all RT dalam RW dengan exact match
    const rtUsers = await prisma.user.findMany({
      where: {
        rtRw: {
          endsWith: `/${rwNormalized}`, // Exact match di akhir string
          mode: 'insensitive'
        },
        role: {
          in: ['warga', 'ketua_rt', 'sekretaris_rt', 'sekretaris']
        }
      },
      select: {
        rtRw: true
      },
      distinct: ['rtRw']
    });
    
    // Extract unique RT numbers dengan verifikasi RW (filter RT000 atau RT yang tidak valid)
    const uniqueRTs = [...new Set(rtUsers.map(u => {
      if (!u.rtRw) return null;
      const parts = u.rtRw.split('/');
      if (parts.length !== 2) return null;
      const rtPart = parts[0]?.trim();
      const rwPart = parts[1]?.trim();
      // Verify RW matches
      if (rwPart?.toUpperCase() !== rwNormalized) return null;
        // Filter RT000 atau RT yang tidak valid (RT dengan angka 0 setelah RT)
        const rtNumber = parseInt(rtPart.replace(/RT/i, '').replace(/^0+/, '')) || 0;
        if (rtNumber === 0) {
          // Hanya log di development mode
          if (process.env.NODE_ENV === 'development') {
            console.log(`[RW Summary] ${rwNormalized}: Filtering out invalid RT: ${rtPart}`);
          }
          return null; // Filter RT000 atau RT yang tidak valid
        }
      return rtPart || null;
    }).filter(Boolean))].sort((a, b) => {
      const numA = parseInt(a.replace(/RT/i, '').replace(/^0+/, '')) || 0;
      const numB = parseInt(b.replace(/RT/i, '').replace(/^0+/, '')) || 0;
      return numA - numB;
    });
    
    // Total warga di RW dengan exact match
    const totalWarga = await prisma.user.count({
      where: {
        rtRw: {
          endsWith: `/${rwNormalized}`, // Exact match di akhir string
          mode: 'insensitive'
        },
        role: 'warga'
      }
    });
    
    // Warga per RT untuk mencari RT terbesar
    const wargaPerRT = await Promise.all(uniqueRTs.map(async (rt) => {
      // Normalize RT format
      const rtNormalized = rt.toUpperCase().startsWith('RT') ? rt.toUpperCase() : `RT${rt}`;
      const rtRw = `${rtNormalized}/${rwNormalized}`;
      const count = await prisma.user.count({
        where: {
          rtRw: rtRw,
          role: 'warga'
        }
      });
      return { rt: rtNormalized, rtRw, count };
    }));
    
    const rtTerbesar = wargaPerRT.sort((a, b) => b.count - a.count)[0];
    
    // Total laporan di RW dengan exact match
    const reportsData = await prisma.report.groupBy({
      by: ['status'],
      where: {
        user: {
          rtRw: {
            endsWith: `/${rwNormalized}`, // Exact match di akhir string
            mode: 'insensitive'
          }
        }
      },
      _count: {
        id: true
      }
    });
    
    const totalReports = reportsData.reduce((sum, item) => sum + item._count.id, 0);
    const hitung = (status) => reportsData.find(r => r.status === status)?._count.id || 0;
    const pendingReports = hitung('pending');
    const inProgressReports = hitung('in_progress');
    const awaitingVerificationReports = hitung('awaiting_verification');
    const resolvedReports = hitung('resolved') + hitung('completed');
    
    res.json({
      rw: rwNormalized,
      totalRT: uniqueRTs.length,
      totalWarga,
      rtTerbesar: rtTerbesar ? {
        rt: rtTerbesar.rt,
        rtRw: rtTerbesar.rtRw,
        wargaCount: rtTerbesar.count
      } : null,
      totalReports,
      pendingReports,
      inProgressReports,
      awaitingVerificationReports,
      awaiting_verification: awaitingVerificationReports,
      resolvedReports,
      rtList: uniqueRTs // Tambahkan daftar RT untuk debugging
    });
  } catch (error) {
    console.error('Error fetching RW summary:', error);
    res.status(500).json({ error: 'Gagal mengambil ringkasan RW' });
  }
});

// Izin, isi laporan, dan revisi dibaca dari keadaan database yang sama.
async function bacaSnapshotLaporan(req, baca) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) throw new LaporanDitolak('Laporan tidak ditemukan.', 404);

  return prisma.$transaction(async (tx) => {
    const laporan = await tx.report.findUnique({
      where: { id }, omit: { completionPhoto: true },
      include: { user: { select: { name: true, rtRw: true } } },
    });
    if (!laporan) throw new LaporanDitolak('Laporan tidak ditemukan.', 404);
    const akun = await tx.user.findUnique({
      where: { id: req.user.userId }, select: { role: true, rtRw: true, isVerified: true },
    });
    if (!akun) throw new LaporanDitolak('Sesi Anda berakhir. Silakan masuk lagi.', 401);
    if (belumDiverifikasi(akun)) {
      throw new LaporanDitolak('Akun Anda belum diverifikasi oleh Admin RT/RW.', 403, { requiresVerification: true });
    }
    const pengguna = { ...akun, userId: req.user.userId };
    if (!canViewReport(pengguna, laporan)) throw new LaporanDitolak('Anda tidak memiliki akses ke laporan ini', 403);

    return baca(tx, laporan, pengguna);
  }, { isolationLevel: 'RepeatableRead' });
}

// Ambil satu laporan berdasarkan ID
router.get('/:id', authenticate, async (req, res, next) => {
  try {
    const detail = await bacaSnapshotLaporan(req, async (tx, laporan, pengguna) => {
      const riwayatStatus = await tx.reportStatusHistory.findMany({
        where: { reportId: laporan.id },
        include: { updater: { select: { name: true } } },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
      const jumlahFoto = await tx.report.count({ where: { id: laporan.id, completionPhoto: { not: null } } });

      return {
        ...formatLaporan(laporan),
        image_url: laporan.imageUrl,
        revision: riwayatStatus.reduce((tertinggi, { id }) => Math.max(tertinggi, id), 0),
        allowed_actions: allowedActions(pengguna, laporan),
        has_completion_photo: jumlahFoto > 0,
        history: riwayatStatus.map(riwayat => ({
          id: riwayat.id,
          report_id: riwayat.reportId,
          status: riwayat.status,
          action: riwayat.action,
          notes: riwayat.notes,
          updated_by: riwayat.updatedBy,
          blockchain_tx_hash: riwayat.blockchainTxHash,
          created_at: riwayat.createdAt,
          updated_by_name: riwayat.updater.name,
        })),
      };
    });
    res.json(detail);
  } catch (error) {
    if (error instanceof LaporanDitolak) return jawabGalat(res, error);
    next(error);
  }
});

// Foto bukti terakhir; hanya untuk yang boleh melihat laporan ini
router.get('/:id/completion-photo', authenticate, batasiFotoBukti, async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  try {
    const foto = await bacaSnapshotLaporan(req, async (tx, laporan) => {
      const diminta = req.query.revision;
      if (diminta !== undefined && (typeof diminta !== 'string' || !/^\d+$/.test(diminta) || !Number.isSafeInteger(Number(diminta)))) {
        throw new LaporanDitolak('revision harus berupa id riwayat.');
      }
      const terakhir = await tx.reportStatusHistory.findFirst({
        where: { reportId: laporan.id }, orderBy: { id: 'desc' }, select: { id: true },
      });
      const revision = terakhir?.id ?? 0;
      if (diminta !== undefined && Number(diminta) !== revision) {
        throw new LaporanDitolak('Laporan sudah berubah, muat ulang.', 409);
      }
      const { completionPhoto } = await tx.report.findUnique({
        where: { id: laporan.id }, select: { completionPhoto: true },
      });
      if (!completionPhoto) throw new LaporanDitolak('Belum ada foto bukti', 404);
      return { photo: completionPhoto, revision };
    });
    res.json(foto);
  } catch (error) {
    if (error instanceof LaporanDitolak) return jawabGalat(res, error);
    next(error);
  }
});

// Periksa catatan tahan-ubah: siapa pun yang boleh melihat laporan boleh memeriksanya
router.get('/:id/verify', authenticate, batasiVerifikasi, muatLaporan, async (req, res, next) => {
  try {
    res.json(await verifyReport(req.laporan));
  } catch (error) {
    next(error);
  }
});

const kirimEmailStatus = (laporan, oldStatus) => {
  if (oldStatus === laporan.status || !laporan.user) return;
  try {
    const { sendEmailStatusUpdate } = require('../services/emailService');
    diLatar(sendEmailStatusUpdate(laporan, laporan.user, oldStatus, laporan.status).catch(err => {
      console.error('[Email] Error sending status update notification (non-blocking):', err.message);
    }));
  } catch (emailError) {
    console.error('[Email] Error in email notification (non-blocking):', emailError.message);
  }
};

const siarkanPerubahan = async (req, laporan, payload) => {
  try {
    await emitReport(req.app.get('io'), 'report:updated', laporan, payload);
  } catch (emitError) {
    console.error('[Socket] Gagal mengirim perubahan laporan:', emitError.message);
  }
};

// Aksi alur laporan, sekaligus adaptor bentuk lama {status} (R6)
router.patch('/:id/status', authenticate, batasiAksi, requirePermission(PERMISSIONS.REPORT_UPDATE_STATUS), muatLaporan, async (req, res) => {
  try {
    const body = req.body ?? {};
    const { action, status, notes, photo, revision } = body;
    const aksiBaru = Object.hasOwn(body, 'action');
    if (aksiBaru && Object.hasOwn(body, 'status')) {
      return res.status(400).json({ error: 'Kirim action atau status, jangan keduanya.' });
    }
    let aksi = action;
    if (!aksiBaru) {
      if (Object.hasOwn(body, 'revision')) {
        return res.status(400).json({ error: 'revision hanya untuk permintaan dengan action.' });
      }
      if (status === 'in_progress') aksi = 'accept';
      else if (status === 'rejected') aksi = 'reject';
      else return res.status(400).json({ error: 'Muat ulang halaman; pakai tombol baru' });
    }
    const hasil = await jalankanAksi({
      actorId: req.user.userId, reportId: req.laporan.id, action: aksi, notes, photo, revision, tanpaRevisi: !aksiBaru,
    });
    kirimEmailStatus(hasil.laporan, hasil.oldStatus);
    const reportData = { ...formatLaporan(hasil.laporan), revision: hasil.revision };
    await siarkanPerubahan(req, hasil.laporan, reportData);
    res.json(reportData);
  } catch (error) {
    jawabGalat(res, error);
  }
});

// Diteruskan ke RW; status tidak berubah
router.post('/:id/escalate', authenticate, batasiAksi, requirePermission(PERMISSIONS.REPORT_ESCALATE), muatLaporan, async (req, res) => {
  try {
    const { notes, revision } = req.body ?? {};
    const hasil = await jalankanAksi({
      actorId: req.user.userId, reportId: req.laporan.id, action: 'escalate', notes, revision,
    });
    const reportData = { ...formatLaporan(hasil.laporan), revision: hasil.revision };
    await siarkanPerubahan(req, hasil.laporan, reportData);
    res.json(reportData);
  } catch (error) {
    jawabGalat(res, error);
  }
});

// Batalkan laporan: pemilik warga, pengurus di RT-nya, admin (bukan RT/RW lain)
router.post('/:id/cancel', authenticate, muatLaporan, async (req, res) => {
  try {
    const { reason } = req.body ?? {};
    const hasil = await batalkanLaporan({ actorId: req.user.userId, reportId: req.laporan.id, reason });
    const reportData = { ...formatLaporan(hasil.laporan), revision: hasil.revision };
    await siarkanPerubahan(req, hasil.laporan, reportData);
    res.json({
      success: true,
      report: reportData,
      message: 'Laporan berhasil dibatalkan. Perubahan ini tersimpan di catatan tahan-ubah.'
    });
  } catch (error) {
    console.error('Error cancelling report:', error instanceof LaporanDitolak ? error.message : error.message);
    jawabGalat(res, error);
  }
});

// Hash yang dititipkan ke jaringan uji (kosong kalau blockchain tidak dipakai)
router.get('/:id/blockchain-logs', authenticate, requirePermission(PERMISSIONS.BLOCKCHAIN_VIEW_LOGS), muatLaporan, async (req, res) => {
  try {
    const logs = await getReportBlockchainLogs(req.laporan.id);
    res.json({
      reportId: req.laporan.id, logs, total: logs.length,
      blockchainTxHash: req.laporan.blockchainTxHash, blockchainConfigured: canUseBlockchain(),
    });
  } catch (error) {
    console.error('[API] Error fetching blockchain logs:', error.message);
    res.status(502).json({ error: 'Jaringan uji blockchain tidak bisa dihubungi' });
  }
});

router.get('/blockchain/all-logs', authenticate, requirePermission(PERMISSIONS.BLOCKCHAIN_VIEW_ALL_LOGS), async (req, res) => {
  try {
    const reportEvents = await getAllBlockchainLogs(parseInt(req.query.limit ?? 100));
    res.json({ reportEvents, totalReports: reportEvents.length });
  } catch (error) {
    console.error('Error fetching all blockchain logs:', error.message);
    res.status(502).json({ error: 'Jaringan uji blockchain tidak bisa dihubungi' });
  }
});

module.exports = router;
