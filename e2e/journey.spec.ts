import { randomBytes } from 'node:crypto';
import { test, expect, type Browser, type Page } from '@playwright/test';
import { pantau, tanpaGalat } from './galat';

const PESAN = 'tolong buatkan laporan lampu jalan mati di gang melati contoh';
const JUDUL = 'Lampu Jalan Mati di Gang Melati Contoh'; // jawaban tetap model tiruan

const model = (keadaan: 'mati' | 'hidup') => fetch(`http://127.0.0.1:3012/${keadaan}`);
test.beforeEach(() => model('hidup'));
test.afterEach(tanpaGalat);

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
  await warga.getByTitle('Kirim laporan', { exact: true }).click();
  await expect(warga.getByText('berhasil dikirim')).toBeVisible();
  await warga.getByRole('button', { name: 'Tutup chat' }).click();
  await warga.getByRole('link', { name: JUDUL }).first().click();
  await warga.waitForURL('**/reports/*');
  await expect(warga.getByText('Cocok dengan catatan')).toBeVisible();
  await expect(warga.getByRole('button', { name: 'Mulai proses' })).toHaveCount(0);

  const petugas = await masuk(browser, 'pengurus1');
  await petugas.getByRole('link', { name: JUDUL }).first().click();
  await expect(petugas.getByText('Cocok dengan catatan')).toBeVisible();
  await gambar(petugas, 'pengurus');
  await petugas.getByRole('button', { name: 'Mulai proses' }).click();
  // Halaman warga ikut berubah tanpa dimuat ulang.
  await expect(warga.getByText('Sedang diproses', { exact: true }).filter({ visible: true }).first()).toBeVisible();
  await petugas.getByRole('button', { name: 'Tandai selesai' }).click();
  await expect(warga.getByText('Selesai', { exact: true }).filter({ visible: true }).first()).toBeVisible();
  await expect(warga.getByText('sama dengan 3 catatan')).toBeVisible();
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

const API = 'http://127.0.0.1:3011/api';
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

test('tombol ubah status di dashboard hanya untuk peran yang boleh memakainya', async ({ browser }) => {
  const pengurus = await masuk(browser, 'pengurus1');
  await expect(pengurus.getByLabel('Mulai Proses').first()).toBeVisible();
  const ketua = await masuk(browser, 'ketua1');
  // Keterangan ini baru tampil sesudah daftarnya dimuat, jadi hitungan nol di bawah tidak terlalu cepat.
  await expect(ketua.getByText('Hanya pengurus RT yang dapat mengubah status laporan')).toBeVisible();
  await expect(ketua.getByLabel('Mulai Proses')).toHaveCount(0);
});

test('draf rahasia dari chat tetap rahasia di formulir dan sesudah diedit', async ({ browser }) => {
  const page = await masuk(browser, 'warga4');
  const reportData = { title: 'Masalah keluarga contoh', description: 'Isi karangan untuk test', location: 'Gang Contoh', isSensitive: true };
  await page.route('**/api/chat', (r) => r.fulfill({ json: { reply: 'Ini drafnya', reportData } }));
  await chat(page, 'tolong buatkan laporan');
  await page.getByTitle('Edit draft laporan').click();
  await page.getByRole('button', { name: 'Simpan Perubahan' }).click();
  const terkirim = page.waitForRequest((r) => r.url().endsWith('/api/reports') && r.method() === 'POST');
  await page.getByTitle('Kirim laporan', { exact: true }).click();
  expect((await terkirim).postDataJSON()).toMatchObject({ title: reportData.title, isSensitive: true });
  await expect(page.getByLabel('Judul Laporan')).toHaveValue(reportData.title); // draf yang sama juga mengisi formulir
  await expect(page.locator('#isSensitive')).toBeChecked();
});
