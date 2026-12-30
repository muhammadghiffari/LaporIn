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
| PATCH /reports/:id/status | - | ya | ya | ya | ya | ya | Jalankan aksi alur laporan (atau bentuk lama `{status}`) |
| POST /reports/:id/escalate | - | - | ya | ya | - | ya | Teruskan laporan ke RW |
| GET /reports/:id/completion-photo | ya | ya | ya | ya | ya | ya | Foto bukti selesai terakhir (404 bila belum ada) |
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

Akun `pengurus` dan `ketua_rt` dibuat oleh admin RW di RW-nya atau admin. Ketua RT juga boleh membuat akun
`sekretaris_rt` dan alias `sekretaris` di RT-nya sendiri. Hanya admin RW di RW-nya atau admin yang boleh menghapus akun pengurus.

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
| `PATCH /reports/:id/status` dan `POST /reports/:id/escalate`, dijumlahkan | 60 | - |
| `GET /reports/:id/completion-photo` | 60 | - |

Semua hitungan di tabel ini disimpan di database (tabel `rate_limits`), jadi berlaku sama di semua salinan server.
`GET /reports` memberi paling banyak 1000 laporan per permintaan; `total` menyebut jumlah semuanya, dan `offset` meminta sisanya.

## Batas ukuran masukan

| Masukan | Batas |
| --- | --- |
| Parser JSON Express | 10 MB untuk `POST /reports`, `POST /chat`, dan `PATCH /reports/:id/status` sesudah masuk. Rute lain 100 KB, dengan pengecualian rute wajah 1610 KB |
| Badan permintaan di Vercel | 4,5 MB secara bawaan, termasuk Base64 dan seluruh JSON. Untuk unggahan bukti, targetkan badan permintaan di bawah 4 MB |
| Foto bukti selesai | 3 MiB (3 × 1.024 × 1.024 byte) diukur dari byte gambar bersih, tanpa tambahan ukuran Base64. Server menolak foto bersih yang lebih besar dengan 413 |
| Deskripsi laporan | 5.000 huruf |
| Alasan pembatalan | 1.000 huruf |
| Teks untuk `/nlp/*` | 4.000 huruf |
| Batas wilayah | 3 sampai 500 titik |

