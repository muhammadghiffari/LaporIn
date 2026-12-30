# Siapa boleh memakai apa

Tabel ini diperiksa oleh `backend/tests/endpoints.test.js`: setiap baris dipanggil dengan setiap peran, dan endpoint baru
yang belum ditulis di sini membuat test gagal. `ya` = boleh, `-` = ditolak (403), `sendiri` = hanya untuk laporan sendiri.

Berlaku untuk semua baris: peran dibaca dari database, bukan dari token. Warga yang belum diverifikasi selalu ditolak.
Boleh memakai endpoint tidak berarti melihat semua isinya. Aturan isinya ada di bawah tabel.

| Endpoint | warga | pengurus | sekretaris_rt | ketua_rt | admin_rw | admin | Untuk apa |
| --- | --- | --- | --- | --- | --- | --- | --- |
| POST /reports | ya | - | - | - | - | - | Membuat laporan |
| GET /reports | ya | ya | ya | ya | ya | ya | Daftar laporan |
| GET /reports/map | ya | ya | ya | ya | ya | ya | Laporan di peta |
| GET /reports/realtime-feed | ya | ya | ya | ya | ya | ya | Laporan terbaru |
| GET /reports/:id | ya | ya | ya | ya | ya | ya | Satu laporan |
| GET /reports/:id/verify | ya | ya | ya | ya | ya | ya | Periksa catatan anti-ubah |
| PATCH /reports/:id/status | - | ya | - | - | - | ya | Ubah status |
| POST /reports/:id/cancel | sendiri | ya | - | - | - | ya | Batalkan laporan yang masih menunggu |
| POST /reports/reverse-geocode | ya | ya | ya | ya | ya | ya | Nama tempat dari koordinat |
| POST /reports/admin/rt-rw/set-location | - | - | - | ya | ya | ya | Batas wilayah RT/RW |
| GET /reports/stats | - | ya | ya | ya | ya | ya | Statistik laporan |
| GET /reports/stats/warga | ya | - | - | - | - | - | Statistik laporan sendiri |
| GET /reports/stats/rt-list | - | - | - | - | ya | ya | Daftar RT |
| GET /reports/stats/by-rt | - | - | - | - | ya | ya | Statistik per RT |
| GET /reports/stats/rw-list | - | - | - | - | - | ya | Daftar RW |
| GET /reports/stats/rw-summary | - | - | - | - | - | ya | Ringkasan RW |
| GET /reports/:id/blockchain-logs | - | - | - | - | - | ya | Hash di jaringan uji (opsional) |
| GET /reports/blockchain/all-logs | - | - | - | - | - | ya | Semua hash di jaringan uji (opsional) |
| POST /chat | ya | ya | ya | ya | ya | ya | Asisten chat |
| POST /nlp/intent | ya | ya | ya | ya | ya | ya | Menebak maksud pesan |
| POST /nlp/classify | ya | ya | ya | ya | ya | ya | Menebak kategori |
| POST /nlp/redact | ya | ya | ya | ya | ya | ya | Menyamarkan data pribadi |
| GET /auth/me | ya | ya | ya | ya | ya | ya | Profil sendiri |
| POST /auth/logout | ya | ya | ya | ya | ya | ya | Keluar dari semua perangkat |
| PATCH /auth/profile | ya | ya | ya | ya | ya | ya | Ubah nama sendiri |
| PATCH /auth/password | ya | ya | ya | ya | ya | ya | Ubah password sendiri |
| GET /auth/face | ya | - | - | - | - | - | Keadaan masuk dengan wajah dan teks persetujuannya |
| POST /auth/face/enroll/start | ya | - | - | - | - | - | Setuju, lalu mulai mendaftarkan wajah (password diminta lagi) |
| POST /auth/face/enroll | ya | - | - | - | - | - | Simpan wajah sebagai angka terkunci |
| DELETE /auth/face | ya | - | - | - | - | - | Matikan dan hapus data wajah |
| GET /auth/stats/warga | - | ya | ya | ya | ya | ya | Statistik warga |
| GET /auth/users | - | - | ya | ya | ya | ya | Daftar akun |
| POST /auth/users | - | - | ya | ya | ya | ya | Buat akun di bawah perannya |
| PUT /auth/users/:id | - | - | - | - | - | ya | Ubah akun; peran admin dan email admin lain tidak bisa diubah |
| DELETE /auth/users/:id | - | - | ya | ya | ya | ya | Hapus akun di bawah perannya, tidak pernah akun admin atau akun sendiri |
| GET /auth/warga/pending-verification | - | - | ya | ya | ya | ya | Warga yang menunggu verifikasi |
| POST /auth/warga/:userId/verify | - | - | ya | ya | ya | ya | Terima atau tolak pendaftaran |

