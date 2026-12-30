jest.mock('../services/geocodingService', () => ({ forwardGeocode: async () => null, reverseGeocode: async () => null, reverseGeocodeOSM: async () => null }));
const request = require('supertest');
const { prisma, buatUser, buatLaporan } = require('./helpers/factory');
const { app } = require('../server');

afterAll(() => prisma.$disconnect());
const RT1 = 'RT001/RW001';
const RT2 = 'RT002/RW001';
const LUAR = 'RT001/RW002';
const api = (user) => ({
  get: (url) => request(app).get(`/api${url}`).set('Authorization', user.auth),
  post: (url, b = {}) => request(app).post(`/api${url}`).set('Authorization', user.auth).send(b),
  patch: (url, b = {}) => request(app).patch(`/api${url}`).set('Authorization', user.auth).send(b),
  del: (url) => request(app).delete(`/api${url}`).set('Authorization', user.auth),
});

/** Menunggu satu titik sinkronisasi dengan batas waktu, supaya tes race tidak menggantung. */
const tunggu = (janji, nama, ms = 3000) => {
  let timer;
  return Promise.race([
    Promise.resolve(janji).finally(() => clearTimeout(timer)),
    new Promise((_, gagal) => { timer = setTimeout(() => gagal(new Error(`Waktu menunggu ${nama} habis`)), ms); }),
  ]);
};

describe('laporan pribadi', () => {
  let pemilik; let tetangga; let laporan;
  beforeAll(async () => {
    pemilik = await buatUser({ rtRw: RT1 });
    tetangga = await buatUser({ rtRw: RT1 });
    laporan = await buatLaporan(pemilik, { title: 'Rahasia sekali', isSensitive: true, latitude: -6.2, longitude: 106.8 });
  });
  test('pemilik bisa membuka', async () => {
    expect((await api(pemilik).get(`/reports/${laporan.id}`)).status).toBe(200);
  });
  test('warga lain satu RT ditolak', async () => {
    const res = await api(tetangga).get(`/reports/${laporan.id}`);
    expect(res.status).toBe(403);
    expect(JSON.stringify(res.body)).not.toMatch('Rahasia sekali');
  });
  test.each(['/reports', '/reports/map', '/reports/realtime-feed'])('tidak muncul di %s milik warga lain', async (url) => {
    const res = await api(tetangga).get(url);
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toMatch('Rahasia sekali');
  });
  test('catatan verifikasinya juga tertutup', async () => {
    expect((await api(tetangga).get(`/reports/${laporan.id}/verify`)).status).toBe(403);
  });
  test('pengurus RT yang sama bisa membuka', async () => {
    const pengurus = await buatUser({ role: 'pengurus', rtRw: RT1 });
    expect((await api(pengurus).get(`/reports/${laporan.id}`)).status).toBe(200);
  });
});

describe('laporan biasa', () => {
  test('warga satu RT boleh membaca, warga RT lain tidak', async () => {
    const laporan = await buatLaporan(await buatUser({ rtRw: RT1 }));
    expect((await api(await buatUser({ rtRw: RT1 })).get(`/reports/${laporan.id}`)).status).toBe(200);
    expect((await api(await buatUser({ rtRw: RT2 })).get(`/reports/${laporan.id}`)).status).toBe(403);
  });
  test('email pelapor tidak dikirim ke warga lain', async () => {
    const pelapor = await buatUser({ rtRw: 'RT009/RW009' });
    await buatLaporan(pelapor);
    const res = await api(await buatUser({ rtRw: 'RT009/RW009' })).get('/reports');
    expect(res.body.data).toHaveLength(1);
    expect(JSON.stringify(res.body)).not.toMatch(pelapor.email);
  });
});

