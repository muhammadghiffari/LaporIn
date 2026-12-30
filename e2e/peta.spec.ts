import { test, expect, type Page } from '@playwright/test';
import { pantau, tanpaGalat } from './galat';

test.afterEach(tanpaGalat);

// Test tidak memanggil server OpenStreetMap: kotaknya diganti gambar 1 piksel.
const KOTAK = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

async function bukaPeta(page: Page, akun: string) {
  pantau(page);
  const kotak: string[] = [];
  await page.route('https://tile.openstreetmap.org/**', (r) => { kotak.push(r.request().url()); return r.fulfill({ contentType: 'image/png', body: KOTAK }); });
  await page.goto('/login');
  await page.getByLabel('Email').fill(`${akun}@example.com`);
  await page.getByLabel('Password').fill(process.env.E2E_PASSWORD!);
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await page.waitForURL('**/dashboard');
  const data = page.waitForResponse((r) => r.url().includes('/api/reports/map') && r.request().method() === 'GET');
  await page.goto('/admin/peta-laporan');
  const isi = await (await data).json();
  const berkoordinat = (isi.reportsWithCoords ?? isi.reports).filter((l: { lat?: number; lng?: number }) => l.lat && l.lng).length;
  await expect(page.locator('.leaflet-container')).toBeVisible();
  return { kotak, berkoordinat };
}

test('peta OpenStreetMap: penanda laporan, rinciannya, dan pencarian tempat', async ({ page }) => {
  const { kotak, berkoordinat } = await bukaPeta(page, 'admin');
  expect(berkoordinat).toBeGreaterThan(0);
  await expect(page.locator('path.pin-laporan')).toHaveCount(berkoordinat);
  await expect(page.getByRole('link', { name: 'OpenStreetMap' })).toBeVisible();
  await expect.poll(() => kotak.length).toBeGreaterThan(0);

  await page.locator('path.pin-laporan').first().dispatchEvent('click');
  await expect(page.locator('.leaflet-popup').getByRole('button', { name: /Detail/ })).toBeVisible();

  let ditemukan = true;
  await page.route('https://nominatim.openstreetmap.org/search**', (r) => r.fulfill({ json: ditemukan ? [{ lat: '-6.1754', lon: '106.8272', display_name: 'Balai Contoh, Jakarta' }] : [] }));
  await page.getByLabel('Cari kelurahan atau kecamatan').fill('balai contoh');
  await page.getByLabel('Cari kelurahan atau kecamatan').press('Enter');
  await expect(page.getByText('Lokasi ditemukan: Balai Contoh')).toBeVisible();
  ditemukan = false;
  await page.getByLabel('Cari kelurahan atau kecamatan').press('Enter');
  await expect(page.getByText('Lokasi tidak ditemukan')).toBeVisible();
});

test('peta: ketua RT menyetel titik pusat wilayah dengan mengeklik peta', async ({ page }) => {
  await bukaPeta(page, 'ketua1');
  let terkirim: { latitude: number; longitude: number; radius: number } | undefined;
  // Tidak disimpan sungguhan, supaya batas wilayah untuk test lain tidak berubah.
  await page.route('**/api/reports/admin/rt-rw/set-location', (r) => { terkirim = r.request().postDataJSON(); return r.fulfill({ json: { success: true } }); });
  await page.getByRole('button', { name: 'Edit Lokasi & Radius' }).click();
  const peta = page.locator('.leaflet-container');
  const { width, height } = (await peta.boundingBox())!;
  const sebelum = await page.getByText(/^-6\.\d+, 106\.\d+$/).textContent();
  await peta.click({ position: { x: width * 0.6, y: height * 0.6 } });
  await expect(page.getByText(/^-6\.\d+, 106\.\d+$/)).not.toHaveText(sebelum!);
  await page.getByRole('button', { name: 'Simpan Perubahan' }).click();
  await expect(page.getByText('Lokasi RT/RW berhasil di-set')).toBeVisible();
  expect(terkirim!.latitude).toBeCloseTo(-6.175, 1);
  expect(terkirim!.radius).toBe(300);
});

test('peta di ponsel: panel tidak saling menutupi, tombol kembali bisa ditekan, peta terlihat', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await bukaPeta(page, 'admin');
  /** true bila titik tengah tombol tertutup elemen lain. */
  const tertutup = (nama: RegExp) => page.getByRole('button', { name: nama }).evaluate((tombol) => {
    const k = tombol.getBoundingClientRect();
    return !tombol.contains(document.elementFromPoint(k.x + k.width / 2, k.y + k.height / 2));
  });
  await page.waitForTimeout(600); // panel selesai menutup
  expect(await tertutup(/Kembali/), 'tombol kembali').toBe(false);
  // Tengah layar adalah peta, bukan panel.
  expect(await page.evaluate(() => Boolean(document.elementFromPoint(195, 420)?.closest('.leaflet-container')))).toBe(true);
  await page.getByRole('button', { name: 'Buka kontrol peta' }).click();
  await expect(page.getByLabel('Cari kelurahan atau kecamatan')).toBeVisible();
  await page.waitForTimeout(600);
  expect(await tertutup(/Kembali/), 'tombol kembali saat panel terbuka').toBe(false);
  expect(await tertutup(/^Cari$/), 'tombol cari').toBe(false);
});

test('meninggalkan peta saat masih memperbesar tidak menimbulkan kesalahan', async ({ page }) => {
  await bukaPeta(page, 'admin');
  await page.waitForTimeout(800);
  await page.locator('.leaflet-control-zoom-in').click();
  await page.getByRole('button', { name: /Kembali ke Dashboard/ }).click();
  await page.waitForURL('**/dashboard');
  await page.waitForTimeout(600); // animasi zoom berakhir 250 ms sesudah dimulai
});
