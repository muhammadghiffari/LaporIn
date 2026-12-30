import { randomBytes } from 'node:crypto';
import { test, expect, type Browser, type Page, type APIRequestContext } from '@playwright/test';
import { bukaAksi, statusLaporan, unggahBukti } from './aksi-laporan';
import { pantau, tanpaGalat } from './galat';

const API = 'http://127.0.0.1:3011/api';
const SANDI = process.env.E2E_PASSWORD!;

const PESAN = 'tolong buatkan laporan lampu jalan mati di gang melati contoh';
const JUDUL = 'Lampu Jalan Mati di Gang Melati Contoh'; // jawaban tetap model tiruan

const model = (keadaan: 'mati' | 'hidup') => fetch(`http://127.0.0.1:3012/${keadaan}`);
test.beforeEach(() => model('hidup'));
test.afterEach(tanpaGalat);

/** Login lewat API, kembalikan header Authorization. */
async function masukApi(request: APIRequestContext, akun: string) {
  const r = await request.post(`${API}/auth/login`, { data: { email: `${akun}@example.com`, password: SANDI } });
  expect(r.ok()).toBe(true);
  return { Authorization: `Bearer ${(await r.json()).token}` };
}

async function masuk(browser: Browser, akun: string): Promise<Page> {
  const page = pantau(await (await browser.newContext()).newPage());
  await page.goto('/login');
  await page.getByLabel('Email').fill(`${akun}@example.com`);
  await page.getByLabel('Password').fill(process.env.E2E_PASSWORD!);
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await page.waitForURL('**/dashboard');
  return page;
}

/** `GAMBAR=1 npm run e2e` memperbarui gambar di README. */
const gambar = async (page: Page, nama: string) => {
  if (!process.env.GAMBAR) return;
  await page.waitForTimeout(1000); // animasi selesai
  await page.screenshot({ path: `docs/screenshots/${nama}.png` });
};

async function chat(page: Page, pesan: string) {
  await page.getByRole('button', { name: 'Chat Asisten' }).click();
  await page.getByLabel('Ketik pesan').fill(pesan);
  await page.getByRole('button', { name: 'Kirim', exact: true }).click();
}

test('lapor lewat chat, petugas menindaklanjuti, warga melihat hasilnya, catatan cocok', async ({ browser }) => {
  const warga = await masuk(browser, 'warga1');
  await chat(warga, PESAN);
  await expect(warga.getByTitle('Kirim laporan', { exact: true })).toBeVisible();
  // Tidak ada tombol yang terpotong tepi panel.
  expect(await warga.locator('#chat-widget').evaluate((panel) => {
    const tepi = panel.getBoundingClientRect();
    return [...panel.querySelectorAll('button')].filter((b) => {
      const k = b.getBoundingClientRect();
      return k.left < tepi.left || k.right > tepi.right;
    }).map((b) => b.innerText || b.title);
  })).toEqual([]);
  await gambar(warga, 'chat');
  const dibuat = warga.waitForResponse((r) => r.url().endsWith('/api/reports') && r.request().method() === 'POST');
  await warga.getByTitle('Kirim laporan', { exact: true }).click();
  const jawaban = await dibuat;
  expect(jawaban.ok()).toBe(true);
  const { id } = await jawaban.json();
  const detail = `/reports/${id}`;
  await expect(warga.getByText('berhasil dikirim')).toBeVisible();
  await warga.getByRole('button', { name: 'Tutup chat' }).click();
  await warga.locator(`a[href="${detail}"]`).filter({ has: warga.getByRole('heading', { name: JUDUL, exact: true }) }).click();
  await expect(statusLaporan(warga)).toHaveText('Menunggu');
  await expect(warga.getByRole('heading', { name: 'Cocok dengan catatan', exact: true })).toBeVisible();
  for (const aksi of ['Terima', 'Sudah dikerjakan', 'Sudah beres']) {
    await expect(warga.getByRole('button', { name: aksi, exact: true })).toHaveCount(0);
  }

  const ketua = await masuk(browser, 'ketua1');
  await ketua.goto(detail);
  const terima = await bukaAksi(ketua, 'Terima');
  await terima.getByRole('button', { name: 'Kirim', exact: true }).click();
  await expect(statusLaporan(warga)).toHaveText('Diproses', { timeout: 25_000 });

  const pengurus = await masuk(browser, 'pengurus1');
  await pengurus.goto(detail);
  await expect(pengurus.getByRole('heading', { name: 'Cocok dengan catatan', exact: true })).toBeVisible();
  await gambar(pengurus, 'pengurus');
  await unggahBukti(pengurus);
  await expect(statusLaporan(warga)).toHaveText('Menunggu verifikasi', { timeout: 25_000 });

  await ketua.reload();
  const verifikasi = await bukaAksi(ketua, 'Sudah beres');
  await verifikasi.getByRole('button', { name: 'Kirim', exact: true }).click();
  await expect(statusLaporan(warga)).toHaveText('Selesai', { timeout: 25_000 });
  const catatan = warga.getByRole('region', { name: 'Catatan anti-ubah' });
  await expect(catatan.getByRole('heading', { name: 'Cocok dengan catatan', exact: true })).toBeVisible();
  await expect(catatan).toContainText('sama dengan 4 catatan');
  await gambar(warga, 'catatan');

  // Petugas RT lain membuka alamat laporan itu: ditolak.
  const petugasLain = await masuk(browser, 'pengurus2');
  await petugasLain.goto(warga.url());
  await expect(petugasLain.getByText('Laporan tidak ditemukan')).toBeVisible();
  await expect(petugasLain.getByText(JUDUL)).toHaveCount(0);
});

