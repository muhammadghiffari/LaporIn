<div align="center">

<img src="app/icon.png" alt="Logo LaporIn" width="96">

# LaporIn

Warga melaporkan masalah lingkungan ke pengurus RT/RW, pengurus menindaklanjuti, dan setiap perubahan tercatat.

[![CI](https://github.com/muhammadghiffari/LaporIn/actions/workflows/ci.yml/badge.svg)](https://github.com/muhammadghiffari/LaporIn/actions/workflows/ci.yml)
[![Lisensi MIT](https://img.shields.io/badge/lisensi-MIT-green)](LICENSE)
![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs)
![Express](https://img.shields.io/badge/Express-4-000000?logo=express)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Prisma-4169E1?logo=postgresql&logoColor=white)
![Flutter](https://img.shields.io/badge/Flutter-Android-02569B?logo=flutter&logoColor=white)

[Coba di web](https://laporin-web-chi.vercel.app) · [Unduh APK Android](https://github.com/muhammadghiffari/LaporIn/releases/latest) · [Dokumentasi](docs/README.md) · [Keamanan](SECURITY.md)

</div>

> Prototipe dari hackathon IT FAIR XIV (November 2025). Belum pernah dipakai RT/RW sungguhan dan belum diaudit oleh pihak independen.

| Warga melapor lewat chat | Pengurus menindaklanjuti | Catatan diperiksa |
| --- | --- | --- |
| ![Draf laporan di chat](docs/screenshots/chat.png) | ![Laporan dibuka pengurus](docs/screenshots/pengurus.png) | ![Laporan selesai dan cocok dengan catatan](docs/screenshots/catatan.png) |

Semua nama, alamat, dan laporan di gambar adalah karangan.

## Daftar isi

- [Fitur](#fitur)
- [Arsitektur](#arsitektur)
- [Mulai cepat](#mulai-cepat)
- [Konfigurasi](#konfigurasi)
- [Pengujian](#pengujian)
- [Deployment](#deployment)
- [Keamanan dan privasi](#keamanan-dan-privasi)
- [Batasan](#batasan)
- [Struktur repo](#struktur-repo)
- [Berkontribusi](#berkontribusi)
- [Pembuat](#pembuat)
- [Lisensi](#lisensi)

## Fitur

| Peran | Yang bisa dilakukan |
| --- | --- |
| Warga | Melapor lewat chat atau formulir (dengan foto), memantau status, menandai laporan rahasia, masuk dengan wajah (opsional, hanya di web) |
| Pengurus RT | Melihat laporan RT-nya, mengerjakan laporan dengan foto bukti, menandai siap diverifikasi |
| Ketua RT, sekretaris | Menerima/menolak laporan, meneruskan ke RW, memverifikasi hasil dengan foto bukti, dan memverifikasi warga baru |
| Admin RW | Melihat statistik wilayah; menindaklanjuti laporan yang sudah diteruskan dari RT (terima/tolak/verifikasi) |
| Admin | Membuat akun petugas, memverifikasi warga, mengelola seluruh wilayah |

Pengurus dan admin juga punya peta laporan (OpenStreetMap) untuk melihat sebaran laporan; ketua RT, sekretaris, admin RW, dan admin bisa menyetel titik pusat dan radius wilayah.

Setiap orang yang boleh membuka laporan bisa memeriksa apakah isi dan statusnya masih sama dengan catatan. Hak akses lengkap ada di [docs/AKSES.md](docs/AKSES.md), dan setiap barisnya diuji.

## Arsitektur

```mermaid
flowchart LR
  W[Web<br/>Next.js] -->|HTTPS| A[API<br/>Express]
  M[Android<br/>Flutter] -->|HTTPS| A
  A --> D[(PostgreSQL)]
  A -.->|opsional| G[Groq: asisten chat]
  A -.->|opsional| E[SMTP: email]
  A -.->|opsional| B[Jaringan uji blockchain]
```

| Bagian | Teknologi |
| --- | --- |
| Web | Next.js 16, React 19, Tailwind CSS, Zustand |
| API | Node.js, Express, Prisma, Socket.io |
| Data | PostgreSQL |
| Mobile | Flutter (Android) |
| Wajah | face-api di WebAssembly, dijalankan di server |
| Opsional | Solidity (Polygon Amoy atau Hardhat lokal) |

### Catatan anti-ubah

Setiap laporan baru dan perubahan status menambah satu baris berisi hash (HMAC-SHA256) atas isi laporan, catatan petugas, dan baris sebelumnya. Format hash berversi: baris biasa mengikat ringkasan AI dan waktu laporan dibuat, baris aksi ikut mengikat aksi, hash foto bukti, dan waktunya, sedangkan baris lama tetap diperiksa dengan format lama. Pemeriksaan juga mencocokkan waktu eskalasi dan foto bukti dengan riwayatnya. Bila isinya diubah langsung di database, pemeriksaan gagal. Kuncinya tidak disimpan di database. Blockchain tidak wajib: bila diisi, hash juga dititipkan ke jaringan uji, dan jaringan utama ditolak. Lihat [blockchain/README.md](blockchain/README.md).

## Mulai cepat

Perlu Node.js 20 atau lebih baru. Database lokal dan kunci dibuatkan otomatis, jadi tidak perlu Docker atau akun apa pun.

```bash
git clone https://github.com/muhammadghiffari/LaporIn.git
cd LaporIn
npm install
cd backend && npm install
npm run secrets     # membuat backend/.env dengan kunci acak
npm run db          # PostgreSQL lokal; biarkan terminal ini terbuka
```

Terminal kedua:

```bash
cd backend
npm run seed        # akun dan laporan karangan; kata sandinya tampil sekali
npm run dev         # API di port 3001
```

Terminal ketiga, dari folder utama:

```bash
npm run dev         # web di http://localhost:3000
```

Masuk sebagai `warga1@example.com` atau `pengurus1@example.com`. Untuk aplikasi Android, lihat [laporin_app/README.md](laporin_app/README.md).

## Konfigurasi

API (`backend/.env`, contoh di [backend/.env.example](backend/.env.example)):

| Variabel | Wajib | Fungsi |
| --- | --- | --- |
| `DATABASE_URL` | ya | PostgreSQL |
| `JWT_SECRET`, `LEDGER_SECRET` | ya | token sesi dan catatan anti-ubah; minimal 32 karakter |
| `FACE_SECRET` | tidak | mengaktifkan masuk dengan wajah |
| `CRON_SECRET` | di Vercel | melindungi pembersihan terjadwal |
| `GROQ_API_KEY` | tidak | asisten chat dan pemeriksaan spam pada laporan biasa; tanpa kunci, warga diarahkan ke formulir |
| `OPENAI_API_KEY` | tidak | ringkasan dan pengelompokan laporan biasa |
| `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USER`, `EMAIL_PASS` | tidak | notifikasi email; bila diisi, pendaftaran wajib kode email; server SMTP wajib mendukung TLS |
| `GOOGLE_MAPS_API_KEY` | tidak | nama tempat dari koordinat; bila kunci kosong atau tidak ada hasil, memakai Nominatim |
| `FRONTEND_URL` | tidak | tautan di email |
| `TRUST_PROXY` | di hosting | `1` di belakang proxy |

Web (`.env.local`, contoh di [.env.example](.env.example)). Peta di halaman admin memakai OpenStreetMap, jadi tidak perlu kunci:

| Variabel | Fungsi |
| --- | --- |
| `NEXT_PUBLIC_API_URL` | alamat API tanpa `/api`; kosong berarti `http://localhost:3001` |

## Pengujian

| Perintah | Yang diperiksa |
| --- | --- |
| `cd backend && npm test` | masuk, wajah, hak akses, foto, catatan, chat dengan model tiruan, keadaan bersama antar salinan server |
| `npm run e2e` | perjalanan pengguna di browser, termasuk masuk dengan wajah memakai kamera tiruan |
| `npm run lint` dan `npm run typecheck` | kode web |
| `npm run check:secrets` | tidak ada kunci atau data pribadi di berkas |
| `cd laporin_app && flutter analyze && flutter test` | aplikasi Android |

CI menjalankan semuanya kecuali Flutter pada setiap push.

## Deployment

Web dan API berjalan sebagai dua proyek Vercel dengan database Neon. Setiap push ke `main` dipasang otomatis. Langkah lengkap, pilihan server biasa, dan cara membuat admin pertama ada di [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Keamanan dan privasi

- Kata sandi disimpan sebagai hash bcrypt. Mengganti password atau keluar mengakhiri semua sesi akun itu, di semua perangkat.
- Foto laporan ditulis ulang di server, sehingga lokasi GPS dan data kamera di dalamnya terbuang.
- **Masuk dengan wajah** mati sampai warga setuju. Yang disimpan hanya 128 angka terenkripsi, bukan foto. Data berlaku 12 bulan dan bisa dihapus kapan saja. Fitur ini **tidak menghentikan semua penipuan**: foto dari beberapa arah, video, topeng, atau orang yang mirip bisa lolos.
- Bila `GROQ_API_KEY` diisi, teks chat bisa dikirim ke Groq setelah pola email, nomor telepon, alamat bernomor, dan kecocokan nama akun disamarkan. Judul dan deskripsi laporan biasa juga bisa dikirim ke Groq untuk pemeriksaan spam atau ke OpenAI untuk merangkum dan mengelompokkan laporan bila `OPENAI_API_KEY` diisi. Untuk teks laporan, fungsi penyamaran mencakup pola email, nomor telepon, dan alamat bernomor. Penyamaran ini bisa melewatkan data pribadi. Laporan yang ditandai rahasia di formulir tidak dikirim ke model AI.
- Browser memuat gambar peta langsung dari OpenStreetMap dan mengirim kata kunci pencarian tempat ke [Nominatim](https://nominatim.org). Aplikasi Android mengirim koordinat GPS yang tersedia ke server saat chat dan saat memakai lokasi saat ini di formulir laporan. Untuk mencari nama tempat, server mengirim koordinat ke Google Maps bila `GOOGLE_MAPS_API_KEY` diisi, lalu memakai Nominatim bila kunci kosong atau Google Maps tidak memberi hasil. Layanan gratis OpenStreetMap punya [batas pemakaian](https://operations.osmfoundation.org/policies/tiles/); pakai penyedia lain bila pengunjungnya banyak.

Rincian dan cara melaporkan celah: [SECURITY.md](SECURITY.md).

## Batasan

- Di Vercel tidak ada koneksi realtime. Halaman laporan memeriksa status setiap 15 detik; daftar di dashboard perlu dimuat ulang.
- Batas percobaan masuk dan wajah dihitung di database. Batas pembuatan laporan, chat, cari alamat, dan periksa catatan juga dihitung di database, jadi berlaku sama di semua salinan server. Satu akun dibatasi 5 sambungan realtime.
- Login password dibatasi per email (hanya percobaan gagal: 10 per 15 menit dan 50 per hari), jadi orang lain bisa menutup sementara login password sebuah akun. Bila `LOCATION_STRICT_MODE` atau `PHOTO_STRICT_MODE` aktif, koordinat kosong/tidak sah dan foto tanpa waktu pengambilan ditolak.
- Foto di atas 3 MB dikecilkan di web sebelum dikirim.
- Catatan membuktikan perubahan pada data, bukan kebenaran laporan. Pemegang kunci server **dan** database bisa menulis ulang semuanya. Pemegang database saja masih bisa menghapus kejadian paling akhir tanpa ketahuan.
- Ketepatan asisten chat dan batas kecocokan wajah belum diukur dengan orang sungguhan.
- Belum dicoba di Safari, Firefox, atau dengan pembaca layar. APK belum diuji di perangkat fisik.
- Paket Vercel Hobby hanya untuk pemakaian non-komersial.

## Struktur repo

```
app/, components/, lib/, store/   web Next.js
backend/                          API Express, skema Prisma, test
laporin_app/                      aplikasi Android (Flutter)
blockchain/                       kontrak Solidity (opsional)
e2e/                              test browser Playwright
docs/                             dokumentasi
```

## Berkontribusi

Baca [CONTRIBUTING.md](CONTRIBUTING.md). Singkatnya: buat cabang, tulis test lebih dulu, jalankan semua pemeriksaan, lalu buka pull request. Jangan pernah memakai data orang sungguhan.

## Pembuat

Tim Weladalah, IT FAIR XIV 2025.

- **Abhi Surya Nugroho**: sebagian besar kode, perumusan masalah dan solusi
- **Muhammad Ghiffari**: pitching lead, ide, perumusan masalah dan solusi, rancangan produk dan sistem, serta pematangan setelah hackathon:
  - penguatan keamanan (akun, hak akses, data wajah, sesi Android)
  - masuk dengan wajah berbasis persetujuan
  - test otomatis dan CI
  - deployment produksi (web, API, database) dan rilis APK
  - dokumentasi
- **Faris**: desain UI/UX
- **Dyandra**: anggota tim

## Lisensi

[MIT](LICENSE).
