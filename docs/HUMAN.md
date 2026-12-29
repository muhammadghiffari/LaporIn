# Yang tersisa untuk pemilik

Hanya hal yang butuh kamu: kunci, kamera, ponsel, hosting, pengaturan GitHub, membaca, dan push.
Kerjakan berurutan. Waktunya perkiraan. Semua perintah untuk PowerShell, mulai dari folder utama repo (`LaporIn`).
Jangan menempel kunci, kata sandi, atau alamat database di chat, issue, atau berkas selain `backend/.env`.

**Belum pernah dijalankan:** CI di GitHub, Docker, aplikasi Flutter, kamera asli, ponsel asli, Safari, Firefox, dan pembaca layar.

## 1. Web versi lama masih online: minta diamankan (3 menit)

Diperiksa 25 Desember 2026: https://weladalah-laporin.vercel.app masih hidup dan memakai Next.js 16.0.3, yang punya celah untuk
menjalankan kode di server web. Proyek Vercel-nya tidak ada di akun Vercel milik pemilik repo, jadi mungkin dipegang Abhi atau anggota lain.

1. Tanya tim siapa pemegang proyek Vercel itu, dan di mana backend serta database-nya.
2. Minta orang itu menghentikan situsnya sampai versi baru siap: di Vercel, **Settings** → **General** → **Pause Project** (atau hapus proyeknya).
3. Rahasia di hosting itu diganti di langkah 8 nomor 10.

~~Periksa fork.~~ Repo private dan jumlah fork 0 (diperiksa 25 Desember 2026). Kalau Abhi punya repo sendiri di luar repo ini, minta ia memastikan repo itu private.

## 2. Baca dan setujui keputusan ini (10 menit)

- **Masuk dengan wajah** ada lagi, hanya untuk warga dewasa yang setuju. Ini **tidak menghentikan semua penipuan**: foto dari
  beberapa arah, video, topeng, atau orang yang mirip bisa lolos. Baca [SECURITY.md](../SECURITY.md).
- **Akun admin tidak bisa lagi dihapus atau diturunkan lewat aplikasi**, oleh siapa pun. Kalau perlu, hanya langsung di database.
- **Admin tidak bisa mengubah email admin lain.** Email admin yang salah diperbaiki oleh admin itu sendiri, atau di database.
- Alasan keputusan lain ada di [DECISIONS.md](DECISIONS.md).

Tidak setuju dengan salah satunya? Katakan sebelum merge.

## 3. Buat kunci di komputer ini (5 menit)

```powershell
cd backend
npm install
npm run secrets
cd ..
```

Ini membuat `backend/.env` berisi `JWT_SECRET`, `LEDGER_SECRET`, dan `FACE_SECRET` acak.

