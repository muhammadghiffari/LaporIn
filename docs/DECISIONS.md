# Keputusan

- Masuk dengan wajah dihapus seluruhnya, bukan dimatikan: persetujuan dan penghapusan tidak bisa dijamin untuk data yang sudah tersebar.
- Catatan anti-ubah lokal memakai rantai HMAC-SHA256 di PostgreSQL; blockchain hanya titipan hash opsional, jaringan utama ditolak.
- Hash transaksi tiruan dihapus: aplikasi tidak boleh menampilkan bukti yang tidak ada.
- Pendaftaran selalu membuat warga yang belum diverifikasi dan tidak langsung masuk; pengurus RT/RW yang memverifikasi.
- Foto laporan menjadi opsional, supaya warga tanpa kamera tetap bisa melapor.
- `embedded-postgres` dipakai untuk database lokal dan test, karena Docker tidak selalu ada.
- Satu seeder fiktif menggantikan lima seeder lama; kata sandi acak dan tampil sekali.
- `public/laporin.apk` dihapus dari berkas sekarang: isinya versi lama dengan masuk wajah.
- Dokumen lama dipindah ke `docs/archive` dengan peringatan, bukan ditulis ulang satu per satu.
