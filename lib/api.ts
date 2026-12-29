import axios from 'axios';

/** Alamat backend. Isi NEXT_PUBLIC_API_URL saat online; tanpa itu dipakai backend lokal. */
export const API_URL = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001').replace(/\/$/, '');

export const TIDAK_TERHUBUNG = 'Tidak bisa terhubung ke server LaporIn. Periksa koneksi internet Anda. Bila internet lancar, server sedang tidak aktif: coba lagi nanti.';

/** Alasan dari server bila ada. Bila tidak, sebabnya: tidak terhubung atau server bermasalah. */
export function pesanError(error: unknown, cadangan: string): string {
  if (!axios.isAxiosError(error)) return cadangan;
  if (!error.response) return TIDAK_TERHUBUNG;
  const pesan = error.response.data?.error;
  if (typeof pesan === 'string') return pesan;
  if (error.response.status === 413) return 'Kiriman terlalu besar. Pilih foto yang lebih kecil lalu coba lagi.';
  return `Server LaporIn sedang bermasalah (kode ${error.response.status}). Isian Anda bukan penyebabnya. Coba lagi nanti.`;
}

const api = axios.create({
  baseURL: `${API_URL}/api`,
  timeout: 30000, // 30 seconds timeout
  headers: {
    'Content-Type': 'application/json',
  },
});

// Add token to requests
api.interceptors.request.use((config) => {
  const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Handle 401 responses (token expired/invalid)
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (typeof window === 'undefined' || error.response?.status !== 401) return Promise.reject(error);
    // Jawaban untuk token lama yang terlambat tidak boleh membuang token baru, misalnya sesudah ganti password
    const token = localStorage.getItem('token');
    const untukTokenIni = error.config?.headers?.Authorization === (token ? `Bearer ${token}` : undefined);
    // 401 dari masuk dengan wajah berarti wajahnya tidak cocok, bukan sesi habis
    if (untukTokenIni && error.config?.url !== '/auth/face/login') {
      // Token invalid atau expired, clear auth state
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      
      // Import store dan logout (harus dynamic import untuk avoid circular dependency)
      import('@/store/authStore').then(({ default: useAuthStore }) => {
        useAuthStore.getState().logout();
      });
      
      // Redirect ke login jika tidak di halaman login
      if (window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

/** Semua laporan yang cocok. Server membatasi jumlah per permintaan, jadi halaman berikutnya diminta sampai lengkap. */
export async function semuaLaporan<T extends { id: number }>(saringan: URLSearchParams = new URLSearchParams()): Promise<T[]> {
  const laporan = new Map<number, T>(); // laporan baru di antara dua permintaan menggeser halaman, jadi bisa terkirim dua kali
  const params = new URLSearchParams(saringan);
  for (let offset = 0; ;) {
    params.set('offset', String(offset));
    const { data } = await api.get<{ data: T[]; total: number }>(`/reports?${params}`);
    data.data.forEach((r) => laporan.set(r.id, r));
    offset += data.data.length;
    if (!data.data.length || offset >= data.total) return [...laporan.values()];
  }
}

export default api;

