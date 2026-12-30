import 'dart:async';
import 'dart:convert';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../models/user.dart';
import '../services/api_service.dart';
import '../services/async_mutex.dart';
import '../services/token_storage.dart';

class AuthState {
  final User? user;
  final String? token;
  final bool isAuthenticated;
  final bool isLoading;
  final String? error;
  final bool logoutCleanupFailed;
  final String? logoutCleanupMessage;

  AuthState({
    this.user,
    this.token,
    this.isAuthenticated = false,
    this.isLoading = false,
    this.error,
    this.logoutCleanupFailed = false,
    this.logoutCleanupMessage,
  });

  bool get hasLogoutCleanupFailure => logoutCleanupFailed;

  AuthState copyWith({
    User? user,
    String? token,
    bool? isAuthenticated,
    bool? isLoading,
    String? error,
    bool? logoutCleanupFailed,
    String? logoutCleanupMessage,
    bool clearLogoutCleanup = false,
  }) {
    return AuthState(
      user: user ?? this.user,
      token: token ?? this.token,
      isAuthenticated: isAuthenticated ?? this.isAuthenticated,
      isLoading: isLoading ?? this.isLoading,
      error: error,
      logoutCleanupFailed: clearLogoutCleanup
          ? false
          : (logoutCleanupFailed ?? this.logoutCleanupFailed),
      logoutCleanupMessage: clearLogoutCleanup
          ? null
          : (logoutCleanupMessage ?? this.logoutCleanupMessage),
    );
  }
}

class AuthNotifier extends StateNotifier<AuthState> {
  final ApiService _apiService;
  final TokenStorage _tokenStorage;
  final AsyncMutex _sessionMutex = AsyncMutex();
  bool _isLoadingFromStorage = true;
  int _sessionGeneration = 0;

  AuthNotifier({ApiService? apiService, TokenStorage? tokenStorage})
      : _apiService = apiService ?? ApiService(),
        _tokenStorage = tokenStorage ?? TokenStorage.instance,
        super(AuthState()) {
    _apiService.onSessionEnded = _tanganiSesiBerakhir;
    // Load auth asynchronously
    _loadAuthFromStorage().catchError((_) {
      // Ensure state is set even on error
      state = AuthState();
    });
  }

  bool get isLoadedFromStorage => !_isLoadingFromStorage;

