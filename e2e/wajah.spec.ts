import { readFileSync } from 'node:fs';
import { test, expect, type BrowserContextOptions, type Browser, type Page } from '@playwright/test';
import { pantau, tanpaGalat } from './galat';

declare global {
  interface Window { kamera: { diminta: number; jalur: MediaStreamTrack[]; orang: string; gagal: string; tahan: number } }
}

const SANDI = process.env.E2E_PASSWORD!;
const PONSEL = { viewport: { width: 390, height: 844 } };
const PETUNJUK = /^(Lihat lurus ke kamera|Putar kepala ke (kiri|kanan) Anda)$/;
// Kepala karangan, lihat README di folder itu.
const FOTO = Object.fromEntries(['a', 'b'].flatMap((orang) => ['depan', 'kiri', 'kanan'].map((arah) => [
  `${orang}-${arah}`, `data:image/jpeg;base64,${readFileSync(`backend/tests/fixtures/wajah/${orang}-${arah}.jpg`, 'base64')}`,
])));

/** Halaman dengan kamera tiruan: menampilkan kepala yang mengikuti petunjuk di layar. Kamera asli tidak pernah dibuka. */
async function buka(browser: Browser, pilihan: BrowserContextOptions = {}): Promise<Page> {
  const page = pantau(await (await browser.newContext(pilihan)).newPage());
  await page.addInitScript((foto) => {
    window.kamera = { diminta: 0, jalur: [], orang: 'a', gagal: '', tahan: 0 };
    const gambar = Object.fromEntries(Object.entries(foto).map(([nama, src]) => [nama, Object.assign(new Image(), { src })]));
    navigator.mediaDevices.getUserMedia = async (syarat) => {
      const { kamera } = window;
      kamera.diminta++;
      if (kamera.gagal) throw new DOMException('', kamera.gagal);
      await new Promise((lanjut) => setTimeout(lanjut, kamera.tahan));
      // Seperti kebanyakan browser: 640x480 bila halaman tidak meminta ukuran.
      const { width, height } = syarat!.video as { width?: { ideal: number }; height?: { ideal: number } };
      const [lebar, tinggi] = [width?.ideal ?? 640, height?.ideal ?? 480];
      const foto = tinggi * 2 / 3; // foto aslinya 320 px; bila dibesarkan lebih dari ini terlalu buram untuk dikenali
      const kanvas = Object.assign(document.createElement('canvas'), { width: lebar, height: tinggi });
      const lukis = () => {
        const arah = document.querySelector<HTMLElement>('[data-langkah]')?.dataset.langkah ?? 'depan';
        const kuas = kanvas.getContext('2d')!;
        kuas.fillStyle = '#ccd1d5'; // latar yang sama dengan fotonya
        kuas.fillRect(0, 0, lebar, tinggi);
        kuas.drawImage(gambar[`${kamera.orang}-${arah}`], (lebar - foto) / 2, (tinggi - foto) / 2, foto, foto);
      };
      lukis();
      setInterval(lukis, 40);
      const aliran = kanvas.captureStream();
      kamera.jalur.push(...aliran.getTracks());
      return aliran;
    };
  }, FOTO);
  return page;
}

async function masuk(page: Page, akun: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(`${akun}@example.com`);
  await masukPassword(page);
}
async function masukPassword(page: Page) {
  await page.getByLabel('Password').fill(SANDI);
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await page.waitForURL('**/dashboard');
}

