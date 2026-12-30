# Keputusan

- Masuk dengan wajah tersedia sebagai pilihan dengan persetujuan warga. Lihat bagian [Masuk dengan wajah](#masuk-dengan-wajah-24-desember-2026).
- Catatan anti-ubah lokal memakai rantai HMAC-SHA256 di PostgreSQL; blockchain hanya titipan hash opsional, jaringan utama ditolak.
- Hash transaksi tiruan dihapus: aplikasi tidak boleh menampilkan bukti yang tidak ada.
- Pendaftaran selalu membuat warga yang belum diverifikasi dan tidak langsung masuk; pengurus RT/RW yang memverifikasi.
- Foto laporan menjadi opsional, supaya warga tanpa kamera tetap bisa melapor.
- `embedded-postgres` dipakai untuk database lokal dan test, karena Docker tidak selalu ada.
- Satu seeder fiktif menggantikan lima seeder lama; kata sandi acak dan tampil sekali.
- APK dibagikan lewat GitHub Releases.
- Dokumen lama dipindah ke `docs/archive` dengan peringatan, bukan ditulis ulang satu per satu.
- Chat menyusun draf tanpa menuntut foto, sama seperti formulir.
- Log percakapan menyimpan teks yang sudah disamarkan, tidak pernah foto.
- Penyamaran alamat hanya untuk alamat bernomor rumah; sebelumnya kalimat "jalan rusak di ..." ikut hilang sebelum dibaca asisten.
- Pengurus RT tidak lagi melihat log hash semua wilayah; hanya admin sistem.
- `docs/AKSES.md` menjadi acuan yang diuji, supaya dokumen dan kode tidak berbeda.
- `any` di kode web lama menjadi peringatan, bukan galat; galat lint lain sudah nol.
- Berkas hasil pembuatan proyek Flutter dibuat ulang oleh toolchain saat diperlukan.
- Isi laporan tidak pernah berubah sesudah dibuat, jadi setiap baris catatan harus cocok dengan isi sekarang, bukan hanya baris terakhir.
- Laporan yang dibatalkan tidak bisa dibuka lagi; warga membuat laporan baru.
- Laporan bertanda Rahasia dari formulir diproses tanpa Groq dan OpenAI. Pemeriksaan laporan tersebut berjalan secara lokal.
- Angka di chat dan statistik mempertimbangkan cakupan akses akun. Statistik wilayah untuk petugas lokal membutuhkan RT/RW.
- Format RT/RW diperiksa di server sebagai pasangan dengan bentuk `RT001/RW001`.
- `backend/setup.sh` dihapus: isinya membuat `.env` tanpa kunci wajib; `npm run secrets` menggantikannya.

## Masuk dengan wajah (24 Desember 2026)

- Hanya warga yang diverifikasi dan menyatakan berumur 18 tahun atau lebih, mati sampai setuju. Petugas dan admin tidak, karena akunnya membuka data orang lain.
- Browser mengirim tiga gambar dan server memeriksa wajah.
- Yang disimpan hanya 128 angka terenkripsi dan persetujuannya. Kuncinya `FACE_SECRET`, terpisah dari kunci lain dan boleh kosong.
- Mengganti kata sandi juga menghapus data wajah akun.
- Data wajah kedaluwarsa setelah 12 bulan ditolak saat login dan oleh `GET /auth/face`; pembersihan berjalan melalui Vercel Cron atau saat server biasa mulai dan tiap 24 jam selama berjalan. Data wajah juga hilang bila warga mematikannya, menjadi petugas, verifikasinya dicabut, atau akunnya dihapus.
- Menghapus data wajah tetap bisa tanpa `FACE_SECRET`, karena warga harus selalu bisa menghapusnya.
- Verifikasi di perangkat nyata dan pengukuran batas kecocokan ada di [daftar tugas pemilik](HUMAN.md).
- Tantangan dan hitungan percobaan awalnya di memori satu proses; sekarang disimpan di database (lihat bagian Pendaftaran, kuota, dan sesi).
- Login wajah dibatasi 5 percobaan gagal per 15 menit dan 20 per 24 jam per email. Kuotanya terpisah dari login kata sandi.
- Cache `sharp` dimatikan, supaya foto tidak tertinggal di memori sesudah diperiksa.

## Sesi (24 Desember 2026)

- Token memuat sidik sesi yang diperiksa server. Mengganti kata sandi atau berhasil keluar melalui server mengakhiri sesi lama di semua perangkat.
- Mematikan masuk dengan wajah tidak mengakhiri sesi yang sedang berjalan; ganti password yang melakukannya.

## Akun admin (24 Desember 2026)

- Aplikasi tidak menyediakan penghapusan akun `admin` atau `admin_sistem` maupun perubahan perannya. Admin dapat memperbarui emailnya sendiri.

## Penyimpanan laporan

- Laporan dari formulir dan konfirmasi draf biasa lewat `kirimLaporan` dan berbagi kuota pembuatan laporan.
- Yang ditolak hanya ulangan persis dalam 24 jam: judul, deskripsi, lokasi, dan tanda rahasia sama, jaraknya paling jauh 50 meter (atau keduanya tanpa GPS), dan laporan lamanya tidak dibatalkan. Yang hanya mirip diterima dan dicatat di log pemeriksaan. Log itu belum tampil di halaman petugas.
- Posisi alamat untuk peta hanya disimpan di memori, tidak pernah ditulis ke laporan, karena isi laporan tercatat.
- Email baru disimpan dengan huruf kecil. Dua akun lama yang hanya berbeda huruf besar tidak digabungkan; masing-masing masuk dengan ejaan persisnya.

## Pendaftaran, kuota, dan sesi (31 Desember 2026)

- Login kata sandi memakai kuota kegagalan per email dan per alamat jaringan di database. Login wajah memiliki kuota sendiri, yang dihitung setelah tantangan sah dan wajah terbaca. [Batas akun](AKSES.md#masuk-dengan-password)
- Pendaftaran tetap menghasilkan akun warga yang menunggu verifikasi petugas. SMTP aktif mewajibkan kode email enam digit sekali pakai, dengan tenggat 10 menit sejak dibuat.
- Pengiriman kode dicadangkan di database per alamat email. Pengiriman berhasil memulai jeda satu menit. Selama kode masih aktif, kirim ulang mempertahankan kode dan tenggat. Kuota 24 jam adalah lima per pasangan IP dan email, serta 20 per email. IPv6 dikelompokkan per prefiks /64 untuk kuota pasangan.
- Web dan Android mengenali `email_disabled: true` sebagai penanda bahwa pendaftaran dapat dilakukan tanpa kode. Galat SMTP saat layanan aktif tetap memerlukan kode.
- Kuota pembuatan laporan, chat, pencarian alamat, pemeriksaan catatan, mutasi alur, dan pengambilan foto bukti disimpan di database. Mutasi status dan eskalasi berbagi jatah 60 per akun per 15 menit. Pengambilan foto bukti memakai jatah 60 yang terpisah. [Batas API](AKSES.md#batas-pemakaian-per-akun)
- Socket.io mencadangkan lima slot simultan per akun di setiap proses yang melayani koneksi. Putusnya transport atau sambungan mengembalikan slot.
- Mode ketat memeriksa bentuk dan rentang koordinat, termasuk nol sebagai angka sah. Mode ketat foto juga memeriksa waktu pengambilan foto yang dilampirkan.
- Formulir web dan Android membatasi deskripsi laporan 5.000 huruf dan alasan pembatalan 1.000 huruf.

## Chat dan privasi aplikasi

- Chat biasa menyiapkan draf untuk ditinjau sebelum dikirim. Hanya konfirmasi jelas atas draf biasa yang aktif yang boleh mengirim. Permintaan yang ambigu meminta konfirmasi. Pembatalan draf memerlukan perintah yang eksplisit.
- Server memeriksa pesan warga sebelum memotong konteks model. Draf yang sudah ditandai rahasia mempertahankan tanda itu selama revisi. Percakapan yang dikenali sebagai rahasia mengarah ke formulir dengan opsi Rahasia. Warga sebaiknya memakai formulir sejak awal untuk isi sensitif.
- Android melayani warga. Petugas memakai web. Kebijakan privasi Android ada di **Pengaturan → Kebijakan Privasi**, dengan penjelasan data akun dan laporan, penggunaan lokasi, pembagian data, dan permintaan penghapusan akun.

## Alur eskalasi RW dan verifikasi selesai (31 Desember 2026)

- Laporan mengikuti alur `pending` → `in_progress` → `awaiting_verification` → `resolved`; `rejected` dan `cancelled` tetap ada. Satu layanan, `backend/services/reportWorkflow.js`, memakai transaksi dan kunci antrean yang sama dengan penulis catatan anti-ubah.
- Hak bertindak berbeda dari hak lihat: tidak ada jalan pintas pemilik. RT (`ketua_rt`, `sekretaris_rt`, `sekretaris`) dan `pengurus` hanya di RT pelapor saat ini; `admin_rw` hanya di RW-nya dan hanya setelah laporan diteruskan; `admin`/`admin_sistem` dapat bertindak pada semua laporan, termasuk bila akun admin tidak memiliki RT/RW.
- Pengurus tidak lagi menerima, menolak, atau menyelesaikan laporan; pengurus hanya menandai pekerjaan selesai dengan foto bukti (`work_done`). Ketua/sekretaris RT (dan admin) menerima/menolak, meneruskan ke RW, serta memverifikasi hasil. Admin RW menindaklanjuti laporan yang sudah diteruskan. Pembatalan laporan berstatus `pending` tersedia bagi warga pemilik, pengurus di RT pelapor, dan admin.
- Eskalasi tidak menyimpan RW tujuan: mengikuti RT/RW pelapor saat ini, sehingga perpindahan wilayah pelapor otomatis mengikuti data pelapor terbaru. Hanya boleh sekali per laporan dan tidak mengubah status.
- Pembaca catatan mempertahankan format lama v0. V1 menambah ringkasan AI dan waktu pembuatan laporan. Pembuatan laporan memakai v1, sedangkan aksi alur memakai v2. Nomor versi pada baris baru ikut diikat HMAC.
- Data per kejadian ada di kolom riwayat (`action`, `photo_hash`) dan ikut dikunci ledger versi 2 (hash isi versi 1 + `{ aksi, fotoHash, waktu }`). `reports.escalated_at` wajib sama persis dengan waktu baris `escalate`; `reports.completion_photo` wajib cocok dengan `photo_hash` baris `work_done` terakhir (dan null bila tidak ada). Kolom proyeksi itu diperiksa dua arah oleh `verifyReport`.
- Detail dan foto dibaca dari snapshot yang sama per permintaan, dengan pemeriksaan hak lihat dan pengambilan ID riwayat tertinggi. Aksi baru dan eskalasi mewajibkan `revision` yang cocok. Foto mengembalikan revisi bersama gambar dan dapat diminta untuk revisi tertentu.
- Adaptor lama menerima `{ status, notes? }` tanpa `action` maupun `revision`. Pemetaan yang tersedia adalah `in_progress` ke `accept` dan `rejected` ke `reject`. Pembatalan memakai endpoint tersendiri tanpa revisi.
- Foto bukti dikirim lewat endpoint khusus bagi akun berhak lihat laporan. Batas foto bersih adalah 3 MiB. [Batas parser dan hosting](AKSES.md#batas-ukuran-masukan)
- Pasang kolom tambahan sebelum deploy. Setelah catatan v2 pertama tersimpan, rollback tetap membutuhkan pembaca ledger v0/v1/v2. [Urutan deploy dan rollback](DEPLOYMENT.md#mengubah-skema-database)
