import 'dart:async';
import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:laporin/providers/auth_provider.dart';
import 'package:laporin/services/api_service.dart';
import 'package:laporin/services/token_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../helpers/failing_marker_preferences.dart';

class TestSecureTokenStorage implements SecureTokenStorage {
  String? token;
  bool failWrite = false;
  bool failDelete = false;

  @override
  Future<String?> read() async => token;

  @override
  Future<void> write(String value) async {
    if (failWrite) throw Exception('gagal tulis');
    token = value;
  }

  @override
  Future<void> delete() async {
    if (failDelete) throw Exception('gagal hapus');
    token = null;
  }
}

Response okResponse(String path, Map<String, dynamic>? data) {
  return Response(
    requestOptions: RequestOptions(path: path),
    statusCode: 200,
    data: data,
  );
}

class FakeApiService implements ApiService {
  @override
  Future<void> Function(String tokenDitolak)? onSessionEnded;

  Map<String, dynamic>? loginData;
  Map<String, dynamic>? changePasswordData;
  Completer<Response>? loginCompleter;
  Completer<Response>? changePasswordCompleter;

  @override
  Future<Response> login(String email, String password) {
    final pending = loginCompleter;
    if (pending != null) return pending.future;
    return Future.value(okResponse('/auth/login', loginData));
  }

  @override
  Future<Response> changePassword(String currentPassword, String newPassword) {
    final pending = changePasswordCompleter;
    if (pending != null) return pending.future;
    return Future.value(okResponse('/auth/password', changePasswordData));
  }

  final List<String> tokenKeluar = [];
  bool logoutGagal = false;

  @override
  Future<Response> logout(String token) {
    tokenKeluar.add(token);
    if (logoutGagal) return Future.error(Exception('tidak terhubung'));
    return Future.value(okResponse('/auth/logout', {'success': true}));
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Future<void> tungguMuat(AuthNotifier notifier) async {
  for (var i = 0; i < 100 && !notifier.isLoadedFromStorage; i++) {
    await Future<void>.delayed(Duration.zero);
  }
  expect(notifier.isLoadedFromStorage, isTrue);
}

const userJson =
    '{"id":1,"name":"Warga Uji","role":"warga","isVerified":true}';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  for (final gagal in [false, true]) {
    test('keluar mematikan token di server dan tetap keluar (server gagal: $gagal)', () async {
      SharedPreferences.setMockInitialValues({'user': userJson});
      final secure = TestSecureTokenStorage()..token = 'token-aktif';
      final api = FakeApiService()..logoutGagal = gagal;
      final notifier = AuthNotifier(apiService: api, tokenStorage: TokenStorage(secure: secure));
      await tungguMuat(notifier);

      await notifier.logout();

      expect(api.tokenKeluar, ['token-aktif']);
      expect(notifier.state.isAuthenticated, isFalse);
      expect(secure.token, isNull);
    });
  }

  test('401 token lama tidak menghapus token sesi baru', () async {
    SharedPreferences.setMockInitialValues({
      'token': 'token-lama',
      'user': userJson,
      'isDarkMode': true,
    });
    final secure = TestSecureTokenStorage();
    final storage = TokenStorage(secure: secure);
    final api = FakeApiService()
      ..loginData = {
        'token': 'token-baru',
        'user': {'id': 1, 'name': 'Warga Uji', 'role': 'warga', 'isVerified': true},
      };
    final notifier = AuthNotifier(apiService: api, tokenStorage: storage);
    await tungguMuat(notifier);
    expect(notifier.state.token, 'token-lama');

    expect(await notifier.login('x', 'y'), isTrue);
    expect(notifier.state.token, 'token-baru');
    expect(secure.token, 'token-baru');

    // Simulasikan jawaban 401 untuk request lama yang baru tiba.
    await api.onSessionEnded!('token-lama');

    expect(secure.token, 'token-baru');
    expect(await storage.readToken(), 'token-baru');
    expect(notifier.state.isAuthenticated, isTrue);
    expect(notifier.state.token, 'token-baru');
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString('user'), isNotNull);
    expect(prefs.getBool('isDarkMode'), isTrue);
  });

