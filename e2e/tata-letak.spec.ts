import { test, expect } from '@playwright/test';

test('formulir daftar: semua kolom isian sama tinggi', async ({ page }) => {
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/register');
    await expect(page.getByLabel('Jenis kelamin')).toBeVisible();
    const tinggi = await page.locator('form input, form select').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
    expect(new Set(tinggi).size, `lebar ${width}: ${tinggi.join(', ')}`).toBe(1);
  }
});
