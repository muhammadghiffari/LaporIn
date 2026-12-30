'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import axios from 'axios';
import api, { pesanError } from '@/lib/api';
import useAuthStore from '@/store/authStore';
import Layout from '@/components/Layout';
import RecordCheck from '@/components/RecordCheck';
import { labelStatus, colorStatus, labelAction, isEscalated } from '@/lib/status';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { ArrowLeft, Home, FileText, Calendar, MapPin, Tag, AlertCircle, CheckCircle2, Clock, XCircle, Image as ImageIcon, ExternalLink, Loader2, X } from 'lucide-react';
import Link from 'next/link';
import { initSocket, disconnectSocket } from '@/lib/socket';
import { useToast } from '@/hooks/useToast';
import { ToastContainer } from '@/components/Toast';

interface Report {
  id: number;
  user_id: number;
  title: string;
  description: string;
  category: string;
  urgency: string;
  status: string;
  location: string;
  image_url?: string;
  ai_summary: string;
  is_sensitive?: boolean;
  cancellation_reason?: string;
  created_at: string;
  user_name?: string;
  rt_rw?: string;
  escalated?: boolean;
  escalated_at?: string | null;
  revision?: number;
  allowed_actions?: string[];
  has_completion_photo?: boolean;
  history: Array<{
    id: number;
    status: string;
    action?: string | null;
    notes: string;
    created_at: string;
    updated_by_name: string;
  }>;
}

type ActionType = 'accept' | 'reject' | 'escalate' | 'work_done' | 'verify_done' | 'verify_not_done';

const ACTION_LABELS: Record<ActionType, string> = {
  accept: 'Terima',
  reject: 'Tolak',
  escalate: 'Teruskan ke RW',
  work_done: 'Sudah dikerjakan',
  verify_done: 'Sudah beres',
  verify_not_done: 'Belum beres',
};

const ACTION_REQUIRES_NOTES: ActionType[] = ['reject', 'escalate', 'verify_not_done'];
const ACTION_REQUIRES_PHOTO: ActionType[] = ['work_done'];

// Helper function to format image URL for display
function formatImageUrl(imageUrl?: string): string {
  if (!imageUrl) return '';

  // If it's already a data URL or HTTP/HTTPS URL, return as is
  if (imageUrl.startsWith('data:image') || imageUrl.startsWith('http://') || imageUrl.startsWith('https://')) {
    return imageUrl;
  }

  // If it's a base64 string without prefix, add the prefix
  // Check if it looks like base64 (starts with /9j/ for JPEG or iVBOR for PNG or long string)
  if (imageUrl.startsWith('/9j/') || imageUrl.startsWith('iVBOR') || imageUrl.length > 100) {
    // Try to detect image type
    let mimeType = 'image/jpeg'; // default to JPEG
    if (imageUrl.startsWith('iVBOR')) {
      mimeType = 'image/png';
    } else if (imageUrl.startsWith('/9j/')) {
      mimeType = 'image/jpeg';
    } else if (imageUrl.startsWith('R0lGOD')) {
      mimeType = 'image/gif';
    } else if (imageUrl.startsWith('UklGR')) {
      mimeType = 'image/webp';
    }

    return `data:${mimeType};base64,${imageUrl}`;
  }

  return imageUrl;
}