test('model mati: chat mengarahkan ke formulir dan laporan tetap terkirim', async ({ browser }) => {
  await model('mati');
  const warga = await masuk(browser, 'warga3');
  await chat(warga, 'halo, apa kabar?');
  await warga.getByRole('link', { name: 'Buka formulir' }).click();
  await warga.getByLabel('Judul Laporan').fill('Got mampet dekat balai');
  await warga.getByLabel('Deskripsi').fill('Air got meluap ke jalan setiap kali hujan turun.');
  await warga.getByRole('textbox', { name: 'Lokasi' }).fill('Balai Warga Contoh');
  await warga.getByRole('button', { name: /Kirim Laporan/ }).click();
  await expect(warga.getByRole('link', { name: 'Got mampet dekat balai' }).first()).toBeVisible();
});

test('ponsel 390 px dan papan ketik: masuk dan melapor tanpa tetikus, tidak ada halaman yang melebar', async ({ browser }) => {
  const page = pantau(await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage());
  const tab = async (nama: string) => {
    for (let i = 0; i < 80; i++) {
      await page.keyboard.press('Tab');
      const label = await page.evaluate(() => {
        const e = document.activeElement as HTMLInputElement | null;
        return e?.labels?.[0]?.innerText || e?.innerText || e?.getAttribute('aria-label') || '';
      });
      if (label.trim().startsWith(nama)) return;
    }
    throw new Error(`"${nama}" tidak bisa dicapai dengan Tab`);
  };
  await page.goto('/login');
  await expect(page.getByLabel('Email')).toBeVisible(); // halaman baru digambar setelah JavaScript dimuat
  await tab('Email'); await page.keyboard.type('warga5@example.com');
  await tab('Password'); await page.keyboard.type(process.env.E2E_PASSWORD!);
  await page.keyboard.press('Enter');
  await page.waitForURL('**/dashboard');
  await expect(page.getByLabel('Judul Laporan')).toBeVisible();
  await tab('Judul Laporan'); await page.keyboard.type('Pagar taman lepas');
  await tab('Deskripsi'); await page.keyboard.type('Pagar taman bermain lepas dan ujungnya tajam.');
  await tab('Lokasi'); await page.keyboard.type('Taman Contoh');
  await tab('Kirim Laporan'); await page.keyboard.press('Enter');
  await expect(page.getByRole('link', { name: 'Pagar taman lepas' }).first()).toBeVisible();

  for (const alamat of ['/dashboard', '/laporan', '/reports/1', '/pengaturan', '/login', '/register']) {
    await page.goto(alamat);
    await page.waitForLoadState('networkidle');
    expect(await page.evaluate(() => document.documentElement.scrollWidth), alamat).toBeLessThanOrEqual(390);
  }
});

