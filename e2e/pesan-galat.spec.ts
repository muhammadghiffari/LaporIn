import { test, expect, type Page } from '@playwright/test';
import { pantau, tanpaGalat } from './galat';

test.afterEach(tanpaGalat);

async function daftar(page: Page) {
  await page.goto('/register');
  await page.getByLabel('Nama lengkap').fill('Warga Uji');
  await page.getByLabel('Email').fill('uji.pesan@example.com');
  await page.getByLabel('Password (minimal 8 karakter)').fill('sandi-uji-123');
  await page.getByLabel('Ulangi password').fill('sandi-uji-123');
  await page.getByLabel('RT', { exact: true }).selectOption('RT001');
  await page.getByLabel('RW', { exact: true }).selectOption('RW001');
  await page.getByLabel('Jenis kelamin').selectOption('laki_laki');
  await page.getByRole('button', { name: 'Daftar' }).click();
}

async function masuk(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Email').fill('uji.pesan@example.com');
  await page.getByLabel('Password').fill('sandi-uji-123');
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
}

const peringatan = (page: Page) => page.getByRole('alert').filter({ hasText: /\S/ });

test('server tidak terjangkau: daftar dan masuk menyebut sebabnya, bukan "password salah"', async ({ page }) => {
  pantau(page);
  await page.route('**/api/auth/**', (r) => r.abort());
  await daftar(page);
  await expect(peringatan(page)).toContainText('Tidak bisa terhubung ke server LaporIn');
  await masuk(page);
  await expect(peringatan(page)).toContainText('Tidak bisa terhubung ke server LaporIn');
});

test('server rusak atau alamatnya salah: pesan menyebut server, bukan isian pengguna', async ({ page }) => {
  pantau(page);
  for (const status of [404, 502]) {
    await page.route('**/api/auth/**', (r) => r.fulfill({ status, json: { message: 'Application not found' } }));
    await daftar(page);
    await expect(peringatan(page)).toContainText('Server LaporIn sedang bermasalah');
    await masuk(page);
    await expect(peringatan(page)).toContainText('Server LaporIn sedang bermasalah');
    await page.unroute('**/api/auth/**');
  }
});

test('alasan dari server ditampilkan apa adanya', async ({ page }) => {
  pantau(page);
  await page.route('**/api/auth/register', (r) => r.fulfill({ status: 400, json: { error: 'Email sudah terdaftar' } }));
  await daftar(page);
  await expect(peringatan(page)).toHaveText('Email sudah terdaftar');
});
