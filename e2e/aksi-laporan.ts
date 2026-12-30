import { expect, type Page } from '@playwright/test';

export const statusLaporan = (page: Page) => page.getByRole('status', { name: 'Status laporan', exact: true });

export async function bukaAksi(page: Page, aksi: string) {
  await page.getByRole('button', { name: aksi, exact: true }).click();
  const dialog = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: aksi, exact: true }) });
  await expect(dialog).toBeVisible();
  return dialog;
}

/** PNG 1x1 kecil untuk menguji unggahan foto bukti dari browser. */
const FOTO_BUKTI = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

export async function unggahBukti(page: Page) {
  const dialog = await bukaAksi(page, 'Sudah dikerjakan');
  const kirim = dialog.getByRole('button', { name: 'Kirim', exact: true });
  await expect(kirim).toBeDisabled();
  await expect(dialog.getByText('Pilih foto bukti', { exact: true })).toBeVisible();
  await dialog.locator('input[type="file"]').setInputFiles({ name: 'bukti.png', mimeType: 'image/png', buffer: FOTO_BUKTI });
  await expect(dialog.getByRole('img', { name: 'Preview foto bukti' })).toBeVisible();
  await kirim.click();
}
