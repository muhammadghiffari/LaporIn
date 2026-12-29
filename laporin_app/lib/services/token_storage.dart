import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'async_mutex.dart';

const String pesanTokenGagalDihapus =
    'Sesi di perangkat sudah dikeluarkan, tetapi token keamanan gagal dihapus permanen. Tutup aplikasi lalu coba lagi.';
const String pesanTokenGagalDihapusTanpaPenanda =
    'Sesi di perangkat sudah dikeluarkan, tetapi token keamanan atau penanda pembersihannya gagal disimpan. Hapus data aplikasi sebelum menutup aplikasi.';

class TokenDeletionException implements Exception {
  final Object cause;
  final bool markerPersisted;

  TokenDeletionException(this.cause, {required this.markerPersisted});

  @override
  String toString() =>
      markerPersisted ? pesanTokenGagalDihapus : pesanTokenGagalDihapusTanpaPenanda;
}

/// Penyimpanan kecil yang bisa diganti saat pengujian.
abstract class SecureTokenStorage {
  Future<String?> read();
  Future<void> write(String token);
  Future<void> delete();
}

class FlutterSecureTokenStorage implements SecureTokenStorage {
  static const String tokenKey = 'token';

  final FlutterSecureStorage _storage;

  FlutterSecureTokenStorage({FlutterSecureStorage? storage})
      : _storage = storage ?? const FlutterSecureStorage();

  @override
  Future<String?> read() => _storage.read(key: tokenKey);

  @override
  Future<void> write(String token) => _storage.write(key: tokenKey, value: token);

  @override
  Future<void> delete() => _storage.delete(key: tokenKey);
}

/// Token sesi hanya disimpan di secure storage. Token lama di
/// SharedPreferences dipindahkan sekali, diverifikasi, lalu dihapus tanpa
/// menyentuh preferensi lain ('user', tema, dan sebagainya).
///
/// Semua operasi diserialisasi agar migrasi yang lambat tidak menghidupkan
/// lagi token yang sudah dihapus atau menimpa sesi yang lebih baru. Bila
/// penghapusan secure storage gagal, [_logoutCleanupFailed] langsung memblokir
/// pembacaan token di memori dan penanda SharedPreferences dicoba disimpan
/// agar pembacaan tetap tertutup setelah aplikasi dimulai ulang.
class TokenStorage {
  static const String legacyTokenKey = 'token';
  static const String deletionPendingKey = 'token_delete_pending';

  final SecureTokenStorage _secure;
  final Future<SharedPreferences> Function() _getPreferences;
  final AsyncMutex _mutex = AsyncMutex();
  bool _logoutCleanupFailed = false;
  bool _legacyRemovalFailed = false;
  bool _markerClearFailed = false;

  TokenStorage({
    SecureTokenStorage? secure,
    Future<SharedPreferences> Function()? getPreferences,
  })  : _secure = secure ?? FlutterSecureTokenStorage(),
        _getPreferences = getPreferences ?? SharedPreferences.getInstance;

  static final TokenStorage instance = TokenStorage();

  /// Benar bila pembersihan token saat logout belum tuntas dan token diblokir.
  bool get logoutCleanupFailed => _logoutCleanupFailed;

  bool get hasPendingDeletion => _logoutCleanupFailed;

  Future<String?> readToken() => _mutex.run(_readTokenUnlocked);

  Future<bool> _markDeletionPending(SharedPreferences prefs) async {
    try {
      return await prefs.setBool(deletionPendingKey, true);
    } catch (_) {
      return false;
    }
  }

  Future<bool> _clearDeletionMarker(SharedPreferences prefs) async {
    try {
      if (!_markerClearFailed &&
          prefs.getBool(deletionPendingKey) != true) {
        return true;
      }
      final removed = await prefs.remove(deletionPendingKey);
      _markerClearFailed = !removed;
      return removed;
    } catch (_) {
      _markerClearFailed = true;
      return false;
    }
  }

  Future<bool> _removeLegacyToken(SharedPreferences prefs) async {
    try {
      if (!_legacyRemovalFailed &&
          prefs.getString(legacyTokenKey) == null) {
        return true;
      }
      final removed = await prefs.remove(legacyTokenKey);
      _legacyRemovalFailed = !removed;
      return removed;
    } catch (_) {
      _legacyRemovalFailed = true;
      return false;
    }
  }

