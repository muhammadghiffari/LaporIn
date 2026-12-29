'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import useAuthStore from '@/store/authStore';
import AppIcon from '@/app/assets/logo/icon.png';

const INPUT = 'w-full h-[50px] px-4 py-3 border border-gray-300 rounded-xl shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-gray-900 bg-white placeholder:text-gray-500';

function Kolom({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-semibold text-gray-900 mb-2">{label}</label>
      {children}
    </div>
  );
}

export default function RegisterPage() {
  const [data, setData] = useState({ name: '', email: '', password: '', ulangi: '', rt_rw: '', jenis_kelamin: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const register = useAuthStore((s) => s.register);
  const router = useRouter();
  const isi = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setData({ ...data, [e.target.id]: e.target.value });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const { ulangi, ...akun } = data;
    if (akun.password !== ulangi) return setError('Password dan ulangannya tidak sama.');
    setError('');
    setLoading(true);
    const hasil = await register(akun);
    setLoading(false);
    if (!hasil.success) return setError(hasil.error || 'Gagal mendaftar.');
    sessionStorage.setItem('baru-daftar', '1');
    router.push('/login');
  };

  return (
    <main className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 via-white to-indigo-50 p-4">
      <div className="max-w-md w-full space-y-6 p-6 sm:p-8 bg-white rounded-2xl shadow-xl border border-gray-100">
        <div className="text-center">
          <Image src={AppIcon} alt="" className="mx-auto mb-4 h-16 w-16 rounded-2xl shadow-lg object-contain" />
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Daftar akun warga</h1>
          <p className="mt-2 text-gray-700">Pengurus RT/RW akan memverifikasi akun Anda sebelum bisa dipakai.</p>
        </div>

        {error && <p role="alert" className="bg-red-50 border-l-4 border-red-600 text-red-800 px-4 py-3 rounded-lg">{error}</p>}

        <form onSubmit={handleSubmit} className="space-y-5">
          <Kolom id="name" label="Nama lengkap">
            <input id="name" autoComplete="name" required value={data.name} onChange={isi} className={INPUT} />
          </Kolom>
          <Kolom id="email" label="Email">
            <input id="email" type="email" autoComplete="email" required value={data.email} onChange={isi} placeholder="nama@example.com" className={INPUT} />
          </Kolom>
          <Kolom id="password" label="Password (minimal 8 karakter)">
            <input id="password" type="password" autoComplete="new-password" minLength={8} required value={data.password} onChange={isi} className={INPUT} />
          </Kolom>
          <Kolom id="ulangi" label="Ulangi password">
            <input id="ulangi" type="password" autoComplete="new-password" required value={data.ulangi} onChange={isi} className={INPUT} />
          </Kolom>
          <Kolom id="rt_rw" label="RT/RW">
            <input id="rt_rw" required pattern="RT\d{3}/RW\d{3}" title="Contoh: RT001/RW005" value={data.rt_rw} onChange={isi} placeholder="RT001/RW005" className={INPUT} />
          </Kolom>
          <Kolom id="jenis_kelamin" label="Jenis kelamin">
            <select id="jenis_kelamin" required value={data.jenis_kelamin} onChange={isi} className={INPUT}>
              <option value="">Pilih</option>
              <option value="laki_laki">Laki-laki</option>
              <option value="perempuan">Perempuan</option>
            </select>
          </Kolom>
          <button type="submit" disabled={loading} className="w-full py-3 px-4 bg-blue-700 text-white rounded-xl shadow-md hover:bg-blue-800 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 font-semibold disabled:opacity-60">
            {loading ? 'Mendaftar...' : 'Daftar'}
          </button>
        </form>

        <p className="text-center text-sm text-gray-700">
          Sudah punya akun?{' '}
          <Link href="/login" className="text-blue-700 underline font-semibold">Masuk</Link>
        </p>
      </div>
    </main>
  );
}
