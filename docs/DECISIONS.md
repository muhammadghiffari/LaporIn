# Keputusan

- ~~Masuk dengan wajah dihapus seluruhnya, bukan dimatikan: persetujuan dan penghapusan tidak bisa dijamin untuk data yang sudah tersebar.~~
  Diganti pemilik pada 24 Desember 2026: dibangun ulang, dan tidak dihapus lagi. Lihat "Masuk dengan wajah" di bawah.
- Catatan anti-ubah lokal memakai rantai HMAC-SHA256 di PostgreSQL; blockchain hanya titipan hash opsional, jaringan utama ditolak.
- Hash transaksi tiruan dihapus: aplikasi tidak boleh menampilkan bukti yang tidak ada.
- Pendaftaran selalu membuat warga yang belum diverifikasi dan tidak langsung masuk; pengurus RT/RW yang memverifikasi.
- Foto laporan menjadi opsional, supaya warga tanpa kamera tetap bisa melapor.
- `embedded-postgres` dipakai untuk database lokal dan test, karena Docker tidak selalu ada.
- Satu seeder fiktif menggantikan lima seeder lama; kata sandi acak dan tampil sekali.
- `public/laporin.apk` dihapus dari berkas sekarang: isinya versi lama dengan masuk wajah.
- Dokumen lama dipindah ke `docs/archive` dengan peringatan, bukan ditulis ulang satu per satu.
- Chat menyusun draf tanpa menuntut foto, sama seperti formulir.
- Log percakapan menyimpan teks yang sudah disamarkan, tidak pernah foto.
- Penyamaran alamat hanya untuk alamat bernomor rumah; sebelumnya kalimat "jalan rusak di ..." ikut hilang sebelum dibaca asisten.
- Pengurus RT tidak lagi melihat log hash semua wilayah; hanya admin sistem.
- `docs/AKSES.md` menjadi acuan yang diuji, supaya dokumen dan kode tidak berbeda.
- `any` di kode web lama menjadi peringatan, bukan galat; galat lint lain sudah nol.
- Berkas buatan Flutter (`ios/Flutter`, `GeneratedPluginRegistrant`) dihapus karena memuat folder pribadi anggota tim; Flutter membuatnya lagi.
- Isi laporan tidak pernah berubah sesudah dibuat, jadi setiap baris catatan harus cocok dengan isi sekarang, bukan hanya baris terakhir.
- Laporan yang dibatalkan tidak bisa dibuka lagi; warga membuat laporan baru.
- Laporan rahasia dari formulir tidak pernah dikirim ke model, walaupun pemeriksaan spam jadi lebih sederhana.
- Angka di chat dan statistik mengikuti hak lihat yang sama dengan daftar laporan. Petugas tanpa RT/RW mendapat nol, bukan seluruh kota.
- Format RT/RW diperiksa di server (`RT001/RW001`), karena nilai seperti `%` bisa cocok dengan semua wilayah.
- `backend/setup.sh` dihapus: isinya membuat `.env` tanpa kunci wajib; `npm run secrets` menggantikannya.
- ~~Dibiarkan dari tinjauan: sesama admin sistem bisa saling menghapus akun.~~
  Diganti pada 24 Desember 2026. Lihat "Akun admin" di bawah.

## Masuk dengan wajah (24 Desember 2026)

- Hanya warga yang diverifikasi dan menyatakan berumur 18 tahun atau lebih, mati sampai setuju. Petugas dan admin tidak, karena akunnya membuka data orang lain.
- Server yang membaca wajah dan memutuskan; browser hanya mengirim tiga gambar. Hasil hitungan dari browser bisa dipalsukan.
- Yang disimpan hanya 128 angka terenkripsi dan persetujuannya. Kuncinya `FACE_SECRET`, terpisah dari kunci lain dan boleh kosong.
- Data wajah hilang bila password diganti: orang yang tahu password lama bisa saja sudah mendaftarkan wajahnya sendiri.
- Data wajah kedaluwarsa setelah 12 bulan ditolak saat login dan oleh `GET /auth/face`; pembersihan dilakukan saat server mulai dan setiap 24 jam selama server berjalan, dan bisa tertunda bila server mati atau database gagal. Data wajah juga hilang bila warga mematikannya, menjadi petugas, verifikasinya dicabut, atau akunnya dihapus.
- Menghapus data wajah tetap bisa tanpa `FACE_SECRET`, karena warga harus selalu bisa menghapusnya.
- Tidak ada foto orang asli untuk menguji batas 0,5. Seberapa sering orang lain lolos belum diketahui; pemilik mengukurnya dengan `npm run wajah:ukur`.
- Halaman, README, dan persetujuan mengatakan terus terang bahwa ini tidak menghentikan semua penipuan.
- Tantangan dan hitungan percobaan awalnya di memori satu proses; sekarang disimpan di database (lihat Perbaikan audit lanjutan).
- 20 percobaan gagal dalam 24 jam per email, di samping 5 dalam 15 menit yang saja masih berarti 480 sehari. Akibatnya orang lain bisa menutup masuk dengan wajah sebuah akun selama sehari; password tetap jalan.
- Cache `sharp` dimatikan, supaya foto tidak tertinggal di memori sesudah diperiksa.

