# Keamanan

- Rahasia hanya di `backend/.env` (dibuat `npm run secrets`) dan di pengaturan server. Server menolak hidup tanpa
  `DATABASE_URL`, `JWT_SECRET`, dan `LEDGER_SECRET`, atau bila kuncinya masih contoh.
- `npm run check:secrets` mencari kunci dan data pribadi di semua berkas. CI menjalankannya setiap push.
- Tidak ada data wajah: fitur masuk dengan wajah dihapus beserta kolom databasenya.
- Kunci Google Maps di front end (`NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`) terlihat di browser. Batasi di Google Cloud Console
  ke domain Anda dan ke Maps JavaScript API saja.
- Kunci yang pernah masuk Git harus dianggap bocor: cabut di layanannya, menghapus berkas saja tidak cukup.

Menemukan celah? Laporkan lewat GitHub Security Advisories di repo ini, jangan lewat issue publik.
