# LaporIn

**Prototipe hackathon** (IT FAIR XIV, November 2025). Warga melaporkan masalah lingkungan ke pengurus RT/RW lewat chat atau formulir,
pengurus menindaklanjuti, dan setiap perubahan tersimpan di catatan yang menunjukkan bila isinya diubah diam-diam.

| Warga melapor lewat chat | Pengurus menindaklanjuti | Catatan diperiksa |
| --- | --- | --- |
| ![Draf laporan di chat](docs/screenshots/chat.png) | ![Laporan dibuka pengurus](docs/screenshots/pengurus.png) | ![Laporan selesai dan cocok dengan catatan](docs/screenshots/catatan.png) |

Semua nama, alamat, dan laporan di gambar adalah karangan. Jawaban asisten di gambar berasal dari model tiruan milik test.

## Yang bisa dilakukan

- **Warga**: melapor lewat chat atau formulir, dengan foto bila perlu; melihat status berubah tanpa memuat ulang halaman; menandai laporan rahasia; bila mau, masuk dengan wajah.
- **Pengurus RT**: melihat laporan RT-nya, memprosesnya, menyelesaikan, atau menolak.
- **Ketua RT, sekretaris, admin RW**: memverifikasi warga baru dan melihat statistik wilayahnya. Mereka tidak mengubah status laporan, kecuali admin sistem.
- **Semua yang boleh membuka laporan**: memeriksa apakah isi dan statusnya masih sama dengan catatan.

Siapa boleh memakai apa: [docs/AKSES.md](docs/AKSES.md). Setiap baris tabel itu diuji.

## Menjalankan

Perlu Node.js 20 atau lebih baru. Database dan kunci dibuatkan, jadi tidak perlu Docker atau akun apa pun.

```
npm install
cd backend
npm install
npm run secrets     # membuat backend/.env dengan kunci acak
npm run db          # PostgreSQL lokal; biarkan terminal ini terbuka
```

Di terminal kedua:

```
cd backend
npm run seed        # akun dan laporan karangan; kata sandinya tampil sekali
npm run dev         # server di port 3001
```

Di terminal ketiga, dari folder utama: `npm run dev`, lalu buka http://localhost:3000 dan masuk sebagai
`warga1@example.com` atau `pengurus1@example.com`.

Masuk dengan wajah butuh `FACE_SECRET`, yang juga dibuat `npm run secrets`. Bila kosong, fiturnya tidak tersedia.
Chat memakai Groq: isi `GROQ_API_KEY` di `backend/.env`. Tanpa kunci, chat mengarahkan warga ke formulir.
Peta memakai Google Maps: isi `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` di `.env.local`.

## Memeriksa

| Perintah | Yang diperiksa |
| --- | --- |
| `cd backend && npm test` | masuk, wajah, hak akses, foto, catatan, chat dengan model tiruan |
| `npm run e2e` | satu perjalanan penuh dan masuk dengan wajah memakai kamera tiruan, di browser (Edge di Windows, Chromium di tempat lain) |
| `npm run lint` dan `npm run typecheck` | kode web |
| `npm run check:secrets` | tidak ada kunci atau data pribadi di berkas |

## Masuk dengan wajah

Pilihan untuk warga dewasa yang sudah diverifikasi, dan mati sampai warga setuju. Petugas dan admin tidak bisa memakainya. Password selalu bisa dipakai.

- **Caranya**: browser mengirim tiga gambar (depan, lalu arah yang diacak). Server memeriksa wajah dan arah kepala, lalu memutuskan.
- **Yang disimpan**: 128 angka yang menggambarkan wajah, terenkripsi, beserta waktu dan versi persetujuan. Foto tidak disimpan.
- **Masa berlaku**: 12 bulan; data dapat digunakan sampai 12 bulan. Setelah lewat 12 bulan, data kedaluwarsa ditolak saat login dan oleh `GET /auth/face`, lalu dibersihkan saat server mulai dan setiap 24 jam selama server berjalan; pembersihan bisa tertunda bila server mati atau database gagal. Terhapus lebih cepat bila warga mematikannya di Pengaturan, mengganti password, menjadi petugas, verifikasinya dicabut, atau akunnya dihapus.
- **Batasnya**: ini **tidak menghentikan semua penipuan**. Foto dari beberapa arah, video, topeng, atau orang yang mirip bisa lolos. Batas kecocokannya baru diuji dengan kepala 3D karangan, belum dengan orang atau kamera asli.

## Cara catatannya bekerja

Setiap laporan baru dan perubahan status menambah satu baris berisi hash (HMAC-SHA256) atas isi laporan, catatan petugas,
dan baris sebelumnya. Bila judul, deskripsi, lokasi, foto, kategori, urgensi, kerahasiaan, pelapor, status, atau catatan petugas
diubah langsung di database, pemeriksaan gagal, juga sesudah statusnya diperbarui lagi. Kuncinya tidak disimpan di database.

Blockchain **tidak wajib**. Bila diisi, hash juga dititipkan ke jaringan uji (Polygon Amoy atau Hardhat lokal);
jaringan utama ditolak. Lihat [blockchain/README.md](blockchain/README.md).

## Batasannya

- Belum pernah dipakai RT/RW sungguhan, dan belum diaudit keamanannya.
- Catatan membuktikan perubahan pada data, bukan kebenaran laporannya. Orang yang memegang kunci server **dan** database bisa menulis ulang semuanya. Orang yang hanya memegang database masih bisa menghapus kejadian **paling akhir** tanpa ketahuan, asal ia menghapusnya dari catatan dan riwayat serta mengembalikan statusnya sekaligus. Hash yang dititipkan ke jaringan uji membantu di sini.
- Ketepatan asisten belum pernah diukur. Bila `GROQ_API_KEY` diisi, teks chat serta judul dan deskripsi laporan biasa dikirim ke Groq, setelah nama akun, email, nomor telepon, dan alamat bernomor disamarkan. Penyamaran memakai pola, jadi nama orang lain dan nama jalan tanpa nomor tetap bisa terkirim. Laporan yang ditandai rahasia di formulir tidak dikirim, tetapi percakapan yang belum menjadi laporan sudah telanjur dikirim. `OPENAI_API_KEY` yang diisi berlaku sama.
- Peta dan tombol GPS mencari nama tempat lewat Google Maps, atau OpenStreetMap bila tidak ada kunci, jadi lokasi laporan dikirim ke sana.
- Masuk dengan wajah bisa ditipu (lihat di atas). Server memakai sekitar 310 MB memori sesudah membaca wajah, jadi 512 MB terlalu sempit, dan harus berjalan sebagai satu proses.
- Belum pernah dicoba: kamera dan ponsel asli, Safari, Firefox, pembaca layar, Docker, dan CI di GitHub.
- Halaman pengaturan petugas pernah sekali menampilkan layar kesalahan saat test. Penyebabnya tidak ditemukan; 40 kali dimuat ulang tidak muncul lagi.
- Aplikasi ponsel di `laporin_app/` belum dikompilasi sejak perubahan terakhir.
- Pemeriksaan laporan membaca seluruh catatan setiap kali; cukup untuk ukuran RT/RW, belum untuk kota.

## Pembuat

Tim Weladalah, IT FAIR XIV 2025.

- **Abhi Surya Nugroho**: sebagian besar kode
- **Muhammad Ghiffari**: ide, rancangan produk, dan rancangan sistem
- **Dyandra**: front end dan desain UI/UX
- **Faris**: perumusan masalah dan solusi

Next.js, Express, Prisma, PostgreSQL, Socket.io, Flutter, Solidity.
