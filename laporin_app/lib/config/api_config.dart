import 'package:flutter/foundation.dart' show kReleaseMode;

class ApiConfig {
  // Bawaan: backend di komputer sendiri, dilihat dari emulator Android.
  // Hanya untuk debug/lokal. Rilis wajib HTTPS:
  // flutter build apk --release --dart-define=API_BASE_URL=https://contoh.example/api
  static const String _configuredBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'http://10.0.2.2:3001/api',
  );

  static final String baseUrl = validateBaseUrl(
    _configuredBaseUrl,
    isRelease: kReleaseMode,
  );

  /// Validasi alamat API: skema, host, kredensial, port, query/fragmen, serta
  /// aturan HTTPS. Build rilis wajib HTTPS; debug tetap boleh HTTP (mis. LAN).
  static String validateBaseUrl(String value, {required bool isRelease}) {
    if (value.isEmpty || value.trim() != value || RegExp(r'\s').hasMatch(value)) {
      throw const FormatException('API_BASE_URL tidak boleh kosong atau mengandung spasi.');
    }

    final uri = Uri.tryParse(value);
    if (uri == null || !uri.hasScheme || uri.host.isEmpty) {
      throw const FormatException('API_BASE_URL bukan URI yang valid.');
    }

    final scheme = uri.scheme.toLowerCase();
    if (scheme != 'http' && scheme != 'https') {
      throw const FormatException('API_BASE_URL harus memakai skema http atau https.');
    }
    if (uri.userInfo.isNotEmpty) {
      throw const FormatException('API_BASE_URL tidak boleh memuat kredensial.');
    }
    if (uri.hasQuery || uri.hasFragment) {
      throw const FormatException('API_BASE_URL tidak boleh memuat query atau fragmen.');
    }
    if (uri.hasPort && (uri.port < 1 || uri.port > 65535)) {
      throw const FormatException('Port API_BASE_URL tidak valid.');
    }

    if (scheme == 'http' && isRelease) {
      throw const FormatException('Rilis wajib memakai API_BASE_URL HTTPS.');
    }

    return value;
  }

  // Endpoints
  static const String login = '/auth/login';
  static const String register = '/auth/register';
  static const String sendVerificationCode = '/auth/send-verification-code'; // Send OTP via email
  static const String verifyCode = '/auth/verify-code'; // Verify OTP code
  static const String updateProfile = '/auth/profile'; // Update user profile
  static const String changePassword = '/auth/password'; // Change password
  static const String reports = '/reports';
  static const String reportStats = '/reports/stats';
  static const String chat = '/chat';
  static const String users = '/auth/users';

  // Timeout
  static const Duration connectTimeout = Duration(seconds: 30);
  static const Duration receiveTimeout = Duration(seconds: 30);
}
