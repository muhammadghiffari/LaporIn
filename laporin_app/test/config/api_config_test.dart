import 'package:flutter_test/flutter_test.dart';
import 'package:laporin/config/api_config.dart';

void main() {
  group('ApiConfig.validateBaseUrl', () {
    test('menerima HTTPS non-lokal pada rilis', () {
      expect(
        ApiConfig.validateBaseUrl('https://api.example.com/api', isRelease: true),
        'https://api.example.com/api',
      );
    });

    test('menolak HTTP non-lokal pada rilis', () {
      expect(
        () => ApiConfig.validateBaseUrl('http://192.168.1.10:3001/api', isRelease: true),
        throwsFormatException,
      );
    });

    test('menolak HTTP lokal pada rilis', () {
      expect(
        () => ApiConfig.validateBaseUrl('http://10.0.2.2:3001/api', isRelease: true),
        throwsFormatException,
      );
    });

    test('menerima HTTP untuk host lokal maupun LAN saat debug', () {
      const urls = [
        'http://localhost:3001/api',
        'http://127.0.0.1:3001/api',
        'http://10.0.2.2:3001/api',
        'http://[::1]:3001/api',
        'http://192.168.1.10:3001/api',
      ];
      for (final url in urls) {
        expect(ApiConfig.validateBaseUrl(url, isRelease: false), url);
      }
    });

    test('menolak URI yang tidak tepat', () {
      const invalidUrls = [
        '',
        ' https://api.example.com/api',
        'https://api.example.com/api ',
        'https://api.example.com/api ada',
        'api.example.com',
        'ftp://api.example.com/api',
        'https://',
        'https://user:secret@localhost/api',
        'https://api.example.com/api?x=1',
        'https://api.example.com/api#bagian',
        'https://api.example.com:0/api',
        'https://api.example.com:70000/api',
      ];
      for (final url in invalidUrls) {
        expect(
          () => ApiConfig.validateBaseUrl(url, isRelease: false),
          throwsFormatException,
          reason: 'seharusnya menolak: $url',
        );
      }
    });
  });
}
