import { test, expect, type Browser, type Page, type APIRequestContext } from '@playwright/test';
import { pantau, tanpaGalat } from './galat';

const API = 'http://127.0.0.1:3011/api';
const SANDI = process.env.E2E_PASSWORD!;

/** Login lewat API, kembalikan header Authorization. */
async function masukApi(request: APIRequestContext, akun: string) {
  const r = await request.post(`${API}/auth/login`, { data: { email: `${akun}@example.com`, password: SANDI } });
  expect(r.ok()).toBe(true);
  return { Authorization: `Bearer ${(await r.json()).token}` };
}

/** Buat laporan lewat API sebagai warga, kembalikan ID laporan. */
async function buatLaporan(request: APIRequestContext, warga: string): Promise<number> {
  const headers = await masukApi(request, warga);
  const r = await request.post(`${API}/reports`, {
    headers,
    data: {
      title: 'Lampu jalan mati di Gang Melati',
      description: 'Tiga lampu jalan di Gang Melati mati sejak kemarin malam, gelap gulita.',
      location: 'Gang Melati RT001/RW001',
      category: 'infrastruktur',
      urgency: 'medium',
    },
  });
  expect(r.ok()).toBe(true);
  return (await r.json()).id;
}

/** Login lewat UI, kembalikan page. */
async function masukUi(browser: Browser, akun: string): Promise<Page> {
  const page = pantau(await (await browser.newContext()).newPage());
  await page.goto('/login');
  await page.getByLabel('Email').fill(`${akun}@example.com`);
  await page.getByLabel('Password').fill(SANDI);
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await page.waitForURL('**/dashboard');
  return page;
}

/** PNG 1x1 untuk foto bukti. */
const FOTO_BUKTI = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

test.afterEach(tanpaGalat);

/**
 * Alur eskalasi penuh:
 * warga buat laporan → ketua RT "Terima" → "Teruskan ke RW" + catatan
 * → pengurus "Sudah dikerjakan" + foto → ketua RT "Belum beres" + alasan
 * → pengurus "Sudah dikerjakan" lagi + foto → admin RW "Sudah beres"
 * → warga lihat "Selesai" + badge "Diteruskan ke RW", tanpa tombol aksi.
 * Tambahan: pengurus tidak lihat "Terima"/"Sudah beres"; admin RW tidak lihat tombol sebelum diteruskan.
 * Catatan tahan-ubah valid di akhir (GET /reports/:id/verify).
 */
