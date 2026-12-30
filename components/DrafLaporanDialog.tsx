'use client';

import { useEffect, useRef } from 'react';

export type Draf = {
  title?: string; description?: string; location?: string; category?: string; urgency?: string;
  imageUrl?: string | null; isSensitive?: boolean;
};

const ISIAN = 'mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-base text-gray-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-500 focus:outline-none sm:text-sm';
const LABEL = 'block text-sm font-medium text-gray-700';

/** Draf dari chat: warga memeriksa, mengubah bila perlu, lalu mengirim dari sini. */
export default function DrafLaporanDialog({ draf, terbuka, mengirim, galat, onUbah, onKirim, onTutup, onBuang }: {
  draf: Draf | null; terbuka: boolean; mengirim: boolean; galat: string;
  onUbah: (draf: Draf) => void; onKirim: () => void; onTutup: () => void; onBuang: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const tampil = terbuka && Boolean(draf);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (tampil && !dialog.open) dialog.showModal();
    if (!tampil && dialog.open) dialog.close();
  }, [tampil]);

  const ubah = (kunci: keyof Draf) => (e: { target: { value: string } }) => onUbah({ ...draf, [kunci]: e.target.value });

  return (
    <dialog
      ref={ref}
      aria-labelledby="judul-draf"
      onClose={onTutup}
      onCancel={(e) => { if (mengirim) e.preventDefault(); }}
      className="m-auto max-h-[90dvh] w-[min(32rem,calc(100vw-2rem))] scale-95 overflow-y-auto overscroll-contain rounded-2xl bg-white p-0 opacity-0 shadow-2xl transition-[opacity,transform] duration-200 ease-out backdrop:overflow-hidden backdrop:overscroll-contain backdrop:bg-black/50 open:scale-100 open:opacity-100 motion-reduce:transition-none starting:open:scale-95 starting:open:opacity-0"
    >
      {draf && (
        <form className="space-y-4 p-5" onSubmit={(e) => { e.preventDefault(); onKirim(); }}>
          <div>
            <h2 id="judul-draf" className="text-lg font-bold text-gray-900">Periksa laporan Anda</h2>
            <p className="mt-1 text-sm text-gray-600">Ubah bila perlu, lalu tekan Kirim laporan. Belum ada yang terkirim.</p>
          </div>
          <label className={LABEL}>Judul
            <input className={ISIAN} required maxLength={255} value={draf.title ?? ''} onChange={ubah('title')} />
          </label>
          <label className={LABEL}>Deskripsi
            <textarea className={`${ISIAN} min-h-28 resize-y`} required maxLength={5000} value={draf.description ?? ''} onChange={ubah('description')} />
          </label>
          <label className={LABEL}>Lokasi
            <input className={ISIAN} required maxLength={255} value={draf.location ?? ''} onChange={ubah('location')} />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className={LABEL}>Kategori
              <select className={ISIAN} value={draf.category ?? 'infrastruktur'} onChange={ubah('category')}>
                <option value="infrastruktur">Infrastruktur</option>
                <option value="sosial">Sosial</option>
                <option value="administrasi">Administrasi</option>
                <option value="bantuan">Bantuan</option>
              </select>
            </label>
            <label className={LABEL}>Urgensi
              <select className={ISIAN} value={draf.urgency ?? 'medium'} onChange={ubah('urgency')}>
                <option value="low">Rendah</option>
                <option value="medium">Sedang</option>
                <option value="high">Tinggi</option>
              </select>
            </label>
          </div>
          {draf.imageUrl && <img src={draf.imageUrl} alt="Foto yang dilampirkan" className="max-h-48 w-full rounded-lg object-cover" />}
          {galat && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{galat}</p>}
          <button type="submit" title="Kirim laporan" disabled={mengirim}
            className="min-h-11 w-full rounded-xl bg-green-600 px-4 py-2 font-semibold text-white transition-transform duration-150 ease-out hover:bg-green-700 active:scale-[0.98] disabled:opacity-60">
            {mengirim ? 'Mengirim...' : 'Kirim laporan'}
          </button>
          <div className="flex justify-between gap-3">
            <button type="button" disabled={mengirim} onClick={onTutup} aria-label="Tutup draf"
              className="min-h-11 rounded-lg px-3 text-sm font-medium text-gray-700 hover:bg-gray-100 disabled:opacity-60">Tutup draf</button>
            <button type="button" disabled={mengirim} onClick={onBuang}
              className="min-h-11 rounded-lg px-3 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-60">Buang draf</button>
          </div>
        </form>
      )}
    </dialog>
  );
}
