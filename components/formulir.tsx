export const INPUT = 'w-full px-4 py-3 border border-gray-300 rounded-xl shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-gray-900';
const TOMBOL_DASAR = 'w-full sm:w-auto py-3 px-6 rounded-xl disabled:opacity-60 font-semibold focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500';
export const TOMBOL = `${TOMBOL_DASAR} bg-blue-700 text-white hover:bg-blue-800`;
export const TOMBOL_PUTIH = `${TOMBOL_DASAR} bg-white border border-gray-400 text-gray-900 hover:bg-gray-100`;
export const KARTU = 'bg-white rounded-2xl shadow-sm border border-gray-200 p-6 space-y-5';

export type Pesan = { baik: boolean; teks: string } | null;

export function Kabar({ pesan }: { pesan: Pesan }) {
  if (!pesan) return null;
  return (
    <p role={pesan.baik ? 'status' : 'alert'} className={`px-4 py-3 rounded-lg ${pesan.baik ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-800'}`}>
      {pesan.teks}
    </p>
  );
}
