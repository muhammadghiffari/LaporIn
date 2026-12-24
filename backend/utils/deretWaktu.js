/** Minggu ISO memakai tahunnya sendiri: 1 Januari 2027 masih minggu 53 tahun 2026. */
function mingguIso(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const tahun = d.getUTCFullYear();
  return `${Math.ceil(((d - Date.UTC(tahun, 0, 1)) / 86400000 + 1) / 7)}/${tahun}`;
}

/** Baris dengan createdAt -> [{ label, count }] per hari, minggu, atau bulan, dari yang paling lama. */
function deretWaktu(baris, period, bahasa) {
  const jumlah = new Map();
  for (const { createdAt } of [...baris].sort((a, b) => a.createdAt - b.createdAt)) {
    const label = period === 'week' ? mingguIso(createdAt)
      : createdAt.toLocaleDateString(bahasa, { ...(period === 'day' && { day: '2-digit' }), month: 'short', year: 'numeric' });
    jumlah.set(label, (jumlah.get(label) ?? 0) + 1);
  }
  return [...jumlah].map(([label, count]) => ({ label, count }));
}

module.exports = { deretWaktu };