  Future<void> _hapusUserTersimpan() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.remove('user');
    } catch (_) {
      // Kegagalan storage tidak boleh menahan pengguna di sesi lama.
    }
  }

  Future<String?> _hapusTokenTersimpan() async {
    try {
      await _tokenStorage.deleteToken();
      return null;
    } on TokenDeletionException catch (e) {
      return e.toString();
    } catch (_) {
      return pesanTokenGagalDihapus;
    }
  }

  // Dipanggil hanya saat sudah memegang _sessionMutex.
  Future<void> _bersihkanSesiTerkunci() async {
    final generation = ++_sessionGeneration;
    state = AuthState();
    final warning = await _hapusTokenTersimpan();
    await _hapusUserTersimpan();
    if (warning != null &&
        _sessionGeneration == generation &&
        !state.isAuthenticated) {
      state = state.copyWith(
        logoutCleanupFailed: true,
        logoutCleanupMessage: warning,
      );
    }
  }

  Future<void> _loadAuthFromStorage() async {
    try {
      _isLoadingFromStorage = true;
      await _sessionMutex.run(() async {
        final prefs = await SharedPreferences.getInstance();
        final token = await _tokenStorage.readToken();
        final userJson = prefs.getString('user');
        String? warning;
        if (token == null && _tokenStorage.logoutCleanupFailed) {
          warning = pesanTokenGagalDihapus;
        }

        if (token != null && userJson != null) {
          try {
            final user = User.fromJson(jsonDecode(userJson));
            _sessionGeneration++;
            state = state.copyWith(
              user: user,
              token: token,
              isAuthenticated: true,
              clearLogoutCleanup: true,
            );
            return;
          } catch (_) {
            // Profil rusak: jangan tinggalkan token yatim.
            warning = await _hapusTokenTersimpan() ?? warning;
            await _hapusUserTersimpan();
          }
        } else if (token != null) {
          // Token tanpa profil tidak bisa dipulihkan sebagai sesi.
          warning = await _hapusTokenTersimpan() ?? warning;
        }

        state = AuthState(
          logoutCleanupFailed: warning != null,
          logoutCleanupMessage: warning,
        );
      });
    } catch (_) {
      state = AuthState(); // Ensure state is cleared on error
    } finally {
      _isLoadingFromStorage = false;
    }
  }

  // Logout eksplisit: selalu akhiri sesi lokal meski secure storage gagal.
  Future<void> clearAuth() async {
    await _sessionMutex.run(_bersihkanSesiTerkunci);
  }

  // 401 hanya mengakhiri sesi bila token yang ditolak masih token aktif.
  Future<void> _tanganiSesiBerakhir(String tokenDitolak) async {
    await _sessionMutex.run(() async {
      if (!state.isAuthenticated || state.token != tokenDitolak) return;
      final generation = ++_sessionGeneration;
      state = AuthState();
      String? warning;
      try {
        await _tokenStorage.deleteTokenIfMatches(tokenDitolak);
      } on TokenDeletionException catch (e) {
        warning = e.toString();
      } catch (_) {
        warning = pesanTokenGagalDihapus;
      }
      await _hapusUserTersimpan();
      if (warning != null &&
          _sessionGeneration == generation &&
          !state.isAuthenticated) {
        state = state.copyWith(
          logoutCleanupFailed: true,
          logoutCleanupMessage: warning,
        );
      }
    });
  }

  Future<bool> login(String email, String password) async {
    final generationAwal = _sessionGeneration;
    state = state.copyWith(isLoading: true, error: null);
    try {
      final response = await _apiService.login(email, password);
      // Abaikan respons sesi lama yang baru tiba setelah logout/login lain.
      if (_sessionGeneration != generationAwal) return false;

      if (response.data['requiresVerification'] == true &&
          response.data['isVerified'] == false) {
        state = state.copyWith(
          isLoading: false,
          error: 'Akun Anda belum diverifikasi oleh Admin RT/RW.',
        );
        return false;
      }

      final token = response.data['token'];
      if (token is! String || token.isEmpty) {
        state = state.copyWith(
          isLoading: false,
          error: 'Terjadi kesalahan. Silakan coba lagi.',
        );
        return false;
      }
      final userPayload = Map<String, dynamic>.from(response.data['user'] ?? {});

      // Batasi akses: aplikasi mobile khusus warga
      if ((userPayload['role'] ?? '').toString().toLowerCase() != 'warga') {
        state = state.copyWith(
          isLoading: false,
          error:
              'Aplikasi mobile LaporIn hanya dapat diakses oleh warga. Silakan gunakan portal web untuk peran lain.',
        );
        return false;
      }

      final user = User.fromJson(userPayload);

      // Simpan token hanya di secure storage; profil tetap di SharedPreferences.
      return await _sessionMutex.run(() async {
        if (_sessionGeneration != generationAwal) return false;
        try {
          await _tokenStorage.saveToken(token);
          final prefs = await SharedPreferences.getInstance();
          await prefs.setString('user', jsonEncode(user.toJson()));
        } catch (_) {
          String? cleanupWarning;
          try {
            await _tokenStorage.deleteToken();
          } on TokenDeletionException catch (e) {
            cleanupWarning = e.toString();
          } catch (_) {
            cleanupWarning = pesanTokenGagalDihapus;
          }
          state = state.copyWith(
            isLoading: false,
            error: 'Gagal menyimpan sesi dengan aman. Silakan coba lagi.',
            logoutCleanupFailed: cleanupWarning != null,
            logoutCleanupMessage: cleanupWarning,
            clearLogoutCleanup: cleanupWarning == null,
          );
          return false;
        }

        _sessionGeneration++;
        state = state.copyWith(
          user: user,
          token: token,
          isAuthenticated: true,
          isLoading: false,
          clearLogoutCleanup: true,
        );
        return true;
      });
    } catch (e) {
      if (_sessionGeneration == generationAwal) {
        state = state.copyWith(
          isLoading: false,
          error: pesanServer(e, 'Terjadi kesalahan. Silakan coba lagi.'),
        );
      }
      return false;
    }
  }

  Future<bool> register(Map<String, dynamic> data) async {
    state = state.copyWith(isLoading: true, error: null);
    try {
      // Akun baru belum bisa dipakai: pengurus RT/RW memverifikasinya dulu.
      await _apiService.register(data);
      state = state.copyWith(isLoading: false);
      return true;
    } catch (e) {
      state = state.copyWith(
        isLoading: false,
        error: pesanServer(e, 'Terjadi kesalahan. Silakan coba lagi.'),
      );
      return false;
    }
  }

  // Method untuk update user profile
  Future<void> updateUserProfile(User updatedUser) async {
    await _sessionMutex.run(() async {
      if (!state.isAuthenticated || state.user?.id != updatedUser.id) return;
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString('user', jsonEncode(updatedUser.toJson()));
      state = state.copyWith(user: updatedUser);
    });
  }

  // Ganti password: token lama langsung tidak berlaku, jadi token baru harus
  // tersimpan aman sebelum sesi dianggap berlanjut. Hasil respons hanya boleh
  // diterapkan ke sesi yang memulai request.
  Future<void> changePassword(String currentPassword, String newPassword) async {
    final generationAwal = _sessionGeneration;
    final response = await _apiService.changePassword(currentPassword, newPassword);
    final data = response.data;
    final token = data is Map ? data['token'] : null;

    await _sessionMutex.run(() async {
      if (_sessionGeneration != generationAwal) {
        throw StateError(
          'Sesi berubah sebelum perubahan password selesai. Sesi saat ini tidak diubah.',
        );
      }
      if (!state.isAuthenticated) {
        throw StateError('Sesi tidak aktif. Silakan masuk kembali.');
      }
      if (token is! String || token.isEmpty) {
        await _bersihkanSesiTerkunci();
        throw StateError(
          'Password sudah diubah, tetapi sesi baru tidak diterima. Silakan masuk kembali.',
        );
      }
      try {
        await _tokenStorage.saveToken(token);
      } catch (_) {
        await _bersihkanSesiTerkunci();
        throw StateError(
          'Password sudah diubah, tetapi sesi baru tidak dapat disimpan. Silakan masuk kembali.',
        );
      }
      _sessionGeneration++;
      state = state.copyWith(token: token, clearLogoutCleanup: true);
    });
  }

  Future<void> logout() async {
    final token = state.token;
    // Tidak ditunggu: keluar dari perangkat tetap jalan walau server tidak terjangkau.
    if (token != null) {
      unawaited(_apiService.logout(token).then<void>((_) {}, onError: (_) {}));
    }
    await clearAuth();
  }
}

final authProvider = StateNotifierProvider<AuthNotifier, AuthState>((ref) {
  return AuthNotifier();
});

// Extension untuk User model
extension UserExtension on User {
  User copyWith({
    int? id,
    String? name,
    String? email,
    String? role,
    String? rtRw,
    String? gender,
    bool? isVerified,
  }) {
    return User(
      id: id ?? this.id,
      name: name ?? this.name,
      email: email ?? this.email,
      role: role ?? this.role,
      rtRw: rtRw ?? this.rtRw,
      gender: gender ?? this.gender,
      isVerified: isVerified ?? this.isVerified,
    );
  }
}
