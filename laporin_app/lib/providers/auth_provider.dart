import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'dart:convert';
import '../models/user.dart';
import '../services/api_service.dart';

class AuthState {
  final User? user;
  final String? token;
  final bool isAuthenticated;
  final bool isLoading;
  final String? error;

  AuthState({
    this.user,
    this.token,
    this.isAuthenticated = false,
    this.isLoading = false,
    this.error,
  });

  AuthState copyWith({
    User? user,
    String? token,
    bool? isAuthenticated,
    bool? isLoading,
    String? error,
  }) {
    return AuthState(
      user: user ?? this.user,
      token: token ?? this.token,
      isAuthenticated: isAuthenticated ?? this.isAuthenticated,
      isLoading: isLoading ?? this.isLoading,
      error: error,
    );
  }
}

class AuthNotifier extends StateNotifier<AuthState> {
  final ApiService _apiService = ApiService();
  bool _isLoadingFromStorage = true;

  AuthNotifier() : super(AuthState()) {
    // Load auth asynchronously
    _loadAuthFromStorage().catchError((error) {
      // Ensure state is set even on error
      state = AuthState();
    });
  }

  bool get isLoadedFromStorage => !_isLoadingFromStorage;

  Future<void> _loadAuthFromStorage() async {
    try {
      _isLoadingFromStorage = true;
      final prefs = await SharedPreferences.getInstance();
      final token = prefs.getString('token');
      final userJson = prefs.getString('user');


      if (token != null && userJson != null) {
        try {
          final user = User.fromJson(jsonDecode(userJson));
          
          // Verify token is still valid by checking if it's not expired
          // (Basic check - in production, you might want to decode JWT and check expiry)
          state = state.copyWith(
            user: user,
            token: token,
            isAuthenticated: true,
          );
        } catch (e) {
          // Clear corrupted data
          await prefs.remove('token');
          await prefs.remove('user');
          state = AuthState();
        }
      } else {
        state = AuthState(); // Ensure state is cleared
      }
    } catch (e) {
      state = AuthState(); // Ensure state is cleared on error
    } finally {
      _isLoadingFromStorage = false;
    }
  }

  // Method to clear auth (called from API service on 401)
  Future<void> clearAuth() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove('token');
    await prefs.remove('user');
    state = AuthState();
  }

  Future<bool> login(String email, String password) async {
    state = state.copyWith(isLoading: true, error: null);
    try {
      final response = await _apiService.login(email, password);
      if (response.data['requiresVerification'] == true && 
          response.data['isVerified'] == false) {
        state = state.copyWith(
          isLoading: false,
          error: 'Akun Anda belum diverifikasi oleh Admin RT/RW.',
        );
        return false;
      }

      final token = response.data['token'];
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

      // Save to storage (persistently)
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString('token', token);
      await prefs.setString('user', jsonEncode(user.toJson()));
      
      state = state.copyWith(
        user: user,
        token: token,
        isAuthenticated: true,
        isLoading: false,
      );

      return true;
    } catch (e) {
      state = state.copyWith(
        isLoading: false,
        error: e.toString().contains('403')
            ? 'Akun Anda belum diverifikasi oleh pengurus RT/RW.'
            : e.toString().contains('401')
                ? 'Email atau password salah.'
                : 'Terjadi kesalahan. Silakan coba lagi.',
      );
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
        error: e.toString().contains('409')
            ? 'Email sudah terdaftar.'
            : 'Terjadi kesalahan. Silakan coba lagi.',
      );
      return false;
    }
  }

  // Method untuk update user profile
  Future<void> updateUserProfile(User updatedUser) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('user', jsonEncode(updatedUser.toJson()));
    state = state.copyWith(user: updatedUser);
  }

  Future<void> logout() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove('token');
    await prefs.remove('user');
    state = AuthState();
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

