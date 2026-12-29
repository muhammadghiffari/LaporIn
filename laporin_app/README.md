# LaporIn untuk ponsel (Flutter)

Aplikasi khusus warga: masuk, buat laporan, lihat status, dan chat. Peran lain memakai versi web.

```
flutter create .        # sekali saja, membuat ulang berkas platform
flutter pub get
flutter run             # emulator Android, backend di komputer yang sama (port 3001)
flutter run --dart-define=API_BASE_URL=https://alamat-anda/api
```

## Alamat API

- Debug lokal memakai bawaan `http://10.0.2.2:3001/api`; alamat LAN debug (mis. `http://192.168.1.10:3001/api`) tetap boleh.
- Build rilis wajib memakai HTTPS untuk semua host:
  ```
  flutter build apk --release --dart-define=API_BASE_URL=https://alamat-anda/api
  flutter build appbundle --release --dart-define=API_BASE_URL=https://alamat-anda/api
  ```
- `API_BASE_URL` yang tidak valid, memuat kredensial/query/fragmen, atau memakai HTTP pada build rilis akan ditolak saat aplikasi memulai.

## Tanda tangan rilis Android

Buat sendiri `laporin_app/android/key.properties` (sudah di-ignore oleh git dan tidak boleh di-commit) yang berisi `storeFile`, `storePassword`, `keyAlias`, dan `keyPassword`. Path `storeFile` boleh absolut atau relatif terhadap `laporin_app/android/app`.

Build rilis gagal dengan pesan yang jelas bila `key.properties` atau keystore belum lengkap; build debug tidak memerlukannya dan tidak ada fallback ke debug key untuk rilis.

Token sesi disimpan di `flutter_secure_storage`; token lama dari `SharedPreferences` dipindahkan otomatis lalu dihapus tanpa menghapus preferensi lain. Bila penghapusan token gagal, sesi lokal tetap berakhir, token lama diblokir di memori, penanda penghapusan dicoba disimpan di `SharedPreferences`, dan peringatan ditampilkan di layar masuk. Bila secure storage dan penanda sama-sama gagal ditulis, blokir lintas restart tidak dapat dijamin dan pengguna diminta menghapus data aplikasi.

**Status verifikasi:** `flutter analyze` tidak menemukan error maupun warning (masih ada 69 info lint/deprecation dari Flutter stable); `flutter analyze --no-fatal-infos` lulus, dan `flutter test` lulus 37 tes. Build APK/AAB rilis, konfigurasi keystore, serta uji di perangkat/emulator belum dijalankan. Aplikasi ini hanya memakai password (masuk dengan wajah hanya ada di versi web), akun baru menunggu verifikasi pengurus, password minimal 8 karakter, dan token tidak lagi dicetak ke log.
