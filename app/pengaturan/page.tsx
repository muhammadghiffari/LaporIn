'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import useAuthStore from '@/store/authStore';
import Layout from '@/components/Layout';
import MasukWajah from '@/components/MasukWajah';
import { INPUT, KARTU, Kabar, TOMBOL, type Pesan } from '@/components/formulir';
import api, { pesanError } from '@/lib/api';
import { getRoleLabel } from '@/lib/permissions';

export default function PengaturanPage() {
  const { user, isAuthenticated, hasCheckedAuth, checkAuth } = useAuthStore();
  const router = useRouter();
  const [name, setName] = useState<string | null>(null);
  const [profil, setProfil] = useState<Pesan>(null);
  const [sandi, setSandi] = useState({ currentPassword: '', newPassword: '', ulangi: '' });
  const [hasilSandi, setHasilSandi] = useState<Pesan>(null);
  const [saving, setSaving] = useState(false);
  const [versiSandi, setVersiSandi] = useState(0);

  useEffect(() => { checkAuth(); }, [checkAuth]);
  useEffect(() => { if (hasCheckedAuth && !isAuthenticated) router.push('/login'); }, [hasCheckedAuth, isAuthenticated, router]);

  if (!user) return null;

  const simpanNama = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { data } = await api.patch('/auth/profile', { name: name ?? user.name });
      const baru = { ...user, name: data.user.name };
      localStorage.setItem('user', JSON.stringify(baru));
      useAuthStore.setState({ user: baru });
      setProfil({ baik: true, teks: 'Nama disimpan.' });
    } catch (err) {
      setProfil({ baik: false, teks: pesanError(err, 'Nama gagal disimpan.') });
    } finally {
      setSaving(false);
    }
  };

  const gantiSandi = async (e: React.FormEvent) => {
    e.preventDefault();
    const { ulangi, ...isi } = sandi;
    if (isi.newPassword !== ulangi) return setHasilSandi({ baik: false, teks: 'Password baru dan ulangannya tidak sama.' });
    setSaving(true);
    try {
      const { data } = await api.patch('/auth/password', isi);
      localStorage.setItem('token', data.token); // yang lama berakhir bersama password lama
      useAuthStore.setState({ token: data.token });
      setSandi({ currentPassword: '', newPassword: '', ulangi: '' });
      setHasilSandi({ baik: true, teks: 'Password diganti.' });
      setVersiSandi(versiSandi + 1); // server menghapus data wajah, jadi keadaannya dibaca lagi
    } catch (err) {
      setHasilSandi({ baik: false, teks: pesanError(err, 'Password gagal diganti.') });
    } finally {
      setSaving(false);
    }
  };

  const kolomSandi = [
    ['currentPassword', 'Password sekarang', 'current-password'],
    ['newPassword', 'Password baru (minimal 8 karakter)', 'new-password'],
    ['ulangi', 'Ulangi password baru', 'new-password'],
  ] as const;

  return (
    <Layout>
      <div className="space-y-6 max-w-3xl">
        <h1 className="text-3xl font-bold text-gray-900">Pengaturan</h1>

        <form onSubmit={simpanNama} className={KARTU}>
          <h2 className="text-xl font-bold text-gray-900">Profil</h2>
          <Kabar pesan={profil} />
          <div>
            <label htmlFor="nama" className="block text-sm font-semibold text-gray-900 mb-2">Nama lengkap</label>
            <input id="nama" required value={name ?? user.name} onChange={(e) => setName(e.target.value)} className={INPUT} />
          </div>
          <dl className="grid sm:grid-cols-3 gap-4 text-sm">
            <div><dt className="text-gray-600">Email</dt><dd className="font-semibold text-gray-900 break-all">{user.email}</dd></div>
            <div><dt className="text-gray-600">Peran</dt><dd className="font-semibold text-gray-900">{getRoleLabel(user.role)}</dd></div>
            <div><dt className="text-gray-600">Wilayah</dt><dd className="font-semibold text-gray-900">{user.rt_rw || '-'}</dd></div>
          </dl>
          <p className="text-sm text-gray-700">Email, peran, dan wilayah hanya bisa diubah admin sistem.</p>
          <button type="submit" disabled={saving} className={TOMBOL}>Simpan nama</button>
        </form>

        <form onSubmit={gantiSandi} className={KARTU}>
          <h2 className="text-xl font-bold text-gray-900">Password</h2>
          <Kabar pesan={hasilSandi} />
          {kolomSandi.map(([id, label, isiOtomatis]) => (
            <div key={id}>
              <label htmlFor={id} className="block text-sm font-semibold text-gray-900 mb-2">{label}</label>
              <input id={id} type="password" autoComplete={isiOtomatis} required minLength={id === 'currentPassword' ? undefined : 8}
                value={sandi[id]} onChange={(e) => setSandi({ ...sandi, [id]: e.target.value })} className={INPUT} />
            </div>
          ))}
          <button type="submit" disabled={saving} className={TOMBOL}>Ganti password</button>
        </form>

        {user.role === 'warga' && <MasukWajah key={versiSandi} />}
      </div>
    </Layout>
  );
}