const BACAAN_PERTAMA = { timeout: 30_000 }; // memuat model dulu; server juga memberi 30 detik
const kartu = (page: Page) => page.getByRole('region', { name: 'Masuk dengan wajah' });
const jalur = (page: Page) => page.evaluate(() => window.kamera.jalur.map((j) => j.readyState));
/** Menunggu sampai gambar kamera sudah mengikuti petunjuk yang baru. */
async function siapDiambil(page: Page, nomor: number) {
  await expect(page.getByText(`Langkah ${nomor} dari 3`)).toBeVisible();
  await expect(page.getByText(PETUNJUK)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ambil gambar' })).toBeEnabled();
  await page.waitForTimeout(750); // tekanan yang terlalu cepat diabaikan halaman
  await page.locator('video').evaluate((v: HTMLVideoElement) => new Promise<void>((selesai) => {
    let sisa = 6;
    const hitung = () => (--sisa ? v.requestVideoFrameCallback(hitung) : selesai());
    v.requestVideoFrameCallback(hitung);
  }));
}
async function ambilTiga(page: Page) {
  for (const nomor of [1, 2, 3]) {
    await siapDiambil(page, nomor);
    await page.getByRole('button', { name: 'Ambil gambar' }).click();
  }
}
async function setujui(page: Page, sandi = SANDI) {
  await page.getByLabel(/^Saya sudah membaca/).check();
  await page.getByLabel(/18 tahun/).check();
  await page.getByLabel('Password Anda').fill(sandi);
  await page.getByRole('button', { name: 'Setuju dan buka kamera' }).click();
}
async function kePengaturan(page: Page, akun: string) {
  await masuk(page, akun);
  await page.goto('/pengaturan');
  await page.getByRole('button', { name: 'Aktifkan masuk dengan wajah' }).click();
}
const mulaiWajah = (page: Page) => page.getByRole('button', { name: 'Masuk dengan wajah' }).click();

/** Pembaca layar hanya mengumumkan teks yang berubah di dalam elemen yang sudah ada, jadi elemennya ditandai dulu. */
const tandaiStatus = (page: Page) => kartu(page).getByRole('status').evaluate((e) => { e.dataset.tetap = 'ya'; });
const statusTetap = (page: Page) => expect(kartu(page).getByRole('status')).toHaveAttribute('data-tetap', 'ya');

async function periksaUkuran(page: Page, layar: string) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth), layar).toBeLessThanOrEqual(390);
  for (const tombol of await page.getByRole('main').getByRole('button').all()) {
    expect((await tombol.boundingBox())!.height, layar).toBeGreaterThanOrEqual(44);
  }
}

/** `GAMBAR_WAJAH=<folder>` menyimpan gambar setiap layar untuk dilihat orang. */
async function gambar(page: Page, nama: string) {
  const folder = process.env.GAMBAR_WAJAH;
  if (!folder) return;
  const asal = page.viewportSize()!;
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(400); // menu samping selesai bergeser
    await kartu(page).evaluate((k) => k.scrollIntoView());
    await page.screenshot({ path: `${folder}/${nama}-${width}.png` });
  }
  await page.setViewportSize(asal);
}

// Kamera tiruan yang tertinggal memperlambat test berikutnya.
test.afterEach(tanpaGalat);
test.afterEach(({ browser }) => Promise.all(browser.contexts().map((c) => c.close())));