const tokenDi = (page: Page) => page.evaluate(() => localStorage.getItem('token')!);

test('chat dengan empat foto besar tetap berjalan, dan pesan batas dari server terlihat', async ({ browser }) => {
  const page = await masuk(browser, 'warga9');
  const badan: { ukuran: number; foto: number }[] = [];
  page.on('request', (r) => {
    if (!r.url().endsWith('/api/chat') || r.method() !== 'POST') return;
    const isi = r.postData()!;
    badan.push({ ukuran: isi.length, foto: isi.split('data:image/').length - 1 });
  });
  // Gambar acak 1160 x 1160 tanpa kompresi, sekitar 4 MB.
  const bmp = randomBytes(54 + 1160 * 1160 * 3).fill(0, 0, 54);
  bmp.write('BM');
  for (const [nilai, letak] of [[bmp.length, 2], [54, 10], [40, 14], [1160, 18], [1160, 22], [0x180001, 26]]) bmp.writeUInt32LE(nilai, letak);

  await page.getByRole('button', { name: 'Chat Asisten' }).click();
  const jawaban = page.locator('#chat-widget').getByText('Jawaban tetap dari model tiruan.');
  for (const [i, foto] of [true, true, true, true, false].entries()) {
    if (foto) await page.locator('#chat-widget input[type=file]').setInputFiles({ name: 'acak.bmp', mimeType: 'image/bmp', buffer: bmp });
    await page.getByLabel('Ketik pesan').fill(`halo ${i}`);
    await page.getByRole('button', { name: 'Kirim', exact: true }).click();
    await expect(jawaban).toHaveCount(i + 1);
  }
  expect(badan.map((b) => b.foto)).toEqual([1, 2, 2, 2, 1]); // hanya tiga pesan terakhir, jawaban asisten ikut dihitung
  expect(Math.max(...badan.map((b) => b.ukuran))).toBeLessThan(5_000_000);

  await page.route('**/api/chat', (r) => r.fulfill({ status: 429, json: { error: 'Terlalu banyak percobaan.' } }));
  await page.getByLabel('Ketik pesan').fill('halo lagi');
  await page.getByRole('button', { name: 'Kirim', exact: true }).click();
  await expect(page.getByText('Terlalu banyak percobaan.')).toBeVisible();
});

test('jawaban 401 untuk token lama tidak mengeluarkan sesi yang baru', async ({ browser }) => {
  const page = await masuk(browser, 'warga7');
  let lepas = () => {};
  const gerbang = new Promise<void>((ok) => { lepas = ok; });
  await page.route('**/api/reports**', async (r) => { await gerbang; await r.continue(); });
  const tertahan = page.waitForRequest('**/api/reports**');
  const ditolak = page.waitForResponse((r) => r.url().includes('/api/reports') && r.status() === 401);
  await tertahan;
  // Tab lain mengganti password: token lama mati, token baru tersimpan.
  const sandi = process.env.E2E_PASSWORD;
  const { token } = await (await page.request.patch(`${API}/auth/password`, {
    headers: { Authorization: `Bearer ${await tokenDi(page)}` },
    data: { currentPassword: sandi, newPassword: sandi },
  })).json();
  expect(typeof token).toBe('string');
  await page.evaluate((t) => localStorage.setItem('token', t), token);
  lepas();
  await ditolak;
  await page.waitForTimeout(1000);
  expect(await tokenDi(page) === token).toBe(true);
  expect(page.url()).toContain('/dashboard');

  // Token yang sedang dipakai ditolak: tetap keluar.
  await page.evaluate(() => localStorage.setItem('token', 'salah'));
  await page.reload();
  await page.waitForURL('**/login');
});

