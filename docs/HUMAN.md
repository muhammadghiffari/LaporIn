# Daftar tugas pemilik

Versi 1.1.4 sudah terpasang di production (web, API, skema database) dan APK-nya terbit di GitHub Releases. Sisanya perlu dilakukan orang.

## Siapkan hosting dan akses

- [ ] Untuk pembaruan yang mengubah skema, buat cadangan lalu pasang SQL sebelum deploy API. [Urutan deploy dan rollback](DEPLOYMENT.md#mengubah-skema-database)
- [ ] Pada pemasangan baru, ganti password admin di **Pengaturan** dan siapkan akun ketua RT, pengurus RT, serta admin RW sesuai wilayah di **Pengguna**.
- [ ] Cadangkan keystore Android, kunci produksi, dan akses pemulihan terenkripsi di luar komputer pembangun.
- [ ] Isi `EMAIL_HOST`, `EMAIL_USER`, `EMAIL_PASS`, dan jika perlu `EMAIL_PORT` di hosting bila ingin kode pendaftaran dan notifikasi email. Uji penerimaan kode pada inbox uji sebelum membuka pendaftaran. [Pengaturan email](DEPLOYMENT.md#mengubah-environment-variable)
- [ ] Periksa jatah, penggunaan, dan anggaran model di konsol Groq dan OpenAI sesuai layanan yang diaktifkan. Coba juga alur formulir saat chat model tidak tersedia. [Kuota Groq](https://console.groq.com/docs/rate-limits)
- [ ] Pilih kapasitas hosting yang sesuai pemakaian. Jika perlu Socket.io, siapkan deployment server Node sesuai panduan proyek dan periksa koneksinya. [Pilihan hosting](DEPLOYMENT.md#realtime-dan-batas-hosting)

## Uji di perangkat nyata

- [ ] Uji APK v1.1.4 di HP Android dengan API HTTPS. Coba daftar dan masuk sebagai warga, kirim laporan, unggah foto dan gunakan lokasi, baca status serta foto bukti, dan keluar. Dari portal web, coba terima, eskalasi, unggah bukti, dan verifikasi laporan.
- [ ] Minta warga memperbarui aplikasi. APK 1.1.2 ke bawah menampilkan `awaiting_verification` sebagai teks mentah dan tidak mengenal penanda eskalasi. Petugas memakai portal web.
- [ ] Buka **Pengaturan → Kebijakan Privasi** di APK rilis. Cocokkan keterangannya dengan layanan lokasi, model, dan email yang benar-benar dipakai pada deployment. Pastikan pengguna tahu cara meminta penghapusan akun.
- [ ] Jika masuk dengan wajah diaktifkan, uji di browser ponsel dengan izin kamera dan persetujuan. Ukur batas kecocokan dengan peserta yang setuju memakai `cd backend && npm run wajah:ukur`.
- [ ] Periksa Safari, Firefox, dan pembaca layar pada alur penting. Rilis APK berikutnya mengikuti [panduan APK](DEPLOYMENT.md#membangun-apk).