Formulir web dan aplikasi Android membatasi deskripsi laporan 5.000 huruf dan alasan pembatalan 1.000 huruf.
Vercel dapat menolak permintaan sebelum mencapai parser Express. [Batas badan permintaan Vercel Functions](https://vercel.com/docs/functions/limitations#request-body-size).

## Mode ketat lokasi dan foto

Bila `LOCATION_STRICT_MODE=true`, laporan wajib membawa koordinat yang sah (angka hingga, latitude -90 sampai 90, longitude
-180 sampai 180; 0 dianggap angka sah) dan lokasi harus di dalam batas wilayah RT/RW; koordinat kosong atau tidak sah ditolak 400.
Bila `PHOTO_STRICT_MODE=true`, koordinat yang sah juga wajib ada, dan foto harus memiliki waktu pengambilan yang tidak lebih tua
dari batas usia serta tidak lebih dari 5 menit di masa depan; foto tanpa waktu pengambilan ditolak 400. Bila kedua mode mati
(bawaan), pelanggaran hanya menjadi peringatan. Catatan anti-ubah memakai format hash berversi: catatan lama (versi 0) tetap
lolos pemeriksaan, baris biasa memakai versi 1 (mengikat ringkasan AI dan waktu laporan dibuat), dan baris aksi memakai versi 2
(menambah aksi, hash foto bukti, dan waktu kejadian). Pemeriksaan juga mencocokkan `escalated_at` dan `completion_photo` dengan
baris riwayat eskalasi/bukti selesai yang sesuai.

## Sambungan realtime

Satu akun boleh memiliki paling banyak 5 sambungan Socket.io sekaligus; sambungan ke-6 ditolak. Di Vercel (tanpa WebSocket)
batas ini tidak terpakai.

## Mengubah akun

`PUT /auth/users/:id` menjawab 409 bila peran, email, atau RT/RW akun itu berubah sejak dibaca. Formulir web mengirim `role_awal` dan
`rt_rw_awal`, peran dan RT/RW saat formulir dibuka. Klien yang tidak mengirimnya tetap bisa menyimpan, tetapi hanya perubahan di saat yang sama yang diketahui.

## Alur laporan

Status: `pending` → (terima) → `in_progress` → (selesai dikerjakan + foto) → `awaiting_verification` → (terima hasil) → `resolved`.
Penolakan berakhir di `rejected`; pembatalan berakhir di `cancelled`. Eskalasi ke RW tidak mengubah status, hanya mengisi
`escalated_at` dan membuka tindakan admin RW.

| Aksi (`PATCH /reports/:id/status`) | Dari status | Ke status | Pengurus RT | Ketua/Sekretaris RT | Admin RW | Admin |
| --- | --- | --- | --- | --- | --- | --- |
| `accept` | `pending` | `in_progress` | - | ya | hanya jika sudah diteruskan | ya |
| `reject` (wajib catatan) | `pending`, `in_progress` | `rejected` | - | ya | hanya jika sudah diteruskan | ya |
| `escalate` (`POST /reports/:id/escalate`, wajib catatan) | `pending`, `in_progress` | tetap, sekali saja | - | ya | - | ya |
| `work_done` (wajib foto bukti) | `in_progress` | `awaiting_verification` | ya | - | - | ya |
| `verify_done` | `awaiting_verification` | `resolved` | - | ya | hanya jika sudah diteruskan | ya |
| `verify_not_done` (wajib catatan) | `awaiting_verification` | `in_progress` | - | ya | hanya jika sudah diteruskan | ya |

Aksi dengan `action` dan eskalasi wajib mengirim `revision` dari `GET /reports/:id`. Bila revisi sudah berubah, server menjawab 409
"Laporan sudah berubah, muat ulang". `admin` dan `admin_sistem` boleh bertindak meskipun akunnya tidak memiliki RT/RW. Eskalasi mengikuti
RT/RW pelapor saat ini (tidak menyimpan RW tujuan). `GET /reports/:id` mengirim `revision`, `allowed_actions`, `escalated`,
`escalated_at`, `has_completion_photo`, dan riwayat dengan `action` + `notes` (tanpa `photoHash`). Foto bukti terakhir diambil
lewat `GET /reports/:id/completion-photo` dan tidak pernah ada di respons daftar, peta, feed, statistik, chat, socket, atau mutasi.
`POST /reports/:id/cancel` tidak mewajibkan `revision`. Pembatalan hanya boleh saat laporan masih `pending`, oleh warga pemilik
laporan, pengurus di RT pelapor, atau admin.

Bentuk lama `PATCH /reports/:id/status` dengan `{status}` tidak mewajibkan `revision`. Adaptor menerima `in_progress` dari
`pending` sebagai `accept` dan `rejected` sebagai `reject`. Nilai `status` lain ditolak 400 "Muat ulang halaman; pakai tombol baru". `GET /reports?escalated=1`
menyaring laporan yang sudah diteruskan ke RW.

## Laporan mana yang terlihat

| Peran | Laporan yang terlihat |
| --- | --- |
| warga | miliknya, dan laporan biasa dari RT yang sama. Laporan rahasia orang lain tidak |
| pengurus, sekretaris_rt, ketua_rt | semua laporan di RT-nya, termasuk yang rahasia |
| admin_rw | semua laporan di RW-nya |
| admin | semua laporan |

Aturan ini ada di satu tempat, `backend/services/reportAccess.js`, dan dipakai untuk daftar, peta, satu laporan, dan perubahan langsung.
Di luar aturan ini server menjawab 403, juga bila alamat laporan diketik langsung. Email pelapor tidak dikirim ke warga lain.
