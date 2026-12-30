const crypto = require('crypto');
const request = require('supertest');
const sharp = require('sharp');
const { prisma, buatUser } = require('./helpers/factory');
const { app } = require('../server');
const { createReport } = require('../services/reportService');
const { jalankanAksi, batalkanLaporan } = require('../services/reportWorkflow');

jest.mock('../services/photoService', () => {
  const asli = jest.requireActual('../services/photoService');
  return { ...asli, cleanPhoto: jest.fn(asli.cleanPhoto) };
});
const { cleanPhoto } = require('../services/photoService');

afterAll(() => prisma.$disconnect());

const ISI = { title: 'Lampu mati', description: 'Lampu gang mati', location: 'Gang 3', category: 'infrastruktur', urgency: 'medium' };
const RT1 = 'RT001/RW001';
const RT2 = 'RT002/RW001';
let FOTO;
beforeAll(async () => {
  FOTO = `data:image/png;base64,${(await sharp({ create: { width: 8, height: 8, channels: 3, background: '#aa0000' } }).png().toBuffer()).toString('base64')}`;
});

const api = (user) => ({
  get: (url) => request(app).get(`/api${url}`).set('Authorization', user.auth),
  post: (url, b = {}) => request(app).post(`/api${url}`).set('Authorization', user.auth).send(b),
  patch: (url, b = {}) => request(app).patch(`/api${url}`).set('Authorization', user.auth).send(b),
});
const revisi = async (reportId) => (await prisma.reportStatusHistory.findFirst({
  where: { reportId }, orderBy: { id: 'desc' }, select: { id: true },
}))?.id ?? 0;
const lapor = (warga, data = {}) => createReport({ userId: warga.id, data: { ...ISI, ...data } });
const aksi = async (user, reportId, action, lain = {}) => jalankanAksi({
  actorId: user.id, reportId, action, revision: lain.revision ?? await revisi(reportId), ...lain,
});
const siap = async (status, escalated = true) => {
  const warga = await buatUser({ rtRw: RT1 });
  const laporan = await lapor(warga);
  await prisma.report.update({ where: { id: laporan.id }, data: { status, ...(escalated ? { escalatedAt: new Date() } : {}) } });
  return { warga, laporan };
};

const PERAN = ['warga', 'pengurus', 'sekretaris_rt', 'sekretaris', 'ketua_rt', 'admin_rw', 'admin', 'admin_sistem'];
const BOLEH = {
  accept: ['ketua_rt', 'sekretaris_rt', 'sekretaris', 'admin_rw', 'admin', 'admin_sistem'],
  reject: ['ketua_rt', 'sekretaris_rt', 'sekretaris', 'admin_rw', 'admin', 'admin_sistem'],
  escalate: ['ketua_rt', 'sekretaris_rt', 'sekretaris', 'admin', 'admin_sistem'],
  work_done: ['pengurus', 'admin', 'admin_sistem'],
  verify_done: ['ketua_rt', 'sekretaris_rt', 'sekretaris', 'admin_rw', 'admin', 'admin_sistem'],
  verify_not_done: ['ketua_rt', 'sekretaris_rt', 'sekretaris', 'admin_rw', 'admin', 'admin_sistem'],
};
const SUMBER = {
  accept: 'pending', reject: 'pending', escalate: 'pending',
  work_done: 'in_progress', verify_done: 'awaiting_verification', verify_not_done: 'awaiting_verification',
};

describe('tabel aksi x peran', () => {
  test.each(Object.keys(BOLEH).flatMap((action) => PERAN.map((role) => [action, role])))(
    '%s oleh %s', async (action, role) => {
      const { laporan } = await siap(SUMBER[action], action !== 'escalate');
      const aktor = await buatUser({ role, rtRw: RT1 });
      const janji = aksi(aktor, laporan.id, action, {
        notes: 'Catatan uji', ...(action === 'work_done' ? { photo: FOTO } : {}),
      });
      if (BOLEH[action].includes(role)) {
        await expect(janji).resolves.toBeTruthy();
      } else {
        await expect(janji).rejects.toMatchObject({ status: 403 });
      }
    },
  );
});

