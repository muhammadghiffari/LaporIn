import 'dart:async';
import 'package:flutter_test/flutter_test.dart';
import 'package:laporin/services/token_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../helpers/failing_marker_preferences.dart';

class ControlledSecureTokenStorage implements SecureTokenStorage {
  String? token;
  bool failDelete = false;
  bool blockNextWrite = false;
  Completer<void>? writeStarted;
  Completer<void>? releaseWrite;

  @override
  Future<String?> read() async => token;

  @override
  Future<void> write(String value) async {
    if (blockNextWrite) {
      blockNextWrite = false;
      writeStarted?.complete();
      await releaseWrite!.future;
    }
    token = value;
  }

  @override
  Future<void> delete() async {
    if (failDelete) throw Exception('gagal hapus');
    token = null;
  }
}

class FakeSecureTokenStorage implements SecureTokenStorage {
  String? token;
  bool failRead = false;
  bool failWrite = false;
  bool failDelete = false;
  bool ignoreWrites = false;

  @override
  Future<String?> read() async {
    if (failRead) throw Exception('gagal baca');
    return token;
  }

  @override
  Future<void> write(String value) async {
    if (failWrite) throw Exception('gagal tulis');
    if (!ignoreWrites) token = value;
  }

  @override
  Future<void> delete() async {
    if (failDelete) throw Exception('gagal hapus');
    token = null;
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('migrasi token lama ke secure storage lalu hapus dari SharedPreferences', () async {
    SharedPreferences.setMockInitialValues({
      'token': 'token-lama',
      'user': '{"id":1}',
      'isDarkMode': true,
    });
    final secure = FakeSecureTokenStorage();
    final storage = TokenStorage(secure: secure);

    expect(await storage.readToken(), 'token-lama');
    expect(secure.token, 'token-lama');

    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString('token'), isNull);
    expect(prefs.getString('user'), '{"id":1}');
    expect(prefs.getBool('isDarkMode'), isTrue);
  });

