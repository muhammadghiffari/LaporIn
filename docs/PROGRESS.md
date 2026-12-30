# Kemajuan

> Catatan sebelum deployment (Desember 2026), disimpan sebagai riwayat. Keadaan sekarang: [README](../README.md) dan [DEPLOYMENT.md](DEPLOYMENT.md).

## Rencana kedua: wajah dan akun admin ([PLAN-2.md](PLAN-2.md))

~~Pemeriksaan penuh terakhir di commit `fix: findings of the final review`, 24 Desember 2026.~~
~~Pemeriksaan penuh terakhir sesudah perbaikan audit bagian server dan web.~~
~~Pemeriksaan penuh terakhir sesudah semua perbaikan audit, 24 Desember 2026.~~
Pemeriksaan penuh terakhir sesudah tinjauan atas perbaikan audit ([AUDIT.md](AUDIT.md)), 25 Desember 2026. Perubahan aplikasi Android belum dikompilasi.

| Tugas | Status | Perintah bukti | Hasil |
| --- | --- | --- | --- |
| 1. Pembaca wajah | selesai | `cd backend && npx jest faceEngine` | lulus dengan wajah karangan |
| 2. Persetujuan, daftar, masuk, hapus, admin | selesai | `cd backend && npx jest face access endpoints secrets seed` | lulus: 36 endpoint x 6 peran |
| 3. Halaman masuk dan pengaturan | selesai | `npm run e2e` | ~~20 dari 20~~ ~~24 dari 24~~ ~~25 dari 25~~ 26 dari 26 lulus, kamera tiruan di Edge |
| 4. Dokumen | selesai | `npm run check:secrets` | bersih |
| 5. Temuan tinjauan akhir | selesai | `cd backend && npx jest password face wilayah` | lulus: ganti password mengakhiri sesi lama, 20 percobaan wajah sehari, batas menebak password lama |
| Seluruh backend | selesai | `cd backend && npx jest` | ~~231 dari 231~~ ~~256 dari 256~~ ~~280 dari 280~~ 293 dari 293 lulus |
| Lint dan tipe | selesai | `npm run lint`, `npm run typecheck` | 0 galat |
| Naik dari database versi lama | dicoba di database sementara | `npx prisma db push` | berhenti dan meminta `--accept-data-loss` untuk kolom wajah lama; sesudah itu berhasil dan akunnya tetap ada |
| CI, Docker, Flutter, kamera dan ponsel asli, Safari, Firefox, pembaca layar | **belum pernah dijalankan** | lihat [HUMAN.md](HUMAN.md) | - |

Belum terjelaskan: satu layar kesalahan di halaman pengaturan petugas pada satu test awal. Dimuat 40 kali lagi, tidak muncul.
~~Belum diperbaiki: dua admin yang mengubah akun yang sama pada saat bersamaan bisa saling menimpa perubahan peran.~~ Sudah diperbaiki: yang kedua ditolak dengan pesan.

## Pemeriksaan akhir, 25 Desember 2026

Dari clone baru di Linux (WSL, Node 22) pada `dad0429`, dengan semua langkah dari `ci.yml`: data pribadi bersih, lint dan tipe tanpa kesalahan,
293 dari 293 test backend, kontrak terkompilasi, dan 26 dari 26 test browser. CI di GitHub sendiri belum pernah jalan.
Percobaan pertama menemukan satu kesalahan yang tidak terlihat di Windows: kamera masih menyala sesaat sesudah halaman ditinggalkan. Sudah diperbaiki.

## Rencana pertama

Angka di tabel ini dari saat itu; yang terbaru ada di atas.

| Tugas | Status | Perintah bukti | Hasil |
| --- | --- | --- | --- |
| 1. Keamanan dulu | selesai | `npm run check:secrets` | bersih; kunci dan kata sandi palsu yang ditanam terdeteksi |
|  |  | `cd backend && npx jest secrets seed blockchain` | lulus |
| 2. Test dasar | selesai | `cd backend && npx jest baseline password` | lulus: masuk, buat laporan, ubah status, ganti password |
| 3. Hak akses dan foto | selesai | `cd backend && npx jest access endpoints wilayah photo` | lulus: 32 endpoint x 6 peran sesuai `docs/AKSES.md`; lokasi foto hilang |
| 4. Satu perjalanan | selesai | `npm run e2e` | 3 lulus: chat sampai catatan cocok, model mati lewat formulir, ponsel dan papan ketik |
|  |  | `git grep -il mumbai` | tinggal PRD, PLAN, dan catatan ini, yang memang membahas penggantiannya |
| 5. README dan halaman | selesai | lihat `docs/HASIL-SEMALAM.md` | lebar 390 px dan papan ketik diperiksa |
| CI | ditulis, belum pernah jalan di GitHub | `.github/workflows/ci.yml` | semua perintahnya dijalankan lokal; push dimatikan |
| Aplikasi Flutter | terhalang | `flutter analyze` | Flutter tidak ada di komputer ini, lihat `docs/HUMAN.md` |
| Tinjauan oleh yang tidak menulis kodenya | selesai | `cd backend && npx jest` | 9 temuan penting diperbaiki, 146 test lulus |

## Langkah pemasangan yang dulu hilang

- Tidak ada `.env` contoh yang benar: nama variabel email salah, dan kunci cadangan membuat aplikasi hidup tanpa kunci. Sekarang `npm run secrets`.
- Database harus dipasang sendiri. Sekarang `npm run db`.
- Skema dan data contoh butuh lima skrip berbeda. Sekarang `npm run seed`.
