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
verifikasinya dicabut, atau akunnya dihapus. Batasnya 5 percobaan gagal
dalam 15 menit dan 20 dalam 24 jam untuk satu email, 30 dalam 15 menit untuk satu alamat jaringan, dan 10 kali mulai mendaftarkan
wajah dalam 15 menit untuk satu akun. Password tidak ikut terkunci.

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

`GET /reports` memberi paling banyak 1000 laporan per permintaan; `total` menyebut jumlah semuanya, dan `offset` meminta sisanya.

## Batas ukuran masukan

| Masukan | Batas |
| --- | --- |
| Badan permintaan | 10 MB untuk `POST /reports` dan `POST /chat` sesudah masuk, lainnya 100 KB (daftar wajah 1,6 MB) |
| Deskripsi laporan | 5.000 huruf |
| Alasan pembatalan | 1.000 huruf |
| Teks untuk `/nlp/*` | 4.000 huruf |
| Batas wilayah | 3 sampai 500 titik |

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