describe('petugas dari wilayah lain', () => {
  let laporan;
  beforeAll(async () => { laporan = await buatLaporan(await buatUser({ rtRw: RT1 })); });
  test.each([['pengurus', RT2], ['ketua_rt', RT2], ['sekretaris_rt', LUAR], ['admin_rw', 'RT000/RW002'], ['pengurus', null]])(
    '%s %s ditolak membuka', async (role, rtRw) => {
      expect((await api(await buatUser({ role, rtRw })).get(`/reports/${laporan.id}`)).status).toBe(403);
    });
  test('pengurus RT lain ditolak mengubah status dan membatalkan', async () => {
    const lain = api(await buatUser({ role: 'pengurus', rtRw: RT2 }));
    expect((await lain.patch(`/reports/${laporan.id}/status`, { status: 'resolved' })).status).toBe(403);
    expect((await lain.post(`/reports/${laporan.id}/cancel`)).status).toBe(403);
    expect((await prisma.report.findUnique({ where: { id: laporan.id } })).status).toBe('pending');
  });
  test('petugas tanpa RT/RW tidak melihat semua laporan', async () => {
    const res = await api(await buatUser({ role: 'pengurus', rtRw: null })).get('/reports');
    expect(res.body.data).toEqual([]);
  });
  test('admin RW melihat laporan semua RT di RW-nya saja', async () => {
    const admin = api(await buatUser({ role: 'admin_rw', rtRw: 'RT000/RW077' }));
    const dalam = await buatLaporan(await buatUser({ rtRw: 'RT003/RW077' }));
    await buatLaporan(await buatUser({ rtRw: 'RT003/RW770' }));
    const res = await admin.get('/reports');
    expect(res.body.data.map((r) => r.id)).toEqual([dalam.id]);
  });
});

describe('mengubah status', () => {
  test('warga tidak bisa mengubah status, juga laporannya sendiri', async () => {
    const warga = await buatUser();
    const laporan = await buatLaporan(warga);
    expect((await api(warga).patch(`/reports/${laporan.id}/status`, { status: 'resolved' })).status).toBe(403);
  });
  test('status yang tidak dikenal ditolak', async () => {
    const laporan = await buatLaporan(await buatUser());
    const res = await api(await buatUser({ role: 'pengurus' })).patch(`/reports/${laporan.id}/status`, { status: 'apa-saja' });
    expect(res.status).toBe(400);
  });
  test('laporan yang tidak ada: 404', async () => {
    expect((await api(await buatUser({ role: 'pengurus' })).patch('/reports/999999/status', { status: 'resolved' })).status).toBe(404);
  });
});

