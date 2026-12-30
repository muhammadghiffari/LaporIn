'use client';

import { useId } from 'react';

/** RT/RW dipilih, bukan diketik. Nilainya "RT001/RW005"; separuh terisi ("RT001/") berarti belum lengkap. */
const BANYAK = 50;
const PILIH = 'w-full h-[50px] rounded-xl border border-gray-300 bg-white px-3 text-base text-gray-900 shadow-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-500 focus:outline-none disabled:bg-gray-100 disabled:text-gray-600';

export const rtRwBelumLengkap = (nilai: string) => nilai !== '' && !/^RT\d{3}\/RW\d{3}$/.test(nilai);

function daftar(awalan: 'RT' | 'RW', terpilih: string) {
  const pilihan = Array.from({ length: BANYAK }, (_, i) => `${awalan}${String(i + 1).padStart(3, '0')}`);
  return terpilih && !pilihan.includes(terpilih) ? [terpilih, ...pilihan] : pilihan; // data lama di luar daftar tetap tampil
}

type Props = {
  nilai: string;
  onUbah: (nilai: string) => void;
  wajib?: boolean;
  kunciRt?: boolean;
  kunciRw?: boolean;
  /** Admin RW memimpin seluruh RW, jadi tidak perlu memilih RT. */
  hanyaRw?: boolean;
  keterangan?: string;
};

export default function PilihRtRw({ nilai, onUbah, wajib, kunciRt, kunciRw, hanyaRw, keterangan }: Props) {
  const id = useId();
  const [rt = '', rw = ''] = nilai.split('/');
  const susun = (rtBaru: string, rwBaru: string) => onUbah(rtBaru || rwBaru ? `${rtBaru}/${rwBaru}` : '');

  const kolom = (awalan: 'RT' | 'RW', terpilih: string, kunci: boolean | undefined, ganti: (v: string) => void) => (
    <div>
      <label htmlFor={id + awalan} className="block text-sm font-semibold text-gray-900">{awalan}</label>
      <select id={id + awalan} className={`mt-2 ${PILIH}`} value={terpilih} required={wajib} disabled={kunci} onChange={(e) => ganti(e.target.value)}>
        <option value="">Pilih {awalan}</option>
        {daftar(awalan, terpilih).map((v) => <option key={v} value={v}>{awalan} {v.slice(2)}</option>)}
      </select>
    </div>
  );

  return (
    <div>
      <div className={hanyaRw ? '' : 'grid grid-cols-2 gap-3'}>
        {!hanyaRw && kolom('RT', rt, kunciRt, (v) => susun(v, rw))}
        {kolom('RW', rw, kunciRw, (v) => susun(hanyaRw ? (v ? rt || 'RT000' : '') : rt, v))}
      </div>
      {keterangan && <p className="mt-1 text-xs text-gray-600">{keterangan}</p>}
    </div>
  );
}
