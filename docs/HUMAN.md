# Yang tersisa untuk pemilik

Hanya hal yang tidak bisa dikerjakan dari kode. Daftar lama ada di [archive/HUMAN-2026-12.md](archive/HUMAN-2026-12.md).

## Penting

- [ ] Cabut kunci yang pernah masuk riwayat Git: app password email, private key dompet uji, dan kunci Google Maps lama.
- [ ] Minta pemegang proyek hosting versi lama (`weladalah-laporin`) mematikannya. Situs itu masih menyajikan APK lama.
- [ ] Ganti password admin di **Pengaturan**, lalu buat akun pengurus untuk tiap RT di **Pengguna**.
- [ ] Cadangkan keystore Android dan kunci produksi ke tempat terenkripsi di luar komputer ini.

## Sebelum dipakai warga sungguhan

- [ ] Coba APK dan masuk dengan wajah di ponsel asli.
- [ ] Ukur batas kecocokan wajah dengan orang asli: `cd backend && npm run wajah:ukur`.
- [ ] Isi email (`EMAIL_*`) bila ingin pemberitahuan, mengikuti [DEPLOYMENT.md](DEPLOYMENT.md#mengubah-environment-variable).
- [ ] Pindah dari paket gratis bila pemakaiannya komersial atau perlu koneksi realtime.

## Sebelum repo dibuka untuk umum

- [ ] Minta GitHub Support menghapus ref pull request lama, lalu jalankan garbage collection.
- [ ] Pastikan Abhi setuju dengan lisensi MIT di [LICENSE](../LICENSE).
