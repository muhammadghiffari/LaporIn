/**
 * Warga cukup mengadu dengan bahasa sehari-hari; draf disusun di sini tanpa bergantung pada tebakan model.
 * Permintaan eksplisit ("buatkan laporan ...") tetap lewat alur model di chat.routes.js.
 */
const MASALAH = /\b(tumbang|roboh|runtuh|rusak|berlubang|mati|padam|mampet|tersumbat|bocor|banjir|longsor|kebakaran|menumpuk|putus|pecah|pecahan|beling|serpihan|tawuran)\b|\b(bansos|sembako|bantuan)\b.*\b(belum|tidak|blm)\b|\b(belum|tidak|blm)\b.*\b(bansos|sembako)\b/i;
// Bukan aduan: bertanya, mengecek status, sudah beres, atau menolak.
const BUKAN_ADUAN = /\?|^(apa|apakah|bagaimana|gimana|cara|berapa|kapan|siapa|kenapa|bisakah)\b|\b(status|terima ?kasih|makasih)\b|\b(sudah|udah|telah) (diperbaiki|beres|selesai|diatasi)\b|\b(tidak|gak|ga|nggak|enggak) (jadi|usah|mau|ingin)\b|\b(jangan|batal|batalkan|belum minta)\b/i;
const MINTA_DIBUATKAN = /(buatin|buatkan|bikin|tolong buat|bisa buat|minta buat).*(laporan|report)/i;
const SETUJU = /^(ya+|iya+|boleh|ok(e)?|sip|lanjut|mau)([\s,]+(ya|dong|deh|buat(kan)?( laporan(nya)?)?))*[.!\s]*$/i;
// Kata depan dicoba lebih dulu, supaya "lampu jalan mati di ..." tidak membaca "jalan mati" sebagai nama jalan.
const TEMPAT = [/\b(?:di|dekat|depan|belakang|samping|sekitar)\s+(\S.*)$/i, /\b((?:jl\.?|jalan|gang|gg\.?|blok|rt|rw)\s*(?:\d|[A-Z]\b|[a-z]+\s+(?:no|nomor)\b).*)$/i];

const CARA_LAPOR = 'Cukup ceritakan masalah dan tempatnya, misalnya "lampu jalan mati di depan pos ronda". '
  + 'Saya susunkan drafnya, Anda periksa dan ubah bila perlu, lalu tekan **Kirim laporan**. Foto boleh dilampirkan.';
const TANYA_CARA = /\b(cara|bagaimana|gimana)\b.*\b(lapor|melapor|laporan|mengadu)\b/i;
const MENGAKU_DRAF = /\b(draf|draft)\b[^.!?]{0,80}\b(dibuat|disiapkan|siap|tersedia|buatkan)|\b(ketik|balas|tulis)\b[^.!?]{0,30}\bkirim\b|\bklik tombol\b[^.!?]{0,60}\bkirim|\blaporan (anda )?(sudah|telah) (saya )?(dibuat|disiapkan|dikirim|terkirim|buatkan)/i;

const cariTempat = (teks) => {
  for (const pola of TEMPAT) {
    const cocok = pola.exec(teks);
    if (cocok) return cocok[1].trim().replace(/[.!,;]+$/, '').slice(0, 255);
  }
  return null;
};

const judulDari = (teks) => {
  const inti = teks.replace(/^(?:(?:halo|hai|min|pak|bu|permisi|tolong|ada|ads|ini|mau|saya|lapor(?:kan)?)[\s,:]+)+/i, '')
    .replace(/\s+/g, ' ').replace(/[.!,;]+$/, '').trim();
  const pendek = inti.length > 80 ? `${inti.slice(0, 80).replace(/\s+\S*$/, '')}…` : inti;
  return pendek.charAt(0).toUpperCase() + pendek.slice(1);
};

/**
 * null: bukan aduan. { tanyaTempat: true }: masalah jelas, tempat belum. { judul, deskripsi, lokasi }: siap jadi draf.
 * messages: riwayat chat dengan pesan warga di urutan terakhir.
 */
function bacaKeluhan(messages, lokasiGps) {
  const akhir = messages.at(-1);
  if (akhir?.role !== 'user') return null;
  const teks = String(akhir.content).trim();
  if (BUKAN_ADUAN.test(teks) || MINTA_DIBUATKAN.test(teks)) return null;

  let cerita = MASALAH.test(teks) ? teks : null;
  // Jawaban atas pertanyaan asisten: tempat yang menyusul, atau "ya" atas tawaran membuat laporan.
  const ditanya = /lokasi|di mana|buatkan laporan/i.test(messages.at(-2)?.role === 'assistant' ? String(messages.at(-2).content) : '');
  const sebelumnya = messages.slice(0, -1).findLast((m) => m.role === 'user');
  const aduanLama = sebelumnya && MASALAH.test(sebelumnya.content) && !BUKAN_ADUAN.test(sebelumnya.content) ? String(sebelumnya.content).trim() : null;
  if (!cerita && ditanya && aduanLama) {
    if (SETUJU.test(teks)) cerita = aduanLama;
    else if (cariTempat(teks)) cerita = `${aduanLama} ${teks}`;
  }
  if (!cerita) return null;

  const lokasi = cariTempat(cerita) ?? lokasiGps;
  if (!lokasi) return { tanyaTempat: true };
  return { judul: judulDari(cerita), deskripsi: cerita.slice(0, 5000), lokasi };
}

module.exports = { bacaKeluhan, CARA_LAPOR, TANYA_CARA, MENGAKU_DRAF };
