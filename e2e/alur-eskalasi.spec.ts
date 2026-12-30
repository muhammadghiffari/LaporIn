import { test, expect, type Browser, type Page, type APIRequestContext } from '@playwright/test';
import { bukaAksi, statusLaporan, unggahBukti } from './aksi-laporan';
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

  // Admin RW dapat melihat laporan, tetapi belum dapat bertindak sebelum eskalasi.
  const adminRw = await masukUi(browser, 'admin.rw');
  await adminRw.goto(`/reports/${id}`);
  await expect(statusLaporan(adminRw)).toHaveText('Menunggu');
  await expect(adminRw.getByRole('button', { name: 'Terima', exact: true })).toHaveCount(0);
  await expect(adminRw.getByRole('button', { name: 'Teruskan ke RW', exact: true })).toHaveCount(0);

  const ketua = await masukUi(browser, 'ketua1');
  await ketua.goto(`/reports/${id}`);
  await expect(ketua.getByRole('heading', { name: 'Lampu jalan mati di Gang Melati' })).toBeVisible();
  const terima = await bukaAksi(ketua, 'Terima');
  await terima.getByRole('button', { name: 'Kirim', exact: true }).click();
  await expect(statusLaporan(ketua)).toHaveText('Diproses');

  const eskalasi = await bukaAksi(ketua, 'Teruskan ke RW');
  await eskalasi.getByRole('textbox', { name: 'Catatan (wajib)', exact: true }).fill('Perlu bantuan RW untuk ganti lampu besar');
  await eskalasi.getByRole('button', { name: 'Teruskan ke RW', exact: true }).click();
  await expect(statusLaporan(ketua).locator('..').getByText('Diteruskan ke RW', { exact: true })).toBeVisible();
  await expect(statusLaporan(ketua)).toHaveText('Diproses');

  const pengurus = await masukUi(browser, 'pengurus1');
  await pengurus.goto(`/reports/${id}`);
  await expect(statusLaporan(pengurus)).toHaveText('Diproses');
  await expect(pengurus.getByRole('button', { name: 'Terima', exact: true })).toHaveCount(0);
  await expect(pengurus.getByRole('button', { name: 'Sudah beres', exact: true })).toHaveCount(0);
  await unggahBukti(pengurus);
  await expect(statusLaporan(pengurus)).toHaveText('Menunggu verifikasi');
  await pengurus.getByRole('button', { name: 'Lihat foto bukti', exact: true }).click();
  const bukti = pengurus.getByRole('dialog');
  await expect(bukti.getByRole('img', { name: 'Foto bukti penyelesaian' })).toBeVisible();
  await bukti.getByRole('button', { name: 'Tutup foto bukti' }).click();

  await ketua.reload();
  const belumBeres = await bukaAksi(ketua, 'Belum beres');
  await belumBeres.getByRole('textbox', { name: 'Catatan (wajib)', exact: true }).fill('Lampu belum nyala, kabel putus');
  await belumBeres.getByRole('button', { name: 'Kirim', exact: true }).click();
  await expect(statusLaporan(ketua)).toHaveText('Diproses');

  await pengurus.reload();
  await unggahBukti(pengurus);
  await expect(statusLaporan(pengurus)).toHaveText('Menunggu verifikasi');

  await adminRw.reload();
  const sudahBeres = await bukaAksi(adminRw, 'Sudah beres');
  await sudahBeres.getByRole('button', { name: 'Kirim', exact: true }).click();
  await expect(statusLaporan(adminRw)).toHaveText('Selesai');

  // 9. Warga melihat status "Selesai" dan penanda "Diteruskan ke RW", tanpa tombol aksi
  const warga = await masukUi(browser, 'warga1');
  await warga.goto(`/reports/${id}`);
  await expect(warga.getByRole('heading', { name: 'Lampu jalan mati di Gang Melati' })).toBeVisible();
  await expect(statusLaporan(warga)).toHaveText('Selesai');
  await expect(statusLaporan(warga).locator('..').getByText('Diteruskan ke RW', { exact: true })).toBeVisible();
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
});

/**
 * Cek peran: pengurus tidak melihat "Terima"/"Sudah beres"
 * (sudah tertest di alur utama, tapi test terpisah untuk kejelasan)
 */
test('pengurus tidak melihat tombol Terima dan Sudah beres', async ({ browser, request }) => {
  const id = await buatLaporan(request, 'warga3');
  const pengurus = await masukUi(browser, 'pengurus1');
  await pengurus.goto(`/reports/${id}`);
  await expect(statusLaporan(pengurus)).toHaveText('Menunggu');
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
  await expect(statusLaporan(adminRw)).toHaveText('Menunggu');
  await expect(adminRw.getByRole('button', { name: 'Terima', exact: true })).toHaveCount(0);
  await expect(adminRw.getByRole('button', { name: 'Tolak', exact: true })).toHaveCount(0);
  await expect(adminRw.getByRole('button', { name: 'Teruskan ke RW', exact: true })).toHaveCount(0);
  await expect(adminRw.getByRole('button', { name: 'Sudah dikerjakan', exact: true })).toHaveCount(0);
  await expect(adminRw.getByRole('button', { name: 'Sudah beres', exact: true })).toHaveCount(0);
  await expect(adminRw.getByRole('button', { name: 'Belum beres', exact: true })).toHaveCount(0);
});