describe('wilayah dan hak bertindak', () => {
  test('petugas wilayah lain ditolak', async () => {
    const warga = await buatUser({ rtRw: RT1 });
    const laporan = await lapor(warga);
    const lain = await buatUser({ role: 'ketua_rt', rtRw: RT2 });
    await expect(aksi(lain, laporan.id, 'accept')).rejects.toMatchObject({ status: 403 });
    const rwLain = await buatUser({ role: 'admin_rw', rtRw: 'RT000/RW002' });
    await prisma.report.update({ where: { id: laporan.id }, data: { escalatedAt: new Date() } });
    await expect(aksi(rwLain, laporan.id, 'accept')).rejects.toMatchObject({ status: 403 });
  });

  test.each([['ketua_rt', 'accept'], ['pengurus', 'work_done'], ['admin_rw', 'accept']])(
    '%s tanpa RT/RW ditolak (%s)', async (role, action) => {
      const { laporan } = await siap(SUMBER[action], true);
      const aktor = await buatUser({ role, rtRw: null });
      await expect(aksi(aktor, laporan.id, action, {
        notes: 'Catatan', ...(action === 'work_done' ? { photo: FOTO } : {}),
      })).rejects.toMatchObject({ status: 403 });
    },
  );

  test('pemilik tidak mendapat jalan pintas; kini admin_rw belum eskalasi tetap ditolak', async () => {
    const pemilik = await buatUser({ rtRw: RT1 });
    const laporan = await lapor(pemilik);
    await prisma.user.update({ where: { id: pemilik.id }, data: { role: 'admin_rw', rtRw: 'RT000/RW001' } });
    const lihat = await api(pemilik).get(`/reports/${laporan.id}`);
    expect(lihat.status).toBe(200);
    expect(lihat.body.allowed_actions).toEqual([]);
    await expect(aksi({ ...pemilik, role: 'admin_rw', rtRw: 'RT000/RW001' }, laporan.id, 'accept'))
      .rejects.toMatchObject({ status: 403 });

    const pemilikTanpaRt = await buatUser({ rtRw: RT1 });
    const laporan2 = await lapor(pemilikTanpaRt);
    await prisma.user.update({ where: { id: pemilikTanpaRt.id }, data: { role: 'pengurus', rtRw: null } });
    await expect(aksi({ id: pemilikTanpaRt.id, role: 'pengurus', rtRw: null }, laporan2.id, 'work_done', { photo: FOTO }))
      .rejects.toMatchObject({ status: 403 });
  });

  test('admin RW baru boleh bertindak sesudah laporan diteruskan ke RW', async () => {
    const warga = await buatUser({ rtRw: RT1 });
    const ketua = await buatUser({ role: 'ketua_rt', rtRw: RT1 });
    const adminRw = await buatUser({ role: 'admin_rw', rtRw: 'RT000/RW001' });
    const laporan = await lapor(warga);

    const awal = await api(adminRw).get(`/reports/${laporan.id}`);
    expect(awal.status).toBe(200);
    expect(awal.body.allowed_actions).toEqual([]);
    await expect(aksi(adminRw, laporan.id, 'accept')).rejects.toMatchObject({ status: 403 });

    const teruskan = await api(ketua).post(`/reports/${laporan.id}/escalate`, {
      notes: 'Perlu bantuan RW', revision: awal.body.revision,
    });
    expect(teruskan.status).toBe(200);
    expect(teruskan.body).toMatchObject({ status: 'pending', escalated: true });
    expect(teruskan.body.escalated_at).toBeTruthy();

    const detail = await api(adminRw).get(`/reports/${laporan.id}`);
    expect(detail.body.allowed_actions).toEqual(['accept', 'reject']);
    const terima = await api(adminRw).patch(`/reports/${laporan.id}/status`, {
      action: 'accept', revision: detail.body.revision,
    });
    expect(terima.status).toBe(200);
    expect(terima.body.status).toBe('in_progress');
  });

  test('eskalasi ganda ditolak 409', async () => {
    const warga = await buatUser({ rtRw: RT1 });
    const ketua = await buatUser({ role: 'ketua_rt', rtRw: RT1 });
    const laporan = await lapor(warga);
    const pertama = await aksi(ketua, laporan.id, 'escalate', { notes: 'Pertama' });
    expect(pertama.laporan.status).toBe('pending');
    await expect(aksi(ketua, laporan.id, 'escalate', { notes: 'Kedua' }))
      .rejects.toMatchObject({ status: 409, message: expect.stringMatching(/sudah pernah diteruskan/) });
    expect(await prisma.reportStatusHistory.count({ where: { reportId: laporan.id, action: 'escalate' } })).toBe(1);
  });
});

