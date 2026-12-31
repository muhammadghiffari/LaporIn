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

> Prototipe dari hackathon IT FAIR XIV (November 2025). Belum dipakai sebagai layanan RT/RW untuk warga sungguhan.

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
| Warga | Mengadu lewat chat lalu memeriksa dan mengirim drafnya, mengirim laporan (termasuk rahasia) lewat formulir, dan memantau statusnya. Masuk dengan wajah tersedia di web jika diaktifkan |
| Pengurus RT | Melihat laporan RT-nya, mengerjakan laporan dengan foto bukti, menandai siap diverifikasi |
| Ketua RT, sekretaris | Menerima/menolak laporan, meneruskan ke RW, memverifikasi hasil dengan foto bukti, dan memverifikasi warga baru |
| Admin RW | Melihat statistik wilayah dan menindaklanjuti laporan yang sudah diteruskan dari RT (terima, tolak, atau verifikasi) |
| Admin | Membuat akun petugas, memverifikasi warga, dan menjalankan aksi laporan di seluruh wilayah |

### Melapor lewat chat

Warga cukup menceritakan masalah dan tempatnya, misalnya "lampu jalan mati di depan pos ronda". Di web, drafnya terbuka sebagai
dialog: judul, deskripsi, lokasi, kategori, dan urgensi bisa diubah, lalu dikirim dengan satu tombol. Bila tempatnya belum
disebut, asisten menanyakannya. Saat mendaftar, RT dan RW dipilih dari daftar.

Peta OpenStreetMap memperlihatkan sebaran laporan dalam cakupan masing-masing akun. Ketua RT, admin RW, dan admin dapat menyetel batas wilayah.

Laporan mulai dari **Menunggu**. Setelah diterima, statusnya **Diproses**. Pengurus melampirkan foto bukti dan menandai
pekerjaan selesai, sehingga laporan **Menunggu verifikasi**. Jika hasilnya disetujui, laporan menjadi **Selesai**. Jika belum
beres, laporan kembali **Diproses**. Penerusan ke RW bisa dilakukan sekali saat laporan masih menunggu atau diproses, tanpa
mengubah status. Admin RW dapat bertindak pada laporan wilayahnya setelah penerusan.

Setiap orang yang boleh membuka laporan juga bisa memeriksa catatan dan melihat foto bukti jika sudah ada. Hak akses lengkap ada di [docs/AKSES.md](docs/AKSES.md), dan setiap barisnya diuji.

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

Pembuatan laporan dan setiap aksi alur, termasuk eskalasi tanpa perubahan status, menambah satu baris catatan.
Rantai HMAC-SHA256 mengikat hash isi laporan dan hubungan antarbaris. Pembaca mendukung tiga format. Versi 0 memakai isi dasar.
Versi 1 menambahkan ringkasan AI dan waktu pembuatan laporan. Versi 2 juga mengikat jenis aksi, hash foto bukti bila ada, dan waktu aksi.
Pemeriksaan mencocokkan status, riwayat, eskalasi, dan foto bukti terakhir dengan catatan. Kunci HMAC disimpan di server.
Titipan hash ke jaringan uji blockchain tersedia sebagai opsi. Lihat [blockchain/README.md](blockchain/README.md).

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
| `EMAIL_HOST`, `EMAIL_USER`, `EMAIL_PASS` | tidak | Mengaktifkan notifikasi dan mewajibkan kode email saat pendaftaran. SMTP harus mendukung TLS |
| `EMAIL_PORT` | tidak | Port SMTP. Bawaan 587, port 465 memakai TLS langsung |
| `GOOGLE_MAPS_API_KEY` | tidak | nama tempat dari koordinat; bila kunci kosong atau tidak ada hasil, memakai Nominatim |
| `FRONTEND_URL` | tidak | tautan di email |
| `TRUST_PROXY` | di hosting | Jumlah proxy tepercaya. Isi `1` untuk konfigurasi Vercel pada panduan deploy |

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

CI menjalankan pemeriksaan web, backend, kompilasi kontrak, dan tes browser pada push ke `main` serta pull request. Pemeriksaan Flutter dijalankan terpisah.

## Deployment