Tanpa masuk (jumlah percobaan dibatasi, kecuali `/health`): `POST /auth/register`, `POST /auth/login`,
`POST /auth/send-verification-code`, `POST /auth/verify-code`, `POST /auth/face/login/start`, `POST /auth/face/login`, `GET /health`.

## Pendaftaran

Bila layanan email aktif (`EMAIL_HOST`, `EMAIL_USER`, dan `EMAIL_PASS` diisi), `POST /auth/register` wajib menyertakan `code`
6 digit yang dikirim lewat `POST /auth/send-verification-code` untuk email itu. Kode hanya bisa dipakai sekali dan berlaku
10 menit. Bila layanan email tidak dikonfigurasi, pendaftaran tetap bisa tanpa kode, dan akun tetap menunggu verifikasi pengurus.
Pengiriman ulang memakai kode dan tenggat yang sama selama kode masih berlaku dan belum dipakai. Email menampilkan waktu
kedaluwarsa dalam WIB. Setelah pengiriman berhasil, tunggu satu menit sebelum meminta lagi untuk email yang sama. Jatah per
24 jam adalah 5 pengiriman sukses per pasangan IP dan email serta 20 pengiriman sukses per email. Untuk kuota pasangan,
IPv6 dikelompokkan per prefiks /64. Batas 10 permintaan per 15 menit per alamat jaringan berlaku untuk kirim dan verifikasi kode, dihitung bersama.

Jawaban `POST /auth/register` dan `POST /auth/send-verification-code` sama untuk email yang sudah terdaftar maupun belum.

## Masuk dengan password

Percobaan yang gagal dihitung per email di database: 10 kali dalam 15 menit dan 50 kali dalam 24 jam. Yang berhasil tidak
dihitung. Batas 30 percobaan gagal dalam 15 menit per alamat jaringan juga tetap berlaku. Karena batas per email ini, orang
lain yang tahu email Anda bisa menutup sementara masuk dengan password sebuah akun; batas ini melindungi dari tebakan dari
banyak alamat. Sesudah batas, server menjawab 429.

## Akun pengurus

Akun `pengurus` boleh mengubah status laporan, jadi hanya admin RW dan admin yang membuat atau menghapusnya. Ketua dan sekretaris RT tidak bisa.

## Akun admin

Akun `admin` dan `admin_sistem` tidak bisa dihapus lewat aplikasi, dan perannya tidak bisa diubah, juga oleh `admin_sistem`.
Tanpa aturan kedua, admin bisa dijadikan warga dulu lalu dihapus. Email admin lain juga tidak bisa diubah, karena itu mengunci
akunnya. Email sendiri boleh diubah. `admin_sistem` tetap boleh mengubah nama dan data lain sebuah akun admin.

## Masuk dengan wajah

Hanya untuk warga yang sudah diverifikasi, dan mati sampai warga menyetujuinya. Setelah 12 bulan, data wajah kedaluwarsa ditolak saat
login dan oleh `GET /auth/face`. Pembersihan dilakukan saat server mulai dan setiap 24 jam selama server berjalan, dan bisa tertunda
bila server mati atau database gagal. Data wajah juga terhapus bila warga mematikannya, mengganti password, menjadi petugas,
verifikasinya dicabut, atau akunnya dihapus. Batas jatah per email adalah 5 percobaan gagal dalam 15 menit dan 20 dalam 24 jam,
dan baru dikurangi setelah tantangannya sah dan wajahnya terbaca (pencocokan benar-benar dicoba); tantangan palsu atau gambar
tak terbaca tidak menghabiskan jatah email. Batas 30 percobaan dalam 15 menit per alamat jaringan dan 10 kali mulai mendaftarkan
wajah dalam 15 menit per akun tetap berlaku. Batas login wajah dan password terpisah.

