'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import useAuthStore from '@/store/authStore';
import KameraWajah from '@/components/KameraWajah';
import { Kabar, type Pesan } from '@/components/formulir';
import api, { pesanError } from '@/lib/api';
import AppIcon from '@/app/assets/logo/icon.png';

const INPUT = 'w-full px-4 py-3 border border-gray-300 rounded-xl shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-gray-900 placeholder:text-gray-500';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [loading, setLoading] = useState(false);
  const [tantangan, setTantangan] = useState<{ id: string; langkah: string[] } | null>(null);
  const [pesanWajah, setPesanWajah] = useState<Pesan>(null);
  const [sibukWajah, setSibukWajah] = useState(false);
  const kolomEmail = useRef<HTMLInputElement>(null);
  const bagianWajah = useRef<HTMLElement>(null);
  const login = useAuthStore((s) => s.login);
  const loginWajah = useAuthStore((s) => s.loginWajah);
  const router = useRouter();

  useEffect(() => {
    if (sessionStorage.getItem('baru-daftar')) {
      sessionStorage.removeItem('baru-daftar');
      // eslint-disable-next-line react-hooks/set-state-in-effect -- hanya bisa dibaca di browser
      setInfo('Akun dibuat. Anda bisa masuk setelah pengurus RT/RW memverifikasinya.');
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    const hasil = await login(email, password);
    setLoading(false);
    if (hasil.success) router.push('/dashboard');
    else setError(hasil.error || 'Email atau password salah.');
  };

  /** Tombol yang baru ditekan hilang, jadi fokus dipindah supaya hasilnya terlihat dan Tab berlanjut dari sini. */
  const tungguWajah = () => {
    setPesanWajah(null);
    setSibukWajah(true);
    bagianWajah.current?.focus();
  };

  const mulaiWajah = async () => {
    if (!kolomEmail.current!.reportValidity()) return;
    tungguWajah();
    try {
      setTantangan((await api.post('/auth/face/login/start')).data);
    } catch (err) {
      setPesanWajah({ baik: false, teks: pesanError(err, 'Masuk dengan wajah gagal. Gunakan password.') });
    } finally {
      setSibukWajah(false);
    }
  };

  const kirimWajah = async (gambar: string[]) => {
    setTantangan(null);
    tungguWajah();
    const hasil = await loginWajah(email, tantangan!.id, gambar);
    setSibukWajah(false);
    if (hasil.success) router.push('/dashboard');
    else setPesanWajah({ baik: false, teks: hasil.error! });
  };

  return (
    <main className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 via-white to-indigo-50 p-4">
      <div className="max-w-md w-full space-y-6 p-6 sm:p-8 bg-white rounded-2xl shadow-xl border border-gray-100">
        <div className="text-center">
          <Image src={AppIcon} alt="" className="mx-auto mb-4 h-16 w-16 rounded-2xl shadow-lg object-contain" />
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Masuk ke LaporIn</h1>
        </div>

        {info && <p role="status" className="bg-green-50 border-l-4 border-green-600 text-green-800 px-4 py-3 rounded-lg">{info}</p>}
        {error && <p role="alert" className="bg-red-50 border-l-4 border-red-600 text-red-800 px-4 py-3 rounded-lg">{error}</p>}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="email" className="block text-sm font-semibold text-gray-800 mb-2">Email</label>
            <input id="email" ref={kolomEmail} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nama@example.com" className={INPUT} />
          </div>
          <div>
            <label htmlFor="password" className="block text-sm font-semibold text-gray-800 mb-2">Password</label>
            <input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className={INPUT} />
          </div>
          <button type="submit" disabled={loading} className="w-full py-3 px-4 bg-blue-700 text-white rounded-xl shadow-md hover:bg-blue-800 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 font-semibold disabled:opacity-60">
            {loading ? 'Memeriksa...' : 'Masuk'}
          </button>
        </form>

        <section ref={bagianWajah} tabIndex={-1} aria-label="Masuk dengan wajah" className="focus:outline-none space-y-4 border-t border-gray-200 pt-6">
          <Kabar pesan={pesanWajah} />
          {/* Selalu ada: pembaca layar hanya mengumumkan teks yang berubah di dalamnya. */}
          <p role="status" className={sibukWajah ? 'text-center text-gray-700' : 'sr-only'}>{sibukWajah && 'Memeriksa...'}</p>
          {tantangan ? (
            <KameraWajah langkah={tantangan.langkah} onSelesai={kirimWajah} onBatal={() => { setTantangan(null); bagianWajah.current?.focus(); }} saran="Tekan Kembali untuk mencoba lagi, atau gunakan password." />
          ) : !sibukWajah && (
            <>
              <button type="button" onClick={mulaiWajah} className="w-full py-3 px-4 bg-white border border-gray-400 text-gray-900 rounded-xl hover:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 font-semibold disabled:opacity-60">
                Masuk dengan wajah
              </button>
              <p className="text-center text-sm text-gray-700">Masuk dengan wajah tidak wajib dan bisa ditipu dengan foto, jadi password tetap lebih aman.</p>
            </>
          )}
        </section>

        <p className="text-center text-sm text-gray-700">
          Belum punya akun?{' '}
          <Link href="/register" className="text-blue-700 underline font-semibold">Daftar sebagai warga</Link>
        </p>
      </div>
    </main>
  );
}
