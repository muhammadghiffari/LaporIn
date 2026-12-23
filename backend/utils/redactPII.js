/** Menyamarkan email, telepon, dan alamat bernomor sebelum teks keluar ke model atau masuk log. */
function redactPII(text = '') {
  return text
    .replace(/\b[\w.-]+@[\w.-]+\.\w+\b/g, '[email]')
    .replace(/(?<![\d.])(\+?62|0)[\s-]?(\d[\s-]?){7,12}\d(?!\d)/g, '[telp]')
    // Hanya alamat dengan nomor rumah; 'jalan rusak di depan balai' harus tetap terbaca oleh asisten.
    .replace(/\b(Jl\.?|Jalan)\s+[A-Za-z .-]+?\s*\d+[A-Za-z]?\b/gi, '[alamat]');
}

module.exports = { redactPII };
