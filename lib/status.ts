const LABEL: Record<string, string> = {
  pending: 'Menunggu',
  in_progress: 'Sedang diproses',
  resolved: 'Selesai',
  rejected: 'Ditolak',
  cancelled: 'Dibatalkan',
};

export const labelStatus = (status: string) => LABEL[status] ?? status;
