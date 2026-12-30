# Deployment

## Yang berjalan sekarang

| Bagian | Tempat | Alamat |
| --- | --- | --- |
| Web | Vercel, proyek `laporin-web`, folder utama | https://laporin-web-chi.vercel.app |
| API | Vercel, proyek `laporin-api`, folder `backend/`, region Singapura | https://laporin-api.vercel.app |
| Database | Neon PostgreSQL, proyek `laporin`, Singapura | - |
| APK | GitHub Releases | [rilis terbaru](https://github.com/muhammadghiffari/LaporIn/releases/latest) |

Push ke `main` memasang web dan API secara otomatis. APK dibangun manual.

## Mengubah environment variable

Buka proyeknya di dashboard Vercel, **Settings → Environment Variables**, pilih **Production**. Sesudah menyimpan, buka **Deployments** lalu **Redeploy** yang paling atas. Daftar variabel ada di [README](../README.md#konfigurasi). Jangan menempel nilainya di chat, issue, atau berkas di repo.

## Mengubah skema database

Skema tidak dipasang otomatis. Pasang **sebelum** kode yang memerlukannya di-push:

```bash
cd backend
export DATABASE_URL='...'   # alamat langsung dari Neon, bukan yang -pooler
npx prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --script
npx prisma db push
```

Baca keluaran perintah pertama. Bila ada `DROP`, cadangkan database dan pastikan itu memang dimaksud.

Perubahan skema juga disimpan sebagai migrasi tambahan di `backend/prisma/migrations/` (hanya menambah tabel/kolom, tanpa `DROP`).
Untuk pembaruan ini, kolom berikut harus ditambahkan **sebelum** kode baru dipasang (migrasi `20261231000000_add_report_workflow`):

```sql
ALTER TABLE "reports" ADD COLUMN "escalated_at" TIMESTAMP(3);
ALTER TABLE "reports" ADD COLUMN "completion_photo" TEXT;
ALTER TABLE "report_status_history" ADD COLUMN "action" VARCHAR(30);
ALTER TABLE "report_status_history" ADD COLUMN "photo_hash" CHAR(64);
```

Pastikan kolom `ledger_entries.hash_version` (integer, bawaan 0) sudah ada. Pasang kolom tambahan sebelum deploy API.
Saat membuka aksi alur baru, pastikan semua instans API yang melayani database sudah membaca ledger versi 2 dan instans
yang masih memakai aturan perubahan status lama sudah berhenti melayani mutasi.

Setelah baris ledger versi 2 pertama tersimpan, jangan rollback API ke `release/v1.1.3`. Pemeriksa pada rilis itu hanya
mengenali versi 0 dan 1. Karena pemeriksaan membaca rantai global, satu baris versi 2 membuat rilis itu melaporkan rantai tidak valid,
termasuk saat memeriksa laporan lama. Jika perlu menarik fitur, gunakan deploy yang tetap bisa membaca versi 0, 1, dan 2
serta pertahankan aturan mutasi baru atau nonaktifkan mutasi. Pertahankan kolom tambahan dan catatan yang sudah tersimpan.

## Memasang dari nol

1. Buat database PostgreSQL, lalu pasang skemanya (lihat di atas).
2. Buat admin pertama. Skrip ini tidak membuat akun contoh:
   ```bash
   cd backend
   export DATABASE_URL='...' ADMIN_EMAIL='...' ADMIN_NAME='...'
   read -rs ADMIN_PASSWORD && export ADMIN_PASSWORD   # minimal 12 karakter
   npm install && node scripts/buat-admin.js
   ```
3. API: proyek Vercel dengan Root Directory `backend`. Isi `DATABASE_URL` (alamat `-pooler`), `JWT_SECRET`, `LEDGER_SECRET`, `FACE_SECRET`, `CRON_SECRET`, `TRUST_PROXY=1`, dan `FRONTEND_URL`.
4. Web: proyek Vercel dari folder utama. Isi `NEXT_PUBLIC_API_URL` dengan alamat API.
5. Periksa `https://<api>/api/health`, lalu masuk sebagai admin dan ganti passwordnya.
6. Sebagai admin atau admin RW, buka halaman **Pengguna** dan buat akun pengurus serta ketua RT/sekretaris RT. Pengurus mengerjakan laporan dengan foto bukti; ketua/sekretaris RT menerima, menolak, meneruskan ke RW, dan memverifikasi; admin RW menindaklanjuti laporan yang sudah diteruskan.

`LEDGER_SECRET` tidak boleh diganti: catatan lama tidak bisa diperiksa lagi. `FACE_SECRET` yang diganti membuat data wajah lama tidak terbaca.

## Server biasa (bukan Vercel)

`Dockerfile` di folder utama menjalankan API sebagai satu proses, dengan koneksi realtime (Socket.io). Perlu memori lebih dari 512 MB dan HTTPS. Pembersihan data kedaluwarsa berjalan sendiri, jadi `CRON_SECRET` tidak diperlukan.

## Membangun APK

```bash
cd laporin_app
flutter build apk --release --dart-define=API_BASE_URL=https://laporin-api.vercel.app/api
```

Tanda tangan rilis perlu `android/key.properties`; lihat [laporin_app/README.md](../laporin_app/README.md). Naikkan `version` di `pubspec.yaml` setiap rilis, lalu unggah APK dan `SHA256SUMS.txt` ke GitHub Release baru.

## Cadangan

- Database: fitur restore atau `pg_dump` dari Neon.
- Keystore Android dan kunci produksi: simpan terenkripsi di luar komputer pembangun. Tanpa keystore, pengguna tidak bisa memperbarui aplikasi.