test('formulir akun yang sudah diubah admin lain ditolak dengan pesan', async ({ browser }) => {
  const page = await masuk(browser, 'admin');
  await page.goto('/pengguna');
  await page.getByPlaceholder(/Cari/i).first().fill('warga7@');
  const baris = page.getByRole('row').filter({ hasText: 'warga7@example.com' });
  await baris.getByRole('menuitem', { name: 'Edit' }).click();
  const headers = { Authorization: `Bearer ${await tokenDi(page)}` };
  const { data: [akun] } = await (await page.request.get(`${API}/auth/users?search=warga7@`, { headers })).json();
  const ubah = await page.request.put(`${API}/auth/users/${akun.id}`, { headers, data: { ...akun, role: 'pengurus' } });
  expect(ubah.status()).toBe(200);
  await page.getByRole('button', { name: 'Simpan Perubahan' }).click();
  await expect(page.getByRole('dialog').getByText(/baru saja diubah orang lain/)).toBeVisible();
  await page.getByRole('button', { name: 'Batal' }).click();
  await expect(baris.getByText('Pengurus')).toBeVisible(); // daftarnya sudah memuat peran yang baru

  // Hal yang sama bila admin lain memindahkan petugas ini ke RT lain.
  await baris.getByRole('menuitem', { name: 'Edit' }).click();
  const pindah = await page.request.put(`${API}/auth/users/${akun.id}`, { headers, data: { ...akun, role: 'pengurus', rt_rw: 'RT002/RW001' } });
  expect(pindah.status()).toBe(200);
  await page.getByRole('button', { name: 'Simpan Perubahan' }).click();
  await expect(page.getByRole('dialog').getByText(/baru saja diubah orang lain/)).toBeVisible();
});

test('daftar laporan mengambil halaman berikutnya sampai semua laporan ada', async ({ browser }) => {
  const page = await masuk(browser, 'pengurus1');
  const laporan = (id: number) => ({
    id, title: `Laporan halaman ${id}`, description: 'x', status: 'pending', urgency: 'low', category: 'lainnya', location: 'x', created_at: new Date().toISOString(),
  });
  // Laporan 1 terkirim dua kali: laporan baru di antara dua permintaan menggeser halaman.
  await page.route('**/api/reports?**', (r) => r.fulfill({
    json: { total: 3, data: new URL(r.request().url()).searchParams.get('offset') === '1' ? [laporan(1), laporan(2)] : [laporan(1)] },
  }));
  for (const alamat of ['/dashboard', '/laporan']) {
    await page.goto(alamat);
    await expect(page.getByText('Laporan halaman 2').first(), alamat).toBeVisible();
  }
});