describe('revisi dan balapan', () => {
  test('revisi kedaluwarsa ditolak 409 dengan pesan muat ulang', async () => {
    const warga = await buatUser({ rtRw: RT1 });
    const ketua = await buatUser({ role: 'ketua_rt', rtRw: RT1 });
    const pengurus = await buatUser({ role: 'pengurus', rtRw: RT1 });
    const laporan = await lapor(warga);
    const detailAwal = await api(ketua).get(`/reports/${laporan.id}`);
    const terima = await api(ketua).patch(`/reports/${laporan.id}/status`, {
      action: 'accept', revision: detailAwal.body.revision,
    });
    expect(terima.status).toBe(200);
    expect(terima.body.revision).not.toBe(detailAwal.body.revision);
    const basi = await api(pengurus).patch(`/reports/${laporan.id}/status`, {
      action: 'work_done', photo: FOTO, revision: detailAwal.body.revision,
    });
    expect(basi.status).toBe(409);
    expect(basi.body.error).toMatch(/Laporan sudah berubah, muat ulang/);
    expect(await prisma.report.findUnique({ where: { id: laporan.id } })).toMatchObject({ status: 'in_progress' });
  });

  test('detail memakai id riwayat tertinggi walaupun waktunya lebih lama', async () => {
    const warga = await buatUser({ rtRw: RT1 });
    const ketua = await buatUser({ role: 'ketua_rt', rtRw: RT1 });
    const laporan = await lapor(warga);
    const terima = await aksi(ketua, laporan.id, 'accept');
    await prisma.reportStatusHistory.update({
      where: { id: terima.revision }, data: { createdAt: new Date(0) },
    });

    const detail = await api(ketua).get(`/reports/${laporan.id}`);
    expect(detail.status).toBe(200);
    expect(detail.body.history[0].id).toBe(terima.revision);
    expect(detail.body.revision).toBe(terima.revision);
  });

  test.each(['', '/completion-photo'])('GET /reports/:id%s memeriksa wilayah dalam snapshot', async (akhiran) => {
    const { warga, laporan } = await siap('awaiting_verification');
    const tetangga = await buatUser({ rtRw: RT1 });
    await prisma.report.update({ where: { id: laporan.id }, data: { completionPhoto: FOTO } });
    const transaksi = prisma.$transaction.bind(prisma);
    const spy = jest.spyOn(prisma, '$transaction').mockImplementationOnce(async (baca, opsi) => {
      await prisma.user.update({ where: { id: warga.id }, data: { rtRw: RT2 } });
      return transaksi(baca, opsi);
    });
    try {
      const hasil = await api(tetangga).get(`/reports/${laporan.id}${akhiran}`);
      expect(hasil.status).toBe(403);
      expect(spy).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: 'RepeatableRead' });
    } finally {
      spy.mockRestore();
    }
  });

  test.each([
    ['aksi setelah peran aktor berubah', 'ketua_rt', 'aktor', { role: 'pengurus' }],
    ['pembatalan setelah wilayah pelapor berubah', 'pengurus', 'pelapor', { rtRw: RT2 }],
  ])('%s ditolak', async (_judul, role, yangDiubah, data) => {
    const warga = await buatUser({ rtRw: RT1 });
    const aktor = await buatUser({ role, rtRw: RT1 });
    const laporan = await lapor(warga);
    const id = yangDiubah === 'aktor' ? aktor.id : warga.id;
    const transaksi = prisma.$transaction.bind(prisma);
    let sudahDiubah = false;
    const ubahAkun = async () => {
      if (sudahDiubah) return;
      await prisma.user.update({ where: { id }, data });
      sudahDiubah = true;
    };
    const spy = jest.spyOn(prisma, '$transaction').mockImplementationOnce((kerja, opsi) => transaksi(async (tx) => {
      // Commit perubahan tepat sebelum kunci akun. Pada penulis lama, sisipkan sebelum report.update.
      const selang = new Proxy(tx, {
        get(target, nama) {
          if (nama === '$queryRaw') return async (sql, ...nilai) => {
            if (sql.join('').includes('FOR SHARE')) await ubahAkun();
            return target.$queryRaw(sql, ...nilai);
          };
          if (nama === 'report') return {
            findUnique: (args) => target.report.findUnique(args),
            update: async (args) => {
              await ubahAkun();
              return target.report.update(args);
            },
          };
          return Reflect.get(target, nama);
        },
      });
      return kerja(selang);
    }, opsi));
    try {
      const mutasi = role === 'ketua_rt'
        ? aksi(aktor, laporan.id, 'accept')
        : batalkanLaporan({ actorId: aktor.id, reportId: laporan.id });
      await expect(mutasi).rejects.toMatchObject({ status: 403 });
      expect(sudahDiubah).toBe(true);
      expect(await prisma.report.findUnique({ where: { id: laporan.id } })).toMatchObject({ status: 'pending' });
    } finally {
      spy.mockRestore();
    }
  });

  test('dua verifikasi bersamaan: tepat satu berhasil', async () => {
    const warga = await buatUser({ rtRw: RT1 });
    const ketua = await buatUser({ role: 'ketua_rt', rtRw: RT1 });
    const pengurus = await buatUser({ role: 'pengurus', rtRw: RT1 });
    const adminRw = await buatUser({ role: 'admin_rw', rtRw: 'RT000/RW001' });
    const laporan = await lapor(warga);
    await aksi(ketua, laporan.id, 'escalate', { notes: 'Ke RW' });
    await aksi(ketua, laporan.id, 'accept');
    await aksi(pengurus, laporan.id, 'work_done', { photo: FOTO });
    const rev = await revisi(laporan.id);
    const kirim = (aktor) => api(aktor).patch(`/reports/${laporan.id}/status`, { action: 'verify_done', revision: rev });
    const hasil = await Promise.all([kirim(ketua), kirim(adminRw)]);
    expect(hasil.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await prisma.report.findUnique({ where: { id: laporan.id } })).toMatchObject({ status: 'resolved' });
    expect(await prisma.reportStatusHistory.count({ where: { reportId: laporan.id, action: 'verify_done' } })).toBe(1);
    const { body } = await api(warga).get(`/reports/${laporan.id}/verify`);
    expect(body.valid).toBe(true);
  });
});

