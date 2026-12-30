# Keamanan

## Melaporkan celah

Gunakan **GitHub Security Advisories** di repo ini untuk melaporkan masalah secara privat. Sertakan versi dan konteks dari lingkungan yang Anda kuasai.

Yang didukung hanya cabang `main`.

## Rahasia

- Rahasia hanya ada di `backend/.env` (dibuat `npm run secrets`) dan di pengaturan hosting. Server menolak hidup tanpa `DATABASE_URL`, `JWT_SECRET`, dan `LEDGER_SECRET`, atau bila kuncinya masih contoh.
- `npm run check:secrets` mencari kunci dan data pribadi di semua berkas. CI menjalankannya pada push ke `main` dan pull request.
- Kunci yang pernah masuk Git harus dianggap bocor: cabut di layanannya. Menghapus berkas atau menulis ulang riwayat tidak cukup.
- Apa pun yang berawalan `NEXT_PUBLIC_` terlihat di browser, jadi tidak boleh berisi rahasia. Peta memakai OpenStreetMap tanpa kunci.

## Akun dan sesi

- Password disimpan sebagai hash bcrypt, minimal 8 karakter. Admin pertama minimal 12.
- Mengganti password mengakhiri semua sesi lama akun itu, juga yang dimulai dengan wajah.
- Keluar mematikan semua token akun itu di server, di semua perangkat. Bila server tidak terjangkau saat keluar, token hanya dihapus dari perangkat.
- Akun `pengurus` dan `ketua_rt` hanya bisa dibuat oleh admin RW di RW-nya atau admin. Akun `sekretaris_rt` dan alias
  `sekretaris` juga bisa dibuat oleh ketua RT di RT-nya sendiri.
- Ketua RT, sekretaris, dan pengurus bertindak sesuai perannya di RT pelapor. Admin RW bertindak di RW pelapor setelah
  laporan diteruskan. `admin` dan `admin_sistem` boleh bertindak tanpa wilayah yang terisi. Untuk pembatalan saat laporan
  masih menunggu, yang boleh adalah warga pemilik laporan, pengurus di RT pelapor, dan admin.
- Akun warga baru tidak bisa dipakai sebelum diverifikasi pengurus. Warga yang ingin menghapus akun harus menghubungi pengurus RT/RW yang berwenang.
- Akun admin tidak bisa dihapus atau diturunkan lewat aplikasi, dan email admin lain tidak bisa diubah.
- Bila layanan email aktif, pendaftaran wajib memakai kode enam digit sekali pakai dengan masa berlaku 10 menit sejak dibuat. Layanan nonaktif memberi penanda `email_disabled: true` untuk pendaftaran tanpa kode. Bila pengiriman SMTP gagal saat layanan aktif, pendaftaran tetap memerlukan kode. Akun baru tetap menunggu verifikasi petugas.
- Jawaban pendaftaran dan kirim kode sama untuk email terdaftar maupun tidak; login tetap membandingkan hash bcrypt tiruan bila akun tidak ada.
- Setiap proses yang melayani Socket.io menyediakan lima slot simultan per akun. Slot dicadangkan sebelum koneksi diterima dan dikembalikan saat koneksi atau transport ditutup. Pengiriman peristiwa memeriksa ulang sesi dan hak lihat laporan.
- Web menyimpan token di `localStorage`. Android menyimpannya di `flutter_secure_storage`, dengan `allowBackup="false"`. Build rilis Android hanya menerima API HTTPS.

## Batas percobaan