Web dan API berjalan sebagai dua proyek Vercel dengan database Neon. Push ke `main` memicu deploy otomatis. Untuk memperbarui instalasi lama, pasang
[perubahan SQL](docs/DEPLOYMENT.md#mengubah-skema-database) sebelum deploy API. Siapkan API yang mendukung ledger versi 2
sebelum menyebarkan web dan APK baru. Cara membuat admin pertama dan pilihan server biasa ada di [panduan deploy](docs/DEPLOYMENT.md).

## Keamanan dan privasi

- Kata sandi disimpan sebagai hash bcrypt. Mengganti password atau berhasil keluar lewat server mengakhiri semua sesi akun itu, di semua perangkat.
- Foto laporan ditulis ulang di server, sehingga lokasi GPS dan data kamera di dalamnya terbuang.
- **Masuk dengan wajah** mati sampai warga setuju. Yang disimpan hanya 128 angka terenkripsi, bukan foto. Data berlaku 12 bulan dan bisa dihapus kapan saja. Kata sandi tetap tersedia sebagai cara masuk.
- Chat biasa dapat diproses oleh Groq jika diaktifkan. Teks disamarkan, dan sebagian konteks dapat memuat RT/RW serta statistik sesuai hak akun.
  Penyamaran berbasis pola dapat melewatkan informasi pribadi. Jika chat mengenali cerita rahasia atau draf sudah bertanda rahasia,
  chat mengarahkan warga ke formulir. Untuk materi rahasia, buka formulir sejak awal dan centang **Rahasia**.
- Groq dapat memeriksa spam laporan biasa. OpenAI dapat merangkum dan mengelompokkan laporan biasa jika diaktifkan. Untuk laporan
  bertanda **Rahasia** dari formulir, server memprosesnya tanpa panggilan model. Laporan biasa dapat dilihat warga lain di RT pelapor,
  sedangkan laporan rahasia dapat dibuka oleh pelapor dan petugas yang berwenang.
- Browser memuat gambar peta langsung dari OpenStreetMap dan mengirim kata kunci pencarian tempat ke [Nominatim](https://nominatim.org). Aplikasi Android mengirim koordinat GPS yang tersedia ke server saat chat dan saat memakai lokasi saat ini di formulir laporan. Untuk mencari nama tempat, server mengirim koordinat ke Google Maps bila `GOOGLE_MAPS_API_KEY` diisi, lalu memakai Nominatim bila kunci kosong atau Google Maps tidak memberi hasil. Layanan gratis OpenStreetMap punya [batas pemakaian](https://operations.osmfoundation.org/policies/tiles/); pakai penyedia lain bila pengunjungnya banyak.

Di Android, buka **Pengaturan → Kebijakan Privasi** untuk membaca penggunaan data akun dan laporan, lokasi, layanan pihak ketiga,
dan cara meminta penghapusan akun. Aplikasi Android melayani warga. Petugas menggunakan portal web. [Kebijakan privasi dalam APK](laporin_app/lib/screens/settings/privacy_policy_screen.dart)

Cara melaporkan masalah keamanan ada di [SECURITY.md](SECURITY.md).

## Batasan

- Deploy Vercel proyek ini memakai Express lewat Functions. Tanpa koneksi Socket.io, detail web yang terbuka memeriksa laporan
  tiap 15 detik, sedangkan daftar web dan antrean memeriksa tiap 10 detik.
- Batas pemakaian API dihitung di database. Pada proses yang melayani Socket.io, satu akun mendapat paling banyak lima sambungan
  serentak. [Batas API dan sambungan](docs/AKSES.md#batas-pemakaian-per-akun)
- Parser JSON menerima sampai 10 MiB (konfigurasi `10mb`) pada rute unggah laporan, chat, dan perubahan status. Vercel Functions menerapkan batas badan
  permintaan bawaan 4,5 MB termasuk Base64 dan JSON. Foto bukti selesai dibatasi 3 MiB setelah dibersihkan. Dengan hosting ini,
  targetkan seluruh badan unggah di bawah 4 MB. [Batas Vercel Functions](https://vercel.com/docs/functions/limitations#request-body-size)
- Mode ketat lokasi atau foto mewajibkan koordinat sah. Jika mode ketat foto aktif, foto yang dilampirkan juga diperiksa waktu
  pengambilannya. [Aturan mode ketat](docs/AKSES.md#mode-ketat-lokasi-dan-foto)
- Catatan dipakai untuk memeriksa konsistensi data yang tersimpan. Penilaian kebenaran isi laporan tetap dilakukan oleh petugas.
- Perangkat dan skenario yang perlu diperiksa sebelum rilis ada di [daftar tugas pemilik](docs/HUMAN.md).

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
