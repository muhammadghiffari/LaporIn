const request = require('supertest');
const { prisma, buatUser, buatLaporan } = require('./helpers/factory');
const { app } = require('../server');

const FOTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
afterAll(() => prisma.$disconnect());

test('masuk dengan kata sandi benar memberi token, kata sandi salah ditolak', async () => {
  const user = await buatUser({ password: 'benar-sekali' });
  const ok = await request(app).post('/api/auth/login').send({ email: user.email, password: 'benar-sekali' });
  expect(ok.status).toBe(200);
  expect(ok.body.token).toEqual(expect.any(String));
  const salah = await request(app).post('/api/auth/login').send({ email: user.email, password: 'salah' });
  expect(salah.status).toBe(401);
  expect(salah.body.token).toBeUndefined();
});

test('warga membuat laporan dan melihatnya kembali', async () => {
  const warga = await buatUser();
  const res = await request(app).post('/api/reports').set('Authorization', warga.auth)
    .send({ title: 'Got mampet', description: 'Got di depan balai warga mampet', location: 'Balai warga', imageUrl: FOTO });
  expect(res.status).toBe(200);
  const lihat = await request(app).get(`/api/reports/${res.body.id}`).set('Authorization', warga.auth);
  expect(lihat.body).toMatchObject({ title: 'Got mampet', status: 'pending', category: 'infrastruktur' });
});

test('pengurus menandai pekerjaan selesai dengan foto dan riwayatnya tercatat', async () => {
  const warga = await buatUser();
  const ketua = await buatUser({ role: 'ketua_rt' });
  const pengurus = await buatUser({ role: 'pengurus' });
  const laporan = await buatLaporan(warga);
  const terima = await request(app).patch(`/api/reports/${laporan.id}/status`).set('Authorization', ketua.auth)
    .send({ action: 'accept', revision: 0 });
  expect(terima.status).toBe(200);
  const res = await request(app).patch(`/api/reports/${laporan.id}/status`).set('Authorization', pengurus.auth)
    .send({ action: 'work_done', notes: 'Sedang dicek', photo: FOTO, revision: terima.body.revision });
  expect(res.status).toBe(200);
  const lihat = await request(app).get(`/api/reports/${laporan.id}`).set('Authorization', warga.auth);
  expect(lihat.body.status).toBe('awaiting_verification');
  expect(lihat.body.history.at(-1)).toMatchObject({ status: 'awaiting_verification', action: 'work_done', notes: 'Sedang dicek', updated_by: pengurus.id });
});
