import { test, expect } from '@playwright/test';
import { pantau, tanpaGalat } from './galat';

test.afterEach(tanpaGalat);

// Di database baru hanya ada admin, jadi ia harus bisa menyetujui pendaftar dari web.
test('admin menyetujui pendaftar baru dari dashboard', async ({ page }) => {
  pantau(page);
  const email = 'pendaftar.uji@example.com';
  const sandi = process.env.E2E_PASSWORD!;
  const daftar = await page.request.post('http://127.0.0.1:3011/api/auth/register', {
    data: { email, password: sandi, name: 'Pendaftar Uji', rt_rw: 'RT001/RW001' },
  });
  expect(daftar.ok()).toBe(true);

  await page.goto('/login');
  await page.getByLabel('Email').fill('admin@example.com');
  await page.getByLabel('Password').fill(sandi);
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await page.waitForURL('**/dashboard');

  await expect(page.getByRole('heading', { name: 'Verifikasi Warga' })).toBeVisible();
  await expect(page.getByText(email)).toBeVisible();
  await page.getByRole('button', { name: 'Setujui', exact: true }).first().click();
  await page.getByRole('button', { name: 'Setujui', exact: true }).last().click();
  await expect(page.getByText(/berhasil diverifikasi/).first()).toBeVisible();
});
