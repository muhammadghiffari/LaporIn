# Berkontribusi

## Alur

1. Buat cabang dari `main`.
2. Siapkan lingkungan lokal mengikuti [Mulai cepat](README.md#mulai-cepat).
3. Untuk perbaikan bug, tulis test yang gagal dulu.
4. Jalankan pemeriksaan di bawah, lalu buka pull request yang menjelaskan **apa** yang berubah dan **kenapa**.

```bash
npm run check:secrets && npm run lint && npm run typecheck && npm run e2e
(cd backend && npm test)
(cd laporin_app && flutter analyze && flutter test)   # bila mengubah aplikasi Android
```

## Aturan

- Jangan memakai nama, email, alamat, atau wajah orang sungguhan di kode, test, gambar, atau data contoh. Email contoh memakai `@example.com`.
- Jangan menaruh kunci, password, atau keystore di repo.
- Endpoint baru harus ditulis di [docs/AKSES.md](docs/AKSES.md); test akan gagal bila belum.
- Perubahan skema database: jelaskan di pull request, dan lihat [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#mengubah-skema-database).
- API bisa berjalan sebagai beberapa salinan. Keadaan yang harus bertahan antar permintaan disimpan di database, bukan di memori.

## Pesan commit

Bahasa Inggris, gaya [Conventional Commits](https://www.conventionalcommits.org/): `feat:`, `fix:`, `docs:`, `test:`, `chore:`.