test('antrean membuka detail laporan dan aksi mengikuti peran', async ({ browser, request }) => {
  const judul = 'Test antrean tombol';
  const r = await request.post(`${API}/reports`, {
    headers: await masukApi(request, 'warga1'),
    data: {
      title: judul,
      description: 'Test tombol aksi di antrean vs detail',
      location: 'Gang Test',
      category: 'infrastruktur',
      urgency: 'low',
    },
  });
  expect(r.ok()).toBe(true);
  const { id } = await r.json();
  const detail = `/reports/${id}`;

  const bukaDariAntrean = async (page: Page, alamat: string, label: string, status: string) => {
    await page.goto(alamat);
    const tautan = page.getByRole('link', { name: judul, exact: true });
    const baris = page.getByRole('row').filter({ has: tautan });
    await expect(tautan).toHaveAttribute('href', detail);
    await expect(baris.getByText(status, { exact: true })).toBeVisible();
    for (const aksi of ['Terima', 'Tolak', 'Teruskan ke RW', 'Sudah dikerjakan', 'Sudah beres', 'Belum beres']) {
      await expect(baris.getByRole('button', { name: aksi, exact: true })).toHaveCount(0);
    }
    // Tombol di sel aksi DataGrid MUI berperan menuitem.
    await baris.getByRole('menuitem', { name: label, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${detail}$`));
    await expect(statusLaporan(page)).toHaveText(status);
  };

  // Lebarkan viewport agar kolom aksi tidak tervirtualisasi di luar layar.
  const ketua = await masuk(browser, 'ketua1');
  await ketua.setViewportSize({ width: 1600, height: 900 });
  await bukaDariAntrean(ketua, '/dashboard', 'Buka', 'Menunggu');
  await expect(ketua.getByRole('button', { name: 'Teruskan ke RW', exact: true })).toBeVisible();
  const terima = await bukaAksi(ketua, 'Terima');
  await terima.getByRole('button', { name: 'Kirim', exact: true }).click();
  await expect(statusLaporan(ketua)).toHaveText('Diproses');
  await expect(ketua.getByRole('button', { name: 'Terima', exact: true })).toHaveCount(0);

  const pengurus = await masuk(browser, 'pengurus1');
  await pengurus.setViewportSize({ width: 1600, height: 900 });
  await bukaDariAntrean(pengurus, '/dashboard', 'Buka', 'Diproses');
  await bukaDariAntrean(pengurus, '/laporan', 'Lihat Detail', 'Diproses');
  await expect(pengurus.getByRole('button', { name: 'Sudah dikerjakan', exact: true })).toBeVisible();
  await expect(pengurus.getByRole('button', { name: 'Terima', exact: true })).toHaveCount(0);
  await expect(pengurus.getByRole('button', { name: 'Sudah beres', exact: true })).toHaveCount(0);
});

test('draf rahasia dari chat tetap rahasia di formulir dan sesudah diedit', async ({ browser }) => {
  const page = await masuk(browser, 'warga4');
  await chat(page, PESAN);
  const kirimDraf = page.getByTitle('Kirim laporan', { exact: true });
  await expect(kirimDraf).toBeVisible();

  await page.getByRole('button', { name: 'Tutup draf', exact: true }).click();
  await page.getByLabel('Ketik pesan').fill('Jadikan draf ini rahasia.');
  await page.getByRole('button', { name: 'Kirim', exact: true }).click();
  const bukaFormulir = page.getByRole('link', { name: 'Buka formulir' });
  await expect(bukaFormulir).toBeVisible();
  await expect(kirimDraf).toHaveCount(0);
  await bukaFormulir.click();

  await expect(page.getByLabel('Judul Laporan')).toHaveValue(JUDUL);
  await expect(page.locator('#isSensitive')).toBeChecked();
  const judul = 'Lampu gang perlu diperbaiki';
  await page.getByLabel('Judul Laporan').fill(judul);
  const terkirim = page.waitForResponse((r) => r.url().endsWith('/api/reports') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Kirim Laporan', exact: true }).click();
  const jawaban = await terkirim;
  expect(jawaban.ok()).toBe(true);
  expect(jawaban.request().postDataJSON()).toMatchObject({ title: judul, isSensitive: true });
});

test('mengadu di chat membuka modal draf yang bisa diubah lalu dikirim', async ({ browser }) => {
  const page = await masuk(browser, 'warga2');
  await chat(page, 'ada pohon tumbang di dekat pos ronda contoh');
  const modal = page.getByRole('dialog', { name: 'Periksa laporan Anda' });
  await expect(modal).toBeVisible();
  await expect(modal.getByLabel('Lokasi')).toHaveValue(/pos ronda/);

  // Ditutup tidak berarti hilang: ubahan tetap ada saat dibuka lagi, dan mengetik "kirim" tidak melewati ubahan itu.
  await modal.getByLabel('Judul').fill('Pohon tumbang menutup gang');
  await modal.getByRole('button', { name: 'Tutup draf', exact: true }).click();
  await expect(modal).toBeHidden();
  await page.getByLabel('Ketik pesan').fill('kirim');
  await page.getByRole('button', { name: 'Kirim', exact: true }).click();
  await expect(modal.getByLabel('Judul')).toHaveValue('Pohon tumbang menutup gang');

  const terkirim = page.waitForResponse((r) => r.url().endsWith('/api/reports') && r.request().method() === 'POST');
  await modal.getByTitle('Kirim laporan', { exact: true }).click();
  const jawaban = await terkirim;
  expect(jawaban.ok()).toBe(true);
  expect(jawaban.request().postDataJSON()).toMatchObject({ title: 'Pohon tumbang menutup gang' });
  await expect(modal).toBeHidden();
  await expect(page.getByText('berhasil dikirim')).toBeVisible();
});