Bila muncul "sudah ada, tidak diubah", buka `backend/.env` dan periksa apakah `FACE_SECRET` sudah terisi. Bila barisnya belum ada,
tambahkan baris `FACE_SECRET=`. Bila kosong, perintah ini menyalin satu kunci baru ke clipboard tanpa menampilkannya. Tempel sesudah
`FACE_SECRET=`:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))" | Set-Clipboard
```

- Bentuk `FACE_SECRET`: minimal 32 karakter dan bukan kata contoh. Perintah di atas memberi 64 karakter.
- Kosong: masuk dengan wajah tidak tersedia, yang lain tetap jalan.
- Hilang atau diganti: data wajah lama tidak bisa dibaca lagi. Warga masuk dengan password, lalu mendaftarkan wajahnya lagi.
- `LEDGER_SECRET` jangan pernah diganti: catatan laporan lama akan gagal diperiksa. Simpan salinannya di pengelola kata sandi.

## 4. Coba dengan webcam (20 menit)

Pakai wajahmu sendiri atau orang dewasa yang setuju. Terminal 1, biarkan terbuka:

```powershell
cd backend
npm run db
```

Terminal 2. Kata sandi akun contoh tampil **sekali**, jadi catat:

```powershell
cd backend
npm run seed
npm run dev
```

Terminal 3:

```powershell
npm install
npm run dev
```

1. Buka http://localhost:3000 dan masuk sebagai `warga1@example.com`.
2. **Pengaturan** → **Masuk dengan wajah** → **Aktifkan masuk dengan wajah**. Centang dua kotak, isi password, lalu ambil tiga gambar.
3. Keluar. Di halaman masuk isi email, lalu tekan **Masuk dengan wajah**. Pemeriksaan pertama sesudah server hidup bisa sekitar 5 detik.
4. Minta orang dewasa lain yang setuju mencoba masuk ke akun itu. Harus ditolak.
5. Coba juga di cahaya redup dan dengan kacamata. Catat berapa kali gagal.
6. Selesai: **Pengaturan** → **Matikan dan hapus data wajah**.

Bila muncul layar kesalahan, buka alat pengembang browser (F12 → Console) dan simpan teksnya.

## 5. Baca cabang ini, lalu buka pull request (45 menit)

Cabang ini sudah di-push pada 25 Desember 2026. `main` belum berubah. Baca dulu:

```powershell
git log --oneline main..final/safe-demo
git diff --stat main final/safe-demo
```

Bila setuju, buat pull request. CI baru mulai sesudah ini:

```powershell
gh pr create --repo muhammadghiffari/LaporIn --base main --head final/safe-demo --title "LaporIn: versi aman untuk demo" --body "Lihat docs/PROGRESS.md dan docs/HUMAN.md."
```

Bila `gh` meminta masuk, jalankan `gh auth login` dulu. Lalu lihat hasil CI:

```powershell
gh pr checks final/safe-demo --repo muhammadghiffari/LaporIn --watch
```

Ada empat pekerjaan: `web`, `backend`, `blockchain`, `perjalanan`. Semuanya harus hijau.

**Jangan gabungkan (merge) dulu: web versi lama masih online di Vercel (langkah 1).** Hosting bisa memasang isi `main` sendiri
begitu digabungkan, padahal tabel baru dan `LEDGER_SECRET` belum ada di sana. Kerjakan langkah 8 nomor 1 sampai 5 dulu; penggabungannya
ada di nomor 6.

## 6. Pengaturan GitHub (5 menit)

1. Bila CI tidak mulai: **Settings** → **Actions** → **General** → izinkan Actions. Bila repo ini fork, buka juga tab **Actions** dan nyalakan.
2. **Settings** → bagian keamanan kode → nyalakan **Dependabot alerts**.
3. **Settings** → **Branches** → lindungi `main`: wajib pull request dan CI hijau. Pada repo private ini mungkin butuh paket berbayar;
   bila tidak tersedia, lewati.

## 7. Ukur batas wajah dengan orang asli (30 menit)

Batas 0,5 baru diuji dengan kepala 3D karangan. Lakukan ini sebelum warga sungguhan memakainya.

1. Ajak beberapa orang dewasa yang setuju. Lebih banyak orang memberi angka yang lebih berarti.
2. Buat folder **di luar repo**, satu subfolder per orang, tanpa nama asli. Isi masing-masing minimal 3 foto JPG atau PNG yang
   **menghadap depan**, dari hari atau cahaya berbeda:
   ```
   C:\ukur-wajah\orang-1\
   C:\ukur-wajah\orang-2\
   ```
3. Jalankan:
   ```powershell
   cd backend
   npm run wajah:ukur -- "C:\ukur-wajah"
   ```
4. Hasilnya: jumlah foto yang terbaca dan dilewati per orang, lalu dua baris ini:
   - `Orang yang sama: ... lolos di 0.5: N`: N sebaiknya hampir sama dengan jumlah pasang. Bila jauh lebih kecil, orang yang benar sering ditolak.
   - `Orang berbeda: ... lolos di 0.5: N`: N harus **0**. Bila tidak, kosongkan `FACE_SECRET` di server dan minta batasnya diperbaiki.
5. Hapus fotonya. Perintah ini tidak menyimpan atau mengirim apa pun, dan menolak folder di dalam repo.
   ```powershell
   Remove-Item -Recurse "C:\ukur-wajah"
   ```

## 8. Hosting (1 sampai 2 jam)

Yang dibutuhkan server backend:

- **Memori lebih dari 512 MB.** Pembaca wajah membuat server memakai sekitar 310 MB, jadi 512 MB terlalu sempit.
- **Satu proses saja** (satu instance atau replica). Batas percobaan dan pemeriksaan wajah disimpan di memori satu proses.
- **HTTPS.** Tanpa itu kamera tidak bisa dibuka dari ponsel.

Urutannya penting. Bila server sudah ada, pull request dari langkah 5 **belum** digabungkan sampai nomor 6. Perintahnya dijalankan dari
cabang `final/safe-demo` di komputer ini:

1. **Isi pengaturan (environment variables) server:**

   | Nama | Isi |
   | --- | --- |
   | `DATABASE_URL` | alamat database dari hosting |
   | `JWT_SECRET`, `LEDGER_SECRET`, `FACE_SECRET` | tiga kunci berbeda; buat dengan perintah di langkah 3 |
   | `NODE_ENV` | `production` |
   | `TRUST_PROXY` | `1` di Railway atau Render. Tanpa ini semua orang terhitung satu alamat dan bisa saling mengunci |
   | `FRONTEND_URL` | alamat web. Bila belum punya, isi sesudah nomor 7 |
   | `EMAIL_HOST`, `EMAIL_USER`, `EMAIL_PASS` | bila ingin mengirim email; ketiganya wajib, misalnya `smtp.gmail.com` untuk yang pertama. Contoh lama menulis `EMAIL_PASSWORD`; nama itu tidak pernah dibaca |

   Bila server lama sudah punya `LEDGER_SECRET`, jangan diganti.
2. **Cadangkan database** lewat menu backup di hosting. Jangan lanjut tanpa cadangan.
3. **Hentikan versi lama**, lalu pasang skema **sebelum versi baru hidup**. Tanpa tabel baru, ganti password dan ubah akun akan gagal.
   ```powershell
   cd backend
   $env:DATABASE_URL = Read-Host "Alamat database"
   npx prisma db push
   ```
   Pada database lama, Prisma menampilkan daftar data yang akan hilang, lalu bertanya "Do you want to ignore the warning(s)?".
   Jawab **N** dulu, lalu baca daftarnya. Yang wajar: kolom `face_descriptor` dan `face_verified` (mungkin juga tabel
   `face_verification_logs`). Itu data wajah versi lama dan memang harus hilang **permanen**. Bila daftarnya **hanya** tentang `face`:
   ```powershell
   npx prisma db push --accept-data-loss
   ```
   Bila ada nama lain di daftar itu, berhenti dan tanya dulu.
4. **Database baru yang kosong saja:** buat akun contoh dari komputer ini. Isi `LEDGER_SECRET` yang **sama dengan server**.
   ```powershell
   $env:LEDGER_SECRET = Read-Host "LEDGER_SECRET server"
   npm run seed
   ```
   Semua akun contoh memakai kata sandi yang tampil sekali itu. **Simpan sekarang di pengelola kata sandi.** Masuk dan menggantinya baru bisa di nomor 8.
   **Database lama saja:** rapikan cara menulis RT/RW, misalnya `rt1/rw5` menjadi `RT001/RW005`. Jalankan di jendela yang sama.
   ```powershell
   node scripts/rapikan-rt-rw.js
   ```
   Perintah ini hanya mengubah akun warga yang tidak mendapat hak baru karenanya. Akun lain ditampilkan sebagai nomor, peran, dan RT/RW.
   Simpan daftar itu. Halaman **Pengguna** tidak menampilkan nomornya, jadi sesudah nomor 8 cari akunnya begini: pilih perannya di
   saringan peran, lalu cari tulisan lama yang sama di kolom **RT/RW**. Bila ada beberapa yang sama, periksa semuanya. Daftarnya terbagi beberapa halaman: buka semua halaman.
   Bila wilayahnya memang benar, buka **Edit**, lalu simpan. Bila ditolak dengan pesan "RT/RW harus berformat RT001/RW001", tulis dulu
   RT/RW-nya dalam bentuk `RT001/RW005`, lalu simpan lagi.
   Bila menyimpan, RT/RW-nya ditulis dalam bentuk baru dan pemiliknya mendapat hak di wilayah itu.
5. **Bersihkan terminal:** tutup jendela PowerShell itu.
6. **Pasang versi baru:** gabungkan pull request dari langkah 5, bila belum. Bila hosting tidak memasangnya sendiri, mulai pemasangan di sana.
   Sesudah ini **semua orang harus masuk sekali lagi**, juga di aplikasi Android, karena token lama tidak berlaku.
   Untuk Railway, biarkan Root Directory kosong supaya `Dockerfile` di folder utama dipakai. Image ini belum pernah dicoba, jadi baca log build-nya.
7. **Pasang web** (misalnya Vercel) dengan `NEXT_PUBLIC_API_URL` = alamat backend, tanpa `/api`.
   Lalu isi `FRONTEND_URL` di server dengan alamat web itu.
8. **Periksa:** buka `https://<alamat-backend>/api/health`. Harus ada `"status":"ok"`.
   Database baru: buka alamat web, masuk sebagai `admin@example.com` dengan kata sandi dari nomor 4, lalu ganti di **Pengaturan**.
   Akun contoh lain masih memakai kata sandi lama itu. Ganti juga, atau hapus akunnya di halaman **Pengguna**, sebelum warga sungguhan memakai aplikasi.
