/** Warga cukup mengadu; draf harus benar-benar ada setiap kali asisten menyebut draf. */
const request = require('supertest');
const { startFakeGroq } = require('./helpers/fakeGroq');
const { prisma, buatUser } = require('./helpers/factory');
const { ambilDraft } = require('../services/draftLaporan');

let groq, app;
beforeAll(async () => {
  groq = await startFakeGroq();
  process.env.GROQ_API_KEY = 'kunci-tiruan';
  process.env.GROQ_BASE_URL = groq.url;
  ({ app } = require('../server'));
});
afterAll(async () => { await groq.stop(); await prisma.$disconnect(); });
beforeEach(() => { groq.state.balasanChat = null; groq.state.balasanDraf = { title: '' }; });

/** Percakapan seperti di web: seluruh riwayat dikirim setiap kali. */
const obrolan = (u) => {
  const riwayat = [{ role: 'assistant', content: 'Halo, ada yang bisa dibantu?' }];
  return async (teks) => {
    riwayat.push({ role: 'user', content: teks });
    const { body } = await request(app).post('/api/chat').set('Authorization', u.auth).send({ messages: riwayat });
    riwayat.push({ role: 'assistant', content: body.reply });
    return body;
  };
};

test.each([
  'ada pohon tumbang di kali rt 2',
  'ads pohon tumbang di kali rt 2',
  'lampu jalan mati di depan pos ronda',
  'got mampet di gang melati contoh',
])('mengadu "%s" langsung menghasilkan draf, belum terkirim', async (teks) => {
  const u = await buatUser();
  const body = await obrolan(u)(teks);
  expect(body.awaitingConfirmation).toBe(true);
  expect(body.reportData.description.toLowerCase()).toContain(teks.split(' ').slice(-3).join(' '));
  expect(body.reportData.description).not.toMatch(/buatkan laporan/i);
  expect(body.reportData.title.length).toBeGreaterThan(3);
  expect(await ambilDraft(u.id)).toBeTruthy();
  expect(await prisma.report.count({ where: { userId: u.id } })).toBe(0);
});

test('masalah tanpa tempat ditanyakan tempatnya, lalu jawabannya menjadi draf', async () => {
  const u = await buatUser();
  const kata = obrolan(u);
  const tanya = await kata('ada pohon tumbang');
  expect(tanya.reportData).toBeUndefined();
  expect(tanya.reply).toMatch(/lokasi/i);
  const body = await kata('di dekat kali rt 2');
  expect(body.reportData.description).toMatch(/pohon tumbang/i);
  expect(body.reportData.location).toMatch(/kali/i);
});

test('menjawab "ya" sesudah ditawari membuat laporan menghasilkan draf', async () => {
  const u = await buatUser();
  const { body } = await request(app).post('/api/chat').set('Authorization', u.auth).send({
    messages: [
      { role: 'user', content: 'pohon tumbang di kali rt 2' },
      { role: 'assistant', content: 'Apakah Anda ingin saya buatkan laporan untuk masalah ini?' },
      { role: 'user', content: 'ya' },
    ],
  });
  expect(body.reportData.description).toMatch(/pohon tumbang/i);
});

test.each([
  'apakah jalan rusak di rt 2 bisa dilaporkan?',
  'status laporan saya di rt 2 soal lampu mati',
  'terima kasih, lampu mati di gang melati sudah diperbaiki',
  'saya tidak jadi lapor got mampet di gang melati',
])('"%s" tidak membuat draf', async (teks) => {
  const u = await buatUser();
  const body = await obrolan(u)(teks);
  expect(body.reportData).toBeUndefined();
  expect(await ambilDraft(u.id)).toBeFalsy();
});

test.each([
  'Baik, draft laporan sudah disiapkan. Ketik "kirim" untuk mengirim.',
  'Laporan Anda sudah dibuat dan siap. Balas kirim ya.',
])('model yang mengaku membuat draf padahal tidak ada diganti petunjuk cara melapor: %s', async (karangan) => {
  groq.state.balasanChat = karangan;
  const u = await buatUser();
  const body = await obrolan(u)('halo, saya mau tanya sesuatu');
  expect(body.reportData).toBeUndefined();
  expect(body.reply).not.toContain(karangan);
  expect(body.reply).toMatch(/masalah dan tempatnya/i);
});

test('"cara buat laporan" dijawab petunjuk tetap', async () => {
  const body = await obrolan(await buatUser())('Cara buat laporan');
  expect(body.reply).toMatch(/masalah dan tempatnya/i);
  expect(body.reply).toMatch(/Kirim laporan/);
});
