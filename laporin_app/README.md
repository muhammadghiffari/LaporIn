# LaporIn untuk ponsel (Flutter)

Aplikasi khusus warga: masuk, buat laporan, lihat status, dan chat. Peran lain memakai versi web.

```
flutter create .        # sekali saja, membuat ulang berkas platform
flutter pub get
flutter run             # emulator Android, backend di komputer yang sama (port 3001)
flutter run --dart-define=API_BASE_URL=https://alamat-anda/api
```

**Belum diuji sejak perubahan terakhir.** Flutter tidak ada di komputer tempat perubahan ini dibuat. Yang berubah:
aplikasi ini hanya memakai password (masuk dengan wajah hanya ada di versi web), akun baru menunggu verifikasi pengurus, password minimal 8 karakter, dan token tidak lagi dicetak ke log.
Jalankan `flutter analyze` sebelum memakainya.
