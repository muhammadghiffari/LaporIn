const request = require('supertest');
const { app } = require('../server');
const { prisma, buatUser } = require('./helpers/factory');

const RT_ASAL = 'RT001/RW981';
const RT_LAIN = 'RT002/RW981';

afterAll(() => prisma.$disconnect());

test.each(['hapus', 'verifikasi'])('%s memberi jawaban yang sama untuk akun di luar cakupan dan akun yang tidak ada', async (aksi) => {
  const petugas = await buatUser({ role: 'ketua_rt', rtRw: RT_ASAL });
  const akunLuar = await Promise.all([
    buatUser({ role: 'admin', rtRw: RT_LAIN }),
    buatUser({ rtRw: RT_LAIN, isVerified: true }),
    buatUser({ rtRw: RT_LAIN, isVerified: false }),
  ]);
  const hilang = await buatUser({ rtRw: RT_LAIN });
  await prisma.user.delete({ where: { id: hilang.id } });
  const kirim = aksi === 'hapus'
    ? (id) => request(app).delete(`/api/auth/users/${id}`).set('Authorization', petugas.auth)
    : (id) => request(app).post(`/api/auth/warga/${id}/verify`).set('Authorization', petugas.auth).send({ approved: true });

  const absen = await kirim(hilang.id);
  expect(absen.status).toBe(403);
  for (const akun of akunLuar) {
    const hasil = await kirim(akun.id);
    expect([hasil.status, hasil.body]).toEqual([absen.status, absen.body]);
  }
  const id = akunLuar.map((akun) => akun.id);
  expect(await prisma.user.count({ where: { id: { in: id } } })).toBe(akunLuar.length);
  expect(await prisma.user.findUnique({ where: { id: akunLuar[2].id } })).toMatchObject({ isVerified: false });
});

test('verifikasi boleh memberi alasan spesifik untuk akun di wilayah petugas', async () => {
  const petugas = await buatUser({ role: 'ketua_rt', rtRw: RT_ASAL });
  const warga = await buatUser({ rtRw: RT_ASAL, isVerified: true });
  const hasil = await request(app).post(`/api/auth/warga/${warga.id}/verify`)
    .set('Authorization', petugas.auth).send({ approved: true });
  expect(hasil.status).toBe(400);
  expect(hasil.body.error).toMatch(/sudah diverifikasi/);
});
