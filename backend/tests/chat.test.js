const request = require('supertest');
const sharp = require('sharp');
const { startFakeGroq, DRAF } = require('./helpers/fakeGroq');
const { prisma, buatUser } = require('./helpers/factory');

let groq, app;
const PESAN = 'tolong buatkan laporan lampu jalan mati di gang melati contoh';

beforeAll(async () => {
  groq = await startFakeGroq();
  process.env.GROQ_API_KEY = 'kunci-tiruan';
  process.env.GROQ_BASE_URL = groq.url;
  ({ app } = require('../server')); // sesudah alamat model tiruan dipasang
});
afterAll(async () => { await groq.stop(); await prisma.$disconnect(); });
beforeEach(() => { groq.state.mati = false; });

const chat = (u, content, lain = {}) => request(app).post('/api/chat').set('Authorization', u.auth)
  .send({ messages: [{ role: 'user', content, ...lain }] });

test('warga bercerita, model menyusun draf, dan belum ada laporan sebelum dikirim', async () => {
  const u = await buatUser();
  const { body } = await chat(u, PESAN);
  expect(body.reportData).toMatchObject({ title: DRAF.title, location: expect.stringContaining('Melati') });
  expect(body.awaitingConfirmation).toBe(true);
  expect(await prisma.report.count({ where: { userId: u.id } })).toBe(0);
});

test('petugas tidak bisa membuat laporan lewat chat', async () => {
  const u = await buatUser({ role: 'pengurus' });
  const { body } = await chat(u, PESAN);
  expect(body.reportData).toBeUndefined();
  expect(await prisma.report.count({ where: { userId: u.id } })).toBe(0);
});

test('model mati: chat tetap menjawab dengan cepat dan formulir tetap bisa mengirim laporan', async () => {
  groq.state.mati = true;
  const u = await buatUser();
  const mulai = Date.now();
  const r = await chat(u, 'halo, apa kabar hari ini?');
  expect(r.status).toBe(200);
  expect(r.body).toMatchObject({ modelMati: true });
  expect(r.body.reply).toMatch(/formulir/i);
  const kirim = await request(app).post('/api/reports').set('Authorization', u.auth)
    .send({ title: 'Got mampet', description: 'Got di depan balai warga mampet sejak kemarin', location: 'Balai warga' });
  expect(kirim.status).toBe(200);
  expect(kirim.body).toMatchObject({ status: 'pending', category: 'infrastruktur' });
  expect(Date.now() - mulai).toBeLessThan(5000);
});

test('foto di chat tidak masuk ke log percakapan', async () => {
  const u = await buatUser();
  const foto = await sharp({ create: { width: 8, height: 8, channels: 3, background: 'red' } }).jpeg().toBuffer();
  await chat(u, 'halo', { imageUrl: `data:image/jpeg;base64,${foto.toString('base64')}` });
  const log = await prisma.chatbotConversation.findMany({ where: { userId: u.id } });
  expect(log.length).toBeGreaterThan(0);
  expect(JSON.stringify(log)).not.toContain('base64');
});

test('alamat rumah, email, dan telepon disamarkan, tetapi masalah di jalan tetap terbaca', () => {
  const { redactPII } = require('../routes/nlp.routes');
  expect(redactPII(`Jl. Mawar Contoh No 12, warga1@example.com, 0812${'0'.repeat(8)}`)).toBe('[alamat], [email], [telp]');
  expect(redactPII('jalan rusak di depan balai warga')).toBe('jalan rusak di depan balai warga');
});

test('laporan memakai kategori dan urgensi draf yang disetujui warga; nilai asing diabaikan', async () => {
  const u = await buatUser();
  const kirim = (lain) => request(app).post('/api/reports').set('Authorization', u.auth).send({ ...DRAF, ...lain });
  expect((await kirim({ category: 'sosial', urgency: 'high' })).body).toMatchObject({ category: 'sosial', urgency: 'high' });
  const asing = (await kirim({ category: '<b>', urgency: 'gawat' })).body;
  expect(['low', 'medium', 'high']).toContain(asing.urgency);
  expect(asing.category).toBe('infrastruktur');
});