export default function ReportDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { user, isAuthenticated, checkAuth } = useAuthStore();
  const hasCheckedAuth = useAuthStore((s) => s.hasCheckedAuth);
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [batalkanTerbuka, setBatalkanTerbuka] = useState(false);
  const [alasanBatal, setAlasanBatal] = useState('');
  const [membatalkan, setMembatalkan] = useState(false);
  // Action dialog states
  const [actionDialog, setActionDialog] = useState<{ type: ActionType | null; loading: boolean }>({ type: null, loading: false });
  const [actionNotes, setActionNotes] = useState('');
  const [actionPhoto, setActionPhoto] = useState<string | null>(null);
  const [actionPhotoFile, setActionPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [completionPhoto, setCompletionPhoto] = useState<string | null>(null);
  const [loadingCompletionPhoto, setLoadingCompletionPhoto] = useState(false);
  const [showCompletionPhoto, setShowCompletionPhoto] = useState(false);
  const { toasts, success, error, removeToast } = useToast();

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  const fetchReport = useCallback(async () => {
    try {
      const { data } = await api.get(`/reports/${params.id}`);
      setReport(data);
    } catch {
      setReport(null); // tidak ada, atau bukan hak pengguna ini
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    if (!hasCheckedAuth) return;
    if (!isAuthenticated) {
      router.push('/login');
      return;
    }
    fetchReport();

    const token = localStorage.getItem('token');
    if (!token) return;
    const socket = initSocket(token);
    // Hosting tanpa koneksi realtime: selama tidak tersambung, laporan diminta ulang berkala.
    const berkala = setInterval(() => {
      if (!socket.connected && document.visibilityState === 'visible') fetchReport();
    }, 15_000);
    socket.on('report:updated', (berubah: { id: number }) => {
      if (berubah.id === Number(params.id)) fetchReport();
    });
    return () => { clearInterval(berkala); disconnectSocket(); };
  }, [hasCheckedAuth, isAuthenticated, router, params.id, fetchReport]);

  // Resize image to max 1280px width, JPEG quality 0.7
  const resizeImage = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');

      img.onload = () => {
        const maxWidth = 1280;
        let { width, height } = img;

        if (width > maxWidth) {
          height = (height * maxWidth) / width;
          width = maxWidth;
        }

        canvas.width = width;
        canvas.height = height;

        if (!ctx) {
          reject(new Error('Canvas context not available'));
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);

        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error('Failed to create blob'));
              return;
            }
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result as string);
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          },
          'image/jpeg',
          0.7
        );
      };

      img.onerror = () => reject(new Error('Failed to load image'));
      img.src = URL.createObjectURL(file);
    });
  };

  const handleActionClick = (type: ActionType) => {
    setActionDialog({ type, loading: false });
    setActionNotes('');
    setActionPhoto(null);
    setActionPhotoFile(null);
    setPhotoPreview(null);
  };

  const closeActionDialog = () => {
    setActionDialog({ type: null, loading: false });
    setActionNotes('');
    setActionPhoto(null);
    setActionPhotoFile(null);
    setPhotoPreview(null);
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      error('File harus berupa gambar');
      return;
    }

    try {
      const dataUrl = await resizeImage(file);

      // Check size (3 MB = 3 * 1024 * 1024 bytes)
      // data URL is base64, so roughly 4/3 of actual size
      const sizeInBytes = Math.round((dataUrl.length * 3) / 4);
      if (sizeInBytes > 3 * 1024 * 1024) {
        error('Ukuran foto maksimal 3 MB setelah diperkecil');
        return;
      }

      setActionPhotoFile(file);
      setActionPhoto(dataUrl);
      setPhotoPreview(dataUrl);
    } catch (err) {
      error('Gagal memproses foto');
    }
  };

  const executeAction = async () => {
    const { type, loading } = actionDialog;
    if (!type || loading || !report) return;

    const requiresNotes = ACTION_REQUIRES_NOTES.includes(type);
    const requiresPhoto = ACTION_REQUIRES_PHOTO.includes(type);

    if (requiresNotes && !actionNotes.trim()) {
      return; // Submit button is disabled anyway
    }

    if (requiresPhoto && !actionPhoto) {
      error('Foto bukti wajib diunggah');
      return;
    }

    setActionDialog(prev => ({ ...prev, loading: true }));

    try {
      const body: Record<string, unknown> = {
        action: type,
        revision: report.revision ?? 0,
      };

      if (requiresNotes) {
        body.notes = actionNotes.trim();
      }

      if (requiresPhoto && actionPhoto) {
        body.photo = actionPhoto;
      }

      await api.patch(`/reports/${params.id}/status`, body);
      success(`Aksi "${ACTION_LABELS[type]}" berhasil`);
      closeActionDialog();
      await fetchReport();
    } catch (err) {
      const msg = pesanError(err, 'Aksi gagal');
      error(msg);
      // On 409 or any error, reload to get fresh state
      if (axios.isAxiosError(err) && err.response?.status === 409) {
        await fetchReport();
      }
    } finally {
      setActionDialog(prev => ({ ...prev, loading: false }));
    }
  };

  const handleEscalate = async () => {
    if (!report) return;

    if (!actionNotes.trim()) return;

    setActionDialog(prev => ({ ...prev, loading: true }));

    try {
      await api.post(`/reports/${params.id}/escalate`, {
        notes: actionNotes.trim(),
        revision: report.revision ?? 0,
      });
      success('Laporan diteruskan ke RW');
      closeActionDialog();
      await fetchReport();
    } catch (err) {
      const msg = pesanError(err, 'Gagal meneruskan ke RW');
      error(msg);
      if (axios.isAxiosError(err) && err.response?.status === 409) {
        await fetchReport();
      }
    } finally {
      setActionDialog(prev => ({ ...prev, loading: false }));
    }
  };

  const loadCompletionPhoto = async () => {
    if (!report) return;

    setLoadingCompletionPhoto(true);
    try {
      const { data } = await api.get(`/reports/${params.id}/completion-photo`);
      if (data.photo && data.photo.startsWith('data:image/')) {
        setCompletionPhoto(data.photo);
        setShowCompletionPhoto(true);
      }
    } catch (err) {
      error(pesanError(err, 'Gagal memuat foto bukti'));
    } finally {
      setLoadingCompletionPhoto(false);
    }
  };

  const closeCompletionPhoto = () => {
    setShowCompletionPhoto(false);
    setCompletionPhoto(null);
  };

  if (loading) {
    return (
      <Layout>
        <div className="flex items-center justify-center h-64 text-gray-600">Memuat...</div>
      </Layout>
    );
  }
  if (!report) {
    return (
      <Layout>
        <div className="text-center py-12">
          <p className="text-gray-600">Laporan tidak ditemukan</p>
        </div>
      </Layout>
    );
  }

  return (
    <>
      <Layout>
        <ToastContainer toasts={toasts} onRemove={removeToast} />
        <div className="space-y-4">
          {/* Breadcrumb & Back Button */}
          <div className="flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => router.back()}
              className="flex items-center gap-2 px-4 py-2 bg-white border border-gray-300 rounded-xl hover:bg-gray-50 hover:border-gray-400 transition-all shadow-sm hover:shadow-md text-gray-700 font-medium"
              aria-label="Kembali"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Kembali</span>
            </button>
            <div className="hidden md:flex items-center gap-2 text-sm text-gray-500">
              <Link href="/dashboard" className="hover:text-blue-600 transition-colors flex items-center gap-1">
                <Home className="h-4 w-4" />
                <span>Dashboard</span>
              </Link>
              <span>/</span>
              <Link href="/laporan" className="hover:text-blue-600 transition-colors flex items-center gap-1">
                <FileText className="h-4 w-4" />
                <span>Laporan</span>
              </Link>
              <span>/</span>
              <span className="text-gray-700 font-medium">Detail Laporan #{report.id}</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/laporan"
              aria-label="Semua Laporan"
              className="px-4 py-2 bg-gradient-to-r from-blue-600 to-blue-700 text-white rounded-xl hover:from-blue-700 hover:to-blue-800 transition-all shadow-md hover:shadow-lg font-medium flex items-center gap-2"
            >
              <FileText className="h-4 w-4" />
              <span className="hidden sm:inline">Semua Laporan</span>
            </Link>
          </div>
        </div>


        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6 lg:p-8 space-y-6">
          <RecordCheck reportId={report.id} versi={`${report.status}-${report.history.length}`} />

          {/* Header dengan Status Badge */}
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 pb-4 border-b border-gray-200">
            <div className="flex-1">
              <div className="flex items-start gap-2 mb-3">
                <h1 className="text-2xl lg:text-3xl font-bold text-gray-900 flex-1">{report.title}</h1>
                {report.is_sensitive && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-orange-100 text-orange-700 rounded-lg text-sm font-semibold border border-orange-300 whitespace-nowrap">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                    </svg>
                    SENSITIF
                  </span>
                )}
              </div>
              {report.is_sensitive && (
                <div className="mb-3 p-3 bg-orange-50 border border-orange-200 rounded-lg">
                  <div className="flex items-start gap-2">
                    <svg className="w-5 h-5 text-orange-600 mt-0.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <p className="text-sm text-orange-800">
                      <strong>Laporan Sensitif:</strong> Laporan ini bersifat sensitif/rahasia. Hanya admin RT/RW yang dapat melihat laporan ini.
                    </p>
                  </div>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-3 text-sm text-gray-600">
                <div className="flex items-center gap-1.5">
                  <Calendar className="h-4 w-4 text-gray-400" />
                  <span>{new Date(report.created_at).toLocaleDateString('id-ID', {
                    weekday: 'long',
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit'
                  })}</span>
                </div>
                {report.location && (
                  <div className="flex items-center gap-1.5">
                    <MapPin className="h-4 w-4 text-gray-400" />
                    <span>{report.location}</span>
                  </div>
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <span
                className={`px-3 py-1.5 rounded-lg text-sm font-semibold flex items-center gap-1.5 ${
                  report.status === 'resolved'
                    ? 'bg-green-100 text-green-800'
                    : report.status === 'in_progress'
                    ? 'bg-blue-100 text-blue-800'
                    : ['cancelled', 'rejected'].includes(report.status)
                    ? 'bg-red-100 text-red-800'
                    : 'bg-gray-100 text-gray-800'
                }`}
              >
                {report.status === 'resolved' && <CheckCircle2 className="h-4 w-4" />}
                {report.status === 'in_progress' && <Clock className="h-4 w-4" />}
                {report.status === 'cancelled' && <XCircle className="h-4 w-4" />}
                {report.status === 'pending' && <AlertCircle className="h-4 w-4" />}
                {labelStatus(report.status)}
              </span>
              {isEscalated(report) && (
                <span className="px-3 py-1.5 rounded-lg text-sm font-semibold flex items-center gap-1.5 bg-purple-100 text-purple-800 border border-purple-300">
                  <AlertCircle className="h-4 w-4" />
                  Diteruskan ke RW
                </span>
              )}
              <span
                className={`px-3 py-1.5 rounded-lg text-sm font-semibold flex items-center gap-1.5 ${
                  report.urgency === 'high'
                    ? 'bg-red-100 text-red-800'
                    : report.urgency === 'medium'
                    ? 'bg-yellow-100 text-yellow-800'
                    : 'bg-gray-100 text-gray-800'
                }`}
              >
                <AlertCircle className="h-4 w-4" />
                {report.urgency === 'high' ? 'Tinggi' :
                 report.urgency === 'medium' ? 'Sedang' :
                 'Rendah'}
              </span>
            </div>
          </div>

          {/* Info Pelapor - Transparan untuk Semua Role */}
          {(report.user_name || report.rt_rw) && (
            <div className="bg-gradient-to-r from-blue-50 to-indigo-50 border-2 border-blue-300 rounded-xl p-5 mb-6 shadow-sm">
              <h3 className="font-bold text-gray-900 mb-3 flex items-center gap-2 text-lg">
                <svg className="w-6 h-6 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                </svg>
                Pelapor
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                {report.user_name && (
                  <div className="bg-white rounded-lg p-3 border border-blue-100">
                    <div className="text-xs text-gray-500 mb-1">Nama Pelapor</div>
                    <div className="font-semibold text-gray-900 text-base">{report.user_name}</div>
                  </div>
                )}
                {report.rt_rw && (
                  <div className="bg-white rounded-lg p-3 border border-blue-100">
                    <div className="text-xs text-gray-500 mb-1">RT/RW</div>
                    <div className="font-semibold text-gray-900 text-base">{report.rt_rw}</div>
                  </div>
                )}
                {report.location && (
                  <div className="bg-white rounded-lg p-3 border border-blue-100">
                    <div className="text-xs text-gray-500 mb-1">Lokasi Laporan</div>
                    <div className="font-semibold text-gray-900 text-base">{report.location}</div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Image Preview */}
          {report.image_url && (
            <div className="bg-gray-50 rounded-xl p-4 border border-gray-200">
              <h3 className="font-semibold text-gray-900 mb-3 flex items-center gap-2">
                <svg className="w-5 h-5 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
                Foto Laporan
              </h3>
              <div className="relative rounded-xl overflow-hidden border-2 border-gray-300 shadow-md bg-white">
                <img
                  src={formatImageUrl(report.image_url)}
                  alt={report.title}
                  className="w-full h-auto max-h-96 object-contain bg-gray-50"
                  onError={(e) => {
                    console.error('Error loading image:', report.image_url?.substring(0, 100));
                    e.currentTarget.style.display = 'none';
                  }}
                />
              </div>
            </div>
          )}

          <div className="space-y-4">
            {/* Deskripsi */}
            <div className="bg-gray-50 rounded-xl p-4 border border-gray-200">
              <h3 className="font-semibold text-gray-900 mb-3 flex items-center gap-2">
                <FileText className="h-5 w-5 text-gray-500" />
                Deskripsi Laporan
              </h3>
              <p className="text-gray-700 whitespace-pre-wrap leading-relaxed">{report.description}</p>
            </div>

            {/* Lokasi */}
            {report.location && (
              <div className="bg-gray-50 rounded-xl p-4 border border-gray-200">
                <h3 className="font-semibold text-gray-900 mb-3 flex items-center gap-2">
                  <MapPin className="h-5 w-5 text-gray-500" />
                  Lokasi
                </h3>
                <p className="text-gray-700 font-medium">{report.location}</p>
              </div>
            )}

            {/* Kategori */}
            <div className="bg-gray-50 rounded-xl p-4 border border-gray-200">
              <div className="flex items-center gap-2 mb-2">
                <Tag className="h-5 w-5 text-gray-500" />
                <span className="font-semibold text-gray-700">Kategori</span>
              </div>
              <p className="text-gray-900 font-medium capitalize">{report.category || 'Belum diproses'}</p>
            </div>

            {report.ai_summary && (
              <div className="bg-gradient-to-br from-blue-50 to-indigo-50 rounded-xl p-4 border border-blue-200">
                <h3 className="font-semibold text-gray-900 mb-3 flex items-center gap-2">
                  <svg className="w-5 h-5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
                  </svg>
                  Ringkasan AI
                </h3>
                <p className="text-gray-700 leading-relaxed">{report.ai_summary}</p>
              </div>
            )}

            {/* Timeline */}
            <div className="bg-gray-50 rounded-xl p-4 border border-gray-200">
              <h3 className="font-semibold text-gray-900 mb-4 flex items-center gap-2">
                <Clock className="h-5 w-5 text-gray-500" />
                Timeline Status
              </h3>
              <div className="space-y-4">
                {report.history.map((item, index) => (
                  <div key={item.id} className="relative pl-6 pb-4 last:pb-0">
                    {/* Timeline line */}
                    {index < report.history.length - 1 && (
                      <div className="absolute left-2 top-6 bottom-0 w-0.5 bg-gray-300"></div>
                    )}
                    {/* Timeline dot */}
                    <div className={`absolute left-0 top-1.5 w-4 h-4 rounded-full border-2 ${
                      item.status === 'resolved' ? 'bg-green-500 border-green-600' :
                      item.status === 'in_progress' ? 'bg-blue-500 border-blue-600' :
                      item.status === 'cancelled' ? 'bg-red-500 border-red-600' :
                      'bg-gray-400 border-gray-500'
                    }`}></div>
                    <div className="bg-white rounded-lg p-3 border border-gray-200 shadow-sm">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-2">
                        <span className={`font-semibold text-sm ${
                          item.status === 'resolved' ? 'text-green-700' :
                          item.status === 'in_progress' ? 'text-blue-700' :
                          item.status === 'cancelled' ? 'text-red-700' :
                          'text-gray-700'
                        }`}>
                          {labelStatus(item.status)}
                        </span>
                        {item.action && (
                          <span className="px-2 py-0.5 bg-gray-100 text-gray-700 rounded text-xs font-medium">
                            {labelAction(item.action)}
                          </span>
                        )}
                        <span className="text-xs text-gray-500">
                          {new Date(item.created_at).toLocaleString('id-ID', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit'
                          })}
                        </span>
                      </div>
                      {item.notes && (
                        <p className="text-sm text-gray-600 mt-2 bg-gray-50 rounded p-2">{item.notes}</p>
                      )}
                      <p className="text-xs text-gray-500 mt-2 flex items-center gap-1">
                        <span>Oleh:</span>
                        <span className="font-medium">{item.updated_by_name}</span>
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-col sm:flex-row gap-3 pt-6 border-t border-gray-200 flex-wrap">
              {/* Completion photo button */}
              {report.has_completion_photo && (
                <button
                  onClick={loadCompletionPhoto}
                  disabled={loadingCompletionPhoto}
                  className="px-6 py-3 bg-white border-2 border-blue-300 text-blue-800 rounded-xl hover:bg-blue-50 font-medium flex items-center gap-2"
                  aria-label="Lihat foto bukti"
                >
                  <ImageIcon className="h-5 w-5" />
                  <span>Lihat foto bukti</span>
                  {loadingCompletionPhoto && <Loader2 className="h-4 w-4 animate-spin" />}
                </button>
              )}

              {/* Action buttons from allowed_actions */}
              {report.allowed_actions && report.allowed_actions.length > 0 && (
                <>
                  {report.allowed_actions.map((action) => {
                    const actionType = action as ActionType;
                    const label = ACTION_LABELS[actionType] || action;
                    const requiresNotes = ACTION_REQUIRES_NOTES.includes(actionType);
                    const requiresPhoto = ACTION_REQUIRES_PHOTO.includes(actionType);

                    // Determine button style based on action
                    let buttonClass = 'px-6 py-3 rounded-xl font-medium flex items-center justify-center gap-2 transition-all';
                    if (actionType === 'accept' || actionType === 'verify_done') {
                      buttonClass += ' bg-green-700 text-white hover:bg-green-800';
                    } else if (actionType === 'reject' || actionType === 'verify_not_done') {
                      buttonClass += ' bg-white border-2 border-red-300 text-red-800 hover:bg-red-50';
                    } else if (actionType === 'escalate') {
                      buttonClass += ' bg-purple-700 text-white hover:bg-purple-800';
                    } else if (actionType === 'work_done') {
                      buttonClass += ' bg-blue-700 text-white hover:bg-blue-800';
                    } else {
                      buttonClass += ' bg-gray-700 text-white hover:bg-gray-800';
                    }

                    return (
                      <button
                        key={action}
                        onClick={() => handleActionClick(actionType)}
                        disabled={actionDialog.loading}
                        className={buttonClass}
                        aria-label={label}
                      >
                        {label}
                      </button>
                    );
                  })}
                </>
              )}

              {/* Cancel Report Button (hanya untuk warga, hanya jika status pending) */}
              {user && user.id === report.user_id && report.status === 'pending' && (
                <button
                  onClick={() => setBatalkanTerbuka(true)}
                  className="px-6 py-3 bg-red-600 text-white rounded-xl hover:bg-red-700 transition-all font-medium shadow-md hover:shadow-lg flex items-center justify-center gap-2"
                  aria-label="Batalkan Laporan"
                >
                  <XCircle className="h-5 w-5" />
                  <span>Batalkan Laporan</span>
                </button>
              )}
              <Link
                href="/laporan"
                className="px-6 py-3 bg-white border-2 border-gray-300 text-gray-700 rounded-xl hover:bg-gray-50 hover:border-gray-400 transition-all font-medium shadow-sm hover:shadow-md flex items-center justify-center gap-2"
              >
                <ArrowLeft className="h-5 w-5" />
                <span>Kembali ke Daftar</span>
              </Link>
            </div>

            {batalkanTerbuka && report.status === 'pending' && (
              <div className="mt-4 p-4 border border-red-200 rounded-xl bg-red-50 space-y-3">
                <label htmlFor="alasan-batal" className="block text-sm font-semibold text-red-900">Alasan pembatalan (opsional)</label>
                <textarea
                  id="alasan-batal"
                  value={alasanBatal}
                  onChange={(e) => setAlasanBatal(e.target.value)}
                  maxLength={1000}
                  rows={3}
                  className="w-full px-4 py-3 border border-red-200 rounded-xl bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-red-400"
                  placeholder="Tulis alasan singkat..."
                />
                <p className="text-xs text-red-700">{alasanBatal.length}/1000</p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => { setBatalkanTerbuka(false); setAlasanBatal(''); }}
                    className="px-4 py-2 bg-white border border-gray-300 text-gray-700 rounded-xl hover:bg-gray-50"
                  >
                    Kembali
                  </button>
                  <button
                    type="button"
                    disabled={membatalkan}
                    onClick={async () => {
                      setMembatalkan(true);
                      try {
                        await api.post(`/reports/${report.id}/cancel`, { reason: alasanBatal || undefined });
                        success('Laporan dibatalkan.');
                        setTimeout(() => {
                          router.push('/dashboard');
                        }, 1500);
                      } catch (err) {
                        setMembatalkan(false);
                        error(pesanError(err, 'Gagal membatalkan laporan. Silakan coba lagi.'));
                      }
                    }}
                    className="px-4 py-2 bg-red-600 text-white rounded-xl hover:bg-red-700 disabled:opacity-60"
                  >
                    {membatalkan ? 'Membatalkan...' : 'Ya, Batalkan'}
                  </button>
                </div>
              </div>
            )}

            {/* Cancellation Info */}
            {report.status === 'cancelled' && report.cancellation_reason && (
              <div className="mt-6 pt-6 border-t border-gray-200 bg-red-50 rounded-2xl p-4">
                <h3 className="font-semibold text-red-900 mb-2">Laporan Dibatalkan</h3>
                <p className="text-sm text-red-800">Alasan: {report.cancellation_reason}</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </Layout>

    {/* Action Dialog */}
    {actionDialog.type && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50" onClick={closeActionDialog}>
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-gray-900">
                {ACTION_LABELS[actionDialog.type] || actionDialog.type}
              </h3>
              <button
                onClick={closeActionDialog}
                disabled={actionDialog.loading}
                className="text-gray-500 hover:text-gray-700 disabled:opacity-50"
                aria-label="Tutup"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {ACTION_REQUIRES_NOTES.includes(actionDialog.type) && (
              <div className="space-y-2">
                <label htmlFor="action-notes" className="block text-sm font-medium text-gray-700">
                  Catatan {actionDialog.type === 'escalate' ? '(wajib)' : '(wajib)'}
                </label>
                <textarea
                  id="action-notes"
                  value={actionNotes}
                  onChange={(e) => setActionNotes(e.target.value)}
                  maxLength={1000}
                  rows={3}
                  disabled={actionDialog.loading}
                  className="w-full px-4 py-3 border border-gray-300 rounded-xl text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-400 disabled:opacity-60"
                  placeholder={actionDialog.type === 'escalate' ? 'Alasan meneruskan ke RW...' : 'Alasan...'}
                />
                <p className="text-xs text-gray-500 text-right">{actionNotes.length}/1000</p>
              </div>
            )}

            {ACTION_REQUIRES_PHOTO.includes(actionDialog.type) && (
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">Foto bukti (wajib)</label>
                {photoPreview ? (
                  <div className="relative">
                    <img
                      src={photoPreview}
                      alt="Preview foto bukti"
                      className="w-full h-auto max-h-64 object-contain rounded-xl border border-gray-300"
                    />
                    <button
                      type="button"
                      onClick={() => { setActionPhoto(null); setActionPhotoFile(null); setPhotoPreview(null); }}
                      disabled={actionDialog.loading}
                      className="absolute top-2 right-2 px-2 py-1 bg-red-600 text-white rounded-full text-sm hover:bg-red-700 disabled:opacity-50"
                      aria-label="Hapus foto"
                    >
                      Hapus
                    </button>
                  </div>
                ) : (
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handlePhotoSelect}
                    disabled={actionDialog.loading}
                    className="w-full px-4 py-3 border border-gray-300 rounded-xl text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-400 disabled:opacity-60 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
                    aria-label="Pilih foto bukti"
                  />
                )}
                <p className="text-xs text-gray-500">Maksimal 3 MB (akan diperkecil otomatis ke lebar 1280px)</p>
              </div>
            )}

            <div className="flex gap-2 pt-2">
              <button
                onClick={closeActionDialog}
                disabled={actionDialog.loading}
                className="flex-1 px-4 py-2 bg-white border border-gray-300 text-gray-700 rounded-xl hover:bg-gray-50 disabled:opacity-60"
              >
                Batal
              </button>
              {actionDialog.type === 'escalate' ? (
                <button
                  onClick={handleEscalate}
                  disabled={actionDialog.loading || !actionNotes.trim()}
                  className="flex-1 px-4 py-2 bg-purple-700 text-white rounded-xl hover:bg-purple-800 disabled:opacity-60"
                >
                  {actionDialog.loading ? 'Meneruskan...' : 'Teruskan ke RW'}
                </button>
              ) : (
                <button
                  onClick={executeAction}
                  disabled={actionDialog.loading || (ACTION_REQUIRES_NOTES.includes(actionDialog.type) && !actionNotes.trim()) || (ACTION_REQUIRES_PHOTO.includes(actionDialog.type) && !actionPhoto)}
                  className="flex-1 px-4 py-2 bg-blue-700 text-white rounded-xl hover:bg-blue-800 disabled:opacity-60"
                >
                  {actionDialog.loading ? 'Memproses...' : 'Kirim'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Completion Photo Modal */}
      {showCompletionPhoto && completionPhoto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75" onClick={closeCompletionPhoto}>
          <div className="relative max-w-4xl max-h-[90vh] w-full" onClick={(e) => e.stopPropagation()}>
            <button
              onClick={closeCompletionPhoto}
              className="absolute top-4 right-4 z-10 p-2 bg-white/90 rounded-full shadow-lg hover:bg-white transition-colors"
              aria-label="Tutup foto bukti"
            >
              <X className="h-6 w-6 text-gray-700" />
            </button>
            <img
              src={completionPhoto}
              alt="Foto bukti penyelesaian"
              className="w-full h-auto max-h-[90vh] object-contain rounded-xl"
            />
          </div>
        </div>
      )}
    </>
  );
}