describe('status akhir dan klien lama', () => {
  test('layanan laporan tidak mengekspor penulis status lama', () => {
    expect(require('../services/reportService')).not.toHaveProperty('changeStatus');
  });

  test('laporan selesai atau dibatalkan tidak bisa diubah lagi', async () => {
    const warga = await buatUser({ rtRw: RT1 });
    const ketua = await buatUser({ role: 'ketua_rt', rtRw: RT1 });
    const pengurus = await buatUser({ role: 'pengurus', rtRw: RT1 });
    const selesai = await lapor(warga);
    await aksi(ketua, selesai.id, 'accept');
    await aksi(pengurus, selesai.id, 'work_done', { photo: FOTO });
    await aksi(ketua, selesai.id, 'verify_done');
    await expect(aksi(ketua, selesai.id, 'accept')).rejects.toMatchObject({ status: 400 });
    await expect(aksi(pengurus, selesai.id, 'work_done', { photo: FOTO })).rejects.toMatchObject({ status: 400 });

    const batalReport = await lapor(warga);
    const batal = await api(warga).post(`/reports/${batalReport.id}/cancel`, { reason: 'Sudah beres' });
    expect(batal.status).toBe(200);
    await expect(aksi(ketua, batalReport.id, 'accept')).rejects.toMatchObject({ status: 400 });
  });

  test.each([
    { action: '', status: 'in_progress' },
    { action: null, status: 'in_progress' },
    { action: 'accept', status: 'in_progress', pakaiRevisi: true },
    { status: 'in_progress', pakaiRevisi: true },
  ])('menolak bentuk status ambigu: %j', async ({ pakaiRevisi, ...body }) => {
    const warga = await buatUser({ rtRw: RT1 });
    const ketua = await buatUser({ role: 'ketua_rt', rtRw: RT1 });
    const laporan = await lapor(warga);
    if (pakaiRevisi) body.revision = await revisi(laporan.id);
    const hasil = await api(ketua).patch(`/reports/${laporan.id}/status`, body);
    expect(hasil.status).toBe(400);
    expect(await prisma.report.findUnique({ where: { id: laporan.id } })).toMatchObject({ status: 'pending' });
  });

  test('bentuk lama {status} hanya menerima in_progress dan rejected lewat aturan yang sama', async () => {
    const warga = await buatUser({ rtRw: RT1 });
    const ketua = await buatUser({ role: 'ketua_rt', rtRw: RT1 });
    const terima = await lapor(warga);
    const r1 = await api(ketua).patch(`/reports/${terima.id}/status`, { status: 'in_progress', notes: 'Diterima' });
    expect(r1.status).toBe(200);
    expect(r1.body.status).toBe('in_progress');
    const detail1 = await api(warga).get(`/reports/${terima.id}`);
    expect(detail1.body.history.at(-1)).toMatchObject({ action: 'accept', status: 'in_progress' });

    const tolak = await lapor(warga);
    const r2 = await api(ketua).patch(`/reports/${tolak.id}/status`, { status: 'rejected', notes: 'Tidak sesuai' });
    expect(r2.status).toBe(200);
    expect(r2.body.status).toBe('rejected');
    const detail2 = await api(warga).get(`/reports/${tolak.id}`);
    expect(detail2.body.history.at(-1)).toMatchObject({ action: 'reject', status: 'rejected' });

    for (const status of ['resolved', 'awaiting_verification', 'apa-saja']) {
      const laporan = await lapor(warga);
      const r = await api(ketua).patch(`/reports/${laporan.id}/status`, { status });
      expect(r.status).toBe(400);
      expect(r.body.error).toMatch(/Muat ulang halaman; pakai tombol baru/);
      expect(await prisma.report.findUnique({ where: { id: laporan.id } })).toMatchObject({ status: 'pending' });
    }
  });
});