test('warga setuju, mendaftar, masuk dengan wajah, orang lain ditolak, lalu menghapusnya', async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await buka(browser);
  const konsol: string[] = [];
  page.on('console', (pesan) => konsol.push(pesan.text()));
  await masuk(page, 'warga2');
  await page.goto('/pengaturan');

  // Teks lengkap terbaca sebelum kamera diminta, dan "Tidak sekarang" membiarkannya mati.
  await expect(kartu(page).getByRole('listitem')).toHaveCount(5);
  for (const awal of ['Yang disimpan:', 'Untuk apa:', 'Masa berlaku:', 'Cara menghapus:', 'Batasnya:']) {
    await expect(kartu(page).getByRole('listitem').filter({ hasText: awal })).toBeVisible();
  }
  const aktifkan = page.getByRole('button', { name: 'Aktifkan masuk dengan wajah' });
  await aktifkan.click();
  await page.getByLabel('Password Anda').fill('setengah diketik');
  await page.getByRole('button', { name: 'Tidak sekarang' }).click();
  await expect(aktifkan).toBeVisible();

  // Tanpa kedua centang tidak ada yang dikirim.
  const mulai: string[] = [];
  page.on('request', (r) => { if (r.url().endsWith('/enroll/start') && r.method() === 'POST') mulai.push(r.url()); });
  await aktifkan.click();
  await expect(page.getByLabel('Password Anda')).toHaveValue('');
  await gambar(page, 'persetujuan');
  await page.getByLabel('Password Anda').fill(SANDI);
  await page.getByRole('button', { name: 'Setuju dan buka kamera' }).click();
  await page.getByLabel(/^Saya sudah membaca/).check();
  await page.getByRole('button', { name: 'Setuju dan buka kamera' }).click();
  expect(mulai).toEqual([]);

  await setujui(page, 'salah-sekali');
  await expect(kartu(page).getByRole('alert')).toHaveText('Password tidak benar');
  await expect(page.getByLabel('Password Anda')).toHaveValue('');
  await gambar(page, 'kesalahan');
  expect(await page.evaluate(() => window.kamera.diminta)).toBe(0);

  await tandaiStatus(page);
  const terkirim = page.waitForRequest((r) => r.url().endsWith('/auth/face/enroll') && r.method() === 'POST');
  await setujui(page);
  await siapDiambil(page, 1);
  // Pratinjau seperti cermin, gambar yang dikirim tidak: server memeriksa arah kepalanya.
  expect(await page.locator('video').evaluate((v) => getComputedStyle(v).scale)).toBe('-1 1');
  await page.getByRole('button', { name: 'Ambil gambar' }).click();
  await siapDiambil(page, 2);
  await gambar(page, 'kamera');
  await page.getByRole('button', { name: 'Ambil gambar' }).click();
  await siapDiambil(page, 3);
  await page.getByRole('button', { name: 'Ambil gambar' }).click();
  const isi = (await terkirim).postDataJSON().gambar as string[];
  expect(await page.evaluate((semua) => Promise.all(semua.map(async (src) => {
    const g = Object.assign(new Image(), { src });
    await g.decode();
    return [src.slice(0, 23), g.width, g.height];
  })), isi)).toEqual(Array(3).fill(['data:image/jpeg;base64,', 640, 640]));

  await expect(kartu(page).getByRole('status')).toHaveText('Masuk dengan wajah aktif.', BACAAN_PERTAMA);
  await statusTetap(page);
  const tahun = new Date().getFullYear();
  await expect(kartu(page).getByText(`${tahun}`, { exact: false }).first()).toBeVisible();
  await expect(kartu(page).getByText(`${tahun + 1}`, { exact: false })).toBeVisible();
  expect(await jalur(page)).toEqual(['ended']);
  await gambar(page, 'aktif');

  await page.getByRole('button', { name: 'Keluar' }).click();
  await page.waitForURL('**/login');
  await mulaiWajah(page); // email masih kosong
  expect(await page.evaluate(() => window.kamera.diminta)).toBe(1);
  await expect(page.getByLabel('Email')).toBeFocused();
  await gambar(page, 'masuk');
  await page.getByLabel('Email').fill('warga2@example.com');
  await mulaiWajah(page);
  await siapDiambil(page, 1);
  await gambar(page, 'masuk-kamera');
  await ambilTiga(page);
  await page.waitForURL('**/dashboard');
  expect(await jalur(page)).toEqual(['ended', 'ended']);

  // Orang lain ditolak. 401 ini bukan sesi habis: yang sedang masuk tidak dikeluarkan.
  await page.goto('/login');
  await page.getByLabel('Email').fill('warga2@example.com');
  await page.evaluate(() => { window.kamera.orang = 'b'; });
  await mulaiWajah(page);
  await ambilTiga(page);
  await expect(page.getByRole('alert').filter({ hasText: 'Wajah tidak cocok' })).toContainText('Gunakan password');
  expect(await page.evaluate(() => Boolean(localStorage.getItem('token')))).toBe(true);
  expect(await jalur(page)).toEqual(['ended']);
  await gambar(page, 'masuk-ditolak');
  await masukPassword(page);

  await page.goto('/pengaturan');
  const matikan = page.getByRole('button', { name: 'Matikan dan hapus data wajah' });
  page.once('dialog', (tanya) => tanya.dismiss());
  await matikan.click();
  await expect(matikan).toBeVisible();
  page.once('dialog', (tanya) => { expect(tanya.message()).toContain('hapus'); return tanya.accept(); });
  await matikan.click();
  await expect(kartu(page).getByRole('status')).toHaveText('Masuk dengan wajah mati dan data wajah Anda sudah dihapus.');
  await expect(aktifkan).toBeVisible();

  await page.getByRole('button', { name: 'Keluar' }).click();
  await page.getByLabel('Email').fill('warga2@example.com');
  await mulaiWajah(page);
  await ambilTiga(page);
  await expect(page.getByRole('alert').filter({ hasText: 'belum aktif' })).toBeVisible();

  const simpanan = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, location.href]));
  expect(simpanan + konsol.join('\n')).not.toContain('data:image');
});