  test('401 token aktif mengakhiri sesi tanpa menghapus preferensi lain', () async {
    SharedPreferences.setMockInitialValues({
      'token': 'token-lama',
      'user': userJson,
      'isDarkMode': true,
    });
    final secure = TestSecureTokenStorage();
    final storage = TokenStorage(secure: secure);
    final api = FakeApiService();
    final notifier = AuthNotifier(apiService: api, tokenStorage: storage);
    await tungguMuat(notifier);
    expect(notifier.state.isAuthenticated, isTrue);
    expect(secure.token, 'token-lama');

    await api.onSessionEnded!('token-lama');

    expect(secure.token, isNull);
    expect(notifier.state.isAuthenticated, isFalse);
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString('token'), isNull);
    expect(prefs.getString('user'), isNull);
    expect(prefs.getBool('isDarkMode'), isTrue);
  });

  test('logout tetap membersihkan sesi saat secure storage gagal dihapus', () async {
    SharedPreferences.setMockInitialValues({
      'token': 'token-lama',
      'user': userJson,
      'isDarkMode': true,
    });
    final secure = TestSecureTokenStorage()..failDelete = true;
    final storage = TokenStorage(secure: secure);
    final api = FakeApiService();
    final notifier = AuthNotifier(apiService: api, tokenStorage: storage);
    await tungguMuat(notifier);
    expect(notifier.state.isAuthenticated, isTrue);

    await notifier.logout();

    expect(notifier.state.isAuthenticated, isFalse);
    expect(notifier.state.logoutCleanupFailed, isTrue);
    expect(notifier.state.logoutCleanupMessage, pesanTokenGagalDihapus);
    expect(storage.logoutCleanupFailed, isTrue);
    expect(await storage.readToken(), isNull);
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getBool(TokenStorage.deletionPendingKey), isTrue);
    expect(prefs.getString('token'), isNull);
    expect(prefs.getString('user'), isNull);
    expect(prefs.getBool('isDarkMode'), isTrue);

    // Muat ulang tidak boleh memulihkan sesi dari token yatim.
    final restarted = AuthNotifier(
      apiService: api,
      tokenStorage: TokenStorage(secure: secure),
    );
    await tungguMuat(restarted);
    expect(restarted.state.isAuthenticated, isFalse);
    expect(restarted.state.token, isNull);
    expect(restarted.state.logoutCleanupFailed, isTrue);
    expect(restarted.state.logoutCleanupMessage, pesanTokenGagalDihapus);
  });

  test('logout fail closed saat secure delete dan marker sama-sama gagal', () async {
    SharedPreferences.setMockInitialValues({
      'token': 'token-lama',
      'user': userJson,
      'isDarkMode': true,
    });
    final realPrefs = await SharedPreferences.getInstance();
    final prefs = FailingMarkerPreferences(realPrefs);
    final secure = TestSecureTokenStorage()..failDelete = true;
    final storage = TokenStorage(
      secure: secure,
      getPreferences: () async => prefs,
    );
    final api = FakeApiService();
    final notifier = AuthNotifier(apiService: api, tokenStorage: storage);
    await tungguMuat(notifier);
    expect(notifier.state.isAuthenticated, isTrue);
    expect(secure.token, 'token-lama');

    await notifier.logout();

    expect(notifier.state.isAuthenticated, isFalse);
    expect(notifier.state.logoutCleanupFailed, isTrue);
    expect(notifier.state.logoutCleanupMessage,
        pesanTokenGagalDihapusTanpaPenanda);
    expect(storage.logoutCleanupFailed, isTrue);
    expect(await storage.readToken(), isNull);
    expect(prefs.getBool(TokenStorage.deletionPendingKey), isNull);
    expect(secure.token, 'token-lama');
    expect(realPrefs.getString('token'), isNull);
    expect(realPrefs.getString('user'), isNull);
    expect(realPrefs.getBool('isDarkMode'), isTrue);
  });

  test('401 dengan secure delete gagal memblokir token dan memberi peringatan', () async {
    SharedPreferences.setMockInitialValues({
      'token': 'token-lama',
      'user': userJson,
      'isDarkMode': true,
    });
    final secure = TestSecureTokenStorage()..failDelete = true;
    final storage = TokenStorage(secure: secure);
    final api = FakeApiService();
    final notifier = AuthNotifier(apiService: api, tokenStorage: storage);
    await tungguMuat(notifier);
    expect(notifier.state.isAuthenticated, isTrue);

    await api.onSessionEnded!('token-lama');

    expect(notifier.state.isAuthenticated, isFalse);
    expect(notifier.state.logoutCleanupFailed, isTrue);
    expect(notifier.state.logoutCleanupMessage, pesanTokenGagalDihapus);
    expect(storage.logoutCleanupFailed, isTrue);
    expect(await storage.readToken(), isNull);
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getBool(TokenStorage.deletionPendingKey), isTrue);
    expect(secure.token, 'token-lama');
    expect(prefs.getString('user'), isNull);
    expect(prefs.getBool('isDarkMode'), isTrue);
  });

  test('changePassword menyimpan token baru ke secure storage', () async {
    SharedPreferences.setMockInitialValues({
      'token': 'token-lama',
      'user': userJson,
      'isDarkMode': true,
    });
    final secure = TestSecureTokenStorage();
    final storage = TokenStorage(secure: secure);
    final api = FakeApiService()..changePasswordData = {'token': 'token-baru'};
    final notifier = AuthNotifier(apiService: api, tokenStorage: storage);
    await tungguMuat(notifier);

    await notifier.changePassword('sandi-lama', 'sandi-baru');

    expect(secure.token, 'token-baru');
    expect(notifier.state.token, 'token-baru');
    expect(notifier.state.isAuthenticated, isTrue);
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString('token'), isNull);
    expect(prefs.getString('user'), isNotNull);
    expect(prefs.getBool('isDarkMode'), isTrue);
  });

  test('gagal menyimpan token baru setelah ganti password mengakhiri sesi', () async {
    SharedPreferences.setMockInitialValues({
      'token': 'token-lama',
      'user': userJson,
      'isDarkMode': true,
    });
    final secure = TestSecureTokenStorage();
    final storage = TokenStorage(secure: secure);
    final api = FakeApiService()..changePasswordData = {'token': 'token-baru'};
    final notifier = AuthNotifier(apiService: api, tokenStorage: storage);
    await tungguMuat(notifier);
    secure.failWrite = true;

    await expectLater(
      notifier.changePassword('sandi-lama', 'sandi-baru'),
      throwsStateError,
    );

    expect(notifier.state.isAuthenticated, isFalse);
    expect(secure.token, isNull);
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString('token'), isNull);
    expect(prefs.getString('user'), isNull);
    expect(prefs.getBool('isDarkMode'), isTrue);
  });

  test('respons login yang datang setelah logout tidak memulihkan sesi', () async {
    SharedPreferences.setMockInitialValues({'isDarkMode': true});
    final secure = TestSecureTokenStorage();
    final storage = TokenStorage(secure: secure);
    final pending = Completer<Response>();
    final api = FakeApiService()..loginCompleter = pending;
    final notifier = AuthNotifier(apiService: api, tokenStorage: storage);
    await tungguMuat(notifier);

    final loginFuture = notifier.login('a', 'x');
    await notifier.logout();
    pending.complete(okResponse('/auth/login', {
      'token': 'token-lama',
      'user': {'id': 1, 'name': 'Warga Uji', 'role': 'warga', 'isVerified': true},
    }));

    expect(await loginFuture, isFalse);
    expect(notifier.state.isAuthenticated, isFalse);
    expect(secure.token, isNull);
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString('token'), isNull);
    expect(prefs.getString('user'), isNull);
    expect(prefs.getBool('isDarkMode'), isTrue);
  });

  test('respons login lama tidak menimpa akun yang masuk setelah logout', () async {
    SharedPreferences.setMockInitialValues({'isDarkMode': true});
    final secure = TestSecureTokenStorage();
    final storage = TokenStorage(secure: secure);
    final pendingOld = Completer<Response>();
    final api = FakeApiService()..loginCompleter = pendingOld;
    final notifier = AuthNotifier(apiService: api, tokenStorage: storage);
    await tungguMuat(notifier);

    final oldLoginFuture = notifier.login('a', 'x');
    await notifier.logout();

    api.loginCompleter = null;
    api.loginData = {
      'token': 'token-baru',
      'user': {'id': 2, 'name': 'Warga Baru', 'role': 'warga', 'isVerified': true},
    };
    expect(await notifier.login('b', 'y'), isTrue);
    expect(notifier.state.user?.id, 2);

    pendingOld.complete(okResponse('/auth/login', {
      'token': 'token-lama',
      'user': {'id': 1, 'name': 'Warga Uji', 'role': 'warga', 'isVerified': true},
    }));
    expect(await oldLoginFuture, isFalse);

    expect(secure.token, 'token-baru');
    expect(await storage.readToken(), 'token-baru');
    expect(notifier.state.isAuthenticated, isTrue);
    expect(notifier.state.token, 'token-baru');
    expect(notifier.state.user?.id, 2);
    expect(notifier.state.user?.name, 'Warga Baru');
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString('token'), isNull);
    expect(prefs.getString('user'), contains('Warga Baru'));
    expect(prefs.getBool('isDarkMode'), isTrue);
  });

  test('respons ganti password lama tidak menimpa sesi akun yang baru', () async {
    SharedPreferences.setMockInitialValues({
      'token': 'token-lama',
      'user': userJson,
      'isDarkMode': true,
    });
    final secure = TestSecureTokenStorage();
    final storage = TokenStorage(secure: secure);
    final pending = Completer<Response>();
    final api = FakeApiService()..changePasswordCompleter = pending;
    final notifier = AuthNotifier(apiService: api, tokenStorage: storage);
    await tungguMuat(notifier);
    expect(notifier.state.token, 'token-lama');

    final changeFuture = notifier.changePassword('sandi-lama', 'sandi-baru');
    final changeExpectation = expectLater(changeFuture, throwsStateError);

    await notifier.logout();
    api.loginData = {
      'token': 'token-baru',
      'user': {'id': 2, 'name': 'Warga Baru', 'role': 'warga', 'isVerified': true},
    };
    expect(await notifier.login('b', 'y'), isTrue);
    expect(secure.token, 'token-baru');

    pending.complete(okResponse('/auth/password', {'token': 'token-lama-baru'}));
    await changeExpectation;

    expect(secure.token, 'token-baru');
    expect(await storage.readToken(), 'token-baru');
    expect(notifier.state.isAuthenticated, isTrue);
    expect(notifier.state.token, 'token-baru');
    expect(notifier.state.user?.id, 2);
    expect(notifier.state.user?.name, 'Warga Baru');
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString('token'), isNull);
    expect(prefs.getString('user'), contains('Warga Baru'));
    expect(prefs.getBool('isDarkMode'), isTrue);
  });
}
