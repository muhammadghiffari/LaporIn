# Siapa boleh memakai apa

Tabel ini diperiksa oleh `backend/tests/endpoints.test.js`: setiap baris dipanggil dengan setiap peran, dan endpoint baru
yang belum ditulis di sini membuat test gagal. `ya` = boleh, `-` = ditolak (403), `sendiri` = hanya untuk laporan sendiri.

Berlaku untuk semua baris: peran dibaca dari database, bukan dari token. Warga yang belum diverifikasi selalu ditolak.
Hak memakai endpoint tetap mengikuti cakupan data dan status yang dijelaskan di bawah tabel. `sekretaris` mengikuti aturan `sekretaris_rt`, dan `admin_sistem` mengikuti aturan `admin`.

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
10 menit sejak kode dibuat. Akun baru tetap menunggu verifikasi petugas.

Pengiriman ulang memakai kode dan tenggat yang sama selama kode masih berlaku dan belum dipakai. Email menampilkan waktu
kedaluwarsa dalam WIB. Setelah pengiriman berhasil, tunggu satu menit sebelum meminta lagi untuk email yang sama. Jatah per
24 jam adalah 5 pengiriman sukses per pasangan IP dan email serta 20 pengiriman sukses per email. Untuk kuota pasangan,
IPv6 dikelompokkan per prefiks /64. Batas alamat jaringan 10 permintaan per 15 menit menjumlahkan kirim dan verifikasi kode.

Saat layanan email nonaktif, permintaan kode yang valid dijawab 503 dengan `email_disabled: true` dan pendaftaran dapat dilanjutkan
tanpa kode. SMTP aktif yang gagal mengirim juga menjawab 503 dan pendaftaran tetap memerlukan kode. Web dan Android
menawarkan pendaftaran tanpa kode hanya saat menerima penanda itu.

Jawaban `POST /auth/register` dan `POST /auth/send-verification-code` sama untuk email yang sudah terdaftar maupun belum.

## Masuk dengan password

Percobaan yang gagal dihitung per email di database: 10 kali dalam 15 menit dan 50 kali dalam 24 jam. Yang berhasil tidak
dihitung. Batas 30 percobaan gagal per 15 menit per alamat jaringan juga berlaku. Setelah salah satu batas tercapai, server
menjawab 429 sampai jendela batas berakhir.

## RT/RW akun

Formulir web dan aplikasi memberi pilihan RT dan RW 001 sampai 050; server tetap menerima `RT000`–`RT999`. Admin RW memimpin seluruh RW, jadi di web ia hanya memilih RW dan tersimpan sebagai `RT000/RWxxx` (akun lama yang sudah punya RT tidak diubah).

## Akun pengurus

Akun `pengurus` dan `ketua_rt` dibuat oleh admin RW di RW-nya atau admin. Ketua RT juga boleh membuat akun
`sekretaris_rt` dan alias `sekretaris` di RT-nya sendiri. Hanya admin RW di RW-nya atau admin yang boleh menghapus akun pengurus.

## Akun admin

Akun `admin` dan `admin_sistem` tidak bisa dihapus lewat aplikasi, dan perannya tidak bisa diubah, juga oleh `admin_sistem`.
Admin dapat mengubah emailnya sendiri. Admin lain tetap bisa mengubah nama dan data akun yang diizinkan.

## Masuk dengan wajah

Hanya di web untuk warga terverifikasi yang menyatakan sudah berumur 18 tahun dan memberikan persetujuan. Setelah 12 bulan, data wajah kedaluwarsa ditolak saat
login dan oleh `GET /auth/face`. Pembersihan dilakukan oleh Vercel Cron, atau saat server biasa mulai dan setiap 24 jam selama berjalan. Data wajah juga terhapus bila warga mematikannya, mengganti password, menjadi petugas,
verifikasinya dicabut, atau akunnya dihapus. Batas jatah per email adalah 5 percobaan gagal dalam 15 menit dan 20 dalam 24 jam,
dan baru dikurangi setelah tantangannya sah dan wajahnya terbaca (pencocokan benar-benar dicoba); tantangan palsu atau gambar
tak terbaca tidak menghabiskan jatah email. Batas 30 percobaan dalam 15 menit per alamat jaringan dan 10 kali mulai mendaftarkan
wajah dalam 15 menit per akun tetap berlaku. Batas login wajah dan password terpisah.

## Keluar

Keluar mematikan semua token akun itu di server, jadi perangkat lain ikut keluar. Bila server tidak terjangkau saat keluar, token hanya
dihapus dari perangkat. Token memiliki masa berlaku paling lama tujuh hari.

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
`GET /reports` memberi paling banyak 1.000 laporan per permintaan. Gunakan `total` dan `offset` untuk mengambil halaman berikut.
Ulangi `status` untuk meminta beberapa status, misalnya `?status=pending&status=in_progress`. Filter `resolved` juga mencakup
laporan lama berstatus `completed`. `category` dan `urgency` masing-masing menerima satu nilai teks.

## Batas ukuran masukan

| Masukan | Batas |
| --- | --- |
| Parser JSON Express | 10 MiB (`10mb`) untuk `POST /reports`, `POST /chat`, dan `PATCH /reports/:id/status` sesudah masuk. Parser umum 100 KiB dan rute wajah 1.610 KiB |
| Badan permintaan di Vercel | 4,5 MB secara bawaan, termasuk Base64 dan seluruh JSON. Untuk unggahan bukti, targetkan badan permintaan di bawah 4 MB |
| Berkas gambar masuk | Maksimal 5 MiB setelah Base64 didekode, dengan format JPEG, PNG, atau WebP |
| Foto bukti selesai | 3 MiB (3 × 1.024 × 1.024 byte) diukur dari byte gambar bersih, tanpa tambahan ukuran Base64. Server menolak foto bersih yang lebih besar dengan 413 |
| Deskripsi laporan | 5.000 huruf |
| Catatan aksi dan alasan pembatalan | 1.000 huruf |
| Teks untuk `/nlp/*` | 4.000 huruf |
| Batas wilayah | 3 sampai 500 titik |

