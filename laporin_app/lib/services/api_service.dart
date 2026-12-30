import 'package:dio/dio.dart';
import '../config/api_config.dart';
import 'token_storage.dart';

const tidakTerhubung =
    'Tidak bisa terhubung ke server LaporIn. Periksa koneksi internet Anda. Bila internet lancar, server sedang tidak aktif: coba lagi nanti.';

/// Alasan dari server bila ada. Bila tidak, sebabnya: tidak terhubung atau server bermasalah.
String pesanServer(Object e, String cadangan) {
  if (e is! DioException) return cadangan;
  final jawaban = e.response;
  if (jawaban == null) return tidakTerhubung;
  final data = jawaban.data;
  if (data is Map && data['error'] != null) return data['error'].toString();
  if (jawaban.statusCode == 413) return 'Kiriman terlalu besar. Pilih foto yang lebih kecil lalu coba lagi.';
  return 'Server LaporIn sedang bermasalah (kode ${jawaban.statusCode}). Coba lagi nanti.';
}

/// Mengambil token dari header Authorization milik request yang ditolak.
String? tokenDariHeader(String? authorization) {
  const prefix = 'Bearer ';
  if (authorization == null || !authorization.startsWith(prefix)) return null;
  final token = authorization.substring(prefix.length);
  return token.isEmpty ? null : token;
}

class ApiService {
  late Dio _dio;
  static final ApiService _instance = ApiService._internal();

  /// Dipanggil dengan token dari request yang ditolak server (401).
  Future<void> Function(String tokenDitolak)? onSessionEnded;
  
  factory ApiService() => _instance;
  
  ApiService._internal() {
    _dio = Dio(BaseOptions(
      baseUrl: ApiConfig.baseUrl,
      connectTimeout: ApiConfig.connectTimeout,
      receiveTimeout: ApiConfig.receiveTimeout,
      headers: {
        'Content-Type': 'application/json',
      },
    ));

    // Add token interceptor
    _dio.interceptors.add(InterceptorsWrapper(
      onRequest: (options, handler) async {
        String? token;
        try {
          token = await TokenStorage.instance.readToken();
        } catch (_) {
          token = null;
        }
        if (token != null) {
          options.headers['Authorization'] = 'Bearer $token';
        }
        return handler.next(options);
      },
      onError: (error, handler) async {
        if (error.response?.statusCode == 401) {
          // Hanya request bertoken yang bisa mengakhiri sesi; perbandingan
          // dengan token aktif dilakukan atomik oleh handler sesi.
          final ditolak = tokenDariHeader(
            error.requestOptions.headers['Authorization']?.toString(),
          );
          if (ditolak != null) {
            try {
              await onSessionEnded?.call(ditolak);
            } catch (_) {
              // Kegagalan penyimpanan tidak boleh menutupi error asli dari server.
            }
          }
        }
        return handler.next(error);
      },
    ));
  }

  Dio get dio => _dio;

  // Auth
  Future<Response> login(String email, String password) async {
    return await _dio.post(ApiConfig.login, data: {
      'email': email,
      'password': password,
    });
  }

  /// Token dikirim eksplisit karena sudah dihapus dari perangkat saat permintaan ini berjalan.
  Future<Response> logout(String token) async {
    return await _dio.post('/auth/logout', options: Options(headers: {'Authorization': 'Bearer $token'}));
  }

  Future<Response> register(Map<String, dynamic> data) async {
    return await _dio.post(ApiConfig.register, data: data);
  }

  // Reports
  Future<Response> createReport(Map<String, dynamic> data) async {
    return await _dio.post(ApiConfig.reports, data: data);
  }

  Future<Response> getReports({Map<String, dynamic>? queryParams}) async {
    return await _dio.get(ApiConfig.reports, queryParameters: queryParams);
  }

  Future<Response> getReport(int id) async {
    return await _dio.get('${ApiConfig.reports}/$id');
  }

  Future<Response> updateReportStatus(int id, String status, {String? notes}) async {
    return await _dio.patch('${ApiConfig.reports}/$id/status', data: {
      'status': status,
      'notes': notes,
    });
  }

  Future<Response> cancelReport(int id, String reason) async {
    return await _dio.post('${ApiConfig.reports}/$id/cancel', data: {
      'reason': reason,
    });
  }

  // Stats
  Future<Response> getStats({String? period, String? rt, String? rw}) async {
    return await _dio.get(ApiConfig.reportStats, queryParameters: {
      if (period != null) 'period': period,
      if (rt != null) 'rt': rt,
      if (rw != null) 'rw': rw,
    });
  }

  // Chat
  Future<Response> sendChatMessage(
    String message,
    List<Map<String, dynamic>> messages, {
    bool newSession = false,
    Map<String, double>? location,
  }) async {
    final data = <String, dynamic>{
      'message': message,
      'messages': messages,
      'newSession': newSession,
    };
    
    // Tambahkan lokasi GPS jika tersedia
    if (location != null && location['latitude'] != null && location['longitude'] != null) {
      data['latitude'] = location['latitude']!;
      data['longitude'] = location['longitude']!;
    }
    
    return await _dio.post(ApiConfig.chat, data: data);
  }

  // Users
  Future<Response> getUsers({Map<String, dynamic>? queryParams}) async {
    return await _dio.get(ApiConfig.users, queryParameters: queryParams);
  }

  // Reverse Geocoding
  Future<Response> reverseGeocode(double latitude, double longitude) async {
    return await _dio.post('/reports/reverse-geocode', data: {
      'latitude': latitude,
      'longitude': longitude,
    });
  }

  // Email Verification
  Future<Response> sendVerificationCode(String email, {String type = 'registration'}) async {
    return await _dio.post(ApiConfig.sendVerificationCode, data: {
      'email': email,
      'type': type,
    });
  }

  Future<Response> verifyCode(String email, String code, {String type = 'registration'}) async {
    return await _dio.post(ApiConfig.verifyCode, data: {
      'email': email,
      'code': code,
      'type': type,
    });
  }

  // Profile
  Future<Response> updateProfile({String? name, String? jenisKelamin}) async {
    return await _dio.patch(ApiConfig.updateProfile, data: {
      if (name != null) 'name': name,
      if (jenisKelamin != null) 'jenis_kelamin': jenisKelamin,
    });
  }

  Future<Response> changePassword(String currentPassword, String newPassword) async {
    return await _dio.patch(ApiConfig.changePassword, data: {
      'currentPassword': currentPassword,
      'newPassword': newPassword,
    });
  }
}

