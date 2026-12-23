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
- Chat menyusun draf tanpa menuntut foto, sama seperti formulir.
- Log percakapan menyimpan teks yang sudah disamarkan, tidak pernah foto.
- Penyamaran alamat hanya untuk alamat bernomor rumah; sebelumnya kalimat "jalan rusak di ..." ikut hilang sebelum dibaca asisten.
- Pengurus RT tidak lagi melihat log hash semua wilayah; hanya admin sistem.
- `docs/AKSES.md` menjadi acuan yang diuji, supaya dokumen dan kode tidak berbeda.
- `any` di kode web lama menjadi peringatan, bukan galat; galat lint lain sudah nol.
- Berkas buatan Flutter (`ios/Flutter`, `GeneratedPluginRegistrant`) dihapus karena memuat folder pribadi anggota tim; Flutter membuatnya lagi.