describe('foto bukti dan kebocoran', () => {
  async function laporanSelesaiDenganFoto(data = {}) {
    const warga = await buatUser({ rtRw: RT1 });
    const ketua = await buatUser({ role: 'ketua_rt', rtRw: RT1 });
    const pengurus = await buatUser({ role: 'pengurus', rtRw: RT1 });
    const adminRw = await buatUser({ role: 'admin_rw', rtRw: 'RT003/RW003' });
    const admin = await buatUser({ role: 'admin' });
    const laporan = await lapor(warga, data);
    await aksi(ketua, laporan.id, 'escalate', { notes: 'Ke RW' });
    await aksi(ketua, laporan.id, 'accept');
    const kerja = await api(pengurus).patch(`/reports/${laporan.id}/status`, {
      action: 'work_done', photo: FOTO, revision: await revisi(laporan.id),
    });
    expect(kerja.status).toBe(200);
    const selesai = await aksi(ketua, laporan.id, 'verify_done');
    expect(selesai.laporan.status).toBe('resolved');
    const stored = await prisma.report.findUnique({ where: { id: laporan.id }, select: { completionPhoto: true } });
    return { warga, ketua, adminRw, admin, laporan, stored: stored.completionPhoto, kerja };
  }

  test.each(['accept', 'cancel'])('mutasi %s tidak membaca kolom completionPhoto', async (action) => {
    const warga = await buatUser({ rtRw: RT1 });
    const admin = await buatUser({ role: 'admin' });
    const laporan = await lapor(warga);
    const transaksi = prisma.$transaction.bind(prisma);
    const baris = [];
    const spy = jest.spyOn(prisma, '$transaction').mockImplementationOnce((kerja, opsi) => transaksi(
      (tx) => kerja(new Proxy(tx, {
        get(target, nama) {
          if (nama !== 'report') return Reflect.get(target, nama);
          return {
            findUnique: async (args) => {
              const hasil = await target.report.findUnique(args);
              baris.push(hasil);
              return hasil;
            },
            update: async (args) => {
              const hasil = await target.report.update(args);
              baris.push(hasil);
              return hasil;
            },
          };
        },
      })), opsi,
    ));
    try {
      if (action === 'cancel') await batalkanLaporan({ actorId: admin.id, reportId: laporan.id });
      else await aksi(admin, laporan.id, action);
      expect(baris).toHaveLength(3);
      for (const row of baris) expect(row).not.toHaveProperty('completionPhoto');
    } finally {
      spy.mockRestore();
    }
  });

  test('foto tidak bocor di daftar, peta, feed, detail, statistik, dan mutasi', async () => {
    const { warga, ketua, admin, laporan, stored, kerja } = await laporanSelesaiDenganFoto();
    expect(stored).toMatch(/^data:image\/png;base64,/);

    const permukaan = [
      await api(warga).get('/reports'),
      await api(warga).get(`/reports?status=resolved&my_reports=true`),
      await api(warga).get('/reports/map'),
      await api(warga).get('/reports/realtime-feed'),
      await api(warga).get(`/reports/${laporan.id}`),
      await api(warga).get('/reports/stats/warga'),
      await api(ketua).get('/reports/stats'),
      await api(admin).get('/reports/stats'),
      await api(admin).get(`/reports/stats/by-rt?rwFilter=RW003`),
      await api(admin).get('/reports/stats/rw-summary?rwFilter=RW003'),
    ];
    for (const res of permukaan) {
      expect(res.status).toBeLessThan(400);
      const teks = JSON.stringify(res.body);
      expect(teks).not.toContain(stored);
      expect(teks).not.toMatch(/"completionPhoto"|"completion_photo"|"photoHash"|"photo_hash"/);
    }
    const detail = await api(warga).get(`/reports/${laporan.id}`);
    expect(detail.body).toMatchObject({
      has_completion_photo: true, escalated: true, status: 'resolved',
      escalated_at: expect.any(String), revision: expect.any(Number),
      allowed_actions: [],
    });
    expect(detail.body.history.map((r) => r.action)).toEqual([null, 'escalate', 'accept', 'work_done', 'verify_done']);
    expect(detail.body.history.find((r) => r.action === 'work_done').notes).toBeNull();
    expect(kerja.body.status).toBe('awaiting_verification');
    const mutasi = JSON.stringify(kerja.body);
    expect(mutasi).not.toContain(FOTO.split(',')[1]);
    expect(mutasi).not.toContain(stored.split(',')[1]);
    expect(mutasi).not.toMatch(/"completionPhoto"|"completion_photo"|"photoHash"|"photo_hash"/);
  });

  test('endpoint foto bukti memeriksa hak lihat dan 404 bila belum ada', async () => {
    const { warga, adminRw, laporan, stored } = await laporanSelesaiDenganFoto();
    const tetangga = await buatUser({ rtRw: 'RT001/RW001' });
    const lain = await buatUser({ rtRw: 'RT009/RW009' });
    const boleh = await api(tetangga).get(`/reports/${laporan.id}/completion-photo`);
    expect(boleh.status).toBe(200);
    expect(boleh.body).toEqual({ photo: stored, revision: await revisi(laporan.id) });
    expect((await api(lain).get(`/reports/${laporan.id}/completion-photo`)).status).toBe(403);

    const belum = await lapor(warga);
    expect((await api(warga).get(`/reports/${belum.id}/completion-photo`)).status).toBe(404);
    expect((await api(warga).get(`/reports/${belum.id}`)).body.has_completion_photo).toBe(false);
    expect(adminRw.rtRw).toBe('RT003/RW003');
  });

  test('bukti laporan rahasia tidak dapat dilihat tetangga atau disimpan cache HTTP', async () => {
    const { warga, laporan, stored } = await laporanSelesaiDenganFoto({ isSensitive: true });
    const tetangga = await buatUser({ rtRw: RT1 });
    const url = `/reports/${laporan.id}/completion-photo`;
    const pemilik = await api(warga).get(url);
    expect(pemilik.status).toBe(200);
    expect(pemilik.body.photo).toBe(stored);
    expect(pemilik.headers['cache-control']).toMatch(/\bno-store\b/);
    const ditolak = await api(tetangga).get(url);
    expect(ditolak.status).toBe(403);
    expect(ditolak.body).not.toHaveProperty('photo');
  });

  test('foto bukti mengembalikan foto dan revisi yang sama atau menolak revisi lama', async () => {
    const { warga, laporan, stored } = await laporanSelesaiDenganFoto();
    const revision = await revisi(laporan.id);
    const url = `/reports/${laporan.id}/completion-photo`;
    const cocok = await api(warga).get(`${url}?revision=${revision}`);
    expect(cocok.status).toBe(200);
    expect(cocok.body).toEqual({ photo: stored, revision });
    const basi = await api(warga).get(`${url}?revision=0`);
    expect(basi.status).toBe(409);
    expect(basi.body).not.toHaveProperty('photo');
    expect((await api(warga).get(`${url}?revision=abc`)).status).toBe(400);
  });

  test('saringan ?escalated=1 hanya mengembalikan laporan yang diteruskan', async () => {
    const warga = await buatUser({ rtRw: RT1 });
    const ketua = await buatUser({ role: 'ketua_rt', rtRw: RT1 });
    const diteruskan = await lapor(warga, { title: 'Diteruskan' });
    const biasa = await lapor(warga, { title: 'Biasa' });
    await aksi(ketua, diteruskan.id, 'escalate', { notes: 'Ke RW' });
    const { body } = await api(ketua).get('/reports?escalated=1&limit=1000');
    const ids = body.data.map((r) => r.id);
    expect(ids).toContain(diteruskan.id);
    expect(ids).not.toContain(biasa.id);
    expect(body.data.find((r) => r.id === diteruskan.id)).toMatchObject({ escalated: true });
  });

  test('foto bukti tidak sah ditolak 400 dan lebih dari 3 MB ditolak 413', async () => {
    const warga = await buatUser({ rtRw: RT1 });
    const ketua = await buatUser({ role: 'ketua_rt', rtRw: RT1 });
    const pengurus = await buatUser({ role: 'pengurus', rtRw: RT1 });
    const laporan = await lapor(warga);
    await aksi(ketua, laporan.id, 'accept');
    const rev = await revisi(laporan.id);
    const bukanFoto = await api(pengurus).patch(`/reports/${laporan.id}/status`, {
      action: 'work_done', photo: 'data:image/png;base64,AAAA', revision: rev,
    });
    expect(bukanFoto.status).toBe(400);

    // PNG acak 1100x1100: ukuran bersih di atas 3 MB, masukan di bawah 5 MB.
    const mentah = crypto.randomBytes(1100 * 1100 * 3);
    const besar = `data:image/png;base64,${(await sharp(mentah, { raw: { width: 1100, height: 1100, channels: 3 } }).png().toBuffer()).toString('base64')}`;
    const terlaluBesar = await api(pengurus).patch(`/reports/${laporan.id}/status`, {
      action: 'work_done', photo: besar, revision: rev,
    }).timeout(60000);
    expect([400, 413]).toContain(terlaluBesar.status);
    expect(terlaluBesar.body.error).toMatch(/3 MB|5 MB|terlalu besar/i);
    expect(await prisma.report.findUnique({ where: { id: laporan.id } })).toMatchObject({ status: 'in_progress' });
  }, 90000);
});

