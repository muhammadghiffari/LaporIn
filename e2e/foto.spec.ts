import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { test, expect, type Page } from '@playwright/test';
import { pantau, tanpaGalat } from './galat';

test.afterEach(tanpaGalat);

// Hosting backend menolak badan permintaan di atas 4,5 MB.
const BATAS_HOSTING = 4.5 * 1024 * 1024;
const sharp = createRequire(__filename)('../backend/node_modules/sharp');
/** Gambar berbintik acak, supaya ukurannya tidak bisa dimampatkan. */
const gambarAcak = (sisi: number): Promise<Buffer> => sharp(randomBytes(sisi * sisi * 3), { raw: { width: sisi, height: sisi, channels: 3 } }).png().toBuffer();

async function kirimLaporan(page: Page, foto: Buffer) {
  await page.goto('/login');
  await page.getByLabel('Email').fill('warga9@example.com');
  await page.getByLabel('Password').fill(process.env.E2E_PASSWORD!);
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await page.waitForURL('**/dashboard');
  await page.getByLabel('Judul Laporan').fill('Foto uji ukuran');
  await page.getByLabel('Deskripsi').fill('Memeriksa ukuran foto yang dikirim.');
  await page.getByRole('textbox', { name: /^Lokasi/ }).fill('Balai Warga Contoh');
  await page.locator('#foto').setInputFiles({ name: 'uji.png', mimeType: 'image/png', buffer: foto });
  const terkirim = page.waitForRequest((r) => r.url().endsWith('/api/reports') && r.method() === 'POST');
  const dijawab = page.waitForResponse((r) => r.url().endsWith('/api/reports') && r.request().method() === 'POST');
  await page.getByRole('button', { name: /Kirim Laporan/ }).click();
  return { isi: (await terkirim).postData()!, status: (await dijawab).status() };
}

test('foto besar dikecilkan sebelum dikirim', async ({ page }) => {
  pantau(page);
  const foto = await gambarAcak(1250);
  expect(foto.length).toBeGreaterThan(4 * 1024 * 1024);
  const { isi, status } = await kirimLaporan(page, foto);
  expect(Buffer.byteLength(isi)).toBeLessThan(BATAS_HOSTING);
  expect(status).toBeLessThan(300);
});

test('foto kecil dikirim apa adanya, lokasi di dalamnya masih bisa diperiksa server', async ({ page }) => {
  pantau(page);
  const foto = await gambarAcak(300);
  const { isi } = await kirimLaporan(page, foto);
  expect(JSON.parse(isi).imageUrl).toBe(`data:image/png;base64,${foto.toString('base64')}`);
});

test('server menolak karena terlalu besar: pesannya menyebut ukuran', async ({ page }) => {
  pantau(page);
  await page.route('**/api/auth/register', (r) => r.fulfill({ status: 413, body: 'Request Entity Too Large' }));
  await page.goto('/register');
  await page.getByLabel('Nama lengkap').fill('Warga Uji');
  await page.getByLabel('Email').fill('uji.besar@example.com');
  await page.getByLabel('Password (minimal 8 karakter)').fill('sandi-uji-123');
  await page.getByLabel('Ulangi password').fill('sandi-uji-123');
  await page.getByLabel('RT', { exact: true }).selectOption('RT001');
  await page.getByLabel('RW', { exact: true }).selectOption('RW001');
  await page.getByLabel('Jenis kelamin').selectOption('laki_laki');
  await page.getByRole('button', { name: 'Daftar' }).click();
  await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toContainText('terlalu besar');
});
