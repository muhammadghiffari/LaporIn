# Keamanan

- Rahasia hanya di `backend/.env` (dibuat `npm run secrets`) dan di pengaturan server. Server menolak hidup tanpa
  `DATABASE_URL`, `JWT_SECRET`, dan `LEDGER_SECRET`, atau bila kuncinya masih contoh.
- `npm run check:secrets` mencari kunci dan data pribadi di semua berkas. CI menjalankannya setiap push.
- Masuk dengan wajah hanya untuk warga dewasa yang setuju. Yang disimpan: 128 angka wajah, terenkripsi (AES-256-GCM) dengan
  `FACE_SECRET`, beserta waktu dan versi persetujuan. Foto hanya ada di memori selama diperiksa, tidak disimpan atau dicatat di log.
- Data wajah terhapus bila warga mematikannya, mengganti password, menjadi petugas, verifikasinya dicabut, akunnya dihapus, atau
  sesudah 12 bulan. Bila `FACE_SECRET` hilang, data itu tidak bisa dibaca lagi; masuk dengan password tetap jalan.
- Masuk dengan wajah **tidak menghentikan semua penipuan**. Foto dari beberapa arah, video, topeng, atau orang yang mirip bisa lolos.
  Batas 0,5 baru diuji dengan kepala 3D karangan. Yang membantu: urutan arah kepala diacak, satu pemeriksaan hanya berlaku sekali
  selama 90 detik, dan 5 percobaan gagal per email dalam 15 menit. Password tetap lebih aman.
- Batas percobaan dan pemeriksaan wajah ada di memori, jadi jalankan server sebagai satu proses.
- Akun admin tidak bisa dihapus atau diturunkan lewat aplikasi, dan email admin lain tidak bisa diubah.
- Kunci Google Maps di front end (`NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`) terlihat di browser. Batasi di Google Cloud Console
  ke domain Anda dan ke Maps JavaScript API saja.
- Kunci yang pernah masuk Git harus dianggap bocor: cabut di layanannya, menghapus berkas saja tidak cukup.

Menemukan celah? Laporkan lewat GitHub Security Advisories di repo ini, jangan lewat issue publik.
