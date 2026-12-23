'use client';

import { useCallback, useEffect, useState } from 'react';
import { ShieldCheck, ShieldAlert } from 'lucide-react';
import api, { pesanError } from '@/lib/api';
import { labelStatus } from '@/lib/status';

interface Hasil {
  valid: boolean;
  reason: string | null;
  entries: Array<{ status: string; hash: string; created_at: string }>;
}

/** Membandingkan laporan dengan catatan anti-ubah di server. `versi` berubah = periksa ulang. */
export default function RecordCheck({ reportId, versi }: { reportId: number; versi: string }) {
  const [hasil, setHasil] = useState<Hasil | null>(null);
  const [error, setError] = useState('');

  const periksa = useCallback(async () => {
    try {
      const { data } = await api.get<Hasil>(`/reports/${reportId}/verify`);
      setHasil(data);
      setError('');
    } catch (err) {
      setError(pesanError(err, 'Catatan belum bisa diperiksa.'));
    }
  }, [reportId]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- hasilnya datang dari server
  useEffect(() => { periksa(); }, [periksa, versi]);

  if (error) return <p role="alert" className="text-sm text-red-800 bg-red-50 rounded-xl p-4">{error}</p>;
  if (!hasil) return <p className="text-sm text-gray-700">Memeriksa catatan...</p>;

  const Ikon = hasil.valid ? ShieldCheck : ShieldAlert;
  return (
    <section aria-label="Catatan anti-ubah" className={`rounded-xl p-4 border-2 ${hasil.valid ? 'bg-green-50 border-green-300 text-green-900' : 'bg-amber-50 border-amber-400 text-amber-900'}`}>
      <h2 className="font-bold flex items-center gap-2">
        <Ikon className="h-5 w-5" aria-hidden />
        {hasil.valid ? 'Cocok dengan catatan' : 'Tidak cocok dengan catatan'}
      </h2>
      <p className="text-sm mt-1">
        {hasil.valid
          ? `Isi dan status laporan sama dengan ${hasil.entries.length} catatan anti-ubah di server ini.`
          : `${hasil.reason}.`}
      </p>
      {hasil.entries.length > 0 && (
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer font-semibold">Lihat catatan</summary>
          <ol className="mt-2 space-y-1">
            {hasil.entries.map((e) => (
              <li key={e.hash}>
                {labelStatus(e.status)}, {new Date(e.created_at).toLocaleString('id-ID')}: <code className="break-all">{e.hash.slice(0, 16)}...</code>
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}
