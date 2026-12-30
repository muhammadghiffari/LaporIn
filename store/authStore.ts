import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import api, { pesanError } from '@/lib/api';

interface User {
  id: number;
  email: string;
  name: string;
  role: string;
  rt_rw?: string;
}

interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  hasCheckedAuth: boolean;
  login: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  /** `id` berasal dari `/auth/face/login/start`, gambarnya sesuai urutan langkah dari sana. */
  loginWajah: (email: string, id: string, gambar: string[]) => Promise<{ success: boolean; error?: string }>;
  /** Hanya mendaftarkan. Akun baru bisa masuk setelah diverifikasi pengurus. */
  register: (userData: {
    email: string;
    password: string;
    name: string;
    rt_rw: string;
    jenis_kelamin: string;
    code?: string;
  }) => Promise<{ success: boolean; error?: string }>;
  sendVerificationCode: (email: string) => Promise<{ success: boolean; error?: string; emailDisabled?: boolean }>;
  logout: () => void;
  checkAuth: () => void;
}

async function masuk(alamat: string, isi: object, cadangan: string) {
  try {
    const { data } = await api.post(alamat, isi);
    localStorage.setItem('token', data.token);
    localStorage.setItem('user', JSON.stringify(data.user));
    useAuthStore.setState({ user: data.user, token: data.token, isAuthenticated: true, hasCheckedAuth: true });
    return { success: true };
  } catch (error) {
    return { success: false, error: pesanError(error, cadangan) };
  }
}

const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      token: null,
      isAuthenticated: false,
      hasCheckedAuth: false,

      login: (email, password) => masuk('/auth/login', { email, password }, 'Email atau password salah.'),
      loginWajah: (email, id, gambar) => masuk('/auth/face/login', { email, id, gambar }, 'Masuk dengan wajah gagal. Gunakan password.'),

      register: async (userData) => {
        try {
          await api.post('/auth/register', userData);
          return { success: true };
        } catch (error) {
          return { success: false, error: pesanError(error, 'Gagal mendaftar.') };
        }
      },

      sendVerificationCode: async (email) => {
        try {
          await api.post('/auth/send-verification-code', { email });
          return { success: true };
        } catch (error) {
          const data = (error as { response?: { data?: { email_disabled?: unknown } } })?.response?.data;
          return {
            success: false,
            emailDisabled: data?.email_disabled === true,
            error: pesanError(error, 'Gagal mengirim kode verifikasi.'),
          };
        }
      },

      logout: () => {
        if (typeof window !== 'undefined') {
          // Beri tahu server supaya token tidak bisa dipakai lagi. Saat sesi sudah ditolak, tokennya sudah dibuang lebih dulu.
          const token = localStorage.getItem('token');
          if (token) api.post('/auth/logout', null, { headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
          localStorage.removeItem('token');
          localStorage.removeItem('user');
        }
        set({ 
          user: null, 
          token: null, 
          isAuthenticated: false, 
          hasCheckedAuth: true 
        });
      },

      checkAuth: () => {
        // Jika sudah check, skip
        if (get().hasCheckedAuth) {
          return;
        }

        if (typeof window === 'undefined') {
          set({ hasCheckedAuth: true });
          return;
        }

        const token = localStorage.getItem('token');
        const userJson = localStorage.getItem('user');
        
        if (!token || !userJson) {
          set({ 
            user: null, 
            token: null, 
            isAuthenticated: false, 
            hasCheckedAuth: true 
          });
          return;
        }

        try {
          // Parse user dari localStorage
          const parsedUser = JSON.parse(userJson) as User;
          
          // Set state dari localStorage (untuk immediate UI update)
          // Token akan divalidate oleh response interceptor jika invalid
          set({ 
            token, 
            user: parsedUser, 
            isAuthenticated: true, 
            hasCheckedAuth: true 
          });
        } catch {
          // Error parsing user JSON
          localStorage.removeItem('token');
          localStorage.removeItem('user');
          set({ 
            user: null, 
            token: null, 
            isAuthenticated: false, 
            hasCheckedAuth: true 
          });
        }
      },
    }),
    {
      name: 'auth-storage',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        user: state.user,
        token: state.token,
        isAuthenticated: state.isAuthenticated,
        // Jangan persist hasCheckedAuth, harus di-check setiap kali
      }),
    }
  )
);

export default useAuthStore;