  test('token secure yang sudah ada dipakai dan sisa token lama dibersihkan', () async {
    SharedPreferences.setMockInitialValues({
      'token': 'token-lama',
      'user': '{"id":1}',
    });
    final secure = FakeSecureTokenStorage()..token = 'token-baru';
    final storage = TokenStorage(secure: secure);

    expect(await storage.readToken(), 'token-baru');
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString('token'), isNull);
    expect(prefs.getString('user'), '{"id":1}');
  });

  test('gagal membaca secure storage tidak memakai token teks biasa', () async {
    SharedPreferences.setMockInitialValues({'token': 'token-lama', 'user': '{"id":1}'});
    final secure = FakeSecureTokenStorage()..failRead = true;
    final storage = TokenStorage(secure: secure);

    expect(await storage.readToken(), isNull);
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString('token'), 'token-lama');
    expect(prefs.getString('user'), '{"id":1}');
  });

  test('gagal menulis saat migrasi mempertahankan token lama untuk dicoba lagi', () async {
    SharedPreferences.setMockInitialValues({'token': 'token-lama', 'user': '{"id":1}'});
    final secure = FakeSecureTokenStorage()..failWrite = true;
    final storage = TokenStorage(secure: secure);

    expect(await storage.readToken(), isNull);
    expect(secure.token, isNull);
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString('token'), 'token-lama');
    expect(prefs.getString('user'), '{"id":1}');
  });

  test('migrasi tidak menghapus token lama bila verifikasi baca gagal', () async {
    SharedPreferences.setMockInitialValues({'token': 'token-lama'});
    final secure = FakeSecureTokenStorage()..ignoreWrites = true;
    final storage = TokenStorage(secure: secure);

    expect(await storage.readToken(), isNull);
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString('token'), 'token-lama');
  });

  test('saveToken menyimpan ke secure storage dan tidak menghapus data lain', () async {
    SharedPreferences.setMockInitialValues({
      'token': 'token-lama',
      'user': '{"id":1}',
      'isDarkMode': true,
    });
    final secure = FakeSecureTokenStorage();
    final storage = TokenStorage(secure: secure);

    await storage.saveToken('token-baru');

    expect(secure.token, 'token-baru');
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString('token'), isNull);
    expect(prefs.getString('user'), '{"id":1}');
    expect(prefs.getBool('isDarkMode'), isTrue);
  });

  test('saveToken meneruskan kegagalan secure storage tanpa menghapus token lama', () async {
    SharedPreferences.setMockInitialValues({'token': 'token-lama', 'user': '{"id":1}'});
    final secure = FakeSecureTokenStorage()..failWrite = true;
    final storage = TokenStorage(secure: secure);

    await expectLater(storage.saveToken('token-baru'), throwsA(isA<Exception>()));
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString('token'), 'token-lama');
    expect(prefs.getString('user'), '{"id":1}');
  });

  test('saveToken menolak token kosong', () async {
    SharedPreferences.setMockInitialValues({'user': '{"id":1}'});
    final secure = FakeSecureTokenStorage();
    final storage = TokenStorage(secure: secure);

    await expectLater(storage.saveToken(''), throwsArgumentError);
    expect(secure.token, isNull);
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString('user'), '{"id":1}');
  });

  test('deleteToken menghapus secure dan legacy tanpa menghapus data lain', () async {
    SharedPreferences.setMockInitialValues({
      'token': 'token-lama',
      'user': '{"id":1}',
      'isDarkMode': true,
    });
    final secure = FakeSecureTokenStorage()..token = 'token-baru';
    final storage = TokenStorage(secure: secure);

    await storage.deleteToken();

    expect(secure.token, isNull);
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString('token'), isNull);
    expect(prefs.getString('user'), '{"id":1}');
    expect(prefs.getBool('isDarkMode'), isTrue);
  });

  test('deleteToken tetap membersihkan legacy saat secure gagal dihapus', () async {
    SharedPreferences.setMockInitialValues({'token': 'token-lama', 'user': '{"id":1}'});
    final secure = FakeSecureTokenStorage()
      ..token = 'token-baru'
      ..failDelete = true;
    final storage = TokenStorage(secure: secure);

    await expectLater(storage.deleteToken(), throwsA(isA<Exception>()));
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString('token'), isNull);
    expect(prefs.getString('user'), '{"id":1}');
  });

  test('gagal hapus secure dengan marker berhasil memblokir token lintas restart', () async {
    SharedPreferences.setMockInitialValues({
      'token': 'token-lama',
      'user': '{"id":1}',
      'isDarkMode': true,
    });
    final secure = FakeSecureTokenStorage()
      ..token = 'token-baru'
      ..failDelete = true;
    final storage = TokenStorage(secure: secure);

    Object? error;
    try {
      await storage.deleteToken();
    } catch (e) {
      error = e;
    }
    expect(error, isA<TokenDeletionException>());
    expect((error as TokenDeletionException).markerPersisted, isTrue);
    expect(error.toString(), pesanTokenGagalDihapus);
    expect(storage.logoutCleanupFailed, isTrue);
    expect(secure.token, 'token-baru');
    expect(await storage.readToken(), isNull);

    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getBool(TokenStorage.deletionPendingKey), isTrue);
    expect(prefs.getString('token'), isNull);
    expect(prefs.getString('user'), '{"id":1}');
    expect(prefs.getBool('isDarkMode'), isTrue);

    // Restart tetap tidak membaca token lama selama marker masih ada.
    final restarted = TokenStorage(secure: secure);
    expect(await restarted.readToken(), isNull);
    expect(restarted.logoutCleanupFailed, isTrue);
    expect(secure.token, 'token-baru');

    // Setelah secure storage pulih, pembersihan selesai dan token tetap tidak terbaca.
    secure.failDelete = false;
    expect(await restarted.readToken(), isNull);
    expect(secure.token, isNull);
    expect(restarted.logoutCleanupFailed, isFalse);
    expect(prefs.getBool(TokenStorage.deletionPendingKey), isNull);
  });

  test('gagal hapus secure dan marker gagal disimpan tetap fail closed di memori', () async {
    SharedPreferences.setMockInitialValues({
      'token': 'token-lama',
      'user': '{"id":1}',
      'isDarkMode': true,
    });
    final realPrefs = await SharedPreferences.getInstance();
    final prefs = FailingMarkerPreferences(realPrefs);
    final secure = FakeSecureTokenStorage()
      ..token = 'token-baru'
      ..failDelete = true;
    final storage = TokenStorage(
      secure: secure,
      getPreferences: () async => prefs,
    );

    Object? error;
    try {
      await storage.deleteToken();
    } catch (e) {
      error = e;
    }
    expect(error, isA<TokenDeletionException>());
    expect((error as TokenDeletionException).markerPersisted, isFalse);
    expect(error.toString(), pesanTokenGagalDihapusTanpaPenanda);
    expect(storage.logoutCleanupFailed, isTrue);
    expect(prefs.getBool(TokenStorage.deletionPendingKey), isNull);
    expect(secure.token, 'token-baru');
    expect(prefs.getString('token'), isNull);
    expect(prefs.getString('user'), '{"id":1}');
    expect(prefs.getBool('isDarkMode'), isTrue);

    // Tanpa marker di disk, operasi yang sama tetap memblokir token.
    expect(await storage.readToken(), isNull);
    expect(storage.logoutCleanupFailed, isTrue);
    expect(secure.token, 'token-baru');
    expect(prefs.getBool(TokenStorage.deletionPendingKey), isNull);

    // Temuan terbuka: bila secure storage dan penulisan marker sama-sama gagal,
    // instance baru setelah restart tidak punya penanda untuk memblokir token.
    final restarted = TokenStorage(
      secure: secure,
      getPreferences: () async => prefs,
    );
    expect(await restarted.readToken(), 'token-baru');
  });

  test('remove legacy yang mengembalikan false tidak dianggap sukses karena cache kosong', () async {
    SharedPreferences.setMockInitialValues({
      'token': 'token-lama',
      'user': '{"id":1}',
    });
    final realPrefs = await SharedPreferences.getInstance();
    final prefs =
        FailingRemovePreferences(realPrefs, failRemoveKeys: {'token'});
    final secure = FakeSecureTokenStorage()..token = 'token-baru';
    final storage = TokenStorage(
      secure: secure,
      getPreferences: () async => prefs,
    );

    await expectLater(
      storage.deleteToken(),
      throwsA(isA<TokenDeletionException>()),
    );
    expect(storage.logoutCleanupFailed, isTrue);
    expect(prefs.getString('token'), isNull); // cache sudah kosong...
    expect(prefs.getBool(TokenStorage.deletionPendingKey), isTrue);
    expect(secure.token, isNull);
    expect(await storage.readToken(), isNull);
    expect(storage.logoutCleanupFailed, isTrue);
  });

  test('remove marker yang mengembalikan false tidak dianggap sukses karena cache kosong', () async {
    SharedPreferences.setMockInitialValues({
      'token': 'token-lama',
      'user': '{"id":1}',
    });
    final realPrefs = await SharedPreferences.getInstance();
    final prefs = FailingRemovePreferences(
      realPrefs,
      failRemoveKeys: {TokenStorage.deletionPendingKey},
    );
    final secure = FakeSecureTokenStorage()..token = 'token-baru';
    final storage = TokenStorage(
      secure: secure,
      getPreferences: () async => prefs,
    );

    await expectLater(
      storage.deleteToken(),
      throwsA(isA<TokenDeletionException>()),
    );
    expect(storage.logoutCleanupFailed, isTrue);
    expect(secure.token, isNull);
    expect(prefs.getString('token'), isNull);
    expect(await storage.readToken(), isNull);
    expect(storage.logoutCleanupFailed, isTrue);
    expect(prefs.getBool(TokenStorage.deletionPendingKey), isTrue);
  });

  test('readToken mengembalikan null saat pembersihan gagal dan prefs gagal diakses', () async {
    final secure = FakeSecureTokenStorage()
      ..token = 'token-baru'
      ..failDelete = true;
    final storage = TokenStorage(
      secure: secure,
      getPreferences: () async => throw Exception('prefs tidak tersedia'),
    );

    await expectLater(
      storage.deleteToken(),
      throwsA(isA<TokenDeletionException>()),
    );
    expect(storage.logoutCleanupFailed, isTrue);
    expect(await storage.readToken(), isNull);
    expect(storage.logoutCleanupFailed, isTrue);
  });

  test('migrasi yang tertunda tidak menimpa token sesi baru', () async {
    SharedPreferences.setMockInitialValues({
      'token': 'token-lama',
      'user': '{"id":1}',
    });
    final secure = ControlledSecureTokenStorage()
      ..blockNextWrite = true
      ..writeStarted = Completer<void>()
      ..releaseWrite = Completer<void>();
    final storage = TokenStorage(secure: secure);

    final readFuture = storage.readToken();
    await secure.writeStarted!.future;
    final saveFuture = storage.saveToken('token-baru');

    secure.releaseWrite!.complete();
    expect(await readFuture, 'token-lama');
    await saveFuture;

    expect(secure.token, 'token-baru');
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString('token'), isNull);
    expect(prefs.getString('user'), '{"id":1}');
    expect(await storage.readToken(), 'token-baru');
  });

  test('logout saat migrasi tertunda tidak membiarkan token lama hidup lagi', () async {
    SharedPreferences.setMockInitialValues({
      'token': 'token-lama',
      'user': '{"id":1}',
      'isDarkMode': true,
    });
    final secure = ControlledSecureTokenStorage()
      ..blockNextWrite = true
      ..writeStarted = Completer<void>()
      ..releaseWrite = Completer<void>();
    final storage = TokenStorage(secure: secure);

    final readFuture = storage.readToken();
    await secure.writeStarted!.future;
    final deleteFuture = storage.deleteToken();

    secure.releaseWrite!.complete();
    expect(await readFuture, 'token-lama');
    await deleteFuture;

    expect(secure.token, isNull);
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString('token'), isNull);
    expect(prefs.getString('user'), '{"id":1}');
    expect(prefs.getBool('isDarkMode'), isTrue);
    expect(await storage.readToken(), isNull);
  });

  test('deleteTokenIfMatches menghapus token cocok tanpa menghapus data lain', () async {
    SharedPreferences.setMockInitialValues({
      'token': 'token-lama',
      'user': '{"id":1}',
      'isDarkMode': true,
    });
    final secure = FakeSecureTokenStorage()..token = 'token-lama';
    final storage = TokenStorage(secure: secure);

    expect(await storage.deleteTokenIfMatches('token-lama'), isTrue);

    expect(secure.token, isNull);
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString('token'), isNull);
    expect(prefs.getString('user'), '{"id":1}');
    expect(prefs.getBool('isDarkMode'), isTrue);
  });

  test('deleteTokenIfMatches tidak menghapus token yang lebih baru', () async {
    SharedPreferences.setMockInitialValues({'user': '{"id":1}'});
    final secure = FakeSecureTokenStorage()..token = 'token-baru';
    final storage = TokenStorage(secure: secure);

    expect(await storage.deleteTokenIfMatches('token-lama'), isFalse);

    expect(secure.token, 'token-baru');
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString('user'), '{"id":1}');
    expect(await storage.readToken(), 'token-baru');
  });

  test('tanpa token mengembalikan null', () async {
    SharedPreferences.setMockInitialValues({'user': '{"id":1}'});
    final secure = FakeSecureTokenStorage();
    final storage = TokenStorage(secure: secure);

    expect(await storage.readToken(), isNull);
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString('user'), '{"id":1}');
  });
}
