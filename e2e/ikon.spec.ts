import { test, expect } from '@playwright/test';

test('ikon tab dan ikon layar utama tersedia', async ({ page, request }) => {
  await page.goto('/login');
  const alamat = await page.locator('link[rel="icon"], link[rel="apple-touch-icon"]').evaluateAll((els) => els.map((e) => e.getAttribute('href')!));
  expect(alamat.join(' ')).toMatch(/favicon\.ico.*icon\.png.*apple-icon\.png/);
  for (const href of alamat) expect((await request.get(href)).headers()['content-type'], href).toMatch(/^image\//);
});