## Sesi (24 Desember 2026)

- Token memuat sidik password (HMAC dengan `JWT_SECRET`), jadi ganti password mengakhiri semua sesi lama tanpa tabel sesi. Token lama tanpa sidik ditolak: semua orang masuk sekali lagi.
- Mematikan masuk dengan wajah tidak mengakhiri sesi yang sedang berjalan; ganti password yang melakukannya.

## Akun admin (24 Desember 2026)

- Akun `admin` dan `admin_sistem` tidak bisa dihapus lewat aplikasi, dan perannya tidak bisa diubah. Tanpa aturan kedua, admin bisa diturunkan dulu lalu dihapus.
- Email admin lain juga tidak bisa diubah, karena itu mengunci akunnya. Akibatnya, email admin yang salah hanya bisa diperbaiki admin itu sendiri atau di database.

## Riwayat Git (24 Desember 2026)

- Pemilik: kata sandi lama di repo palsu dan repo sudah private, jadi catatan mendesaknya dihapus. Foto wajah dan email asli di riwayat tetap disebut di `HUMAN.md`, tidak mendesak.

## Perbaikan audit (24 Desember 2026)

- Laporan dari formulir dan dari chat lewat satu fungsi, `kirimLaporan`. ~~Akibatnya formulir juga menolak laporan sendiri yang sama di tempat yang sama dalam sehari, dan~~ Laporan dari chat ikut dihitung dalam batas laporan.
- Yang ditolak hanya ulangan persis dalam 24 jam: judul, deskripsi, lokasi, dan tanda rahasia sama, jaraknya paling jauh 50 meter (atau keduanya tanpa GPS), dan laporan lamanya tidak dibatalkan. Yang hanya mirip diterima dan dicatat di log pemeriksaan. Log itu belum tampil di halaman petugas.
- Posisi alamat untuk peta hanya disimpan di memori, tidak pernah ditulis ke laporan, karena isi laporan tercatat.
- Email baru disimpan dengan huruf kecil. Dua akun lama yang hanya berbeda huruf besar tidak digabungkan; masing-masing masuk dengan ejaan persisnya.

## Perbaikan audit lanjutan (31 Desember 2026)

- Login password dibatasi per email di database: hanya percobaan gagal yang dihitung, 10 dalam 15 menit dan 50 dalam 24 jam. Konsekuensinya orang lain bisa menutup sementara login password sebuah email; password tetap dilindungi dari tebakan banyak alamat.
- Jawaban pendaftaran dan kirim kode dibuat sama untuk email terdaftar maupun tidak; login tetap membandingkan hash bcrypt tiruan saat akun tidak ada.
- Kode email 6 digit wajib saat `EMAIL_*` diisi, sekali pakai; tanpa layanan email pendaftaran tetap jalan seperti sebelumnya. Web dan aplikasi Android mendapat kolom kode.
- Jatah login wajah per email baru dikurangi setelah tantangan sah dan wajah terbaca (pencocokan benar-benar dicoba); tantangan palsu atau gambar tak terbaca tidak memakai jatah.
- Batas laporan, chat/AI, cari alamat, dan periksa catatan (30 per 15 menit per akun untuk `GET /reports/:id/verify`) disimpan di database, sama di semua salinan server.
- Hash catatan memakai format berversi: versi 0 (catatan lama) tetap dihitung cara lama dan wajib lolos; versi 1 menambah ringkasan AI dan waktu laporan bila ada. Versi tidak bisa diturunkan untuk menutupi perubahan. Pemeriksaan tetap mensyaratkan jumlah riwayat = jumlah catatan dan status terakhir = status laporan.
- Mode ketat (`LOCATION_STRICT_MODE`/`PHOTO_STRICT_MODE`) menolak koordinat kosong atau tidak sah (0 dianggap sah) dan, untuk foto, waktu pengambilan yang tidak ada atau lebih dari 5 menit di masa depan. Mode bawaan tetap hanya memberi peringatan.
- Satu akun boleh memiliki paling banyak 5 sambungan Socket.io; sambungan ke-6 ditolak.
- Penyamaran PII menerima nomor telepon bertitik/kurung, email dengan `+` atau `%`, dan alamat berkoma; koordinat desimal tidak ikut tersamar. Semua kuantifier regex dibatasi.
- Formulir web dan Android membatasi deskripsi laporan 5.000 huruf dan alasan pembatalan 1.000 huruf.