describe('akun', () => {
  const daftar = (b) => request(app).post('/api/auth/register')
    .send({ email: `d${Math.random()}@example.com`, password: 'rahasia-uji', name: 'Pendaftar', rt_rw: RT1, ...b });
  test('mendaftar sendiri selalu menjadi warga yang belum diverifikasi', async () => {
    const email = `d${Math.random()}@example.com`;
    const res = await daftar({ email, role: 'admin' });
    expect(res.status).toBe(200);
    const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    expect(user).toMatchObject({ role: 'warga', isVerified: false });
  });
  describe('huruf besar dan kecil di email', () => {
    const password = 'uji-coba-123';
    const masuk = (email) => request(app).post('/api/auth/login').send({ email, password });
    const baru = () => `Huruf_${Math.random().toString(36).slice(2)}@Example.com`;
    test('satu akun: daftar kedua dengan huruf lain ditolak, dan semua cara menulisnya bisa masuk', async () => {
      const email = baru();
      const admin = await buatUser({ role: 'admin' });
      expect((await daftar({ email, password })).status).toBe(200);
      expect((await daftar({ email: email.toLowerCase() })).status).toBe(200);
      expect(await prisma.user.count({ where: { email: { equals: email, mode: 'insensitive' } } })).toBe(1);
      expect((await api(admin).post('/auth/users', { email: email.toUpperCase(), password, name: 'x', role: 'warga', rt_rw: RT1 })).status).toBe(400);
      const { id } = await prisma.user.findFirst({ where: { email: { equals: email, mode: 'insensitive' } } });
      await prisma.user.update({ where: { id }, data: { isVerified: true } });
      for (const e of [email, email.toLowerCase(), email.toUpperCase()]) expect((await masuk(e)).body.user?.id).toBe(id);
      const lain = await buatUser();
      const isi = { name: 'x', role: 'warga', rt_rw: RT1 };
      expect((await request(app).put(`/api/auth/users/${lain.id}`).set('Authorization', admin.auth).send({ ...isi, email: email.toUpperCase() })).status).toBe(400);
      // Garis bawah dan persen adalah huruf biasa, bukan pola pencarian
      expect((await masuk(email.replace('_', 'x'))).status).toBe(401);
      expect((await masuk(email.replace('Huruf', '%'))).status).toBe(401);
    });
    test('dua akun lama yang hanya berbeda huruf tetap terpisah, dan keduanya bisa masuk serta disimpan admin', async () => {
      const email = baru();
      const [a, b] = [await buatUser({ email }), await buatUser({ email: email.toLowerCase() })];
      expect([(await masuk(a.email)).body.user.id, (await masuk(b.email)).body.user.id]).toEqual([a.id, b.id]);
      expect((await masuk(email.toUpperCase())).status).toBe(401); // tidak menebak akun yang mana
      expect((await daftar({ email: email.toUpperCase() })).status).toBe(200);
      expect(await prisma.user.count({ where: { email: { equals: email, mode: 'insensitive' } } })).toBe(2);
      const admin = await buatUser({ role: 'admin' });
      const simpan = await request(app).put(`/api/auth/users/${a.id}`).set('Authorization', admin.auth).send({ name: 'Nama baru', email, role: 'warga', rt_rw: RT1 });
      expect([simpan.status, simpan.body.user?.email]).toEqual([200, email]);
    });
  });
  test('warga yang belum diverifikasi tidak bisa membaca laporan tetangga', async () => {
    expect((await api(await buatUser({ isVerified: false })).get('/reports')).status).toBe(403);
  });
  test('peran diambil dari database, bukan dari token lama', async () => {
    const mantan = await buatUser({ role: 'admin' });
    await prisma.user.update({ where: { id: mantan.id }, data: { role: 'warga' } });
    expect((await api(mantan).get('/auth/users')).status).toBe(403);
  });
  test('akun yang sudah dihapus: token tidak berlaku', async () => {
    const user = await buatUser();
    await prisma.user.delete({ where: { id: user.id } });
    expect((await api(user).get('/auth/me')).status).toBe(401);
  });
  test('ketua RT tidak bisa menghapus akun RT lain atau atasannya', async () => {
    const ketua = api(await buatUser({ role: 'ketua_rt', rtRw: RT1 }));
    const wargaLain = await buatUser({ rtRw: RT2 });
    const adminRw = await buatUser({ role: 'admin_rw', rtRw: RT1 });
    expect((await ketua.del(`/auth/users/${wargaLain.id}`)).status).toBe(403);
    expect((await ketua.del(`/auth/users/${adminRw.id}`)).status).toBe(403);
    const wargaSendiri = await buatUser({ rtRw: RT1 });
    expect((await ketua.del(`/auth/users/${wargaSendiri.id}`)).status).toBe(200);
  });
  test.each([['admin', 'admin'], ['admin', 'admin_sistem'], ['admin_sistem', 'admin'], ['admin_sistem', 'admin_sistem']])(
    '%s tidak bisa menghapus %s', async (role, sasaran) => {
      const target = await buatUser({ role: sasaran });
      expect((await api(await buatUser({ role })).del(`/auth/users/${target.id}`)).status).toBe(403);
      expect(await prisma.user.findUnique({ where: { id: target.id } })).toMatchObject({ role: sasaran });
    });
  test('tidak ada yang bisa menghapus akunnya sendiri', async () => {
    for (const role of ['warga', 'pengurus', 'sekretaris_rt', 'ketua_rt', 'admin_rw', 'admin', 'admin_sistem']) {
      const user = await buatUser({ role });
      expect([role, (await api(user).del(`/auth/users/${user.id}`)).status]).toEqual([role, 403]);
      expect(await prisma.user.count({ where: { id: user.id } })).toBe(1);
    }
  });
  test('admin sistem tidak bisa menurunkan admin supaya bisa dihapus', async () => {
    const sistem = await buatUser({ role: 'admin_sistem' });
    const ubah = (u, b) => request(app).put(`/api/auth/users/${u.id}`).set('Authorization', sistem.auth)
      .send({ name: 'Nama Baru', email: u.email, role: u.role, ...b });
    for (const [target, role] of [[await buatUser({ role: 'admin' }), 'warga'], [await buatUser({ role: 'admin_sistem' }), 'admin'], [sistem, 'warga']]) {
      expect((await ubah(target, { role })).status).toBe(403);
      expect(await prisma.user.findUnique({ where: { id: target.id } })).toMatchObject({ role: target.role, name: target.name });
    }
    expect((await ubah(await buatUser({ role: 'admin' }))).status).toBe(200);
  });
  describe('dua admin mengubah akun yang sama', () => {
    const simpan = (admin, target, lain) => request(app).put(`/api/auth/users/${target.id}`).set('Authorization', admin.auth)
      .send({ name: 'Nama Baru', email: target.email, role: target.role, ...lain });
    test('formulir yang dibuka sebelum peran berubah: 409, peran lama tidak kembali', async () => {
      const [admin, petugas] = [await buatUser({ role: 'admin' }), await buatUser({ role: 'pengurus' })];
      await prisma.user.update({ where: { id: petugas.id }, data: { role: 'warga' } });
      const res = await simpan(admin, petugas, { role_awal: 'pengurus' });
      expect([res.status, res.body.error]).toEqual([409, expect.stringContaining('buka lagi')]);
      expect(await prisma.user.findUnique({ where: { id: petugas.id } })).toMatchObject({ role: 'warga', name: petugas.name });
      expect((await simpan(admin, petugas, { role: 'warga', role_awal: 'warga' })).status).toBe(200);
    });
    test('formulir yang dibuka sebelum petugas dipindah: 409, RT/RW lama tidak kembali', async () => {
      const [admin, petugas] = [await buatUser({ role: 'admin' }), await buatUser({ role: 'pengurus', rtRw: 'RT001/RW021' })];
      const lama = { rt_rw: 'RT001/RW021', role_awal: 'pengurus', rt_rw_awal: 'RT001/RW021' };
      await prisma.user.update({ where: { id: petugas.id }, data: { rtRw: 'RT002/RW021' } });
      expect((await simpan(admin, petugas, lama)).status).toBe(409);
      expect(await prisma.user.findUnique({ where: { id: petugas.id } })).toMatchObject({ rtRw: 'RT002/RW021', name: petugas.name });
      expect((await simpan(admin, petugas, { ...lama, rt_rw_awal: 'RT002/RW021' })).status).toBe(200);
      // Akun tanpa RT/RW: formulirnya mengirim null
      expect((await simpan(admin, await buatUser({ rtRw: null }), { rt_rw: 'RT001/RW021', rt_rw_awal: null })).status).toBe(200);
    });
    test.each([['pengurus', 'warga'], ['warga', 'admin']])('tanpa role_awal, %s menjadi %s di saat yang sama: 409', async (lama, baru) => {
      const [admin, target] = [await buatUser({ role: 'admin' }), await buatUser({ role: lama })];
      let hasil;
      await prisma.$transaction(async (tx) => {
        await tx.user.update({ where: { id: target.id }, data: { role: baru } }); // baris terkunci sampai transaksi ini selesai
        hasil = simpan(admin, target).then((r) => r);
        await new Promise((ok) => { setTimeout(ok, 500); }); // permintaan sudah membaca peran lama dan menunggu kunci
      });
      expect((await hasil).status).toBe(409);
      expect(await prisma.user.findUnique({ where: { id: target.id } })).toMatchObject({ role: baru, name: target.name });
    });
  });
  describe('hapus dan verifikasi terkunci pada peran dan wilayah yang diperiksa', () => {
    test.each([
      ['peran', { role: 'admin' }],
      ['wilayah', { rtRw: RT2 }],
    ])('hapus user saat %s sasaran berubah: 409 dan akun tetap ada', async (_, ubah) => {
      const ketua = await buatUser({ role: 'ketua_rt', rtRw: RT1 });
      const target = await buatUser({ rtRw: RT1 });
      let tandaiDitulis;
      const sudahMenulis = new Promise((ok) => { tandaiDitulis = ok; });
      const asliDelete = prisma.user.delete.bind(prisma.user);
      const tulis = jest.spyOn(prisma.user, 'delete').mockImplementation((...args) => {
        tandaiDitulis();
        return asliDelete(...args);
      });
      let hasil;
      try {
        await prisma.$transaction(async (tx) => {
          await tx.user.update({ where: { id: target.id }, data: ubah });
          hasil = api(ketua).del(`/auth/users/${target.id}`).then((r) => r);
          await tunggu(sudahMenulis, 'permintaan hapus mencapai penulisan');
        });
        const res = await tunggu(hasil, 'jawaban hapus');
        expect(res.status).toBe(409);
        expect(await prisma.user.findUnique({ where: { id: target.id } })).toMatchObject(ubah);
      } finally {
        tulis.mockRestore();
        if (hasil) await tunggu(hasil, 'jawaban hapus sesudah gagal', 2000).catch(() => {});
      }
    });

    test.each([
      ['peran', { role: 'pengurus' }],
      ['wilayah', { rtRw: RT2 }],
    ])('verifikasi warga saat %s sasaran berubah: 409 dan status tidak berubah', async (_, ubah) => {
      const ketua = await buatUser({ role: 'ketua_rt', rtRw: RT1 });
      const target = await buatUser({ rtRw: RT1, isVerified: false });
      let tandaiDitulis;
      const sudahMenulis = new Promise((ok) => { tandaiDitulis = ok; });
      const asliUpdate = prisma.user.update.bind(prisma.user);
      const tulis = jest.spyOn(prisma.user, 'update').mockImplementation((...args) => {
        tandaiDitulis();
        return asliUpdate(...args);
      });
      let hasil;
      try {
        await prisma.$transaction(async (tx) => {
          await tx.user.update({ where: { id: target.id }, data: ubah });
          hasil = api(ketua).post(`/auth/warga/${target.id}/verify`, { approved: true }).then((r) => r);
          await tunggu(sudahMenulis, 'permintaan verifikasi mencapai penulisan');
        });
        const res = await tunggu(hasil, 'jawaban verifikasi');
        expect(res.status).toBe(409);
        expect(await prisma.user.findUnique({ where: { id: target.id } })).toMatchObject({ ...ubah, isVerified: false, verifiedBy: null });
      } finally {
        tulis.mockRestore();
        if (hasil) await tunggu(hasil, 'jawaban verifikasi sesudah gagal', 2000).catch(() => {});
      }
    });
  });

  test('admin biasa tidak bisa mengubah perannya sendiri', async () => {
    const admin = await buatUser({ role: 'admin' });
    for (const [role, status] of [['admin_sistem', 400], ['warga', 403]]) {
      const res = await request(app).put(`/api/auth/users/${admin.id}`).set('Authorization', admin.auth).send({ name: admin.name, email: admin.email, role });
      expect([role, res.status]).toEqual([role, status]);
    }
    expect((await prisma.user.findUnique({ where: { id: admin.id } })).role).toBe('admin');
  });
  test('kesalahan database saat mengubah akun tidak menulis email ke log atau jawaban', async () => {
    const catat = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const [admin, target] = [await buatUser({ role: 'admin' }), await buatUser()];
      // Nama yang bukan teks ditolak Prisma, dan pesannya mengutip semua isi kolom.
      const res = await request(app).put(`/api/auth/users/${target.id}`).set('Authorization', admin.auth)
        .send({ name: { salah: 1 }, email: target.email, role: 'warga' });
      expect([res.status, res.body]).toEqual([400, { error: 'Gagal memperbarui user' }]);
      expect(catat).toHaveBeenCalledTimes(1);
      expect(require('util').inspect(catat.mock.calls)).not.toContain(target.email);
    } finally {
      catat.mockRestore();
    }
  });
  test('email admin lain tidak bisa diubah, email sendiri bisa', async () => {
    const ubah = async (editor, target, email) => (await request(app).put(`/api/auth/users/${target.id}`).set('Authorization', editor.auth)
      .send({ name: target.name, role: target.role, email })).status;
    for (const role of ['admin', 'admin_sistem']) {
      const editor = await buatUser({ role });
      for (const sasaran of ['admin', 'admin_sistem']) {
        const target = await buatUser({ role: sasaran });
        expect([role, sasaran, await ubah(editor, target, `baru-${target.email}`)]).toEqual([role, sasaran, 403]);
        expect((await prisma.user.findUnique({ where: { id: target.id } })).email).toBe(target.email);
      }
      expect([role, await ubah(editor, editor, `baru-${editor.email}`)]).toEqual([role, 200]);
      expect(await prisma.user.findUnique({ where: { id: editor.id } })).toMatchObject({ email: `baru-${editor.email}`, role });
    }
  });
  test('data warga hanya untuk petugas', async () => {
    const warga = api(await buatUser());
    for (const url of ['/auth/users', '/auth/stats/warga', '/auth/warga/pending-verification', '/reports/stats',
      '/reports/stats/by-rt', '/reports/stats/rw-list', '/reports/stats/rw-summary', '/reports/stats/rt-list',
      '/reports/blockchain/all-logs']) {
      expect([url, (await warga.get(url)).status]).toEqual([url, 403]);
    }
  });
});

