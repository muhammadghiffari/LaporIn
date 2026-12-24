/**
 * Mengukur jarak wajah dari foto di komputer sendiri: `npm run wajah:ukur -- <folder>`, satu subfolder untuk setiap orang.
 * Hanya foto yang menghadap depan yang dihitung. Tidak ada yang disimpan atau dikirim.
 */
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { bacaWajah, jarak, BATAS_COCOK, tutup } = require('../services/faceEngine');

const REPO = fs.realpathSync.native(path.join(__dirname, '../..'));
const KARANGAN = path.join(REPO, 'backend/tests/fixtures/wajah');
const diDalam = (folder, induk) => {
  const sisa = path.relative(induk, folder);
  return sisa !== '..' && !sisa.startsWith(`..${path.sep}`) && !path.isAbsolute(sisa);
};

function ringkas(nama, angka) {
  if (!angka.length) return `${nama}: 0 pasang`;
  const urut = angka.sort((a, b) => a - b);
  const [kecil, tengah, besar] = [0, Math.floor(urut.length / 2), urut.length - 1].map((i) => urut[i].toFixed(3));
  const lolos = urut.filter((x) => x <= BATAS_COCOK).length;
  return `${nama}: ${urut.length} pasang, terkecil ${kecil}, tengah ${tengah}, terbesar ${besar}, lolos di ${BATAS_COCOK}: ${lolos}`;
}

async function ukur(folder) {
  const asli = fs.realpathSync.native(folder);
  if (diDalam(asli, REPO) && !diDalam(asli, KARANGAN)) throw new Error('Folder ada di dalam repo. Foto orang asli tidak boleh ada di sini.');
  const baris = [];
  const semua = [];
  for (const { name: orang } of fs.readdirSync(asli, { withFileTypes: true }).filter((d) => d.isDirectory())) {
    let terbaca = 0;
    let dilewati = 0;
    for (const nama of fs.readdirSync(path.join(asli, orang))) {
      try {
        const isi = await sharp(path.join(asli, orang, nama)).rotate().resize(640, 640, { fit: 'inside', withoutEnlargement: true }).jpeg().toBuffer();
        const { angka } = await bacaWajah([`data:image/jpeg;base64,${isi.toString('base64')}`], ['depan']);
        semua.push({ orang, angka });
        terbaca += 1;
      } catch (e) {
        if (e.kode === 'SIBUK') throw e;
        dilewati += 1;
      }
    }
    baris.push(`${orang}: ${terbaca} terbaca, ${dilewati} dilewati`);
  }
  const pasangan = semua.flatMap((a, i) => semua.slice(i + 1).map((b) => ({ sama: a.orang === b.orang, x: jarak(a.angka, b.angka) })));
  return [
    ...baris,
    ringkas('Orang yang sama', pasangan.filter((p) => p.sama).map((p) => p.x)),
    ringkas('Orang berbeda', pasangan.filter((p) => !p.sama).map((p) => p.x)),
  ];
}

module.exports = { ukur };

if (require.main === module) {
  const folder = process.argv[2];
  (folder ? ukur(folder) : Promise.reject(new Error('Cara pakai: npm run wajah:ukur -- <folder>')))
    .then((baris) => console.log(baris.join('\n')))
    .catch((e) => { console.error(e.message); process.exitCode = 1; })
    .finally(tutup);
}