test('ponsel 390 px dan papan ketik: mendaftar sampai aktif, tidak ada yang melebar, tombol cukup besar', async ({ browser }) => {
  const page = await buka(browser, PONSEL);
  const tab = async (nama: string) => {
    for (let i = 0; i < 80; i++) {
      await page.keyboard.press('Tab');
      const label = await page.evaluate(() => {
        const e = document.activeElement as HTMLInputElement | null;
        return e?.labels?.[0]?.innerText || e?.innerText || '';
      });
      if (label.trim().startsWith(nama)) return;
    }
    throw new Error(`"${nama}" tidak bisa dicapai dengan Tab`);
  };
  await masuk(page, 'warga4');
  await page.goto('/pengaturan');
  await expect(kartu(page)).toBeVisible();
  await periksaUkuran(page, 'mati');
  await tab('Aktifkan masuk dengan wajah'); await page.keyboard.press('Enter');
  await periksaUkuran(page, 'persetujuan');
  await tab('Saya sudah membaca'); await page.keyboard.press('Space');
  await tab('Umur saya'); await page.keyboard.press('Space');
  await tab('Password Anda'); await page.keyboard.type(SANDI);
  await page.keyboard.press('Enter');
  await siapDiambil(page, 1);
  await periksaUkuran(page, 'kamera');
  // Fokus pindah ke kamera dan petunjuknya menjadi namanya, jadi langsung dibacakan.
  await expect(page.getByRole('group', { name: 'Langkah 1 dari 3 Lihat lurus ke kamera' })).toBeFocused();
  await tab('Ambil gambar'); await page.keyboard.press('Enter');
  for (const nomor of [2, 3]) { await siapDiambil(page, nomor); await page.keyboard.press('Enter'); }
  await expect(kartu(page).getByRole('status')).toHaveText('Masuk dengan wajah aktif.', BACAAN_PERTAMA);
  await periksaUkuran(page, 'aktif');

  // Ganti password menghapus data wajah di server; kartunya ikut berubah.
  await page.getByLabel('Password sekarang').fill(SANDI);
  await page.getByLabel('Password baru (minimal 8 karakter)').fill(SANDI);
  await page.getByLabel('Ulangi password baru').fill(SANDI);
  await page.getByRole('button', { name: 'Ganti password' }).click();
  await expect(page.getByText('Password diganti.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Aktifkan masuk dengan wajah' })).toBeVisible();

  // Sesi lama berakhir, tetapi yang mengganti tetap masuk.
  await page.reload();
  await expect(page.getByRole('button', { name: 'Aktifkan masuk dengan wajah' })).toBeVisible();
});

