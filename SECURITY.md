# Keamanan

- Rahasia hanya di `backend/.env` (dibuat `npm run secrets`) dan di pengaturan server. Server menolak hidup tanpa
  `DATABASE_URL`, `JWT_SECRET`, dan `LEDGER_SECRET`, atau bila kuncinya masih contoh.
- `npm run check:secrets` mencari kunci dan data pribadi di semua berkas. CI menjalankannya setiap push.
- Masuk dengan wajah hanya untuk warga dewasa yang setuju. Yang disimpan: 128 angka wajah, terenkripsi (AES-256-GCM) dengan
  `FACE_SECRET`, beserta waktu dan versi persetujuan. Foto hanya ada di memori selama diperiksa, tidak disimpan atau dicatat di log.
- Data wajah kedaluwarsa setelah 12 bulan ditolak saat login dan oleh `GET /auth/face`. Pembersihan dijalankan saat server mulai dan
  setiap 24 jam selama server berjalan; bisa tertunda bila server mati atau database gagal. Data wajah juga terhapus bila warga
  mematikannya, mengganti password, menjadi petugas, verifikasinya dicabut, atau akunnya dihapus. Bila `FACE_SECRET` hilang, data itu tidak bisa dibaca lagi; masuk dengan password tetap jalan.
- Masuk dengan wajah **tidak menghentikan semua penipuan**. Foto dari beberapa arah, video, topeng, atau orang yang mirip bisa lolos.
  Batas 0,5 baru diuji dengan kepala 3D karangan. Yang membantu: urutan arah kepala diacak, satu pemeriksaan hanya berlaku sekali
  selama 90 detik, dan percobaan gagal per email dibatasi 5 dalam 15 menit dan 20 dalam 24 jam. Password tetap lebih aman.
- Mengganti password mengakhiri semua sesi lama akun itu, juga yang dimulai dengan wajah dan sambungan langsung yang masih terbuka.
  Mematikan masuk dengan wajah **tidak** mengakhiri sesi yang sedang berjalan (paling lama 7 hari). Curiga ada orang lain yang masuk?
  Ganti password.
- Menebak password lama di halaman ganti password dibatasi 30 kali gagal dalam 15 menit per akun.
- Chat, mencari alamat, dan membuat laporan dibatasi per akun; angkanya ada di [docs/AKSES.md](docs/AKSES.md).
- Batas percobaan dan pemeriksaan wajah ada di memori, jadi jalankan server sebagai satu proses. Hitungannya mulai dari nol bila server
  dimulai ulang.
- Akun admin tidak bisa dihapus atau diturunkan lewat aplikasi, dan email admin lain tidak bisa diubah.
- Kunci Google Maps di front end (`NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`) terlihat di browser. Batasi di Google Cloud Console
  ke domain Anda dan ke Maps JavaScript API saja.
- Kunci yang pernah masuk Git harus dianggap bocor: cabut di layanannya, menghapus berkas saja tidak cukup.

Menemukan celah? Laporkan lewat GitHub Security Advisories di repo ini, jangan lewat issue publik.
