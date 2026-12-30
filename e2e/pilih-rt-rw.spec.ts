import { test, expect } from '@playwright/test';
import { pantau } from './galat';

test('super admin membuat ketua RT dengan memilih RT dan RW, tanpa mengetik', async ({ browser }) => {
  const page = pantau(await (await browser.newContext()).newPage());
  await page.goto('/login');
  await page.getByLabel('Email').fill('admin@example.com');
  await page.getByLabel('Password').fill(process.env.E2E_PASSWORD!);
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await page.waitForURL('**/dashboard');
  await page.goto('/pengguna');
  await page.getByRole('button', { name: 'Buat User Baru' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Nama Lengkap').fill('Ketua Pilihan Contoh');
  await dialog.getByLabel('Email').fill('ketua.pilihan@example.com');
  await dialog.getByLabel('Password').fill('sandi-uji-123');
  await dialog.getByRole('combobox', { name: /^Role/ }).click();
  await page.getByRole('option', { name: 'Ketua RT' }).click();

  // Baru memilih separuh: ditolak dengan pesan yang jelas, bukan disimpan setengah.
  await dialog.getByLabel('RT', { exact: true }).selectOption('RT007');
  await dialog.getByRole('button', { name: 'Buat User' }).click();
  await expect(dialog.getByText('Pilih RT dan RW.')).toBeVisible();

  await dialog.getByLabel('RW', { exact: true }).selectOption('RW013');
  const dibuat = page.waitForResponse((r) => r.url().endsWith('/api/auth/users') && r.request().method() === 'POST');
  await dialog.getByRole('button', { name: 'Buat User' }).click();
  const jawaban = await dibuat;
  expect(jawaban.ok()).toBe(true);
  expect(jawaban.request().postDataJSON()).toMatchObject({ rt_rw: 'RT007/RW013' });
});
