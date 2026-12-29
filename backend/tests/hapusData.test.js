/** npm run clear-app-data. Hanya dijalankan terhadap database sementara dari globalSetup. */
const path = require('path');
const { spawnSync } = require('child_process');
const { prisma, buatUser, buatLaporan } = require('./helpers/factory');

const url = new URL(process.env.DATABASE_URL);
if (url.hostname !== 'localhost' || url.port === '5433' || process.env.DATABASE_URL !== process.env.DATABASE_URL_UJI) {
  throw new Error('Bukan database sementara, test ini tidak dijalankan');
}
const jalankan = (jawaban) => spawnSync(process.execPath, [path.join(__dirname, '../scripts/clear-app-data.js')], { input: jawaban, encoding: 'utf8', env: process.env });
const jumlah = async () => [await prisma.user.count(), await prisma.report.count(), await prisma.chatbotConversation.count(),
  await prisma.chatbotTrainingData.count(), await prisma.aiProcessingLog.count(), await prisma.fraudDetectionLog.count()];

afterAll(() => prisma.$disconnect());
beforeAll(async () => {
  const u = await buatUser();
  const { id: reportId } = await buatLaporan(u);
  await prisma.chatbotConversation.create({ data: { userId: u.id, messages: [], chatbotTrainingData: { create: { userMessage: 'x' } } } });
  await prisma.aiProcessingLog.create({ data: { reportId, originalText: 'x' } });
  await prisma.fraudDetectionLog.create({ data: { reportId, detectionType: 'spam', score: 0, details: {} } });
});

test.each([['tanpa jawaban', ''], ['jawaban lain', 'ya\n']])('%s: tidak ada yang dihapus', async (_, jawaban) => {
  const sebelum = await jumlah();
  const { status, stdout, stderr } = jalankan(jawaban);
  expect(await jumlah()).toEqual(sebelum);
  expect(status).toBe(1);
  for (const tabel of ['chatbot_conversations', 'chatbot_training_data', 'ai_processing_log', 'fraud_detection_logs']) expect(stdout).toContain(tabel);
  expect(stdout).toContain('localhost');
  expect(stdout + stderr).not.toContain(url.password + '@');
});

test('sesudah nama server diketik, semuanya kosong dan pesannya tidak menjanjikan sebaliknya', async () => {
  const { status, stdout } = jalankan('localhost\n');
  expect(status).toBe(0);
  expect(await jumlah()).toEqual([0, 0, 0, 0, 0, 0]);
  expect(stdout).not.toMatch(/untouched|preserved/);
});
