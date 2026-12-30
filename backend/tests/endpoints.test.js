/** Menguji setiap baris tabel di docs/AKSES.md dengan setiap peran. */
const fs = require('fs');
const path = require('path');
const request = require('supertest');
const { app } = require('../server');
const { prisma, buatUser, buatLaporan } = require('./helpers/factory');

const isi = fs.readFileSync(path.join(__dirname, '../../docs/AKSES.md'), 'utf8');
const sel = (baris) => baris.split('|').slice(1, -1).map((s) => s.trim());
const PERAN = sel(isi.split('\n').find((b) => b.startsWith('| Endpoint'))).slice(1, 7);
const TABEL = isi.split('\n').filter((b) => /^\| (GET|POST|PUT|PATCH|DELETE) \//.test(b)).map(sel);
const PUBLIK = ['POST /auth/register', 'POST /auth/login', 'POST /auth/send-verification-code', 'POST /auth/verify-code',
  'POST /auth/face/login/start', 'POST /auth/face/login'];

const FOTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const ISI = {
  'POST /auth/users': () => ({ email: `baru${Date.now()}${Math.random()}@example.com`, password: 'uji-coba-123', name: 'Baru', role: 'warga', rt_rw: 'RT001/RW001' }),
  'PATCH /reports/:id/status': () => ({ status: 'in_progress' }),
  'POST /reports/:id/escalate': () => ({ notes: 'Perlu bantuan RW', revision: 0 }),
  'POST /auth/warga/:userId/verify': () => ({ approved: true }),
};

const pengguna = {};
beforeAll(async () => { for (const role of PERAN) pengguna[role] = await buatUser({ role }); });
afterAll(() => prisma.$disconnect());

async function panggil(endpoint, role, milikSendiri) {
  const [cara, alamat] = endpoint.split(' ');
  let url = alamat;
  let body = ISI[endpoint]?.();
  if (url.includes('/users/:id')) url = url.replace(':id', (await buatUser()).id);
  if (url.includes(':userId')) url = url.replace(':userId', (await buatUser({ isVerified: false })).id);
  if (url.includes(':id')) {
    const data = {};
    // Fixture aksi yang sah per peran untuk alur baru.
    if (endpoint === 'PATCH /reports/:id/status' && role === 'pengurus') data.status = 'in_progress';
    if (endpoint === 'PATCH /reports/:id/status' && role === 'admin_rw') data.escalatedAt = new Date();
    const laporan = await buatLaporan(milikSendiri ? pengguna[role] : await buatUser(), data);
    url = url.replace(':id', laporan.id);
    if (endpoint === 'PATCH /reports/:id/status' && role === 'pengurus') body = { action: 'work_done', photo: FOTO, revision: 0 };
  }
  if (url.endsWith('/by-rt')) url += '?rwFilter=RW001';
  // Keluar mematikan tokennya, jadi dipanggil dengan akun sendiri.
  const { auth } = endpoint === 'POST /auth/logout' ? await buatUser({ role }) : pengguna[role];
  return (await request(app)[cara.toLowerCase()](`/api${url}`).set('Authorization', auth).send(body)).status;
}

test('semua endpoint tertulis di tabel', () => {
  const ada = ['auth', 'auth/face', 'reports', 'chat', 'nlp'].map((n) => [n, require(`../routes/${n.split('/').pop()}.routes`)])
    .flatMap(([n, modul]) => (modul.router ?? modul).stack
      .filter((l) => l.route)
      .flatMap((l) => Object.keys(l.route.methods).map((m) => `${m.toUpperCase()} /${n}${l.route.path === '/' ? '' : l.route.path}`)));
  expect(ada.filter((e) => !PUBLIK.includes(e)).sort()).toEqual(TABEL.map(([e]) => e).sort());
});

test.each(TABEL)('%s', async (endpoint, ...kolom) => {
  const hasil = {};
  for (const [i, role] of PERAN.entries()) {
    const status = await panggil(endpoint, role);
    expect(status).not.toBe(401);
    expect(status).toBeLessThan(500);
    hasil[role] = status !== 403 ? 'ya' : kolom[i] === 'sendiri' && (await panggil(endpoint, role, true)) !== 403 ? 'sendiri' : '-';
  }
  expect(hasil).toEqual(Object.fromEntries(PERAN.map((r, i) => [r, kolom[i]])));
});