## Alur eskalasi RW dan verifikasi selesai (31 Desember 2026)

- Laporan mengikuti alur `pending` → `in_progress` → `awaiting_verification` → `resolved`; `rejected` dan `cancelled` tetap ada. Satu layanan, `backend/services/reportWorkflow.js`, memakai transaksi dan kunci antrean yang sama dengan penulis catatan anti-ubah.
- Hak bertindak berbeda dari hak lihat: tidak ada jalan pintas pemilik. RT (`ketua_rt`, `sekretaris_rt`, `sekretaris`) dan `pengurus` hanya di RT pelapor saat ini; `admin_rw` hanya di RW-nya dan hanya setelah laporan diteruskan; `admin`/`admin_sistem` dapat bertindak pada semua laporan, termasuk bila akun admin tidak memiliki RT/RW.
- Pengurus tidak lagi menerima, menolak, atau menyelesaikan laporan; pengurus hanya menandai pekerjaan selesai dengan foto bukti (`work_done`). Ketua/sekretaris RT (dan admin) menerima/menolak, meneruskan ke RW, serta memverifikasi hasil. Admin RW menindaklanjuti laporan yang sudah diteruskan. Pembatalan tidak ikut melebar: tetap pemilik warga, pengurus di RT-nya, dan admin.
- Eskalasi tidak menyimpan RW tujuan: mengikuti RT/RW pelapor saat ini, sehingga perpindahan wilayah pelapor otomatis mengikuti data pelapor terbaru. Hanya boleh sekali per laporan dan tidak mengubah status.
- Data per kejadian ada di kolom riwayat (`action`, `photo_hash`) dan ikut dikunci ledger versi 2 (hash isi versi 1 + `{ aksi, fotoHash, waktu }`). `reports.escalated_at` wajib sama persis dengan waktu baris `escalate`; `reports.completion_photo` wajib cocok dengan `photo_hash` baris `work_done` terakhir (dan null bila tidak ada). Kolom proyeksi itu diperiksa dua arah oleh `verifyReport`.
- Aksi dengan `action` dan eskalasi wajib membawa `revision` (ID riwayat terakhir dari `GET /reports/:id`). Revisi yang sudah berubah dijawab 409. Bentuk lama `{status}` memetakan `in_progress` dari `pending` ke `accept` dan `rejected` ke `reject`. Bentuk ini dan endpoint pembatalan tidak mewajibkan `revision`. Bentuk lama dengan `resolved` ditolak 400.
- Foto bukti tidak pernah ada di respons umum. Hanya `GET /reports/:id/completion-photo` yang mengirimnya kepada yang boleh melihat laporan; batas foto bersih 3 MiB. Untuk perbedaan batas parser dan hosting, lihat [Batas ukuran masukan](AKSES.md#batas-ukuran-masukan).

## Chat dan privasi aplikasi (31 Desember 2026)

- Chat biasa menyiapkan draf untuk ditinjau sebelum dikirim. Hanya konfirmasi jelas atas draf biasa yang aktif yang boleh mengirim. Permintaan yang ambigu meminta konfirmasi. Pembatalan draf memerlukan perintah yang eksplisit.
- Server memeriksa pesan warga sebelum memotong konteks model. Draf yang sudah ditandai rahasia mempertahankan tanda itu selama revisi. Percakapan yang dikenali sebagai rahasia mengarah ke formulir dengan opsi Rahasia. Warga sebaiknya memakai formulir sejak awal untuk isi sensitif.
- Android melayani warga. Petugas memakai web. Kebijakan privasi Android ada di **Pengaturan → Kebijakan Privasi**, dengan penjelasan data akun dan laporan, penggunaan lokasi, pembagian data, dan permintaan penghapusan akun.

## Kemudahan warga (31 Desember 2026)

- Aduan berisi masalah dan tempat langsung menjadi draf lewat aturan di server (`backend/services/keluhan.js`), bukan tebakan model. Model sebelumnya bisa mengaku sudah membuat draf yang tidak ada; balasan seperti itu sekarang diganti petunjuk cara melapor.
- Draf chat di web diperiksa dan diubah di satu dialog, lalu dikirim dengan satu tombol. Tidak perlu mengetik "kirim".
- RT dan RW dipilih dari daftar. Isian bebas membuat warga salah format.
