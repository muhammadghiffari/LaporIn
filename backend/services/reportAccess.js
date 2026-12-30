/** Siapa boleh melihat laporan. Dipakai untuk satu laporan, daftar, peta, feed, dan socket. */
const prisma = require('../database/prisma');
const { canAccessRtRw } = require('../utils/permissions');
const { sidikSandi, belumDiverifikasi } = require('../middleware/auth');

const ADMIN = ['admin', 'admin_sistem'];
const PETUGAS = [...ADMIN, 'admin_rw', 'ketua_rt', 'sekretaris_rt', 'sekretaris', 'pengurus'];

/** viewer: { userId, role, rtRw }; report harus memuat user.rtRw */
function canViewReport(viewer, report) {
  if (ADMIN.includes(viewer.role) || report.userId === viewer.userId) return true;
  const rtRwLaporan = report.user?.rtRw;
  if (viewer.role === 'warga') {
    return !report.isSensitive && !!viewer.rtRw && viewer.rtRw.toUpperCase() === rtRwLaporan?.toUpperCase();
  }
  return canAccessRtRw(viewer.role, viewer.rtRw, rtRwLaporan);
}

/** Aturan yang sama sebagai syarat Prisma. */
function visibleReportsWhere(viewer) {
  if (ADMIN.includes(viewer.role)) return {};
  const milikSendiri = { userId: viewer.userId };
  if (!viewer.rtRw) return milikSendiri;
  if (viewer.role === 'admin_rw') {
    return { OR: [milikSendiri, { user: { rtRw: { endsWith: `/${viewer.rtRw.split('/')[1]}`, mode: 'insensitive' } } }] };
  }
  const satuRt = { user: { rtRw: { equals: viewer.rtRw, mode: 'insensitive' } } };
  if (viewer.role === 'warga') return { OR: [milikSendiri, { ...satuRt, isSensitive: false }] };
  return PETUGAS.includes(viewer.role) ? { OR: [milikSendiri, satuRt] } : milikSendiri;
}

/** Syarat Prisma untuk warga di wilayah seorang petugas. Petugas tanpa RT/RW tidak mendapat apa-apa. */
function wilayahWhere({ role, rtRw }, { rtFilter, rwFilter } = {}) {
  const rapi = (nilai, awalan) => nilai && `${awalan}${String(nilai).toUpperCase().replace(awalan, '')}`;
  const persis = (nilai) => ({ rtRw: { equals: nilai, mode: 'insensitive' } });
  const admin = ADMIN.includes(role);
  const rw = admin ? rapi(rwFilter, 'RW') : rtRw?.split('/')[1];
  if (admin && !rw) return {};
  if (!rw) return { id: -1 };
  if (!admin && role !== 'admin_rw') return persis(rtRw);
  return rtFilter ? persis(`${rapi(rtFilter, 'RT')}/${rw}`) : { rtRw: { endsWith: `/${rw}`, mode: 'insensitive' } };
}

/** Kirim perubahan hanya ke soket yang pemiliknya boleh melihat laporan itu. */
async function emitReport(io, event, report, payload) {
  if (!io) return;
  const sockets = await io.fetchSockets();
  // Peran, wilayah, verifikasi, dan password dibaca lagi: bisa sudah berubah sejak soketnya tersambung.
  const users = await prisma.user.findMany({
    where: { id: { in: sockets.map((s) => s.data.viewer.userId) } }, select: { id: true, role: true, rtRw: true, isVerified: true, passwordHash: true, tokenVersion: true },
  });
  const viewers = new Map(users.filter((u) => !belumDiverifikasi(u)).map((u) => [u.id, { userId: u.id, role: u.role, rtRw: u.rtRw, sandi: sidikSandi(u) }]));
  for (const socket of sockets) {
    if (socket.data.viewer.exp * 1000 <= Date.now()) {
      socket.disconnect(true);
      continue;
    }
    const viewer = viewers.get(socket.data.viewer.userId);
    if (viewer?.sandi === socket.data.viewer.sandi && canViewReport(viewer, report)) socket.emit(event, payload);
  }
}

module.exports = { ADMIN, PETUGAS, canViewReport, visibleReportsWhere, wilayahWhere, emitReport };