## Keluar

Keluar mematikan semua token akun itu di server, jadi perangkat lain ikut keluar. Bila server tidak terjangkau saat keluar, token hanya
dihapus dari perangkat dan tetap berlaku sampai habis masanya (7 hari).

## Ganti password

Semua sesi lama akun itu berakhir; yang mengganti mendapat token baru dan tetap masuk. Batasnya 30 percobaan gagal dalam 15 menit
untuk satu akun.

## Batas pemakaian per akun

Dihitung per akun, bukan per alamat jaringan. Sesudah batas, server menjawab 429 dengan pesan yang tampil di halaman.

| Yang dipakai | Dalam 15 menit | Dalam 24 jam |
| --- | --- | --- |
| `POST /chat` dan `POST /nlp/intent`, dijumlahkan | 60 | 300 |
| Mengirim laporan, lewat `POST /reports` dan dari chat, dijumlahkan | 20 | 50 |
| `POST /reports/reverse-geocode` | 30 | - |
| `GET /reports/:id/verify` | 30 | - |

Semua hitungan di tabel ini disimpan di database (tabel `rate_limits`), jadi berlaku sama di semua salinan server.
`GET /reports` memberi paling banyak 1000 laporan per permintaan; `total` menyebut jumlah semuanya, dan `offset` meminta sisanya.

## Batas ukuran masukan

| Masukan | Batas |
| --- | --- |
| Badan permintaan | 10 MB untuk `POST /reports` dan `POST /chat` sesudah masuk, lainnya 100 KB (daftar wajah 1,6 MB) |
| Deskripsi laporan | 5.000 huruf |
| Alasan pembatalan | 1.000 huruf |
| Teks untuk `/nlp/*` | 4.000 huruf |
| Batas wilayah | 3 sampai 500 titik |

Formulir web dan aplikasi Android membatasi deskripsi laporan 5.000 huruf dan alasan pembatalan 1.000 huruf.

## Mode ketat lokasi dan foto

Bila `LOCATION_STRICT_MODE=true`, laporan wajib membawa koordinat yang sah (angka hingga, latitude -90 sampai 90, longitude
-180 sampai 180; 0 dianggap angka sah) dan lokasi harus di dalam batas wilayah RT/RW; koordinat kosong atau tidak sah ditolak 400.
Bila `PHOTO_STRICT_MODE=true`, koordinat yang sah juga wajib ada, dan foto harus memiliki waktu pengambilan yang tidak lebih tua
dari batas usia serta tidak lebih dari 5 menit di masa depan; foto tanpa waktu pengambilan ditolak 400. Bila kedua mode mati
(bawaan), pelanggaran hanya menjadi peringatan. Catatan anti-ubah memakai format hash berversi: catatan lama (versi 0) tetap
lolos pemeriksaan, sedangkan baris baru (versi 1) juga mengikat ringkasan AI dan waktu laporan dibuat.

## Sambungan realtime

Satu akun boleh memiliki paling banyak 5 sambungan Socket.io sekaligus; sambungan ke-6 ditolak. Di Vercel (tanpa WebSocket)
batas ini tidak terpakai.

## Mengubah akun

`PUT /auth/users/:id` menjawab 409 bila peran, email, atau RT/RW akun itu berubah sejak dibaca. Formulir web mengirim `role_awal` dan
`rt_rw_awal`, peran dan RT/RW saat formulir dibuka. Klien yang tidak mengirimnya tetap bisa menyimpan, tetapi hanya perubahan di saat yang sama yang diketahui.

## Laporan mana yang terlihat

| Peran | Laporan yang terlihat |
| --- | --- |
| warga | miliknya, dan laporan biasa dari RT yang sama. Laporan rahasia orang lain tidak |
| pengurus, sekretaris_rt, ketua_rt | semua laporan di RT-nya, termasuk yang rahasia |
| admin_rw | semua laporan di RW-nya |
| admin | semua laporan |

Aturan ini ada di satu tempat, `backend/services/reportAccess.js`, dan dipakai untuk daftar, peta, satu laporan, dan perubahan langsung.
Di luar aturan ini server menjawab 403, juga bila alamat laporan diketik langsung. Email pelapor tidak dikirim ke warga lain.
