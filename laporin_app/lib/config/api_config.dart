class ApiConfig {
  // Bawaan: backend di komputer sendiri, dilihat dari emulator Android.
  // Alamat lain: flutter run --dart-define=API_BASE_URL=https://contoh.example/api
  static const String baseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'http://10.0.2.2:3001/api',
  );
  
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

