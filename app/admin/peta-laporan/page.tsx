'use client';

import { useEffect, useState, useCallback, useMemo } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import type { Area, Pin, Balon, Fokus, Kotak } from '@/components/PetaOsm';
import useAuthStore from '@/store/authStore';
import api from '@/lib/api';
import { MapPin, AlertCircle, CheckCircle2, Clock, XCircle, Settings, Save, FileText, Filter, Layers, BarChart3 } from 'lucide-react';
import { colorStatus, labelStatus } from '@/lib/status';
import { useToast } from '@/hooks/useToast';
import { ToastContainer } from '@/components/Toast';
import { Box, Paper, Select, MenuItem, FormControl, InputLabel, Chip, IconButton, Collapse } from '@mui/material';
import { Close as CloseIcon, ExpandMore as ExpandMoreIcon } from '@mui/icons-material';

// Leaflet memerlukan `window`, jadi hanya dimuat di browser.
const PetaOsm = dynamic(() => import('@/components/PetaOsm'), { ssr: false });

// Center dan batas default untuk Kelurahan Cipete, Jakarta Selatan
const defaultCenter = {
  lat: -6.2746,
  lng: 106.8023
};

interface Report {
  id: number;
  title: string;
  description: string;
  location: string;
  lat: number;
  lng: number;
  locationMismatch: boolean;
  locationDistance?: number;
  geocodeConfidence?: string;
  category: string;
  urgency: string;
  status: string;
  createdAt: string;
  userName: string;
  rtRw: string;
}

interface RTRwBoundary {
  center: {
    lat: number;
    lng: number;
  };
  radius?: number;
  polygon?: Array<{ lat: number; lng: number }>;
  type?: 'rw' | 'rt';
  label?: string | null;
}

/** Titik-titik yang harus terlihat supaya seluruh wilayah masuk layar. */
function titikBatas({ center, radius, polygon }: RTRwBoundary) {
  if (polygon && polygon.length > 2) return polygon;
  if (!radius || radius <= 0) return [center];
  const dLat = radius / 111320;
  const dLng = radius / (111320 * Math.cos((center.lat * Math.PI) / 180));
  return [{ lat: center.lat + dLat, lng: center.lng + dLng }, { lat: center.lat - dLat, lng: center.lng - dLng }];
}

// Batas global kelurahan Cipete (perkiraan, digunakan sebagai fallback restriction)
const CIPETE_BOUNDS: Kotak = {
  north: -6.265,
  south: -6.285,
  east: 106.812,
  west: 106.792
};