9. **Server lama:** hapus folder `uploads/faces` bila masih ada. Isinya foto wajah pengguna.
10. **Web versi lama memang online** (langkah 1). Versi itu memakai Next.js 16.0.3, yang punya celah untuk menjalankan kode di server web.
    Buat kunci dan kata sandi baru untuk semua rahasia yang tersimpan di hosting **web** itu, lalu hapus yang lama. Versi baru sudah aman dari celah ini.

Laporan dari sebelum versi ini tidak punya catatan anti-ubah dan tampil "belum tercatat". Itu benar.

## 9. Coba di ponsel (15 menit)

Sesudah langkah 8, buka alamat web `https://...` di ponsel. Ulangi langkah 4 nomor 2 sampai 6 dengan akun contoh.
Bila ada, coba Chrome di Android dan Safari di iPhone. Perhatikan apakah "Wajah tidak terlihat" sering muncul saat kepala diputar.

## 10. Pilihan, bila perlu

- **Chat AI:** isi `GROQ_API_KEY` di `backend/.env` atau di server. Tanpa kunci, warga memakai formulir.
- **Peta Google:** isi `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` di `.env.local` atau di hosting web, dan batasi kuncinya (lihat SECURITY.md).
- **Jaringan uji Polygon Amoy:** lihat [blockchain/README.md](../blockchain/README.md).
- **Lisensi:** README lama menyebut MIT, tetapi berkas `LICENSE` tidak pernah ada. Sepakati dengan tim, lalu tambahkan berkasnya bila setuju.
- **Aplikasi Android:** belum dikompilasi sejak perubahan terakhir, dan hanya memakai password. Di komputer dengan Flutter 3:
  ```powershell
  cd laporin_app
  flutter create .
  flutter pub get
  flutter analyze
  flutter build apk --release --dart-define=API_BASE_URL=https://<alamat-backend>/api
  ```
  Kodenya diubah tanpa bisa dicoba di sini. Sesudah terpasang di ponsel, coba lima hal ini satu kali:
  1. Kirim laporan dengan foto lewat formulir. Laporannya terkirim dan fotonya tampil.
  2. Kirim foto di chat. Fotonya tampil di chat dan asisten menjawab. Kirim beberapa pesan lagi sesudahnya.
  3. Ganti password akun itu di web, lalu buka daftar laporan di ponsel. Halaman masuk harus terbuka.
  4. Tekan **Keluar**, lalu masuk dengan akun lain. Laporan akun pertama tidak boleh tampil.
  5. Buka halaman pendaftaran. Contoh RT/RW tertulis `RT001/RW005`, dan pendaftaran dengan bentuk itu diterima.

  Foto sekarang diperkecil sebelum dikirim. Periksa juga apakah lokasi (GPS) di foto masih ada, sebelum warga sungguhan memakainya:
  isi `PHOTO_STRICT_MODE` = `true` di pengaturan server, nyalakan lokasi di aplikasi kamera ponsel, lalu kirim laporan dengan foto lewat
  formulir. Bila ditolak dengan "Foto tidak memiliki informasi lokasi GPS", lokasinya hilang; catat itu. Sesudahnya hapus lagi
  `PHOTO_STRICT_MODE` dari server: tanpa itu laporan tetap diterima.
