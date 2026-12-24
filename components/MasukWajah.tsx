'use client';

import { useEffect, useRef, useState } from 'react';
import { isAxiosError } from 'axios';
import api, { pesanError } from '@/lib/api';
import KameraWajah from '@/components/KameraWajah';
import { INPUT, KARTU, Kabar, TOMBOL, TOMBOL_PUTIH, type Pesan } from '@/components/formulir';

interface Wajah {
  tersedia: boolean;
  aktif: boolean;
  disetujui_pada: string | null;
  sampai: string | null;
  persetujuan: { versi: string; isi: string[] };
}

const KOSONG = { setuju: false, dewasa: false, password: '' };
const TANPA_JAWABAN = 'Tidak ada jawaban dari server. Muat ulang halaman untuk melihat keadaannya.';
const teksGagal = (err: unknown) => pesanError(err, isAxiosError(err) && !err.response ? TANPA_JAWABAN : 'Terjadi kesalahan. Coba lagi nanti.');
const tanggal = (iso: string | null) => iso && new Date(iso).toLocaleDateString('id-ID', { dateStyle: 'long' });

/** Bagian pengaturan untuk menyalakan dan menghapus masuk dengan wajah. Hanya untuk warga. */
export default function MasukWajah() {
  const judul = useRef<HTMLHeadingElement>(null);
  const [wajah, setWajah] = useState<Wajah | null>(null);
  const [pesan, setPesan] = useState<Pesan>(null);
  const [terbuka, setTerbuka] = useState(false);
  const [isi, setIsi] = useState(KOSONG);
  const [tantangan, setTantangan] = useState<{ id: string; langkah: string[] } | null>(null);
  const [sibuk, setSibuk] = useState(false);

  useEffect(() => {
    api.get('/auth/face').then(({ data }) => setWajah(data)).catch((err) => {
      // 403: perannya sudah bukan warga, jadi bagian ini tidak ditampilkan.
      if (!isAxiosError(err) || err.response?.status !== 403) setPesan({ baik: false, teks: teksGagal(err) });
    });
  }, []);

  if (!wajah && !pesan) return null;

  /** Tombol yang baru ditekan hilang, jadi fokus dipindah ke judul supaya pesannya terlihat dan Tab berlanjut dari sini. */
  const jalankan = async (kerja: () => Promise<void>) => {
    setPesan(null);
    setSibuk(true);
    judul.current?.focus();
    try {
      await kerja();
    } catch (err) {
      setPesan({ baik: false, teks: teksGagal(err) });
    } finally {
      setSibuk(false);
    }
  };

  const mulai = (e: React.FormEvent) => {
    e.preventDefault();
    setIsi({ ...isi, password: '' });
    return jalankan(async () => {
      const { data } = await api.post('/auth/face/enroll/start', { ...isi, versi: wajah!.persetujuan.versi });
      setTantangan(data);
    });
  };

  const kirim = (gambar: string[]) => {
    const { id } = tantangan!;
    setTantangan(null);
    return jalankan(async () => {
      const { data } = await api.post('/auth/face/enroll', { id, gambar });
      setWajah({ ...wajah!, ...data });
      tutup();
      setPesan({ baik: true, teks: 'Masuk dengan wajah aktif.' });
    });
  };

  const hapus = () => {
    if (!confirm('Matikan masuk dengan wajah dan hapus data wajah Anda?')) return;
    return jalankan(async () => {
      const { data } = await api.delete('/auth/face');
      setWajah({ ...wajah!, ...data });
      setPesan({ baik: true, teks: 'Masuk dengan wajah mati dan data wajah Anda sudah dihapus.' });
    });
  };

  const tutup = () => {
    setTerbuka(false);
    setIsi(KOSONG);
    setPesan(null);
    judul.current?.focus();
  };

  const batalKamera = () => {
    setTantangan(null);
    judul.current?.focus();
  };

  const tampilan = () => {
    if (!wajah || sibuk) return null;
    if (tantangan) return <KameraWajah langkah={tantangan.langkah} onSelesai={kirim} onBatal={batalKamera} saran="Tekan Kembali untuk mencoba lagi. Password Anda akan diminta lagi." />;
    if (wajah.aktif) {
      return (
        <>
          <dl className="grid sm:grid-cols-3 gap-4 text-sm">
            <div><dt className="text-gray-600">Keadaan</dt><dd className="font-semibold text-gray-900">Aktif</dd></div>
            <div><dt className="text-gray-600">Disetujui pada</dt><dd className="font-semibold text-gray-900">{tanggal(wajah.disetujui_pada)}</dd></div>
            <div><dt className="text-gray-600">Disimpan paling lama sampai</dt><dd className="font-semibold text-gray-900">{tanggal(wajah.sampai)}</dd></div>
          </dl>
          <button type="button" onClick={hapus} className={TOMBOL_PUTIH}>Matikan dan hapus data wajah</button>
        </>
      );
    }
    if (!wajah.tersedia) return <p className="text-gray-700">Masuk dengan wajah sedang tidak tersedia. Gunakan password.</p>;
    return (
      <>
        <p className="text-gray-700">Tidak wajib dan sekarang tidak aktif. Baca ini dulu sebelum mengaktifkannya:</p>
        <ul className="list-disc space-y-2 pl-5 text-gray-700">
          {wajah.persetujuan.isi.map((teks) => {
            const akhir = teks.indexOf(':') + 1;
            return <li key={teks}><strong className="text-gray-900">{teks.slice(0, akhir)}</strong>{teks.slice(akhir)}</li>;
          })}
        </ul>
        {terbuka ? (
          <form onSubmit={mulai} className="space-y-5">
            {([['setuju', 'Saya sudah membaca penjelasan di atas dan setuju data wajah saya disimpan.'], ['dewasa', 'Umur saya 18 tahun atau lebih.']] as const).map(([id, label]) => (
              <label key={id} className="flex min-h-11 items-center gap-3 text-gray-900">
                <input type="checkbox" required checked={isi[id]} onChange={(e) => setIsi({ ...isi, [id]: e.target.checked })} className="h-5 w-5 shrink-0 accent-blue-700" />
                {label}
              </label>
            ))}
            <div>
              <label htmlFor="sandi-wajah" className="block text-sm font-semibold text-gray-900 mb-2">Password Anda</label>
              <input id="sandi-wajah" type="password" autoComplete="current-password" required value={isi.password} onChange={(e) => setIsi({ ...isi, password: e.target.value })} className={INPUT} />
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <button type="submit" className={TOMBOL}>Setuju dan buka kamera</button>
              <button type="button" onClick={tutup} className={TOMBOL_PUTIH}>Tidak sekarang</button>
            </div>
          </form>
        ) : (
          <button type="button" onClick={() => { setPesan(null); setTerbuka(true); judul.current?.focus({ preventScroll: true }); }} className={TOMBOL}>
            Aktifkan masuk dengan wajah
          </button>
        )}
      </>
    );
  };

  const berhasil = pesan?.baik ? pesan.teks : '';

  return (
    <section aria-labelledby="judul-wajah" className={KARTU}>
      <h2 id="judul-wajah" ref={judul} tabIndex={-1} className="text-xl font-bold text-gray-900 focus:outline-none">Masuk dengan wajah</h2>
      {!berhasil && <Kabar pesan={pesan} />}
      {/* Selalu ada: pembaca layar hanya mengumumkan teks yang berubah di dalamnya. */}
      <p role="status" className={sibuk ? 'text-gray-700' : berhasil ? 'px-4 py-3 rounded-lg bg-green-50 text-green-800' : 'sr-only'}>
        {sibuk ? 'Memeriksa...' : berhasil}
      </p>
      {tampilan()}
    </section>
  );
}