  Future<String?> _readTokenUnlocked() async {
    final SharedPreferences prefs;
    try {
      prefs = await _getPreferences();
    } catch (_) {
      // Tidak bisa memeriksa penanda atau memigrasikan token: fail closed.
      return null;
    }
    if (_logoutCleanupFailed || prefs.getBool(deletionPendingKey) == true) {
      _logoutCleanupFailed = true;
      await _bersihkanTokenTertunda(prefs);
      return null;
    }

    final legacyToken = prefs.getString(legacyTokenKey);

    String? secureToken;
    try {
      secureToken = await _secure.read();
    } catch (_) {
      // Gagal membaca secure storage: jangan memakai token teks biasa.
      return null;
    }

    if (secureToken != null && secureToken.isNotEmpty) {
      if (legacyToken != null) {
        await _removeLegacyToken(prefs);
      }
      return secureToken;
    }

    if (legacyToken == null || legacyToken.isEmpty) {
      if (legacyToken != null) {
        await _removeLegacyToken(prefs);
      }
      return null;
    }

    // Migrasi: tulis ke secure storage, pastikan tersimpan, baru hapus yang lama.
    try {
      await _secure.write(legacyToken);
      final verified = await _secure.read();
      if (verified != legacyToken) return null;
    } catch (_) {
      // Biarkan token lama untuk dicoba lagi; jangan pakai token teks biasa.
      return null;
    }

    await _removeLegacyToken(prefs);
    return legacyToken;
  }

  Future<void> _bersihkanTokenTertunda(SharedPreferences prefs) async {
    var secureDeleted = false;
    try {
      await _secure.delete();
      secureDeleted = true;
    } catch (_) {
      secureDeleted = false;
    }

    final legacyRemoved = await _removeLegacyToken(prefs);
    if (!secureDeleted || !legacyRemoved) {
      _logoutCleanupFailed = true;
      await _markDeletionPending(prefs);
      return;
    }

    final markerCleared = await _clearDeletionMarker(prefs);
    if (markerCleared) {
      _logoutCleanupFailed = false;
    } else {
      _logoutCleanupFailed = true;
      await _markDeletionPending(prefs);
    }
  }

  Future<void> saveToken(String token) {
    if (token.isEmpty) {
      return Future.error(ArgumentError('Token tidak boleh kosong'));
    }
    return _mutex.run(() async {
      await _secure.write(token);
      final prefs = await _getPreferences();
      final markerCleared = await _clearDeletionMarker(prefs);
      if (!markerCleared) {
        _logoutCleanupFailed = true;
        throw TokenDeletionException(
          StateError('Penanda penghapusan token gagal dibersihkan.'),
          markerPersisted: true,
        );
      }
      _logoutCleanupFailed = false;
      final legacyRemoved = await _removeLegacyToken(prefs);
      if (!legacyRemoved) {
        _logoutCleanupFailed = true;
        throw TokenDeletionException(
          StateError('Token lama di SharedPreferences gagal dihapus.'),
          markerPersisted: false,
        );
      }
    });
  }

  Future<void> deleteToken() => _mutex.run(_deleteTokenUnlocked);

  Future<void> _deleteTokenUnlocked() async {
    _logoutCleanupFailed = true;
    SharedPreferences? prefs;
    var markerPersisted = false;

    try {
      prefs = await _getPreferences();
      markerPersisted = await _markDeletionPending(prefs);
    } catch (_) {
      markerPersisted = false;
    }

    Object? secureError;
    try {
      await _secure.delete();
    } catch (error) {
      secureError = error;
    }

    final legacyRemoved =
        prefs != null ? await _removeLegacyToken(prefs) : false;

    if (secureError != null) {
      if (!markerPersisted && prefs != null) {
        markerPersisted = await _markDeletionPending(prefs);
      }
      _logoutCleanupFailed = true;
      throw TokenDeletionException(
        secureError,
        markerPersisted: markerPersisted,
      );
    }

    if (prefs == null) {
      _logoutCleanupFailed = true;
      throw TokenDeletionException(
        StateError('SharedPreferences tidak tersedia.'),
        markerPersisted: false,
      );
    }

    if (!legacyRemoved) {
      _logoutCleanupFailed = true;
      if (!markerPersisted) {
        markerPersisted = await _markDeletionPending(prefs);
      }
      throw TokenDeletionException(
        StateError('Token lama di SharedPreferences gagal dihapus.'),
        markerPersisted: markerPersisted,
      );
    }

    final markerCleared = await _clearDeletionMarker(prefs);
    if (!markerCleared) {
      _logoutCleanupFailed = true;
      final marked = await _markDeletionPending(prefs);
      throw TokenDeletionException(
        StateError('Penanda penghapusan token gagal dibersihkan.'),
        markerPersisted: marked,
      );
    }

    _logoutCleanupFailed = false;
  }

  /// Menghapus token hanya bila token aktif masih sama dengan [expectedToken].
  /// Pengecekan dan penghapusan terjadi dalam satu operasi berurutan sehingga
  /// token baru yang tersimpan lebih dulu tidak ikut terhapus oleh 401 lama.
  Future<bool> deleteTokenIfMatches(String expectedToken) {
    if (expectedToken.isEmpty) return Future.value(false);
    return _mutex.run(() async {
      final current = await _readTokenUnlocked();
      if (current == null || current != expectedToken) return false;
      await _deleteTokenUnlocked();
      return true;
    });
  }
}