test('alur eskalasi penuh lewat UI detail laporan', async ({ browser, request }) => {
  // 1. Warga membuat laporan lewat API
  const id = await buatLaporan(request, 'warga1');

  // 2. Ketua RT membuka detail, klik "Terima"
  const ketua = await masukUi(browser, 'ketua1');
  await ketua.goto(`/reports/${id}`);
  await expect(ketua.getByRole('heading', { name: 'Lampu jalan mati di Gang Melati' })).toBeVisible();
  await expect(ketua.getByRole('button', { name: 'Terima', exact: true })).toBeVisible();
  await ketua.getByRole('button', { name: 'Terima', exact: true }).click();
  await expect(ketua.getByText('Sedang Diproses', { exact: true })).toBeVisible();

  // 3. Ketua RT klik "Teruskan ke RW", isi catatan, kirim
  await expect(ketua.getByRole('button', { name: 'Teruskan ke RW', exact: true })).toBeVisible();
  await ketua.getByRole('button', { name: 'Teruskan ke RW', exact: true }).click();
  await expect(ketua.getByRole('dialog').getByLabel('Catatan', { exact: true })).toBeVisible();
  await ketua.getByRole('dialog').getByLabel('Catatan', { exact: true }).fill('Perlu bantuan RW untuk ganti lampu besar');
  await ketua.getByRole('dialog').getByRole('button', { name: 'Teruskan ke RW', exact: true }).click();
  await expect(ketua.getByText('Diteruskan ke RW')).toBeVisible(); // badge ungu
  await expect(ketua.getByText('Menunggu Verifikasi', { exact: true })).toBeVisible();

  // 4. Admin RW seharusnya TIDAK melihat tombol aksi sebelum diteruskan (sudah diteruskan, jadi sekarang boleh)
  // Cek sebelum escalate: admin RW tidak boleh melihat tombol escalate/accept
  // (Kita sudah escalate, jadi lewati cek ini di sini. Cek di bawah pakah admin RW boleh verify_done)

  // 5. Pengurus membuka detail, klik "Sudah dikerjakan", unggah foto, kirim
  const pengurus = await masukUi(browser, 'pengurus1');
  await pengurus.goto(`/reports/${id}`);
  await expect(pengurus.getByRole('heading', { name: 'Lampu jalan mati di Gang Melati' })).toBeVisible();
  await expect(pengurus.getByRole('button', { name: 'Sudah dikerjakan', exact: true })).toBeVisible();
  // Pengurus TIDAK boleh melihat "Terima" dan "Sudah beres"
  await expect(pengurus.getByRole('button', { name: 'Terima', exact: true })).toHaveCount(0);
  await expect(pengurus.getByRole('button', { name: 'Sudah beres', exact: true })).toHaveCount(0);
  await pengurus.getByRole('button', { name: 'Sudah dikerjakan', exact: true }).click();
  await expect(pengurus.getByRole('dialog').getByLabel('Foto bukti', { exact: true })).toBeVisible();
  await pengurus.getByRole('dialog').getByLabel('Foto bukti', { exact: true }).setInputFiles({
    name: 'bukti.png',
    mimeType: 'image/png',
    buffer: FOTO_BUKTI,
  });
  await pengurus.getByRole('dialog').getByRole('button', { name: 'Sudah dikerjakan', exact: true }).click();
  await expect(pengurus.getByText('Menunggu Verifikasi', { exact: true })).toBeVisible();
  await expect(pengurus.getByText('Foto bukti tersimpan')).toBeVisible();

  // 6. Ketua RT klik "Belum beres", isi alasan
  await ketua.reload();
  await expect(ketua.getByRole('button', { name: 'Belum beres', exact: true })).toBeVisible();
  await ketua.getByRole('button', { name: 'Belum beres', exact: true }).click();
  await expect(ketua.getByRole('dialog').getByLabel('Catatan', { exact: true })).toBeVisible();
  await ketua.getByRole('dialog').getByLabel('Catatan', { exact: true }).fill('Lampu belum nyala, kabel putus');
  await ketua.getByRole('dialog').getByRole('button', { name: 'Kirim', exact: true }).click();
  await expect(ketua.getByText('Sedang Diproses', { exact: true })).toBeVisible();

  // 7. Pengurus "Sudah dikerjakan" lagi dengan foto
  await pengurus.reload();
  await expect(pengurus.getByRole('button', { name: 'Sudah dikerjakan', exact: true })).toBeVisible();
  await pengurus.getByRole('button', { name: 'Sudah dikerjakan', exact: true }).click();
  await pengurus.getByRole('dialog').getByLabel('Foto bukti', { exact: true }).setInputFiles({
    name: 'bukti2.png',
    mimeType: 'image/png',
    buffer: FOTO_BUKTI,
  });
  await pengurus.getByRole('dialog').getByRole('button', { name: 'Sudah dikerjakan', exact: true }).click();
  await expect(pengurus.getByText('Menunggu Verifikasi', { exact: true })).toBeVisible();

  // 8. Admin RW membuka detail dan klik "Sudah beres"
  const adminRw = await masukUi(browser, 'admin.rw');
  await adminRw.goto(`/reports/${id}`);
  await expect(adminRw.getByRole('heading', { name: 'Lampu jalan mati di Gang Melati' })).toBeVisible();
  await expect(adminRw.getByRole('button', { name: 'Sudah beres', exact: true })).toBeVisible();
  await adminRw.getByRole('button', { name: 'Sudah beres', exact: true }).click();
  await expect(adminRw.getByText('Selesai', { exact: true })).toBeVisible();

  // 9. Warga melihat status "Selesai" dan penanda "Diteruskan ke RW", tanpa tombol aksi
  const warga = await masukUi(browser, 'warga1');
  await warga.goto(`/reports/${id}`);
  await expect(warga.getByRole('heading', { name: 'Lampu jalan mati di Gang Melati' })).toBeVisible();
  await expect(warga.getByText('Selesai', { exact: true })).toBeVisible();
  await expect(warga.getByText('Diteruskan ke RW')).toBeVisible();
  // Tidak ada tombol aksi apa pun
  await expect(warga.getByRole('button', { name: 'Terima', exact: true })).toHaveCount(0);
  await expect(warga.getByRole('button', { name: 'Tolak', exact: true })).toHaveCount(0);
  await expect(warga.getByRole('button', { name: 'Teruskan ke RW', exact: true })).toHaveCount(0);
  await expect(warga.getByRole('button', { name: 'Sudah dikerjakan', exact: true })).toHaveCount(0);
  await expect(warga.getByRole('button', { name: 'Sudah beres', exact: true })).toHaveCount(0);
  await expect(warga.getByRole('button', { name: 'Belum beres', exact: true })).toHaveCount(0);
  await expect(warga.getByRole('button', { name: 'Batalkan Laporan', exact: true })).toHaveCount(0);

  // 10. Catatan tahan-ubah tetap valid (GET /reports/:id/verify)
  const headers = await masukApi(request, 'admin');
  const ver = await request.get(`${API}/reports/${id}/verify`, { headers });
  expect(ver.ok()).toBe(true);
  const verJson = await ver.json();
  expect(verJson.valid).toBe(true);

  // 11. Cek tambahan: admin RW TIDAK melihat tombol aksi SEBELUM laporan diteruskan
  // Buat laporan baru, cek admin RW sebelum escalate
  const id2 = await buatLaporan(request, 'warga2');
  const adminRw2 = await masukUi(browser, 'admin.rw');
  await adminRw2.goto(`/reports/${id2}`);
  // Status pending, belum diteruskan: admin RW tidak boleh melihat tombol accept/verify
  await expect(adminRw2.getByRole('button', { name: 'Terima', exact: true })).toHaveCount(0);
  await expect(adminRw2.getByRole('button', { name: 'Sudah beres', exact: true })).toHaveCount(0);
  await expect(adminRw2.getByRole('button', { name: 'Belum beres', exact: true })).toHaveCount(0);
  // Hanya link "Kembali ke Daftar"
  await expect(adminRw2.getByRole('link', { name: 'Kembali ke Daftar' })).toBeVisible();
});

