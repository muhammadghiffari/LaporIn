import 'package:flutter_test/flutter_test.dart';
import 'package:laporin/services/api_service.dart';

void main() {
  group('tokenDariHeader', () {
    test('mengambil token dari header Bearer', () {
      expect(tokenDariHeader('Bearer token-baru'), 'token-baru');
    });

    test('mengabaikan header kosong atau bukan Bearer', () {
      expect(tokenDariHeader(null), isNull);
      expect(tokenDariHeader('Bearer '), isNull);
      expect(tokenDariHeader('Basic token-baru'), isNull);
    });
  });
}