describe('batas aksi laporan', () => {
  test('pengurus RT lain ditolak sebelum pemrosesan foto', async () => {
    const { laporan } = await siap('in_progress');
    const pengurus = await buatUser({ role: 'pengurus', rtRw: RT2 });
    // Panggil layanan langsung agar middleware HTTP tidak menolak lebih dulu.
    cleanPhoto.mockClear();
    await expect(aksi(pengurus, laporan.id, 'work_done', { photo: FOTO })).rejects.toMatchObject({ status: 403 });
    expect(cleanPhoto).not.toHaveBeenCalled();
  });

  test('permintaan status dan eskalasi berbagi batas 60 per akun', async () => {
    const { laporan } = await siap('pending', false);
    const ketua = await buatUser({ role: 'ketua_rt', rtRw: RT1 });
    const lain = await buatUser({ role: 'ketua_rt', rtRw: RT1 });
    const status = `/reports/${laporan.id}/status`;
    const eskalasi = `/reports/${laporan.id}/escalate`;
    for (let i = 0; i < 30; i += 1) {
      expect((await api(ketua).patch(status, { action: 'accept', revision: -1 })).status).toBe(400);
      expect((await api(ketua).post(eskalasi, { notes: 'Alasan', revision: -1 })).status).toBe(400);
    }
    expect((await api(ketua).patch(status, { action: 'accept', revision: -1 })).status).toBe(429);
    expect((await api(lain).post(eskalasi, { notes: 'Alasan', revision: -1 })).status).toBe(400);
  });
});