| Yang dibatasi | Dihitung di |
| --- | --- |
| Masuk dan daftar (termasuk 30 pendaftaran per 15 menit per alamat), login password gagal per email (10 per 15 menit dan 50 per hari), ganti password, kode email (5 kiriman per 24 jam per pasangan IP dan email, serta 20 per email), semua pemeriksaan wajah | database, sama di semua salinan server |
| Pembuatan laporan, chat, pencarian alamat, dan pemeriksaan catatan | database, dengan [batas per akun](docs/AKSES.md#batas-pemakaian-per-akun) |
| Aksi status dan eskalasi, dihitung bersama | database, 60 per akun per 15 menit |
| Pengambilan foto bukti | database, 60 per akun per 15 menit dengan jatah tersendiri |

Kunci penghitung alamat email dan IP disimpan sebagai HMAC. Kuota login password menghitung percobaan yang gagal.
Untuk kuota pasangan kode, alamat IPv6 dikelompokkan per prefiks /64. Pengiriman kode sukses memulai jeda satu menit per email.
Kirim ulang memakai kode dan tenggat yang sama selama kode belum kedaluwarsa dan belum dipakai.

Jatah login wajah per email baru dikurangi setelah tantangan sah dan wajah terbaca, saat pencocokan benar-benar dicoba.

## Catatan anti-ubah

Setiap baris menyimpan versi format hash. Pemeriksa memakai format asli untuk v0. V1 menambahkan ringkasan AI dan waktu
pembuatan laporan bila tersedia. V2 juga mengikat aksi, hash foto bukti bila ada, dan waktu kejadian. Versi 1 dan 2 mengikat
nomor versi dalam HMAC baris. Pemeriksaan mencocokkan rantai, jumlah catatan dengan riwayat, status terakhir,
waktu eskalasi dengan baris `escalate`, dan foto bukti dengan hash baris `work_done` terakhir. Ikuti
[panduan skema dan rollback](docs/DEPLOYMENT.md#mengubah-skema-database) saat memperbarui API.

## Foto bukti selesai

Foto bukti disimpan di `reports.completion_photo` dan hanya dikembalikan oleh `GET /reports/:id/completion-photo` kepada akun
yang boleh melihat laporan. Detail hanya mengirim penanda keberadaan foto. Endpoint foto mengirim `{ photo, revision }`, memakai
`Cache-Control: no-store`, dan menolak revisi yang diminta jika sudah berbeda (409). Jika belum ada foto, server menjawab 404.

Pengurus di RT pelapor dan admin dapat mengunggah foto sebagai bagian dari `work_done`. Server membuang metadata gambar dan
membatasi hasil bersih hingga 3 MiB. Hash foto masuk ke riwayat dan catatan anti-ubah. Aksi baru dan eskalasi memakai revisi
detail, sedangkan pembatalan dan adaptor lama memakai aturan tersendiri. Transaksi perubahan status memakai kunci antrean
bersama dan mengunci akun aktor serta pelapor sebelum memeriksa kewenangan untuk menulis. [Kontrak alur](docs/AKSES.md#alur-laporan)

## Chat dan privasi aplikasi

Chat biasa dapat diproses Groq setelah penyamaran pola data pribadi. Jika percakapan dikenali sebagai rahasia atau draf bertanda
rahasia, chat mengarahkan warga ke formulir. Gunakan formulir sejak awal untuk materi rahasia dan pastikan opsi **Rahasia**
tercentang. Laporan dengan tanda tersebut diproses server tanpa mengirim isi ke Groq atau OpenAI. Android memuat kebijakan
privasi di **Pengaturan → Kebijakan Privasi**, termasuk penggunaan lokasi, pembagian data, dan cara meminta penghapusan akun.
[Kebijakan privasi dalam APK](laporin_app/lib/screens/settings/privacy_policy_screen.dart)

## Data wajah

- Hanya untuk warga dewasa yang setuju. Yang disimpan: 128 angka wajah, terenkripsi (AES-256-GCM) dengan `FACE_SECRET`, beserta waktu dan versi persetujuan. Foto hanya ada di memori selama diperiksa, tidak disimpan atau dicatat di log.
- Data berlaku 12 bulan. Yang kedaluwarsa ditolak saat login dan oleh `GET /auth/face`, lalu dihapus oleh pembersihan harian (Vercel Cron) atau saat server mulai dan setiap 24 jam (server biasa). Pembersihan bisa tertunda bila server atau database gagal.
- Data juga terhapus bila warga mematikannya, mengganti password, menjadi petugas, verifikasinya dicabut, atau akunnya dihapus.
- Urutan arah kepala diacak. Tantangan berlaku 90 detik dan bisa dipakai sekali. Kuota per email adalah 5 percobaan gagal per 15 menit dan 20 per 24 jam, dihitung setelah tantangan sah dan wajah terbaca. Kata sandi tetap tersedia.
- Mematikan masuk dengan wajah **tidak** mengakhiri sesi yang sedang berjalan (paling lama 7 hari). Bila curiga ada orang lain masuk, keluar dari akun atau ganti password.
