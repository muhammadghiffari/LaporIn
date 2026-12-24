'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Kabar, TOMBOL, TOMBOL_PUTIH } from '@/components/formulir';

const PETUNJUK: Record<string, string> = {
  depan: 'Lihat lurus ke kamera',
  kiri: 'Putar kepala ke kiri Anda',
  kanan: 'Putar kepala ke kanan Anda',
};
const GAGAL: Record<string, string> = {
  NotAllowedError: 'Kamera tidak diizinkan. Izinkan kamera untuk situs ini di browser, lalu coba lagi.',
  NotFoundError: 'Kamera tidak ditemukan di perangkat ini.',
  NotReadableError: 'Kamera sedang dipakai aplikasi lain. Tutup aplikasi itu, lalu coba lagi.',
};
const SISI_MAKS = 640;

interface Props {
  langkah: string[];
  onSelesai: (gambar: string[]) => void;
  onBatal: () => void;
}

/** Membuka kamera begitu tampil dan mematikannya begitu hilang dari layar. */
export default function KameraWajah({ langkah, onSelesai, onBatal }: Props) {
  const kotak = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [gambar, setGambar] = useState<string[]>([]);
  const [siap, setSiap] = useState(false);
  const [gagal, setGagal] = useState('');

  useEffect(() => {
    let ditutup = false;
    let aliran: MediaStream | undefined;
    const matikan = () => aliran?.getTracks().forEach((jalur) => jalur.stop());
    kotak.current?.focus();
    (async () => {
      try {
        aliran = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
        if (ditutup) return matikan(); // izin baru diberikan setelah dibatalkan
        aliran.getVideoTracks()[0].onended = () => setGagal('Kamera berhenti.');
        video.current!.srcObject = aliran;
      } catch (err) {
        if (!ditutup) setGagal(GAGAL[(err as Error).name] ?? 'Kamera tidak bisa dibuka di browser ini.');
      }
    })();
    return () => { ditutup = true; matikan(); };
  }, []);

  const ambil = (e: React.MouseEvent) => {
    if (e.detail > 1) return; // klik ganda akan memakai arah kepala yang sama untuk langkah berikutnya
    const v = video.current!;
    const sisi = Math.min(v.videoWidth, v.videoHeight);
    const kanvas = document.createElement('canvas');
    kanvas.width = kanvas.height = Math.min(sisi, SISI_MAKS);
    // Bagian tengah yang sama dengan yang terlihat di layar.
    kanvas.getContext('2d')!.drawImage(v, (v.videoWidth - sisi) / 2, (v.videoHeight - sisi) / 2, sisi, sisi, 0, 0, kanvas.width, kanvas.height);
    const semua = [...gambar, kanvas.toDataURL('image/jpeg', 0.85)];
    if (semua.length === langkah.length) onSelesai(semua);
    else setGambar(semua);
  };

  const arah = langkah[gambar.length];
  const Panah = { kiri: ArrowLeft, kanan: ArrowRight }[arah];

  return (
    <div ref={kotak} tabIndex={-1} role="group" aria-labelledby="petunjuk-wajah" data-langkah={arah} className="space-y-4 focus:outline-none">
      {gagal ? (
        <div id="petunjuk-wajah"><Kabar pesan={{ baik: false, teks: `${gagal} Password tetap bisa dipakai.` }} /></div>
      ) : (
        <>
          <div id="petunjuk-wajah" aria-live="polite" aria-atomic="true" className="text-center">
            <p className="text-sm text-gray-700">Langkah {gambar.length + 1} dari {langkah.length}</p>
            <p className="text-lg font-bold text-gray-900">{PETUNJUK[arah]}</p>
          </div>
          <div className="relative mx-auto aspect-square w-full max-w-sm overflow-hidden rounded-2xl bg-gray-900">
            <video ref={video} autoPlay playsInline muted onLoadedData={() => setSiap(true)} className="h-full w-full -scale-x-100 object-cover" />
            <div className="absolute inset-y-[8%] left-1/2 aspect-[3/4] -translate-x-1/2 rounded-[50%] border-4 border-white/80" />
            {Panah && (
              <Panah className={`absolute top-1/2 h-12 w-12 -translate-y-1/2 rounded-full bg-blue-700 p-2 text-white ${arah === 'kiri' ? 'left-3' : 'right-3'}`} />
            )}
          </div>
        </>
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
        {!gagal && <button type="button" onClick={ambil} disabled={!siap} className={TOMBOL}>{siap ? 'Ambil gambar' : 'Membuka kamera...'}</button>}
        <button type="button" onClick={onBatal} className={TOMBOL_PUTIH}>{gagal ? 'Kembali' : 'Batal'}</button>
      </div>
    </div>
  );
}