test('permintaan foto ke-61 dibatasi per akun tanpa mengurangi jatah aksi', async () => {
  const { laporan, warga } = await siap('awaiting_verification');
  const ketua = await buatUser({ role: 'ketua_rt', rtRw: RT1 });
  await prisma.report.update({ where: { id: laporan.id }, data: { completionPhoto: FOTO } });
  const url = `/reports/${laporan.id}/completion-photo`;
  for (let i = 0; i < 60; i += 1) expect((await api(ketua).get(url)).status).toBe(200);
  const dibatasi = await api(ketua).get(url);
  expect(dibatasi.status).toBe(429);
  expect(dibatasi.body).not.toHaveProperty('photo');
  expect((await api(warga).get(url)).status).toBe(200);
  const selesai = await api(ketua).patch(`/reports/${laporan.id}/status`, {
    action: 'verify_done', revision: await revisi(laporan.id),
  });
  expect(selesai.status).toBe(200);
});

describe('filter daftar laporan', () => {
  test('status berulang menyaring semua status yang diminta dalam daftar dan total', async () => {
    const warga = await buatUser();
    const status = ['pending', 'in_progress', 'awaiting_verification', 'rejected'];
    for (const nilai of status) {
      await prisma.report.create({ data: { ...ISI, userId: warga.id, status: nilai } });
    }
    const hasil = await api(warga).get('/reports?my_reports=true&status=pending&status=in_progress&status=awaiting_verification');
    expect(hasil.status).toBe(200);
    expect(hasil.body.data.map((laporan) => laporan.status).sort()).toEqual(status.slice(0, 3).sort());
    expect(hasil.body.total).toBe(3);
  });

  test.each([
    ['status=resolved', ['completed', 'resolved']],
    ['status=resolved&status=pending', ['completed', 'pending', 'resolved']],
    ['status=completed', ['completed']],
  ])('filter %s memperlakukan completed sesuai kontrak', async (query, hasilStatus) => {
    const warga = await buatUser();
    for (const status of ['pending', 'completed', 'resolved', 'rejected']) {
      await prisma.report.create({ data: { ...ISI, userId: warga.id, status } });
    }
    const hasil = await api(warga).get(`/reports?my_reports=true&${query}`);
    expect(hasil.status).toBe(200);
    expect(hasil.body.data.map((laporan) => laporan.status).sort()).toEqual(hasilStatus);
    expect(hasil.body.total).toBe(hasilStatus.length);
  });

  test.each([
    ['status=unknown', 'status'],
    ['status=pending&status=unknown', 'status'],
    ['status%5Bnilai%5D=pending', 'status'],
    ['category=infrastruktur&category=sosial', 'category'],
    ['category%5Bnilai%5D=sosial', 'category'],
    ['urgency=low&urgency=high', 'urgency'],
    ['urgency%5Bnilai%5D=low', 'urgency'],
  ])('menolak filter bertipe atau bernilai salah: %s', async (query, field) => {
    const warga = await buatUser();
    const hasil = await api(warga).get(`/reports?${query}`);
    expect(hasil.status).toBe(400);
    expect(hasil.body.error).toContain(field);
  });
});

