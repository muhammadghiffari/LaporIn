const { waitUntil } = require('@vercel/functions');

/** Kerja yang tidak ditunggu jawaban. Di Vercel, fungsi ditahan sampai selesai; di server biasa tidak berpengaruh. */
module.exports = (janji) => {
  waitUntil(janji);
  return janji;
};
