const turf = require('@turf/turf');
const prisma = require('../database/prisma');

const koordinatSah = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng)
  && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;

function angkaKoordinat(nilai) {
  if (typeof nilai === 'string' && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(nilai.trim())) {
    nilai = Number(nilai);
  }
  return Number.isFinite(nilai) ? nilai : null;
}

/**
 * Validate if a report location is within RT/RW boundary
 * Supports both circular (radius) and polygon boundaries
 * @param {number} reportLat - Report latitude
 * @param {number} reportLng - Report longitude
 * @param {Object} userRtRw - User object with RT/RW boundary data
 * @param {Object} options - Validation options
 * @param {number} options.toleranceMeters - Tolerance distance in meters (default: 50m)
 * @param {boolean} options.strictMode - If true, block reports outside boundary (default: false)
 * @returns {Object} { isValid: boolean, distance: number (meters), mismatch: boolean, shouldBlock: boolean }
 */
function validateLocationForRT(reportLat, reportLng, userRtRw, options = {}) {
  const {
    toleranceMeters = parseInt(process.env.LOCATION_TOLERANCE_METERS || '50'), // Default 50m tolerance
    strictMode = process.env.LOCATION_STRICT_MODE === 'true' // Default: warning only
  } = options;
  if (!koordinatSah(reportLat, reportLng)) {
    return {
      isValid: false,
      distance: null,
      mismatch: strictMode,
      ...(strictMode && { shouldBlock: true }),
      error: 'Report coordinates tidak tersedia'
    };
  }

  // Jika RT/RW belum set boundary, skip validation
  if (userRtRw.rtRwLatitude == null || userRtRw.rtRwLongitude == null) {
    return {
      isValid: true, // Skip validation jika boundary belum di-set
      distance: null,
      mismatch: false,
      warning: 'RT/RW boundary belum di-set, validation di-skip'
    };
  }

  const rtRwCenter = {
    lat: userRtRw.rtRwLatitude,
    lng: userRtRw.rtRwLongitude
  };

  const reportPoint = turf.point([reportLng, reportLat]);
  const rtRwCenterPoint = turf.point([rtRwCenter.lng, rtRwCenter.lat]);

  // Calculate distance dari report ke RT/RW center
  const distance = turf.distance(reportPoint, rtRwCenterPoint, { units: 'meters' });

  // Check if within boundary
  let isValid = false;
  let mismatch = false;

  // Priority 1: Check polygon boundary (lebih akurat)
  if (userRtRw.rtRwPolygon && Array.isArray(userRtRw.rtRwPolygon) && userRtRw.rtRwPolygon.length >= 3) {
    try {
      // Convert polygon coordinates to GeoJSON format
      const polygonCoords = userRtRw.rtRwPolygon.map(coord => [coord.lng ?? coord.longitude, coord.lat ?? coord.latitude]);
      
      // Close polygon (first point = last point)
      if (polygonCoords[0][0] !== polygonCoords[polygonCoords.length - 1][0] || 
          polygonCoords[0][1] !== polygonCoords[polygonCoords.length - 1][1]) {
        polygonCoords.push(polygonCoords[0]);
      }

      const polygon = turf.polygon([polygonCoords]);
      // Negatif berarti di dalam; di luar, jaraknya dihitung dari tepi batas.
      const jarakTepi = turf.pointToPolygonDistance(reportPoint, polygon, { units: 'meters' });
      isValid = jarakTepi <= toleranceMeters;
      mismatch = !isValid;
      const shouldBlock = strictMode && mismatch;

      console.log('📍 Polygon validation:', {
        isValid,
        distance: distance.toFixed(2) + 'm',
        polygonPoints: polygonCoords.length,
        tolerance: toleranceMeters + 'm',
        strictMode,
        shouldBlock
      });

      return {
        isValid,
        distance: Math.round(distance),
        mismatch,
        shouldBlock,
        method: 'polygon',
        toleranceApplied: isValid && jarakTepi > 0
      };
    } catch (error) {
      console.error('❌ Polygon validation error:', error.message);
      // Fallback to radius validation
    }
  }

  // Priority 2: Check radius boundary (fallback atau jika polygon tidak ada)
  if (userRtRw.rtRwRadius && userRtRw.rtRwRadius > 0) {
    // Apply tolerance: radius + tolerance
    const effectiveRadius = userRtRw.rtRwRadius + toleranceMeters;
    isValid = distance <= effectiveRadius;
    mismatch = !(distance <= userRtRw.rtRwRadius); // Mismatch jika di luar radius asli (tanpa tolerance)
    const shouldBlock = strictMode && !(distance <= userRtRw.rtRwRadius); // Block jika di luar radius asli

    console.log('📍 Radius validation:', {
      isValid,
      distance: distance.toFixed(2) + 'm',
      radius: userRtRw.rtRwRadius + 'm',
      effectiveRadius: effectiveRadius + 'm',
      tolerance: toleranceMeters + 'm',
      withinRadius: distance <= userRtRw.rtRwRadius,
      withinTolerance: distance <= effectiveRadius,
      strictMode,
      shouldBlock
    });

    return {
      isValid,
      distance: Math.round(distance),
      mismatch,
      shouldBlock,
      method: 'radius',
      toleranceApplied: distance > userRtRw.rtRwRadius && distance <= effectiveRadius
    };
  }

  // Jika tidak ada boundary yang di-set, anggap valid (skip validation)
  return {
    isValid: true,
    distance: Math.round(distance),
    mismatch: false,
    shouldBlock: false,
    warning: 'RT/RW boundary tidak lengkap, validation di-skip'
  };
}

/** Batas satu RT, dari pengurus RT itu. Admin RW bisa beralamat di RT yang sama, tetapi batasnya untuk seluruh RW. */
const batasRt = (rtRw) => prisma.user.findFirst({
  where: { rtRw, role: { in: ['ketua_rt', 'sekretaris_rt', 'sekretaris', 'pengurus'] }, rtRwLatitude: { not: null }, rtRwLongitude: { not: null } },
  select: { rtRwLatitude: true, rtRwLongitude: true, rtRwRadius: true, rtRwPolygon: true },
  orderBy: { role: 'asc' }, // ketua_rt lebih dulu
});

module.exports = { validateLocationForRT, batasRt, angkaKoordinat, koordinatSah };