- **Merapikan aplikasi Android:** 19 paket di `laporin_app/pubspec.yaml` tidak dipakai (daftar contoh di [AUDIT.md](AUDIT.md) nomor 20), dan
  tiap berkas Gradle ada dua kali. Hapus hanya di komputer dengan Flutter, lalu bangun aplikasinya sekali lagi.

## 11. Keputusan untukmu (tidak mendesak)

Tidak ada yang dihapus. Pilih, lalu minta dikerjakan:

- **Lupa password:** belum ada cara mengatur ulang password yang lupa. Sekarang hanya bisa lewat database. Perlu dibuat?
- **Kode lewat email:** kode verifikasi email tidak melindungi apa pun, karena pendaftaran tidak memintanya. Mengganti email di aplikasi
  Android juga belum benar-benar mengubah email. Selesaikan atau hapus?
- **Tabel `Bantuan` dan `ChatbotTrainingData`**, juga bagian Bantuan di kontrak blockchain, tidak dipakai kode mana pun. Pakai atau hapus?
- **Email dengan huruf besar:** akun baru disimpan dengan huruf kecil. Dua akun lama yang emailnya hanya berbeda huruf besar tetap terpisah,
  dan pemiliknya harus menulis email persis seperti saat mendaftar. Bila ada, hapus yang tidak dipakai.

