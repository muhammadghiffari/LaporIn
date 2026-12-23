/** Siapa boleh melihat laporan. Dipakai untuk satu laporan, daftar, peta, feed, dan socket. */
const { canAccessRtRw } = require('../utils/permissions');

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

/** Kirim perubahan hanya ke soket yang pemiliknya boleh melihat laporan itu. */
async function emitReport(io, event, report, payload) {
  if (!io) return;
  for (const socket of await io.fetchSockets()) {
    if (canViewReport(socket.data.viewer, report)) socket.emit(event, payload);
  }
}

module.exports = { ADMIN, PETUGAS, canViewReport, visibleReportsWhere, emitReport };