describe('pembatalan eksplisit', () => {
  test('RT, sekretaris, dan admin RW tidak bisa membatalkan; pemilik, pengurus RT, admin bisa', async () => {
    const warga = await buatUser({ rtRw: RT1 });
    const roles = [
      ['ketua_rt', RT1], ['sekretaris_rt', RT1], ['sekretaris', RT1], ['admin_rw', 'RT000/RW001'],
    ];
    for (const [role, rtRw] of roles) {
      const aktor = await buatUser({ role, rtRw });
      const laporan = await lapor(warga);
      const res = await api(aktor).post(`/reports/${laporan.id}/cancel`, { reason: 'Coba' });
      expect([role, res.status]).toEqual([role, 403]);
      expect(await prisma.report.findUnique({ where: { id: laporan.id } })).toMatchObject({ status: 'pending' });
    }
    const pemilik = await api(warga).post(`/reports/${(await lapor(warga)).id}/cancel`, { reason: 'Batal' });
    expect(pemilik.status).toBe(200);
    const pengurus = await buatUser({ role: 'pengurus', rtRw: RT1 });
    const olehPengurus = await api(pengurus).post(`/reports/${(await lapor(warga)).id}/cancel`);
    expect(olehPengurus.status).toBe(200);
    expect(olehPengurus.body.report.status).toBe('cancelled');
    const pengurusLain = await buatUser({ role: 'pengurus', rtRw: RT2 });
    expect((await api(pengurusLain).post(`/reports/${(await lapor(warga)).id}/cancel`)).status).toBe(403);
    const admin = await buatUser({ role: 'admin' });
    expect((await api(admin).post(`/reports/${(await lapor(warga)).id}/cancel`)).status).toBe(200);
  });
});

describe('statistik status baru', () => {
  test('menghitung awaiting_verification dan menjumlahkan completed ke resolved', async () => {
    const RT = 'RT877/RW877';
    const warga = await buatUser({ rtRw: RT });
    const ketua = await buatUser({ role: 'ketua_rt', rtRw: RT });
    const admin = await buatUser({ role: 'admin' });
    const adminRw = await buatUser({ role: 'admin_rw', rtRw: 'RT000/RW877' });
    const status = ['pending', 'in_progress', 'awaiting_verification', 'awaiting_verification', 'resolved', 'completed', 'rejected', 'cancelled'];
    for (const [i, s] of status.entries()) {
      await prisma.report.create({
        data: { userId: warga.id, title: `Stat ${i}`, description: 'Uji statistik', location: 'Lokasi', status: s },
      });
    }

    const wargaStats = await api(warga).get('/reports/stats/warga');
    expect(wargaStats.body.totals).toMatchObject({
      total_reports: 8, pending_reports: 1, in_progress_reports: 1,
      awaiting_verification_reports: 2, resolved_reports: 2, rejected_reports: 1, cancelled_reports: 1,
    });

    const stats = await api(ketua).get('/reports/stats');
    expect(stats.body.totals).toMatchObject({
      total_reports: 8, pending_reports: 1, in_progress_reports: 1,
      awaiting_verification_reports: 2, resolved_reports: 2, cancelled_reports: 1,
    });
    expect(stats.body.byStatus.find((b) => b.status === 'resolved')?.count).toBe(2);
    expect(stats.body.byStatus.find((b) => b.status === 'awaiting_verification')?.count).toBe(2);

    const byRt = await api(adminRw).get('/reports/stats/by-rt');
    expect(byRt.status).toBe(200);
    const rt = byRt.body.rtStats.find((r) => r.rt === 'RT877');
    expect(rt).toMatchObject({
      totalReports: 8, awaitingVerificationReports: 2, awaiting_verification: 2, resolvedReports: 2,
    });

    const ringkasan = await api(admin).get('/reports/stats/rw-summary?rwFilter=RW877');
    expect(ringkasan.body).toMatchObject({
      totalReports: 8, awaitingVerificationReports: 2, awaiting_verification: 2, resolvedReports: 2,
    });

    const rwList = await api(admin).get('/reports/stats/rw-list');
    const rw = rwList.body.rwList.find((r) => r.rw === 'RW877');
    expect(rw).toMatchObject({ totalReports: 8, awaitingVerificationReports: 2, awaiting_verification: 2 });
  });
});
