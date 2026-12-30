/** Menyamarkan email, telepon, dan alamat bernomor sebelum teks keluar ke model atau masuk log. */
// Setiap pengulangan dibatasi: tanpa batas, satu pesan bisa membuat regex berjalan belasan detik.
function redactPII(text = '') {
  return text
    .replace(/\b[\w.+%-]{1,64}@[\w.-]{1,253}\.\w{1,63}\b/g, '[email]')
    .replace(/(?<![\d.])\(?(?:\+?62|0)(?!\.)[\s.\-()]{0,3}(?:\d[\s.\-()]{0,2}){7,12}\d(?!\d)/g, '[telp]')
    // Hanya alamat dengan nomor rumah; 'jalan rusak di depan balai' harus tetap terbaca oleh asisten.
    .replace(/\b(Jl\.?|Jalan)\s{1,10}[A-Za-z .,\/-]{1,80}?(?:,\s{0,10}(?:No|Nomor)\.?)?\s{0,10}\d{1,5}[A-Za-z]?(?:\/\d{1,4})?\b/gi, '[alamat]');
}

module.exports = { redactPII };
