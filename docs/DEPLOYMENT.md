# Deployment

## Konfigurasi hosting

| Bagian | Tempat | Alamat |
| --- | --- | --- |
| Web | Vercel, proyek `laporin-web`, folder utama | https://laporin-web-chi.vercel.app |
| API | Vercel, proyek `laporin-api`, folder `backend/`, region Singapura | https://laporin-api.vercel.app |
| Database | Neon PostgreSQL, proyek `laporin`, Singapura | - |
| APK | GitHub Releases | [rilis terbaru](https://github.com/muhammadghiffari/LaporIn/releases/latest) |

Push ke `main` memicu deploy otomatis web dan API. Siapkan skema database sebelum push yang memperbarui aplikasi. APK dibangun dan ditandatangani secara terpisah.

## Mengubah environment variable

Buka proyek di dashboard Vercel, pilih **Settings → Environment Variables**, lalu pilih **Production**. Simpan perubahan dan
lakukan **Redeploy** dari halaman **Deployments**. Simpan nilai rahasia di pengaturan hosting. Daftar variabel ada di [README](../README.md#konfigurasi).

Jika ingin mengaktifkan email, isi `EMAIL_HOST`, `EMAIL_USER`, dan `EMAIL_PASS` pada proyek API. Gunakan `EMAIL_PORT` sesuai
layanan SMTP (bawaan 587, port 465 memakai TLS langsung). Uji kirim kode dan pendaftaran dengan inbox uji setelah deploy.
Pendaftaran memerlukan kode saat layanan aktif, jadi selesaikan pengujian SMTP sebelum membuka pendaftaran.

## Mengubah skema database

Deploy API tidak memasang skema. Untuk **database produksi yang sudah berisi data**, siapkan cadangan atau titik restore.
Jika tersedia, coba perubahan di cabang database uji. Gunakan sambungan PostgreSQL langsung dari Neon untuk perubahan skema,
bukan URL `-pooler` yang dipakai runtime API.

Pasang kolom berikut lewat SQL Editor Neon atau klien PostgreSQL sebelum deploy API. Jalankan pernyataan untuk kolom yang
belum ada dan pastikan tipe serta nilai bawaan kolom yang sudah tersedia sesuai dengan SQL di bawah.

```sql
ALTER TABLE "ledger_entries" ADD COLUMN "hash_version" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "reports" ADD COLUMN "escalated_at" TIMESTAMP(3);
ALTER TABLE "reports" ADD COLUMN "completion_photo" TEXT;
ALTER TABLE "report_status_history" ADD COLUMN "action" VARCHAR(30);
ALTER TABLE "report_status_history" ADD COLUMN "photo_hash" CHAR(64);
```

Sumber SQL di repo adalah [kolom versi ledger](../backend/prisma/migrations/20261230000000_add_ledger_hash_version/migration.sql)
dan [kolom alur laporan](../backend/prisma/migrations/20261231000000_add_report_workflow/migration.sql). Cocokkan skema setelah
perubahan dengan perintah berikut dari folder `backend/`. Untuk database kosong, siapkan seluruh skema dengan
`npx prisma db push` memakai URL langsung.

```bash
npx prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --script
```

Biarkan riwayat lama tetap tersimpan. Baris tanpa versi sebelumnya mendapat bawaan 0 dari kolom baru. Kolom eskalasi, foto
bukti, dan metadata aksi dibiarkan kosong pada riwayat yang memang tidak memilikinya. Rilis email memakai tabel
`rate_limits` yang sudah ada untuk giliran kirim kode.

### Urutan deploy dan rollback

1. Pasang SQL di atas dan periksa skema.
2. Deploy API yang membaca ledger v0, v1, dan v2. Untuk pemutakhiran dengan beberapa instans, arahkan trafik mutasi ke API baru
   setelah instans dengan penulis status lama dikeluarkan. Pastikan semua pembaca yang masih melayani database mengenali v2
   sebelum aksi baru mulai ditulis.
3. Periksa `GET /api/health`, detail laporan lama, dan **Cocok dengan catatan**. Uji satu alur sampai verifikasi dan buka foto
   bukti dengan akun berhak. Setelah itu, deploy web dan bagikan APK baru.

Setelah baris v2 pertama tersimpan, rollback API harus tetap memuat pembaca v0/v1/v2. API pra-alur yang hanya mengenali v0/v1,
termasuk branch `release/v1.1.3` sebelum integrasi ini, tidak dapat memverifikasi rantai global setelah ada baris v2.
Untuk menarik fitur, gunakan versi yang masih memiliki pembaca v2 dengan aturan mutasi baru, atau hentikan mutasi sementara.
Pertahankan kolom tambahan, riwayat, dan `LEDGER_SECRET`.

## Memasang dari nol

1. Buat database PostgreSQL, lalu pasang skemanya (lihat di atas).
2. Buat admin pertama. Skrip ini tidak membuat akun contoh:
   ```bash
   cd backend
   export DATABASE_URL='...' ADMIN_EMAIL='...' ADMIN_NAME='...'
   read -rs ADMIN_PASSWORD && export ADMIN_PASSWORD   # minimal 12 karakter
   npm install && node scripts/buat-admin.js
   ```
3. API: proyek Vercel dengan Root Directory `backend`. Isi `DATABASE_URL` (alamat `-pooler`), `JWT_SECRET`, `LEDGER_SECRET`, `CRON_SECRET`, `TRUST_PROXY=1`, dan `FRONTEND_URL`.
   Isi `FACE_SECRET` jika ingin mengaktifkan masuk dengan wajah di web.
4. Web: proyek Vercel dari folder utama. Isi `NEXT_PUBLIC_API_URL` dengan alamat API.
5. Periksa `https://<api>/api/health`, lalu masuk sebagai admin dan ganti passwordnya.
6. Sebagai admin atau admin RW, buka halaman **Pengguna** dan buat akun pengurus serta ketua RT/sekretaris RT. Pengurus mengerjakan laporan dengan foto bukti; ketua/sekretaris RT menerima, menolak, meneruskan ke RW, dan memverifikasi; admin RW menindaklanjuti laporan yang sudah diteruskan.

`LEDGER_SECRET` tidak boleh diganti: catatan lama tidak bisa diperiksa lagi. `FACE_SECRET` yang diganti membuat data wajah lama tidak terbaca.

## Realtime dan batas hosting

Pada konfigurasi Vercel proyek ini, titik masuk Functions mengekspor aplikasi Express. Detail laporan web memakai pemeriksaan
tiap 15 detik saat halaman terlihat dan soket tidak tersambung, sedangkan daftar dan antrean diperiksa tiap 10 detik.
Konfigurasi Socket.io pada repo ini berjalan pada server HTTP dari proses Node biasa.
[Panduan WebSocket Vercel](https://vercel.com/docs/functions/websockets)

`Dockerfile` menjalankan API sebagai satu proses. Sediakan HTTPS dan memori lebih dari 512 MB. Pada proses Socket.io itu,
satu akun memperoleh lima slot sambungan sekaligus. Pembersihan data kedaluwarsa berjalan saat server mulai dan tiap 24 jam,
tetapi pada Vercel pembersihan dijalankan oleh Cron dengan `CRON_SECRET`. Batas ukuran unggahan dijelaskan di [AKSES.md](AKSES.md#batas-ukuran-masukan).

## Membangun APK

Sebelum membangun, naikkan `version` di `laporin_app/pubspec.yaml` (nama versi dan build number) di atas rilis sebelumnya. Buat APK bertanda tangan yang menunjuk ke API HTTPS.

```bash
cd laporin_app
flutter build apk --release --android-skip-build-dependency-validation \
  --dart-define=API_BASE_URL=https://laporin-api.vercel.app/api
```

Tanda tangan rilis perlu `android/key.properties`. Ikuti [panduan Android](../laporin_app/README.md), cek APK di ponsel fisik,
lalu unggah APK dan `SHA256SUMS.txt` ke GitHub Release. APK lama yang belum mengenal `awaiting_verification` dapat menampilkannya
sebagai teks mentah abu-abu. Mutasi petugas dilakukan lewat web.

## Cadangan

- Database: fitur restore atau `pg_dump` dari Neon.
- Keystore Android dan kunci produksi: simpan terenkripsi di luar komputer pembangun. Tanpa keystore, pengguna tidak bisa memperbarui aplikasi.
