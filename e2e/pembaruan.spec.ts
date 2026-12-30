import { test, expect } from '@playwright/test';
import { pantau, tanpaGalat } from './galat';

test.afterEach(tanpaGalat);

// Di hosting tanpa koneksi realtime, halaman laporan tetap harus mengikuti perubahan status.
test('tanpa koneksi realtime, status laporan tetap diperbarui sendiri', async ({ page }) => {
  pantau(page);
  await page.route('**/socket.io/**', (r) => r.abort());
  await page.routeWebSocket(/socket\.io/, (ws) => ws.close());
  const api = 'http://127.0.0.1:3011/api';
  const masuk = async (akun: string) => {
    const sandi = process.env.E2E_PASSWORD!;
    const r = await page.request.post(`${api}/auth/login`, { data: { email: `${akun}@example.com`, password: sandi } });
    return { Authorization: `Bearer ${(await r.json()).token}` };
  };
  const warga = await masuk('warga5');
  const dibuat = await page.request.post(`${api}/reports`, { headers: warga, data: { title: 'Uji pembaruan status', description: 'Laporan untuk menguji pembaruan.', location: 'Pos uji' } });
  const { id } = await dibuat.json();

  await page.goto('/login');
  await page.getByLabel('Email').fill('warga5@example.com');
  await page.getByLabel('Password').fill(process.env.E2E_PASSWORD!);
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await page.waitForURL('**/dashboard');
  await page.goto(`/reports/${id}`);
  await expect(page.getByRole('heading', { name: 'Uji pembaruan status' })).toBeVisible();
  const diproses = page.getByText('Sedang diproses').filter({ visible: true });
  await expect(diproses).toHaveCount(0);
  const ubah = await page.request.patch(`${api}/reports/${id}/status`, { headers: await masuk('pengurus1'), data: { status: 'in_progress' } });
  expect(ubah.ok()).toBe(true);
  await expect(diproses.first()).toBeVisible({ timeout: 25_000 });
});