export default function PetaLaporanPage() {
  const { user, isAuthenticated, checkAuth } = useAuthStore();
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [reports, setReports] = useState<Report[]>([]);
  const [totalReports, setTotalReports] = useState(0);
  const [rtRwBoundary, setRtRwBoundary] = useState<RTRwBoundary | null>(null);
  const [parentBoundary, setParentBoundary] = useState<RTRwBoundary | null>(null);
  const [allBoundaries, setAllBoundaries] = useState<RTRwBoundary[]>([]);
  const [selectedBoundaryInfo, setSelectedBoundaryInfo] = useState<RTRwBoundary | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedReport, setSelectedReport] = useState<Report | null>(null);
  const [mapCenter, setMapCenter] = useState(defaultCenter);
  const [fokus, setFokus] = useState<Fokus>({ key: 'awal', titik: [defaultCenter], zoom: 13 });
  const [isSettingBoundary, setIsSettingBoundary] = useState(false);
  const [newBoundaryCenter, setNewBoundaryCenter] = useState<{ lat: number; lng: number } | null>(null);
  const [newBoundaryRadius, setNewBoundaryRadius] = useState<number>(500);
  const [boundaryRestriction, setBoundaryRestriction] = useState<Kotak | null>(null);
  const { toasts, success: showSuccess, error: showError, removeToast } = useToast();
  
  // Filter states
  const [rtFilter, setRtFilter] = useState<string>('');
  const [rwFilter, setRwFilter] = useState<string>('');
  const [rtList, setRtList] = useState<Array<{rt: string, rtRw: string, label: string}>>([]);
  const [rwList, setRwList] = useState<Array<{rw: string, label: string}>>([]);
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [urgencyFilter, setUrgencyFilter] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isSearchingLocation, setIsSearchingLocation] = useState<boolean>(false);
  
  // UI states
  // Di layar kecil panel menutupi peta, jadi mulai dalam keadaan tertutup.
  const layarLebar = typeof window !== 'undefined' && window.innerWidth >= 1024;
  const [showStats, setShowStats] = useState(layarLebar);
  const [showLegend, setShowLegend] = useState(layarLebar);
  const [showFilters, setShowFilters] = useState(layarLebar);

  const allowedRoles = ['admin', 'admin_sistem', 'admin_rw', 'ketua_rt', 'sekretaris_rt', 'sekretaris', 'pengurus'];
  const canSetBoundary = ['admin', 'admin_sistem', 'admin_rw', 'ketua_rt', 'sekretaris_rt', 'sekretaris'].includes(user?.role || '');
  const isPengurus = allowedRoles.includes(user?.role || '');
  const isAdminRW = user?.role === 'admin_rw';
  const isSuperAdmin = ['admin', 'admin_sistem'].includes(user?.role || '');
  const isKetuaRT = ['ketua_rt'].includes(user?.role || '');
  const isSekretaris = ['sekretaris_rt', 'sekretaris'].includes(user?.role || '');
  
  useEffect(() => {
    setMounted(true);
    checkAuth();
  }, [checkAuth]);

  const hasCheckedAuth = useAuthStore((s) => s.hasCheckedAuth);
  useEffect(() => {
    if (mounted && hasCheckedAuth && !isAuthenticated) {
      router.push('/login');
    }
    if (mounted && hasCheckedAuth && isAuthenticated && !isPengurus) {
      router.push('/dashboard');
    }
  }, [mounted, hasCheckedAuth, isAuthenticated, isPengurus, router]);

  // Fetch RW list untuk Super Admin
  useEffect(() => {
    if (!mounted || !isSuperAdmin) return;
    
    const fetchRwList = async () => {
      try {
        const { data } = await api.get('/reports/stats/rw-list');
        if (data && data.rwList) {
          setRwList(data.rwList);
        } else {
          console.warn('[PetaLaporan] RW List is empty or undefined');
          setRwList([]);
        }
      } catch (e: any) {
        console.error('Error fetching RW list:', e);
        showError('Gagal memuat daftar RW: ' + (e.response?.data?.error || e.message));
        setRwList([]);
      }
    };
    fetchRwList();
  }, [mounted, isSuperAdmin, showError]);
  
  // Fetch RT list untuk Admin RW atau Super Admin (berdasarkan RW filter)
  useEffect(() => {
    if (!mounted) return;
    
    const fetchRtList = async () => {
      try {
        if (isAdminRW) {
          const { data } = await api.get('/reports/stats/rt-list');
          setRtList(data.rtList || []);
        } else if (isSuperAdmin && rwFilter) {
          const { data } = await api.get(`/reports/stats/rt-list?rwFilter=${rwFilter}`);
          setRtList(data.rtList || []);
        } else if (isSuperAdmin) {
          setRtList([]);
        }
      } catch (e: any) {
        console.error('Error fetching RT list:', e);
      }
    };
    fetchRtList();
  }, [mounted, isAdminRW, isSuperAdmin, rwFilter]);

  // Fetch map data
  const fetchMapData = useCallback(async () => {
    try {
      setLoading(true);
      let url = '/reports/map';
      const params = new URLSearchParams();
      if ((isAdminRW || isSuperAdmin) && rtFilter) {
        params.append('rtFilter', rtFilter);
      }
      if (isSuperAdmin && rwFilter) {
        params.append('rwFilter', rwFilter);
      }
      if (params.toString()) {
        url += `?${params.toString()}`;
      }
      const response = await api.get(url);
      setReports(response.data.reportsWithCoords || response.data.reports || []);
      setTotalReports(response.data.total || 0);
      setRtRwBoundary(response.data.rtRwBoundary || null);
      setParentBoundary(response.data.parentBoundary || null);
      setAllBoundaries(response.data.allBoundaries || []);
      
    } catch (error: any) {
      console.error('Error fetching map data:', error);
      showError('Gagal memuat data peta');
    } finally {
      setLoading(false);
    }
  }, [isAdminRW, isSuperAdmin, rtFilter, rwFilter, showError]);

  useEffect(() => {
    if (mounted && isAuthenticated && isPengurus) {
      fetchMapData();
    }
  }, [mounted, isAuthenticated, isPengurus, fetchMapData]);

  // Filter reports berdasarkan filter state
  const filteredReports = useMemo(() => {
    let filtered = reports;
    
    if (statusFilter) {
      filtered = filtered.filter(r => r.status === statusFilter);
    }
    
    if (urgencyFilter) {
      filtered = filtered.filter(r => r.urgency === urgencyFilter);
    }
    
    if (categoryFilter) {
      filtered = filtered.filter(r => r.category === categoryFilter);
    }
    
    return filtered;
  }, [reports, statusFilter, urgencyFilter, categoryFilter]);

  useEffect(() => {
    setSelectedBoundaryInfo(null);
  }, [rwFilter, rtFilter, isSuperAdmin, isAdminRW, isKetuaRT, isSekretaris]);

  useEffect(() => {
    if (!rtRwBoundary || !rtRwBoundary.center) {
      setBoundaryRestriction(null);
      return;
    }
    if (rtRwBoundary.polygon && rtRwBoundary.polygon.length > 2) {
      const lats = rtRwBoundary.polygon.map((point) => point.lat);
      const lngs = rtRwBoundary.polygon.map((point) => point.lng);
      setBoundaryRestriction({
        north: Math.max(...lats),
        south: Math.min(...lats),
        east: Math.max(...lngs),
        west: Math.min(...lngs),
      });
      return;
    }
    if (rtRwBoundary.radius && rtRwBoundary.radius > 0) {
      const latOffset = rtRwBoundary.radius / 111320;
      const lngOffset = rtRwBoundary.radius / (111320 * Math.cos(rtRwBoundary.center.lat * (Math.PI / 180)));
      setBoundaryRestriction({
        north: rtRwBoundary.center.lat + latOffset,
        south: rtRwBoundary.center.lat - latOffset,
        east: rtRwBoundary.center.lng + lngOffset,
        west: rtRwBoundary.center.lng - lngOffset,
      });
      return;
    }
    setBoundaryRestriction(null);
  }, [rtRwBoundary]);

  // Statistics
  const stats = useMemo(() => {
    const filtered = filteredReports.filter(r => r.lat && r.lng);
    return {
      total: filtered.length,
      pending: filtered.filter(r => r.status === 'pending').length,
      inProgress: filtered.filter(r => r.status === 'in_progress').length,
      awaitingVerification: filtered.filter(r => r.status === 'awaiting_verification').length,
      resolved: filtered.filter(r => r.status === 'resolved' || r.status === 'completed').length,
      cancelled: filtered.filter(r => r.status === 'cancelled').length,
      locationMismatch: filtered.filter(r => r.locationMismatch).length,
      highUrgency: filtered.filter(r => r.urgency === 'high').length,
      mediumUrgency: filtered.filter(r => r.urgency === 'medium').length,
      lowUrgency: filtered.filter(r => r.urgency === 'low').length,
    };
  }, [filteredReports]);

  const handleMapClick = (titik: { lat: number; lng: number }) => {
    if (isSettingBoundary) setNewBoundaryCenter(titik);
  };

  const handleBoundarySelection = useCallback((boundary: RTRwBoundary | null) => {
    if (!boundary) return;
    setSelectedBoundaryInfo(boundary);
    setFokus({ key: `pilih-${Date.now()}`, titik: titikBatas(boundary), zoom: boundary.type === 'rt' ? 16 : 14 });
  }, []);

  const handleBackToDashboard = () => {
    router.push('/dashboard');
  };

  const buildBoundaryPayload = useCallback(() => {
    if (!newBoundaryCenter) {
      return null;
    }
    const payload: Record<string, any> = {
      latitude: newBoundaryCenter.lat,
      longitude: newBoundaryCenter.lng,
      radius: newBoundaryRadius,
      polygon: null,
    };
    if (isSuperAdmin) {
      if (rtFilter && rwFilter) {
        payload.targetLevel = 'rt';
        payload.targetRt = rtFilter;
        payload.targetRw = rwFilter;
      } else if (rwFilter) {
        payload.targetLevel = 'rw';
        payload.targetRw = rwFilter;
      } else {
        showError('Pilih RW atau RT terlebih dahulu sebelum menyetel area.');
        return null;
      }
    }
    return payload;
  }, [isSuperAdmin, newBoundaryCenter, newBoundaryRadius, rtFilter, rwFilter, showError]);

  const handleStartBoundarySetting = () => {
    if (isSuperAdmin) {
      if (!rwFilter && !rtFilter) {
        showError('Pilih RW atau RT terlebih dahulu sebelum mengatur area.');
        return;
      }
      if (rtFilter && !rwFilter) {
        showError('Pilih RW yang sesuai sebelum mengatur RT.');
        return;
      }
    }
    setIsSettingBoundary(true);
    // Pre-fill dengan lokasi dan radius yang sudah ada (jika ada)
    if (rtRwBoundary?.center) {
      setNewBoundaryCenter(rtRwBoundary.center);
    } else {
      // Jika belum ada, set ke center map saat ini
      setNewBoundaryCenter(mapCenter);
    }
    if (rtRwBoundary?.radius) {
      setNewBoundaryRadius(rtRwBoundary.radius);
    } else {
      // Default radius jika belum ada
      setNewBoundaryRadius(500);
    }
  };

  const handleSaveBoundary = async () => {
    if (!newBoundaryCenter) {
      showError('Klik di peta untuk set lokasi center RT/RW');
      return;
    }

    try {
      const payload = buildBoundaryPayload();
      if (!payload) {
        return;
      }
      await api.post('/reports/admin/rt-rw/set-location', payload);
      
      showSuccess('Lokasi RT/RW berhasil di-set');
      setIsSettingBoundary(false);
      setNewBoundaryCenter(null);
      fetchMapData();
    } catch (error: any) {
      console.error('Error setting boundary:', error);
      showError(error.response?.data?.error || 'Gagal menyimpan lokasi RT/RW');
    }
  };

  const warnaPenanda = (report: Report) => {
    if (report.locationMismatch) return '#EF4444';
    // Use centralized status colors for consistency with legend
    return colorStatus(report.status).text;
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'pending':
        return <Clock className="h-4 w-4 text-amber-500" />;
      case 'in_progress':
        return <AlertCircle className="h-4 w-4 text-blue-500" />;
      case 'awaiting_verification':
        return <AlertCircle className="h-4 w-4 text-purple-500" />;
      case 'completed':
      case 'resolved':
        return <CheckCircle2 className="h-4 w-4 text-green-500" />;
      case 'cancelled':
        return <XCircle className="h-4 w-4 text-gray-500" />;
      case 'rejected':
        return <XCircle className="h-4 w-4 text-red-500" />;
      default:
        return <MapPin className="h-4 w-4 text-gray-500" />;
    }
  };

  const getBoundaryColors = useCallback((type?: 'rw' | 'rt') => {
    if (type === 'rt') {
      return { fill: '#B45309', stroke: '#92400E' };
    }
    return { fill: '#2563EB', stroke: '#1D4ED8' };
  }, []);

  const boundaryColors = useMemo(() => {
    if (!rtRwBoundary) return null;
    return getBoundaryColors(rtRwBoundary.type);
  }, [rtRwBoundary, getBoundaryColors]);
  
  const parentBoundaryColors = useMemo(() => {
    if (!parentBoundary) return null;
    return getBoundaryColors(parentBoundary.type);
  }, [parentBoundary, getBoundaryColors]);

  const boundaryLabelDisplay = useMemo(() => {
    if (!rtRwBoundary?.label) return null;
    if (rtRwBoundary.type === 'rw') {
      if (rtRwBoundary.label.startsWith('RW')) {
        return rtRwBoundary.label;
      }
      const parts = rtRwBoundary.label.split('/');
      return parts[1] || rtRwBoundary.label;
    }
    return rtRwBoundary.label;
  }, [rtRwBoundary]);

  const boundaryTargetLabel = useMemo(() => {
    if (isSuperAdmin) {
      if (rtFilter && rwFilter) {
        return `${rtFilter}/${rwFilter}`;
      }
      if (rwFilter) {
        return rwFilter;
      }
      return null;
    }
    return user?.rt_rw || null;
  }, [isSuperAdmin, rtFilter, rwFilter, user?.rt_rw]);

  const isGlobalSuperAdminView = useMemo(
    () => isSuperAdmin && !rwFilter && !rtFilter && allBoundaries.length > 0,
    [isSuperAdmin, rwFilter, rtFilter, allBoundaries.length]
  );
  
  const selectedBoundaryStats = useMemo(() => {
    if (!selectedBoundaryInfo?.label) return null;
    const normalizedLabel = selectedBoundaryInfo.label.toUpperCase();
    const reportsInBoundary = reports.filter((report) => {
      const rtRwValue = report.rtRw?.toUpperCase();
      if (!rtRwValue) return false;
      if (selectedBoundaryInfo.type === 'rt') {
        return rtRwValue === normalizedLabel;
      }
      return rtRwValue.endsWith(`/${normalizedLabel}`);
    });
    if (!reportsInBoundary.length) {
      return { total: 0, pending: 0, inProgress: 0, awaitingVerification: 0, resolved: 0 };
    }
    return {
      total: reportsInBoundary.length,
      pending: reportsInBoundary.filter(r => r.status === 'pending').length,
      inProgress: reportsInBoundary.filter(r => r.status === 'in_progress').length,
      awaitingVerification: reportsInBoundary.filter(r => r.status === 'awaiting_verification').length,
      resolved: reportsInBoundary.filter(r => ['resolved', 'completed'].includes(r.status)).length
    };
  }, [selectedBoundaryInfo, reports]);
  
  const selectedBoundaryColors = useMemo(() => {
    if (!selectedBoundaryInfo) return null;
    return getBoundaryColors(selectedBoundaryInfo.type);
  }, [selectedBoundaryInfo, getBoundaryColors]);

  // Pandangan mengikuti data: wilayah sendiri, semua wilayah, atau laporan pertama. Peta hanya berpindah bila kuncinya berubah.
  const laporanPertama = filteredReports.find((report) => report.lat && report.lng);
  useEffect(() => {
    if (rtRwBoundary?.center) {
      const { label, center, radius, polygon } = rtRwBoundary;
      setFokus({ key: `wilayah-${label}-${center.lat}-${center.lng}-${radius}-${polygon?.length ?? 0}`, titik: titikBatas(rtRwBoundary), zoom: 15 });
    } else if (isGlobalSuperAdminView) {
      setFokus({ key: `semua-${allBoundaries.map((b) => `${b.label}-${b.center?.lat}-${b.radius}`).join('|')}`, titik: allBoundaries.flatMap(titikBatas), zoom: 14 });
    } else if (laporanPertama) {
      setFokus({ key: `laporan-${laporanPertama.id}`, titik: [{ lat: laporanPertama.lat, lng: laporanPertama.lng }], zoom: 14 });
    }
  }, [rtRwBoundary, isGlobalSuperAdminView, allBoundaries, laporanPertama?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!mounted || !hasCheckedAuth) {
    return (
      <div className="flex items-center justify-center min-h-screen" suppressHydrationWarning>
        <div className="text-center" suppressHydrationWarning>
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto" suppressHydrationWarning></div>
          <p className="mt-4 text-gray-600">Memuat...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return null;
  }

  if (!isPengurus) {
    return (
      <div className="flex items-center justify-center min-h-screen" suppressHydrationWarning>
        <div className="text-center" suppressHydrationWarning>
          <p className="text-gray-600">Akses ditolak</p>
        </div>
      </div>
    );
  }

  // Saat menyetel titik pusat, bentuk dan penanda tidak menangkap klik supaya klik sampai ke peta.
  const pilih = (boundary: RTRwBoundary) => (isSettingBoundary ? undefined : () => handleBoundarySelection(boundary));
  const areas: Area[] = [];
  const pins: Pin[] = [];
  const tambahWilayah = (key: string, b: RTRwBoundary, gaya: { isi: number; garis: number; tebal: number; jari: number; isiPenanda?: string }) => {
    const warnaWilayah = getBoundaryColors(b.type);
    areas.push({ key, pusat: b.center, radius: b.radius, polygon: b.polygon, warnaIsi: warnaWilayah.fill, warnaGaris: warnaWilayah.stroke, isi: gaya.isi, garis: gaya.garis, tebal: gaya.tebal, onClick: pilih(b) });
    pins.push({ key, posisi: b.center, warna: warnaWilayah.stroke, jari: gaya.jari, tepi: 3, onClick: pilih(b) });
  };

  if (parentBoundary?.center) tambahWilayah('induk', parentBoundary, { isi: 0.1, garis: 0.7, tebal: 2, jari: parentBoundary.type === 'rt' ? 14 : 18 });
  if (rtRwBoundary?.center) tambahWilayah('sendiri', rtRwBoundary, { isi: 0.2, garis: 0.8, tebal: 2, jari: rtRwBoundary.type === 'rt' ? 14 : 18 });
  if (isGlobalSuperAdminView) {
    allBoundaries.forEach((b) => tambahWilayah(`semua-${b.label}`, b, { isi: 0.12, garis: 0.5, tebal: 1.5, jari: b.type === 'rt' ? 13 : 16 }));
  }
  if (selectedBoundaryInfo && selectedBoundaryColors) {
    areas.push({ key: 'terpilih', pusat: selectedBoundaryInfo.center, radius: selectedBoundaryInfo.radius, polygon: selectedBoundaryInfo.polygon,
      warnaIsi: selectedBoundaryColors.fill, warnaGaris: selectedBoundaryColors.stroke, isi: 0.08, garis: 0.9, tebal: 3 });
  }
  if (isSettingBoundary && newBoundaryCenter) {
    const rt = Boolean(isSuperAdmin && rtFilter && rwFilter); // coklat untuk RT, biru untuk RW
    areas.push({ key: 'baru', pusat: newBoundaryCenter, radius: newBoundaryRadius, warnaIsi: rt ? '#B45309' : '#2563EB', warnaGaris: rt ? '#92400E' : '#1D4ED8', isi: 0.2, tebal: 2 });
    pins.push({ key: 'baru', posisi: newBoundaryCenter, warna: rt ? '#B45309' : '#2563EB', jari: 10, tepi: 3 });
  }
  filteredReports.filter((report) => report.lat && report.lng).forEach((report) => pins.push({
    key: `laporan-${report.id}`, posisi: { lat: report.lat, lng: report.lng }, warna: warnaPenanda(report),
    jari: report.locationMismatch ? 10 : 8, judul: report.title, kelas: 'pin-laporan',
    onClick: isSettingBoundary ? undefined : () => setSelectedReport(report),
  }));

  const balon: Balon[] = [];
  if (selectedBoundaryInfo?.center) {
    balon.push({ key: 'wilayah', posisi: selectedBoundaryInfo.center, onTutup: () => setSelectedBoundaryInfo(null), isi: (
            <div className="space-y-4" suppressHydrationWarning>
              <div className="space-y-1">
                <p className="text-sm uppercase tracking-wide text-gray-500">
                  {selectedBoundaryInfo.type === 'rt' ? 'Wilayah RT' : 'Wilayah RW'}
                </p>
                <p className="text-2xl font-semibold text-gray-900">
                  {selectedBoundaryInfo.label || 'Tidak diketahui'}
                </p>
              </div>
              
              <div className="grid grid-cols-2 gap-4 text-base text-gray-700">
                <div>
                  <p className="text-xs uppercase text-gray-500">Radius</p>
                  <p className="font-semibold">
                    {selectedBoundaryInfo.radius
                      ? `${selectedBoundaryInfo.radius.toLocaleString('id-ID')} m`
                      : 'Belum disetel'}
                  </p>
                </div>
                <div>
                  <p className="text-xs uppercase text-gray-500">Center</p>
                  <p className="font-semibold text-sm">
                    {typeof selectedBoundaryInfo.center?.lat === 'number' && typeof selectedBoundaryInfo.center?.lng === 'number'
                      ? `${selectedBoundaryInfo.center.lat.toFixed(4)}, ${selectedBoundaryInfo.center.lng.toFixed(4)}`
                      : 'Belum tersedia'}
                  </p>
                </div>
              </div>
              
              {selectedBoundaryStats && (
                <div className="bg-gray-50 rounded-md p-4 text-base space-y-1">
                  <p className="text-xs uppercase text-gray-500">Ringkasan laporan</p>
                  <div className="flex justify-between">
                    <span>Total</span>
                    <span className="font-semibold text-gray-900">{selectedBoundaryStats.total}</span>
                  </div>
                  <div className="flex justify-between text-amber-600">
                    <span>Pending</span>
                    <span className="font-semibold">{selectedBoundaryStats.pending}</span>
                  </div>
                  <div className="flex justify-between text-blue-600">
                    <span>Diproses</span>
                    <span className="font-semibold">{selectedBoundaryStats.inProgress}</span>
                  </div>
                  <div className="flex justify-between text-purple-600">
                    <span>Menunggu Verifikasi</span>
                    <span className="font-semibold">{selectedBoundaryStats.awaitingVerification}</span>
                  </div>
                  <div className="flex justify-between text-emerald-600">
                    <span>Selesai</span>
                    <span className="font-semibold">{selectedBoundaryStats.resolved}</span>
                  </div>
                </div>
              )}
              
              <p className="text-xs text-gray-500">
                {selectedBoundaryInfo.type === 'rt'
                  ? 'Menampilkan laporan warga dalam wilayah RT ini.'
                  : 'Menampilkan seluruh RT di dalam wilayah RW ini.'}
              </p>
            </div>
    ) });
  }
  if (selectedReport) {
    balon.push({ key: `laporan-${selectedReport.id}`, posisi: { lat: selectedReport.lat, lng: selectedReport.lng }, onTutup: () => setSelectedReport(null), isi: (
            <div className="max-w-xs sm:max-w-sm" suppressHydrationWarning>
              <h3 className="font-bold text-gray-900 mb-2 text-xs sm:text-sm break-words">{selectedReport.title}</h3>
              <p className="text-xs text-gray-600 mb-3 line-clamp-3 break-words">{selectedReport.description}</p>
              <div className="flex items-start gap-2 text-xs text-gray-700 mb-2">
                <MapPin className="h-3.5 w-3.5 text-blue-600 mt-0.5 flex-shrink-0" />
                <span className="break-words">{selectedReport.location}</span>
              </div>
              <div className="grid grid-cols-2 gap-2 mb-3 text-xs">
                <div>Status: <span className="font-medium">{labelStatus(selectedReport.status)}</span></div>
                <div>Urgensi: <span className="font-medium">{selectedReport.urgency}</span></div>
              </div>
              <button
                onClick={() => {
                  router.push(`/reports/${selectedReport.id}`);
                  setSelectedReport(null);
                }}
                className="w-full px-3 py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg hover:bg-blue-700 transition-colors"
              >
                <span className="hidden sm:inline">Lihat Detail →</span>
                <span className="sm:hidden">Detail →</span>
              </button>
            </div>
    ) });
  }

  const handleSearchLocation = async () => {
    if (!searchQuery.trim()) {
      showError('Masukkan nama lokasi untuk mencari.');
      return;
    }
    setIsSearchingLocation(true);
    try {
      // Nominatim hanya untuk pencarian yang diminta pengguna, bukan saran saat mengetik.
      const alamat = new URLSearchParams({ format: 'jsonv2', limit: '1', countrycodes: 'id', 'accept-language': 'id', q: searchQuery.trim() });
      const jawaban = await fetch(`https://nominatim.openstreetmap.org/search?${alamat}`);
      if (!jawaban.ok) throw new Error(String(jawaban.status));
      const [tempat] = await jawaban.json();
      if (!tempat) {
        showError('Lokasi tidak ditemukan. Coba kata kunci lain.');
        return;
      }
      setFokus({ key: `cari-${Date.now()}`, titik: [{ lat: Number(tempat.lat), lng: Number(tempat.lon) }], zoom: 16 });
      showSuccess(`Lokasi ditemukan: ${String(tempat.display_name).split(',')[0]}`);
    } catch {
      showError('Pencarian lokasi gagal. Coba lagi.');
    } finally {
      setIsSearchingLocation(false);
    }
  };

  return (
    <div className="fixed inset-0 flex flex-col" style={{ marginTop: 0 }} suppressHydrationWarning>
        <ToastContainer toasts={toasts} onRemove={removeToast} />
        
      {/* Full-Size Map */}
      <div className="flex-1 relative" suppressHydrationWarning>
        {loading ? (
          <div className="absolute inset-0 flex items-center justify-center bg-gray-50 z-50" suppressHydrationWarning>
            <div className="text-center" suppressHydrationWarning>
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto" suppressHydrationWarning></div>
              <p className="mt-4 text-gray-600">Memuat peta...</p>
            </div>
          </div>
        ) : (
          <PetaOsm
            areas={areas}
            pins={pins}
            balon={balon}
            fokus={fokus}
            batas={isSuperAdmin ? null : boundaryRestriction || CIPETE_BOUNDS}
            onKlik={handleMapClick}
            onGeser={setMapCenter}
          />
        )}

        {/* Floating Control Panel - Top Left */}
        <Paper
          elevation={8}
          sx={{
            position: 'absolute',
            top: { xs: 8, sm: 16 },
            left: { xs: 8, sm: 16 },
            right: { xs: 8, sm: 'auto' },
            zIndex: 1001, // di layar kecil panel ini di atas panel lain saat dibuka
            minWidth: { xs: 'calc(100% - 16px)', sm: 320 },
            maxWidth: { xs: '100%', sm: 400 },
            borderRadius: 3,
            p: { xs: 1.5, sm: 2 },
            bgcolor: 'rgba(255, 255, 255, 0.95)',
            backdropFilter: 'blur(10px)',
            maxHeight: { xs: '90vh', sm: 'auto' },
            overflowY: 'auto',
          }}
        >
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
            <Box sx={{ fontWeight: 700, fontSize: { xs: '0.95rem', sm: '1.1rem' }, color: '#111827' }}>
              Kontrol Peta
            </Box>
            <IconButton
              size="small"
              aria-label={showFilters ? 'Tutup kontrol peta' : 'Buka kontrol peta'}
              onClick={() => setShowFilters(!showFilters)}
              sx={{ color: 'text.secondary' }}
            >
              {showFilters ? <CloseIcon fontSize="small" /> : <ExpandMoreIcon fontSize="small" />}
            </IconButton>
          </Box>

          <Box sx={{ mb: 2, display: 'flex', gap: 1 }}>
            <button
              onClick={handleBackToDashboard}
              className="flex-1 px-3 py-2 bg-gray-900 text-white rounded-lg text-xs sm:text-sm font-semibold hover:bg-gray-800 transition"
            >
              <span className="hidden sm:inline">← Kembali ke Dashboard</span>
              <span className="sm:hidden">← Kembali</span>
            </button>
          </Box>

          <Collapse in={showFilters}>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {/* Location Search for Superadmin */}
              {isSuperAdmin && (
                <FormControl fullWidth size="small">
                  <InputLabel shrink>Pencarian Lokasi</InputLabel>
                  <Box sx={{ display: 'flex', gap: 1, mt: 1 }}>
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cari kelurahan / kecamatan ..."
                      aria-label="Cari kelurahan atau kecamatan"
                      onKeyDown={(e) => { if (e.key === 'Enter') handleSearchLocation(); }}
                      className="flex-1 px-3 py-2 border border-gray-300 rounded-lg"
                    />
                    <button
                      onClick={handleSearchLocation}
                      disabled={isSearchingLocation}
                      className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-semibold disabled:opacity-60"
                    >
                      {isSearchingLocation ? 'Mencari...' : 'Cari'}
                    </button>
                  </Box>
                </FormControl>
              )}

              {(rtRwBoundary || isGlobalSuperAdminView) && (
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                  <Chip
                    color={
                      isGlobalSuperAdminView
                        ? 'primary'
                        : rtRwBoundary?.type === 'rt'
                        ? 'warning'
                        : 'primary'
                    }
                    label={`Area aktif: ${
                      isGlobalSuperAdminView ? 'Semua RW/RT' : boundaryLabelDisplay || 'RT/RW'
                    }`}
                    icon={<MapPin className="h-4 w-4" />}
                    sx={{ alignSelf: 'flex-start' }}
                  />
                  {isGlobalSuperAdminView ? (
                    <span className="text-xs text-gray-500">
                      Menampilkan semua boundary RW dan RT. Gunakan filter di atas untuk fokus ke wilayah tertentu.
                    </span>
                  ) : (
                    !isSuperAdmin && (
                    <span className="text-xs text-gray-500">
                      Peta dibatasi ke wilayah ini untuk menjaga fokus dan privasi warga.
                    </span>
                    )
                  )}
                </Box>
              )}

              {/* RW Filter (Super Admin) */}
              {isSuperAdmin && (
                <FormControl fullWidth size="small">
                  <InputLabel>Pilih RW</InputLabel>
                  <Select
                    value={rwFilter}
                    onChange={(e) => {
                      setRwFilter(e.target.value);
                      setRtFilter('');
                    }}
                    label="Pilih RW"
                  >
                    <MenuItem value="">Semua RW</MenuItem>
                    {rwList.map((rw) => (
                      <MenuItem key={rw.rw} value={rw.rw}>
                        {rw.label}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              )}

              {/* RT Filter (Admin RW & Super Admin) */}
              {((isAdminRW && rtList.length > 0) || (isSuperAdmin && rwFilter && rtList.length > 0)) && (
                <FormControl fullWidth size="small">
                  <InputLabel>Pilih RT</InputLabel>
                  <Select
                    value={rtFilter}
                    onChange={(e) => {
                      setRtFilter(e.target.value);
                    }}
                    label="Pilih RT"
                  >
                    <MenuItem value="">Semua RT</MenuItem>
                    {rtList.map((rt) => (
                      <MenuItem key={rt.rt} value={rt.rt}>
                        {rt.label}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              )}

              {/* Status Filter */}
              <FormControl fullWidth size="small">
                <InputLabel>Filter Status</InputLabel>
                <Select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  label="Filter Status"
                >
                  <MenuItem value="">Semua Status</MenuItem>
                  <MenuItem value="pending">Menunggu</MenuItem>
                  <MenuItem value="in_progress">Diproses</MenuItem>
                  <MenuItem value="awaiting_verification">Menunggu Verifikasi</MenuItem>
                  <MenuItem value="resolved">Selesai</MenuItem>
                  <MenuItem value="rejected">Ditolak</MenuItem>
                  <MenuItem value="cancelled">Dibatalkan</MenuItem>
                </Select>
              </FormControl>

              {/* Urgency Filter */}
              <FormControl fullWidth size="small">
                <InputLabel>Filter Urgensi</InputLabel>
                <Select
                  value={urgencyFilter}
                  onChange={(e) => setUrgencyFilter(e.target.value)}
                  label="Filter Urgensi"
                >
                  <MenuItem value="">Semua Urgensi</MenuItem>
                  <MenuItem value="high">Tinggi</MenuItem>
                  <MenuItem value="medium">Sedang</MenuItem>
                  <MenuItem value="low">Rendah</MenuItem>
                </Select>
              </FormControl>

              {/* Category Filter */}
              <FormControl fullWidth size="small">
                <InputLabel>Filter Kategori</InputLabel>
                <Select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  label="Filter Kategori"
                >
                  <MenuItem value="">Semua Kategori</MenuItem>
                  <MenuItem value="infrastruktur">Infrastruktur</MenuItem>
                  <MenuItem value="sosial">Sosial</MenuItem>
                  <MenuItem value="administrasi">Administrasi</MenuItem>
                  <MenuItem value="bantuan">Bantuan</MenuItem>
                </Select>
              </FormControl>

              {/* Set/Edit Boundary Button */}
            {canSetBoundary && (
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                {isSettingBoundary ? (
                  <>
                      <Box sx={{ fontSize: '0.75rem', color: '#6B7280', mb: 1 }}>
                        {boundaryTargetLabel
                          ? `Mengatur area ${boundaryTargetLabel}. Klik pada peta untuk menentukan titik pusat baru atau ubah radius.`
                          : 'Klik pada peta untuk menentukan titik pusat baru atau ubah radius.'}
                      </Box>
                      
                      {/* Current Location Display */}
                      {newBoundaryCenter && (
                        <Box sx={{ p: 1.5, bgcolor: '#F3F4F6', borderRadius: 1, mb: 1 }}>
                          <Box sx={{ fontSize: '0.75rem', color: '#6B7280', mb: 0.5 }}>Lokasi Center:</Box>
                          <Box sx={{ fontSize: '0.875rem', fontWeight: 500 }}>
                            {newBoundaryCenter.lat.toFixed(6)}, {newBoundaryCenter.lng.toFixed(6)}
                          </Box>
                        </Box>
                      )}
                      
                      {/* Radius Input */}
                      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                        <label className="text-sm font-medium text-gray-700">Radius (meter)</label>
                        <input
                          type="number"
                          value={newBoundaryRadius}
                          onChange={(e) => setNewBoundaryRadius(parseFloat(e.target.value) || 500)}
                          className="px-3 py-2 border border-gray-300 rounded-lg w-full"
                          placeholder="Radius (meter)"
                          min="100"
                          max="5000"
                          step="50"
                        />
                        <Box sx={{ fontSize: '0.75rem', color: '#6B7280' }}>
                          Jarak dari center ke edge boundary
                        </Box>
                      </Box>
                      
                      {/* Action Buttons */}
                      <Box sx={{ display: 'flex', gap: 1, mt: 1 }}>
                      <button
                        onClick={handleSaveBoundary}
                          className="flex-1 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 text-sm font-medium flex items-center justify-center gap-2"
                      >
                          <Save className="h-4 w-4" />
                        Simpan Perubahan
                      </button>
                      <button
                        onClick={() => {
                          setIsSettingBoundary(false);
                          setNewBoundaryCenter(null);
                          // Reset to original boundary if exists
                          if (rtRwBoundary?.center) {
                            setNewBoundaryCenter(rtRwBoundary.center);
                          }
                          if (rtRwBoundary?.radius) {
                            setNewBoundaryRadius(rtRwBoundary.radius);
                          }
                        }}
                          className="flex-1 px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 text-sm font-medium"
                      >
                        Batal
                      </button>
                      </Box>
                  </>
                ) : (
                  <button
                      onClick={handleStartBoundarySetting}
                      disabled={isSuperAdmin && !boundaryTargetLabel}
                      title={isSuperAdmin && !boundaryTargetLabel ? 'Pilih RW atau RT terlebih dahulu' : undefined}
                      className="w-full px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-60 text-sm font-medium flex items-center justify-center gap-2"
                  >
                    <Settings className="h-4 w-4" />
                      {rtRwBoundary ? 'Edit Lokasi & Radius' : (isSuperAdmin ? 'Set Lokasi RW/RT Terpilih' : 'Set Lokasi Wilayah Saya')}
                  </button>
                )}
                </Box>
              )}
            </Box>
          </Collapse>
        </Paper>

        {/* Floating Statistics Panel - Top Right */}
        <Paper
          elevation={8}
          sx={{
            position: 'absolute',
            // Di layar kecil di bawah, di atas keterangan, supaya tidak menutupi panel kontrol.
            top: { xs: 'auto', sm: 16 },
            bottom: { xs: 104, sm: 'auto' },
            right: 16,
            zIndex: 1000,
            minWidth: 280,
            borderRadius: 3,
            p: 2,
            bgcolor: 'rgba(255, 255, 255, 0.95)',
            backdropFilter: 'blur(10px)',
          }}
        >
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
            <Box sx={{ fontWeight: 700, fontSize: '1.1rem', color: '#111827', display: 'flex', alignItems: 'center', gap: 1 }}>
              <BarChart3 className="h-5 w-5" />
              Statistik
            </Box>
            <IconButton
              size="small"
              aria-label={showStats ? 'Tutup statistik' : 'Buka statistik'}
              onClick={() => setShowStats(!showStats)}
              sx={{ color: 'text.secondary' }}
            >
              {showStats ? <CloseIcon fontSize="small" /> : <ExpandMoreIcon fontSize="small" />}
            </IconButton>
          </Box>

          <Collapse in={showStats}>
            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 1.5 }}>
              <Box sx={{ textAlign: 'center', p: 1.5, bgcolor: '#F9FAFB', borderRadius: 2 }}>
                <Box sx={{ fontSize: '1.5rem', fontWeight: 700, color: '#111827' }}>
                  {stats.total}
                </Box>
                <Box sx={{ fontSize: '0.75rem', color: '#6B7280', mt: 0.5 }}>Total Laporan</Box>
              </Box>
              <Box sx={{ textAlign: 'center', p: 1.5, bgcolor: '#FEF3C7', borderRadius: 2 }}>
                <Box sx={{ fontSize: '1.5rem', fontWeight: 700, color: '#92400E' }}>
                  {stats.pending}
                </Box>
                <Box sx={{ fontSize: '0.75rem', color: '#92400E', mt: 0.5 }}>Pending</Box>
              </Box>
              <Box sx={{ textAlign: 'center', p: 1.5, bgcolor: '#DBEAFE', borderRadius: 2 }}>
                <Box sx={{ fontSize: '1.5rem', fontWeight: 700, color: '#1E40AF' }}>
                  {stats.inProgress}
                </Box>
                <Box sx={{ fontSize: '0.75rem', color: '#1E40AF', mt: 0.5 }}>Diproses</Box>
              </Box>
              <Box sx={{ textAlign: 'center', p: 1.5, bgcolor: '#F3E8FF', borderRadius: 2 }}>
                <Box sx={{ fontSize: '1.5rem', fontWeight: 700, color: '#7C3AED' }}>
                  {stats.awaitingVerification}
                </Box>
                <Box sx={{ fontSize: '0.75rem', color: '#7C3AED', mt: 0.5 }}>Menunggu Verifikasi</Box>
              </Box>
              <Box sx={{ textAlign: 'center', p: 1.5, bgcolor: '#D1FAE5', borderRadius: 2 }}>
                <Box sx={{ fontSize: '1.5rem', fontWeight: 700, color: '#065F46' }}>
                  {stats.resolved}
                </Box>
                <Box sx={{ fontSize: '0.75rem', color: '#065F46', mt: 0.5 }}>Selesai</Box>
              </Box>
              <Box sx={{ textAlign: 'center', p: 1.5, bgcolor: '#FEE2E2', borderRadius: 2 }}>
                <Box sx={{ fontSize: '1.5rem', fontWeight: 700, color: '#991B1B' }}>
                  {stats.locationMismatch}
                </Box>
                <Box sx={{ fontSize: '0.75rem', color: '#991B1B', mt: 0.5 }}>Lokasi Mismatch</Box>
              </Box>
              <Box sx={{ textAlign: 'center', p: 1.5, bgcolor: '#F3F4F6', borderRadius: 2 }}>
                <Box sx={{ fontSize: '1.5rem', fontWeight: 700, color: '#374151' }}>
                  {stats.cancelled}
                </Box>
                <Box sx={{ fontSize: '0.75rem', color: '#374151', mt: 0.5 }}>Dibatalkan</Box>
              </Box>
            </Box>
          </Collapse>
        </Paper>

        {/* Floating Legend Panel - Bottom Right */}
        <Paper
          elevation={8}
          sx={{
            position: 'absolute',
            bottom: 16,
            right: 16,
            zIndex: 1000,
            minWidth: 260,
            borderRadius: 3,
            p: 2,
            bgcolor: 'rgba(255, 255, 255, 0.95)',
            backdropFilter: 'blur(10px)',
          }}
        >
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
            <Box sx={{ fontWeight: 700, fontSize: '1rem', color: '#111827', display: 'flex', alignItems: 'center', gap: 1 }}>
              <Layers className="h-4 w-4" />
              Legend Marker
            </Box>
            <IconButton
              size="small"
              aria-label={showLegend ? 'Tutup keterangan' : 'Buka keterangan'}
              onClick={() => setShowLegend(!showLegend)}
              sx={{ color: 'text.secondary' }}
            >
              {showLegend ? <CloseIcon fontSize="small" /> : <ExpandMoreIcon fontSize="small" />}
            </IconButton>
          </Box>

          <Collapse in={showLegend}>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                <Box
                  sx={{
                    width: 16,
                    height: 16,
                    borderRadius: '50%',
                    bgcolor: '#FEF3C7',
                    border: '2px solid white',
                    boxShadow: '0 0 0 2px #F59E0B',
                  }}
                />
                <Box sx={{ fontSize: '0.875rem', color: '#374151' }}>
                  <Box sx={{ fontWeight: 600, color: '#92400E' }}>Pending</Box>
                  <Box sx={{ fontSize: '0.75rem', color: '#6B7280' }}>Laporan menunggu diproses</Box>
                </Box>
              </Box>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                <Box
                  sx={{
                    width: 16,
                    height: 16,
                    borderRadius: '50%',
                    bgcolor: '#DBEAFE',
                    border: '2px solid white',
                    boxShadow: '0 0 0 2px #3B82F6',
                  }}
                />
                <Box sx={{ fontSize: '0.875rem', color: '#374151' }}>
                  <Box sx={{ fontWeight: 600, color: '#1E40AF' }}>Diproses</Box>
                  <Box sx={{ fontSize: '0.75rem', color: '#6B7280' }}>Sedang ditangani</Box>
                </Box>
              </Box>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                <Box
                  sx={{
                    width: 16,
                    height: 16,
                    borderRadius: '50%',
                    bgcolor: '#F3E8FF',
                    border: '2px solid white',
                    boxShadow: '0 0 0 2px #A855F7',
                  }}
                />
                <Box sx={{ fontSize: '0.875rem', color: '#374151' }}>
                  <Box sx={{ fontWeight: 600, color: '#7C3AED' }}>Menunggu Verifikasi</Box>
                  <Box sx={{ fontSize: '0.75rem', color: '#6B7280' }}>Menunggu verifikasi selesai</Box>
                </Box>
              </Box>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                <Box
                  sx={{
                    width: 16,
                    height: 16,
                    borderRadius: '50%',
                    bgcolor: '#2563EB',
                    border: '2px solid white',
                  }}
                />
                <Box sx={{ fontSize: '0.875rem', color: '#374151' }}>
                  <Box sx={{ fontWeight: 600 }}>Zona RW</Box>
                  <Box sx={{ fontSize: '0.75rem', color: '#6B7280' }}>Area resmi Admin RW</Box>
                </Box>
              </Box>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                <Box
                  sx={{
                    width: 16,
                    height: 16,
                    borderRadius: '50%',
                    bgcolor: '#B45309',
                    border: '2px solid white',
                  }}
                />
                <Box sx={{ fontSize: '0.875rem', color: '#374151' }}>
                  <Box sx={{ fontWeight: 600 }}>Zona RT</Box>
                  <Box sx={{ fontSize: '0.75rem', color: '#6B7280' }}>Area resmi Ketua/Sekretaris RT</Box>
                </Box>
              </Box>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                <Box
                  sx={{
                    width: 16,
                    height: 16,
                    borderRadius: '50%',
                    bgcolor: '#D1FAE5',
                    border: '2px solid white',
                    boxShadow: '0 0 0 2px #10B981',
                  }}
                />
                <Box sx={{ fontSize: '0.875rem', color: '#374151' }}>
                  <Box sx={{ fontWeight: 600, color: '#065F46' }}>Selesai</Box>
                  <Box sx={{ fontSize: '0.75rem', color: '#6B7280' }}>Sudah selesai</Box>
                </Box>
              </Box>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                <Box
                  sx={{
                    width: 16,
                    height: 16,
                    borderRadius: '50%',
                    bgcolor: '#F3F4F6',
                    border: '2px solid white',
                    boxShadow: '0 0 0 2px #6B7280',
                  }}
                />
                <Box sx={{ fontSize: '0.875rem', color: '#374151' }}>
                  <Box sx={{ fontWeight: 600, color: '#374151' }}>Dibatalkan</Box>
                  <Box sx={{ fontSize: '0.75rem', color: '#6B7280' }}>Dibatalkan</Box>
                </Box>
              </Box>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                <Box
                  sx={{
                    width: 16,
                    height: 16,
                    borderRadius: '50%',
                    bgcolor: '#FEE2E2',
                    border: '2px solid white',
                    boxShadow: '0 0 0 2px #EF4444',
                  }}
                />
                <Box sx={{ fontSize: '0.875rem', color: '#374151' }}>
                  <Box sx={{ fontWeight: 600, color: '#991B1B' }}>Lokasi Mismatch</Box>
                  <Box sx={{ fontSize: '0.75rem', color: '#6B7280' }}>Di luar boundary RT/RW</Box>
                </Box>
              </Box>
            </Box>
          </Collapse>
        </Paper>
      </div>
    </div>
  );
}
