# Yang harus dilakukan pemilik

Nilai kata sandi, email, dan kunci sengaja tidak ditulis di sini.

## 1. Segera: data pribadi masih terbuka di GitHub

Cabang ini membersihkan berkas yang sekarang, tetapi `main` di GitHub dan seluruh riwayatnya masih berisi:

- **3 foto wajah pengguna** di `backend/uploads/faces/` (tidak dibuka saat dibersihkan, hanya dihapus)
- daftar akun dengan alamat email asli dan satu kata sandi yang sama (`USER_CREDENTIALS.md`, `DEMO_ACCOUNTS.md`, seeder lama)
- **sandi aplikasi email** (App Password) di `backend/scripts/update-email-password.js`
- **kata sandi tiap peran**, termasuk admin sistem, di `backend/scripts/seed.js` lama dan beberapa dokumen (`docs/CARA_JALANKAN.md`,
  `docs/SETUP_GUIDE.md`, `docs/QUICK_START.md`, `docs/TROUBLESHOOTING.md`)

Langkahnya, berurutan:

1. **Tutup repo dulu.** GitHub → repo → Settings → General → Danger Zone → Change repository visibility → Private.
   Lakukan untuk salinan `muhammadghiffari/LaporIn`, dan minta Abhi melakukan yang sama untuk repo miliknya.
   Fork yang sudah ada tidak ikut tertutup: periksa di Insights → Forks.
2. **Cabut App Password email.** Pemilik akun email itu membuka https://myaccount.google.com/apppasswords, menghapus
   sandi untuk LaporIn, lalu memeriksa aktivitas keamanan akunnya.
3. **Ganti kata sandi** setiap akun yang pernah memakai kata sandi demo atau dibuat oleh seeder lama (admin sistem, admin RW, ketua RT, sekretaris, pengurus, warga), di aplikasi LaporIn yang sedang online
   dan di layanan lain bila sandinya sama. Akun demo dengan email asli di server online lebih baik dihapus.
4. **Beri tahu orangnya.** Pemilik email dan tiga orang di foto berhak tahu bahwa datanya pernah terbuka.
5. **Ganti kunci server.** Buat `JWT_SECRET` baru (semua orang harus masuk lagi), dan ganti kunci lain
   (Groq, Google Maps, dompet uji) bila pernah ditaruh di berkas repo.

### Riwayat Git lama: pilih satu, bersama Abhi

- **A. Biarkan riwayat, setelah semua sandi diganti.** Paling mudah. Foto wajah dan email tetap bisa dilihat siapa pun
  yang punya akses, jadi repo harus tetap private. Untuk memamerkan proyek, buat repo baru dari berkas sekarang tanpa riwayat.
- **B. Hapus dari riwayat dengan `git filter-repo`.** Mengubah semua nomor commit, jadi semua orang harus clone ulang.
  Pilih ini bila repo ingin publik lagi. Buat cadangan dulu, lalu di clone baru:
  ```
  git clone --mirror <alamat-repo> laporin-bersih
  cd laporin-bersih
  git filter-repo --invert-paths --path backend/uploads --path USER_CREDENTIALS.md --path DEMO_ACCOUNTS.md --path backend/scripts/update-email-password.js --path backend/scripts/seed-real-jakarta.js --path backend/scripts/seed-admin-kelurahan.js --path backend/scripts/seed-rt-rw-structure.js --path backend/scripts/preview-email-templates.js --path backend/scripts/test-rt-dashboard-api.js --path backend/SEEDER_GUIDE.md --path backend/SEED_DATA_GUIDE.md --path public/laporin.apk
  ```
  Dokumen lama di `docs/` juga memuat email: ganti isinya dengan `--replace-text`. Setelah push paksa, minta GitHub Support
  menghapus cache commit lama, karena commit lama masih bisa dibuka lewat alamatnya.

## 2. Server dan database yang sudah online

- Tambahkan `LEDGER_SECRET` (acak, minimal 32 karakter) sebelum memasang versi ini. Tanpa itu server tidak hidup.
  Jangan diganti sesudahnya: catatan lama akan gagal diperiksa.
- Isi `TRUST_PROXY=1` di Railway atau Render. Tanpa itu semua orang terhitung satu alamat, dan 30 kali salah kata sandi mengunci login semua orang selama 15 menit.
- Nama variabel email sekarang `EMAIL_PASS` (contoh lama menulis `EMAIL_PASSWORD`, yang tidak pernah dibaca).
- Cadangkan database, lalu jalankan `npx prisma db push`. Ini **menghapus permanen kolom wajah** dan tabel log wajah.
  Prisma akan meminta `--accept-data-loss`; itu memang tujuannya.
- Hapus juga folder `uploads/faces` di server bila ada.
- Laporan yang dibuat sebelum versi ini tidak punya catatan anti-ubah dan akan tampil "belum tercatat".

## 3. Aplikasi Android

- `public/laporin.apk` dihapus karena masih berisi masuk dengan wajah. Tautan unduhnya juga dihapus.
- Flutter tidak ada di komputer ini, jadi perubahan di `laporin_app/` **belum dikompilasi**. Di komputer dengan Flutter 3:
  `cd laporin_app`, `flutter pub get`, `flutter analyze`, lalu `flutter build apk --release`.

## 4. Pilihan, bila perlu

- Chat AI: isi `GROQ_API_KEY` di `backend/.env`. Tanpa kunci, warga memakai formulir.
- Jaringan uji Polygon Amoy: lihat `blockchain/README.md`. Tidak wajib.
- CI: `.github/workflows/ci.yml` baru berjalan setelah cabang ini di-push. Hasil hijau di GitHub belum pernah terlihat.
- Lisensi: README lama menyebut MIT, tetapi berkas `LICENSE` tidak pernah ada. Sebutan itu dihapus. Bila memang MIT, sepakati dengan tim lalu tambahkan berkasnya.
