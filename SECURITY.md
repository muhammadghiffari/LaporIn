# Keamanan

## Melaporkan celah

Laporkan lewat **GitHub Security Advisories** di repo ini, jangan lewat issue publik. Sertakan langkah mengulangnya dan jangan mencoba pada data orang lain.

Yang didukung hanya cabang `main`.

## Rahasia

- Rahasia hanya ada di `backend/.env` (dibuat `npm run secrets`) dan di pengaturan hosting. Server menolak hidup tanpa `DATABASE_URL`, `JWT_SECRET`, dan `LEDGER_SECRET`, atau bila kuncinya masih contoh.
- `npm run check:secrets` mencari kunci dan data pribadi di semua berkas. CI menjalankannya setiap push.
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
- Bila layanan email dikonfigurasi (`EMAIL_HOST`, `EMAIL_USER`, `EMAIL_PASS`), pendaftaran wajib menyertakan kode 6 digit yang dikirim ke email dan kode hanya bisa dipakai sekali. Tanpa konfigurasi email, pendaftaran tetap jalan tanpa kode dan akun menunggu verifikasi pengurus.
- Jawaban pendaftaran dan kirim kode sama untuk email terdaftar maupun tidak; login tetap membandingkan hash bcrypt tiruan bila akun tidak ada.
- Satu akun dibatasi 5 sambungan Socket.io sekaligus; sambungan ke-6 ditolak. Di Vercel (tanpa WebSocket) batas ini tidak terpakai.
- Web menyimpan token di `localStorage`. Android menyimpannya di `flutter_secure_storage`, dengan `allowBackup="false"`. Build rilis Android hanya menerima API HTTPS.

## Batas percobaan

| Yang dibatasi | Dihitung di |
| --- | --- |
| Masuk dan daftar (termasuk 30 pendaftaran per 15 menit per alamat), login password gagal per email (10 per 15 menit dan 50 per hari), ganti password, kode email (5 kiriman per 24 jam per pasangan IP dan email, serta 20 per email), semua pemeriksaan wajah | database, sama di semua salinan server |
| Membuat laporan, chat, mencari alamat, memeriksa catatan (30 per 15 menit per akun) | database, sama di semua salinan server; angkanya di [docs/AKSES.md](docs/AKSES.md) |

Email dan alamat IP di tabel hitungan disimpan sebagai HMAC, bukan apa adanya. Batas login password hanya menghitung yang gagal.
Untuk kuota pasangan kode, alamat IPv6 dikelompokkan per prefiks /64. Pengiriman kode sukses memulai jeda satu menit per email.
Kirim ulang memakai kode dan tenggat yang sama selama kode belum kedaluwarsa dan belum dipakai.

Jatah login wajah per email baru dikurangi setelah tantangan sah dan wajah terbaca, saat pencocokan benar-benar dicoba.

## Catatan anti-ubah

Setiap baris menyimpan versi format hash. Versi 0 (catatan lama) tetap diperiksa dengan cara lama; versi 1 (baris biasa) ikut mengikat ringkasan AI dan waktu laporan dibuat bila ada; versi 2 (baris aksi) menambah aksi, hash foto bukti, dan waktu kejadian. Baris berformat baru ditolak bila versi atau isinya diturunkan untuk menutupi perubahan. Pemeriksaan juga mengharuskan jumlah riwayat sama dengan jumlah catatan, status terakhir sama dengan status laporan, waktu eskalasi sama persis dengan baris `escalate` (paling banyak satu), dan `completion_photo` cocok dengan hash baris `work_done` terakhir.

## Foto bukti selesai

Foto bukti disimpan di `reports.completion_photo` dan hanya dikirim lewat `GET /reports/:id/completion-photo` kepada orang yang boleh melihat laporan itu (404 bila belum ada). Kolom itu tidak pernah ikut di daftar, peta, feed, statistik, chat, socket, maupun mutasi. Hanya pengurus/admin yang bisa mengunggahnya untuk aksi `work_done`; foto dibersihkan lebih dulu (GPS dan metadata kamera dibuang), maksimal 3 MiB sesudah dibersihkan, dan hash-nya tercatat di riwayat dan catatan anti-ubah. Aksi dengan `action` dan eskalasi wajib membawa `revision` dari detail. Adaptor lama `{status}` dan endpoint pembatalan tidak mewajibkannya. Transaksi memakai kunci antrean yang sama sehingga dua verifikasi dengan revisi yang sama hanya menghasilkan satu keputusan.

## Data wajah

- Hanya untuk warga dewasa yang setuju. Yang disimpan: 128 angka wajah, terenkripsi (AES-256-GCM) dengan `FACE_SECRET`, beserta waktu dan versi persetujuan. Foto hanya ada di memori selama diperiksa, tidak disimpan atau dicatat di log.
- Data berlaku 12 bulan. Yang kedaluwarsa ditolak saat login dan oleh `GET /auth/face`, lalu dihapus oleh pembersihan harian (Vercel Cron) atau saat server mulai dan setiap 24 jam (server biasa). Pembersihan bisa tertunda bila server atau database gagal.
- Data juga terhapus bila warga mematikannya, mengganti password, menjadi petugas, verifikasinya dicabut, atau akunnya dihapus.
- **Tidak menghentikan semua penipuan.** Foto dari beberapa arah, video, topeng, atau orang yang mirip bisa lolos. Batas 0,5 baru diuji dengan kepala 3D karangan. Yang membantu: urutan arah kepala diacak, satu pemeriksaan hanya berlaku sekali selama 90 detik, dan percobaan gagal per email dibatasi 5 dalam 15 menit dan 20 dalam 24 jam, dihitung hanya setelah tantangan sah dan wajah terbaca. Password tetap lebih aman.
- Mematikan masuk dengan wajah **tidak** mengakhiri sesi yang sedang berjalan (paling lama 7 hari). Bila curiga ada orang lain masuk, keluar dari akun atau ganti password.