Formulir web dan aplikasi Android membatasi deskripsi laporan 5.000 huruf dan alasan pembatalan 1.000 huruf.
Vercel dapat menolak permintaan sebelum mencapai parser Express. [Batas badan permintaan Vercel Functions](https://vercel.com/docs/functions/limitations#request-body-size).

## Mode ketat lokasi dan foto

Kedua mode ketat mewajibkan koordinat yang sah. Latitude harus di antara −90 dan 90, dan longitude di antara −180 dan 180.
Koordinat nol sah. Jika dikirim sebagai string, seluruhnya harus berupa angka. Masukan tidak sah ditolak dengan 400.

`LOCATION_STRICT_MODE=true` menolak lokasi yang berada di luar batas RT yang disetel. `PHOTO_STRICT_MODE=true` memeriksa waktu
pengambilan bila foto dilampirkan. Foto tanpa waktu, lebih tua dari batas usia, atau lebih dari lima menit di masa depan ditolak.
Pelanggaran lokasi dan metadata menjadi peringatan bila mode masing-masing nonaktif.

## Chat dan laporan rahasia

Chat dapat menyusun draf laporan biasa. Warga cukup menceritakan masalah dan tempatnya; di web, drafnya terbuka sebagai dialog yang bisa diubah sebelum dikirim. Chat yang mengenali isi rahasia atau
menerima draf bertanda rahasia mengarahkan warga ke formulir dan tidak menawarkan konfirmasi pengiriman di chat. Gunakan formulir
sejak awal untuk materi rahasia. Pastikan **Rahasia** tercentang sebelum mengirim. Isi laporan bertanda rahasia tidak dikirim ke Groq
atau OpenAI. [Keamanan dan privasi](../README.md#keamanan-dan-privasi)

## Sambungan realtime

Satu akun memperoleh lima slot Socket.io simultan per proses yang melayani koneksi. Sambungan berikutnya ditolak sampai slot
dilepas. Dalam konfigurasi Vercel proyek ini, web memakai pembaruan berkala jika soket tidak tersambung.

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

Bentuk baru `PATCH /reports/:id/status` menerima `{ action, revision, notes?, photo? }`. `POST /reports/:id/escalate` menerima
`{ notes, revision }`. Revisi adalah ID riwayat tertinggi dari `GET /reports/:id` (0 bila riwayat kosong). Jika berbeda dari
revisi terkini, server menjawab 409. Muat ulang detail sebelum mengonfirmasi kembali. `admin` dan `admin_sistem` boleh bertindak
tanpa RT/RW terisi. Eskalasi mengikuti RT/RW pelapor saat ini. `GET /reports?escalated=1` menyaring laporan yang sudah diteruskan.

`GET /reports/:id` mengirim `revision`, `allowed_actions`, `escalated`, `escalated_at`, `has_completion_photo`, dan riwayat
dengan `action` serta `notes`. Server membaca izin, status, riwayat, dan penanda foto dari snapshot yang sama. Foto terakhir
diambil lewat `GET /reports/:id/completion-photo`, dengan respons `{ photo, revision }`. Parameter opsional `?revision=`
mengembalikan 409 jika revisi sudah berubah. Bila belum ada bukti, server menjawab 404. Isi foto bukti tersedia hanya di endpoint
ini untuk akun yang berhak melihat laporan. Hash foto tidak ikut dikirim.

`POST /reports/:id/cancel` menerima alasan opsional. Pembatalan tanpa revisi ini hanya berlaku saat masih `pending`, bagi warga
pemilik laporan, pengurus di RT pelapor, dan admin.

Bentuk lama `{ status, notes? }` memetakan `in_progress` dari `pending` ke `accept` dan `rejected` ke `reject`, dengan
aturan peran, wilayah, dan status yang sama seperti aksi baru. Bentuk lama memakai `status` tanpa `action` atau `revision`.
Gabungan field, aksi kosong, dan status lain seperti `resolved` ditolak 400.

## Catatan anti-ubah

Pembaca memeriksa hash v0, v1, dan v2. Versi 0 mempertahankan format lama. Versi 1 juga mengikat ringkasan AI dan waktu laporan
dibuat. Versi 2 menambahkan jenis aksi, hash foto saat tersedia, dan waktu aksi. Pemeriksa mencocokkan rantai dengan riwayat,
status, waktu eskalasi, dan foto bukti terakhir. [Deployment dan kompatibilitas](DEPLOYMENT.md#mengubah-skema-database)

## Laporan mana yang terlihat

| Peran | Laporan yang terlihat |
| --- | --- |
| warga | miliknya, dan laporan biasa dari RT yang sama. Laporan rahasia orang lain tidak |
| pengurus, sekretaris_rt, ketua_rt | miliknya dan laporan di RT-nya, termasuk yang rahasia |
| admin_rw | miliknya dan laporan di RW-nya. Tindakan alur baru tersedia setelah eskalasi |
| admin | semua laporan |

Aturan ini ada di satu tempat, `backend/services/reportAccess.js`, dan dipakai untuk daftar, peta, satu laporan, dan perubahan langsung.
Di luar aturan ini server menjawab 403, juga bila alamat laporan diketik langsung. Email pelapor tidak dikirim ke warga lain.