describe('tanpa masuk', () => {
  test('permintaan yang rusak atau terlalu besar: JSON, tanpa nama berkas server', async () => {
    const kirim = (isi) => request(app).post('/api/auth/login').set('Content-Type', 'application/json').send(isi);
    for (const [isi, status] of [['{"email": rahasia', 400], [`"${'x'.repeat(11 * 1024 * 1024)}"`, 413]]) {
      const r = await kirim(isi);
      expect([r.status, r.body]).toEqual([status, { error: expect.any(String) }]);
      expect(r.text).not.toMatch(/node_modules|rahasia/);
    }
  });
  test.each([
    ['get', '/reports'], ['get', '/reports/1'], ['get', '/reports/1/verify'], ['get', '/reports/map'], ['patch', '/reports/1/status'],
    ['post', '/reports'], ['post', '/chat'], ['post', '/nlp/intent'], ['post', '/nlp/classify'], ['post', '/nlp/redact'],
    ['get', '/auth/me'], ['get', '/auth/users'], ['post', '/auth/users'], ['put', '/auth/users/1'], ['delete', '/auth/users/1'],
  ])('%s %s: 401', async (cara, url) => {
    expect((await request(app)[cara](`/api${url}`)).status).toBe(401);
  });
});

describe('masuk dengan wajah', () => {
  test.each([['get', '/auth/face'], ['delete', '/auth/face'], ['post', '/auth/face/enroll/start'], ['post', '/auth/face/enroll']])('%s %s tanpa masuk: 401', async (cara, url) => {
    expect((await request(app)[cara](`/api${url}`)).status).toBe(401);
  });
  test('database hanya menyimpan angka terkunci dan persetujuannya, tanpa foto', async () => {
    const kolom = await prisma.$queryRaw`SELECT table_name || '.' || column_name AS nama FROM information_schema.columns WHERE table_schema='public' AND (column_name LIKE '%face%' OR table_name LIKE '%face%')`;
    // face_challenges hanya berisi langkah dan waktu pemeriksaan: tidak ada gambar atau angka wajah.
    expect(kolom.map((k) => k.nama).sort()).toEqual([
      ...['consent_at', 'expires_at', 'id', 'langkah', 'sidik', 'used', 'user_id'].map((k) => `face_challenges.${k}`),
      ...['consent_at', 'consent_version', 'data', 'expires_at', 'user_id'].map((k) => `face_credentials.${k}`),
    ]);
  });
});