for (const [nama, pesan] of [['NotAllowedError', 'Kamera tidak diizinkan'], ['NotFoundError', 'Kamera tidak ditemukan'], ['NotReadableError', 'Kamera sedang dipakai']]) {
  test(`kamera gagal (${nama}): pesan jelas dan password tetap bisa dipakai`, async ({ browser }) => {
    const page = await buka(browser, PONSEL);
    await page.goto('/login');
    await page.evaluate((g) => { window.kamera.gagal = g; }, nama);
    await page.getByLabel('Email').fill('warga6@example.com');
    await mulaiWajah(page);
    await expect(page.getByRole('alert').filter({ hasText: pesan })).toContainText('Tekan Kembali untuk mencoba lagi, atau gunakan password.');
    await periksaUkuran(page, nama);
    if (nama === 'NotAllowedError') await gambar(page, 'kamera-ditolak');
    await page.getByRole('button', { name: 'Kembali' }).click();
    await expect(kartu(page)).toBeFocused();
    await masukPassword(page);
  });
}

test('kamera mati saat dibatalkan, saat halaman ditinggalkan, dan saat izinnya datang terlambat', async ({ browser }) => {
  const page = await buka(browser);
  await kePengaturan(page, 'warga8');
  await setujui(page);
  await siapDiambil(page, 1);
  await page.getByRole('button', { name: 'Batal' }).click();
  expect(await jalur(page)).toEqual(['ended']);

  await setujui(page);
  await siapDiambil(page, 1);
  await page.getByRole('link', { name: 'Dashboard' }).click();
  await page.waitForURL('**/dashboard');
  expect(await jalur(page)).toEqual(['ended', 'ended']);

  await page.getByRole('link', { name: 'Pengaturan' }).click();
  await page.getByRole('button', { name: 'Aktifkan masuk dengan wajah' }).click();
  await page.evaluate(() => { window.kamera.tahan = 500; });
  await setujui(page);
  await expect(page.getByText('Langkah 1 dari 3')).toBeVisible();
  await page.getByRole('button', { name: 'Batal' }).click();
  await expect.poll(() => jalur(page)).toEqual(['ended', 'ended', 'ended']);
});

