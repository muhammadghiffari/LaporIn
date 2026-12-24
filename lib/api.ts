import axios from 'axios';

/** Alamat backend. Isi NEXT_PUBLIC_API_URL saat online; tanpa itu dipakai backend lokal. */
export const API_URL = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001').replace(/\/$/, '');

/** Pesan dari server bila ada, kalau tidak pesan cadangan. */
export function pesanError(error: unknown, cadangan: string): string {
  const pesan = axios.isAxiosError(error) ? error.response?.data?.error : undefined;
  return typeof pesan === 'string' ? pesan : cadangan;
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
    // 401 dari masuk dengan wajah berarti wajahnya tidak cocok, bukan sesi habis
    if (error.response?.status === 401 && error.config?.url !== '/auth/face/login' && typeof window !== 'undefined') {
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

export default api;

