# Yang tersisa untuk pemilik

Hanya hal yang tidak bisa dikerjakan dari kode.

## Sesudah memasang

- [ ] Ganti password admin di **Pengaturan**, lalu buat akun pengurus untuk tiap RT di **Pengguna**.
- [ ] Cadangkan keystore Android dan kunci produksi ke tempat terenkripsi di luar komputer pembangun.

## Sebelum dipakai warga sungguhan

- [ ] Pasang kolom baru (`escalated_at`, `completion_photo`, `action`, `photo_hash`) sebelum deploy API (lihat [DEPLOYMENT.md](DEPLOYMENT.md#mengubah-skema-database)).
- [ ] APK 1.1.2 hanya bisa masuk sebagai warga dan tidak mengenal status `awaiting_verification`; status itu tampil mentah/abu-abu sampai APK baru dipasang. Ini degradasi yang diterima; tidak ada petugas yang memakai APK lama.
- [ ] Coba APK dan masuk dengan wajah di ponsel asli.
- [ ] Ukur batas kecocokan wajah dengan orang asli: `cd backend && npm run wajah:ukur`.
- [ ] Isi email (`EMAIL_*`) bila ingin pemberitahuan, mengikuti [DEPLOYMENT.md](DEPLOYMENT.md#mengubah-environment-variable).
- [ ] Pindah dari paket gratis bila pemakaiannya komersial atau perlu koneksi realtime.