test('kamera dicabut di tengah jalan: pesan, bukan gambar beku', async ({ browser }) => {
  const page = await buka(browser);
  await kePengaturan(page, 'warga8');
  await setujui(page);
  await siapDiambil(page, 1);
  await page.getByRole('button', { name: 'Ambil gambar' }).focus();
  await page.evaluate(() => window.kamera.jalur[0].dispatchEvent(new Event('ended')));
  await expect(kartu(page).getByRole('alert')).toHaveText('Kamera berhenti. Tekan Kembali untuk mencoba lagi. Password Anda akan diminta lagi.');
  await expect(page.getByRole('group', { name: 'Kamera berhenti' })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Ambil gambar' })).toHaveCount(0);
});

test('klik ganda atau menahan Enter hanya mengambil satu gambar', async ({ browser }) => {
  const page = await buka(browser);
  await kePengaturan(page, 'warga8');
  await setujui(page);
  await siapDiambil(page, 1);
  await page.getByRole('button', { name: 'Ambil gambar' }).dblclick();
  await expect(page.getByText('Langkah 2 dari 3')).toBeVisible();

  await page.getByRole('button', { name: 'Batal' }).click();
  await setujui(page);
  await siapDiambil(page, 1);
  await page.getByRole('button', { name: 'Ambil gambar' }).focus();
  for (let i = 0; i < 12; i++) { await page.keyboard.down('Enter'); await page.waitForTimeout(100); } // lebih dari satu detik
  await page.keyboard.up('Enter');
  await expect(page.getByText('Langkah 2 dari 3')).toBeVisible();

  // Pengulangan tombol yang lambat, lebih lama dari jeda 700 ms.
  await siapDiambil(page, 2);
  for (let i = 0; i < 3; i++) { await page.keyboard.down('Enter'); await page.waitForTimeout(800); }
  await page.keyboard.up('Enter');
  await expect(page.getByText('Langkah 3 dari 3')).toBeVisible();
});

test('keadaan gagal dimuat: tanpa jawaban dan jawaban rusak dibedakan', async ({ browser }) => {
  const page = await buka(browser);
  await masuk(page, 'warga6');
  await page.route('**/api/auth/face', (r) => r.abort());
  await page.goto('/pengaturan');
  await expect(kartu(page).getByRole('alert')).toContainText('Tidak bisa terhubung ke server LaporIn');
  await page.unroute('**/api/auth/face');
  await page.route('**/api/auth/face', (r) => r.fulfill({ status: 502, body: 'rusak' }));
  await page.reload();
  await expect(kartu(page).getByRole('alert')).toContainText('Server LaporIn sedang bermasalah (kode 502)');
});

test('layar kesalahan mencatat jenis dan tempatnya, tanpa isi data', async ({ browser }) => {
  const page = await (await browser.newContext()).newPage(); // tanpa pantau: kesalahannya disengaja
  const catatan: string[] = [];
  page.on('console', (pesan) => { if (pesan.text().startsWith('ErrorBoundary')) catatan.push(pesan.text()); });
  await masuk(page, 'warga6');
  await page.evaluate(() => {
    const { state, version } = JSON.parse(localStorage.getItem('auth-storage')!);
    const user = { ...state.user, rt_rw: { rahasia: 1 } }; // React menolak menampilkan objek
    localStorage.setItem('user', JSON.stringify(user));
    localStorage.setItem('auth-storage', JSON.stringify({ state: { ...state, user }, version }));
  });
  await page.goto('/pengaturan');
  await expect(page.getByRole('heading', { name: 'Terjadi Kesalahan' })).toBeVisible();
  expect(catatan).toHaveLength(1);
  expect(catatan[0]).toMatch(/^ErrorBoundary: Error\s+at /);
  expect(catatan[0]).not.toContain('rahasia');
});

test('ponsel: tombol menu tidak menutupi judul saat halaman digulir', async ({ browser }) => {
  const page = await buka(browser, PONSEL);
  await masuk(page, 'warga6');
  await page.goto('/pengaturan');
  await expect(kartu(page)).toBeVisible();
  const judul = page.getByRole('heading', { name: 'Password' });
  await judul.evaluate((e) => e.scrollIntoView());
  const menu = (await page.getByRole('button', { name: 'Buka menu' }).boundingBox())!;
  expect((await judul.boundingBox())!.y).toBeGreaterThanOrEqual(menu.y + menu.height);
});

test('gambar ditolak: harus menyetujui dengan password lagi, lalu mulai dari awal', async ({ browser }) => {
  const page = await buka(browser);
  await kePengaturan(page, 'warga10');
  await setujui(page);
  await siapDiambil(page, 1);
  await page.getByRole('button', { name: 'Ambil gambar' }).click();
  await siapDiambil(page, 2);
  await page.evaluate(() => { window.kamera.orang = 'b'; }); // orang lain menyela
  await siapDiambil(page, 2);
  await page.getByRole('button', { name: 'Ambil gambar' }).click();
  await siapDiambil(page, 3);
  await page.getByRole('button', { name: 'Ambil gambar' }).click();
  await expect(kartu(page).getByRole('alert')).toHaveText('Wajah di ketiga gambar tidak sama');
  expect(await jalur(page)).toEqual(['ended']);
  await expect(page.getByLabel('Password Anda')).toHaveValue('');
});

test('server menolak: teksnya tampil dan password tetap jalan', async ({ browser }) => {
  const page = await buka(browser, PONSEL);
  await page.goto('/login');
  await periksaUkuran(page, 'masuk');
  await page.getByLabel('Email').fill('warga6@example.com');
  for (const [status, error] of [[429, 'Terlalu banyak percobaan. Coba lagi 15 menit lagi.'], [503, 'Masuk dengan wajah tidak tersedia. Gunakan password.']] as const) {
    await page.route('**/auth/face/login/start', (r) => r.fulfill({ status, json: { error } }));
    await mulaiWajah(page);
    await expect(page.getByRole('alert').filter({ hasText: error })).toBeVisible();
  }
  await page.unroute('**/auth/face/login/start');
  const terlaluBesar = 'Permintaan terlalu besar atau tidak bisa dibaca';
  let jawab = () => {};
  const ditahan = new Promise<void>((selesai) => { jawab = selesai; });
  await page.route('**/auth/face/login', async (r) => {
    await ditahan;
    await r.fulfill({ status: 413, json: { error: terlaluBesar } });
  });
  await tandaiStatus(page);
  await mulaiWajah(page);
  await siapDiambil(page, 1);
  await periksaUkuran(page, 'masuk, kamera');
  await ambilTiga(page);
  await expect(kartu(page).getByRole('status')).toHaveText('Memeriksa...');
  await statusTetap(page);
  await expect(kartu(page)).toBeFocused();
  jawab();
  await expect(page.getByRole('alert').filter({ hasText: terlaluBesar })).toBeVisible();
  await masukPassword(page);
});

test('server tanpa kunci wajah: warga melihat penjelasan, bukan tombol yang gagal', async ({ browser }) => {
  const page = await buka(browser);
  await masuk(page, 'warga6');
  await page.route('**/api/auth/face', async (r) => {
    if (r.request().method() !== 'GET') return r.continue();
    const jawaban = await r.fetch();
    return r.fulfill({ response: jawaban, json: { ...(await jawaban.json()), tersedia: false } });
  });
  await page.goto('/pengaturan');
  await expect(kartu(page)).toContainText('sedang tidak tersedia');
  await expect(kartu(page).getByRole('button')).toHaveCount(0);
});

test('petugas dan admin tidak melihat bagian wajah', async ({ browser }) => {
  for (const akun of ['pengurus1', 'admin']) {
    const page = await buka(browser);
    await masuk(page, akun);
    await page.goto('/pengaturan');
    await expect(page.getByRole('button', { name: 'Ganti password' })).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expect(page.getByText('Masuk dengan wajah')).toHaveCount(0);
  }
});

test('gerakan dikurangi: tidak ada yang bergerak sendiri di layar kamera', async ({ browser }) => {
  const page = await buka(browser, { reducedMotion: 'reduce' });
  await kePengaturan(page, 'warga8');
  await setujui(page);
  await siapDiambil(page, 1);
  expect(await kartu(page).evaluate((k) => k.getAnimations({ subtree: true }).length)).toBe(0);
});

test('admin sistem tidak ditawari menghapus admin', async ({ browser }) => {
  const page = await buka(browser);
  await masuk(page, 'admin');
  // Akun demo tidak punya admin_sistem; tombolnya hanya bergantung pada peran yang tersimpan di browser.
  await page.evaluate(() => {
    const { state, version } = JSON.parse(localStorage.getItem('auth-storage')!);
    const user = { ...state.user, id: 0, role: 'admin_sistem' };
    localStorage.setItem('user', JSON.stringify(user));
    localStorage.setItem('auth-storage', JSON.stringify({ state: { ...state, user }, version }));
  });
  await page.goto('/pengguna');
  await page.getByRole('searchbox').or(page.getByPlaceholder(/Cari/i)).first().fill('demo');
  await expect(page.getByRole('row').filter({ hasText: 'Ketua RT001 Demo' }).getByRole('menuitem', { name: 'Hapus' })).toBeVisible();
  const admin = page.getByRole('row').filter({ hasText: 'Admin Demo' });
  await expect(admin.getByRole('menuitem', { name: 'Edit' })).toBeVisible();
  await expect(admin.getByRole('menuitem', { name: 'Hapus' })).toHaveCount(0);
});