## 12. Riwayat Git lama (tidak mendesak, pilihan)

Tiga foto wajah pengguna dan alamat email asli masih ada di riwayat Git. **Selama repo tetap private, tidak ada yang harus dilakukan sekarang.**
Foto itu milik orangnya: bila ia meminta dihapus, pakai pilihan B.

Sebelum repo dibuka untuk umum, pilih satu:

- **A. Repo baru tanpa riwayat (paling mudah).** Salin berkas yang sekarang saja, dan biarkan repo lama private:
  ```powershell
  git archive --format=zip -o ..\laporin-tanpa-riwayat.zip final/safe-demo
  ```
  Buka zip itu di folder baru, lalu buat repo baru dari sana.
- **B. Bersihkan riwayat, bersama Abhi.** Semua nomor commit berubah, jadi semua orang harus clone ulang. Buat cadangan dulu.
  Butuh [git filter-repo](https://github.com/newren/git-filter-repo), yang tidak ada di komputer ini, jadi perintah ini belum pernah dijalankan di sini:
  ```powershell
  git clone --mirror <alamat-repo> laporin-bersih
  cd laporin-bersih
  git filter-repo --invert-paths --path uploads --path USER_CREDENTIALS.md --path DEMO_ACCOUNTS.md --path backend/scripts/update-email-password.js --path backend/scripts/seed-real-jakarta.js --path backend/scripts/seed-admin-kelurahan.js --path backend/scripts/seed-rt-rw-structure.js --path backend/scripts/preview-email-templates.js --path backend/scripts/test-rt-dashboard-api.js --path backend/SEEDER_GUIDE.md --path backend/SEED_DATA_GUIDE.md --path public/laporin.apk
  ```
  Dokumen lama lain juga memuat email: ganti isinya dengan `--replace-text`. Sesudah push paksa, minta GitHub Support menghapus
  salinan commit lama. Fork harus dibersihkan sendiri oleh pemiliknya.
