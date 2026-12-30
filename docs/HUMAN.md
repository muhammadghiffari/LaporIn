# Daftar tugas pemilik sebelum rilis

## Siapkan hosting dan akses

- [ ] Buat cadangan produksi dan pasang SQL sebelum deploy API. Verifikasi catatan laporan lama dan lakukan uji alur baru sebelum mengedarkan APK. [Urutan deploy dan rollback](DEPLOYMENT.md#mengubah-skema-database)
- [ ] Pada pemasangan baru, ganti password admin di **Pengaturan** dan siapkan akun ketua RT, pengurus RT, serta admin RW sesuai wilayah di **Pengguna**.
- [ ] Cadangkan keystore Android, kunci produksi, dan akses pemulihan terenkripsi di luar komputer pembangun.
- [ ] Isi `EMAIL_HOST`, `EMAIL_USER`, `EMAIL_PASS`, dan jika perlu `EMAIL_PORT` di hosting bila ingin kode pendaftaran dan notifikasi email. Uji penerimaan kode pada inbox uji sebelum membuka pendaftaran. [Pengaturan email](DEPLOYMENT.md#mengubah-environment-variable)
- [ ] Periksa jatah, penggunaan, dan anggaran model di konsol Groq dan OpenAI sesuai layanan yang diaktifkan. Coba juga alur formulir saat chat model tidak tersedia. [Kuota Groq](https://console.groq.com/docs/rate-limits)
- [ ] Pilih kapasitas hosting yang sesuai pemakaian. Jika perlu Socket.io, siapkan deployment server Node sesuai panduan proyek dan periksa koneksinya. [Pilihan hosting](DEPLOYMENT.md#realtime-dan-batas-hosting)

## Uji di perangkat nyata

- [ ] Uji APK bertanda tangan v1.1.3 di HP Android dengan API HTTPS. Coba daftar dan masuk sebagai warga, kirim laporan, unggah foto dan gunakan lokasi, baca status serta foto bukti, dan keluar. Dari portal web, coba terima, eskalasi, unggah bukti, dan verifikasi laporan.
- [ ] Coba juga APK v1.1.2 sebelum perpindahan. APK lama dapat menampilkan `awaiting_verification` sebagai teks mentah abu-abu. Beri tahu warga untuk memperbarui APK agar status **Menunggu verifikasi** dan penanda eskalasi dapat terbaca. Petugas memakai portal web.
- [ ] Buka **Pengaturan → Kebijakan Privasi** di APK rilis. Cocokkan keterangannya dengan layanan lokasi, model, dan email yang benar-benar dipakai pada deployment. Pastikan pengguna tahu cara meminta penghapusan akun.
- [ ] Jika masuk dengan wajah diaktifkan, uji di browser ponsel dengan izin kamera dan persetujuan. Ukur batas kecocokan dengan peserta yang setuju memakai `cd backend && npm run wajah:ukur`.
- [ ] Periksa Safari, Firefox, dan pembaca layar pada alur penting. Setelah uji perangkat selesai, unggah APK bertanda tangan dan `SHA256SUMS.txt` ke GitHub Release. [Panduan APK](DEPLOYMENT.md#membangun-apk)