/**
 * Cek peran: pengurus tidak melihat "Terima"/"Sudah beres"
 * (sudah tertest di alur utama, tapi test terpisah untuk kejelasan)
 */
test('pengurus tidak melihat tombol Terima dan Sudah beres', async ({ browser, request }) => {
  const id = await buatLaporan(request, 'warga3');
  const pengurus = await masukUi(browser, 'pengurus1');
  await pengurus.goto(`/reports/${id}`);
  await expect(pengurus.getByRole('button', { name: 'Terima', exact: true })).toHaveCount(0);
  await expect(pengurus.getByRole('button', { name: 'Sudah beres', exact: true })).toHaveCount(0);
  // Pengurus hanya boleh lihat "Sudah dikerjakan" saat status in_progress
  // (status awal pending, jadi belum muncul)
});

/**
 * Cek peran: admin RW tidak melihat tombol aksi sebelum laporan diteruskan
 */
test('admin RW tidak melihat tombol aksi sebelum laporan diteruskan', async ({ browser, request }) => {
  const id = await buatLaporan(request, 'warga4');
  const adminRw = await masukUi(browser, 'admin.rw');
  await adminRw.goto(`/reports/${id}`);
  await expect(adminRw.getByRole('button', { name: 'Terima', exact: true })).toHaveCount(0);
  await expect(adminRw.getByRole('button', { name: 'Tolak', exact: true })).toHaveCount(0);
  await expect(adminRw.getByRole('button', { name: 'Teruskan ke RW', exact: true })).toHaveCount(0);
  await expect(adminRw.getByRole('button', { name: 'Sudah dikerjakan', exact: true })).toHaveCount(0);
  await expect(adminRw.getByRole('button', { name: 'Sudah beres', exact: true })).toHaveCount(0);
  await expect(adminRw.getByRole('button', { name: 'Belum beres', exact: true })).toHaveCount(0);
});