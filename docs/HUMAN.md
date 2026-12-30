# Yang tersisa untuk pemilik

Hanya hal yang tidak bisa dikerjakan dari kode.

## Sesudah memasang

- [ ] Ganti password admin di **Pengaturan**, lalu buat akun pengurus untuk tiap RT di **Pengguna**.
- [ ] Cadangkan keystore Android dan kunci produksi ke tempat terenkripsi di luar komputer pembangun.

## Sebelum dipakai warga sungguhan

- [ ] Coba APK dan masuk dengan wajah di ponsel asli.
- [ ] Ukur batas kecocokan wajah dengan orang asli: `cd backend && npm run wajah:ukur`.
- [ ] Isi email (`EMAIL_*`) bila ingin pemberitahuan, mengikuti [DEPLOYMENT.md](DEPLOYMENT.md#mengubah-environment-variable).
- [ ] Pindah dari paket gratis bila pemakaiannya komersial atau perlu koneksi realtime.
