import 'package:dio/dio.dart';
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

  group('emailTidakAktif', () {
    DioException jawab(int status, Object isi) {
      final minta = RequestOptions(path: '/x');
      return DioException(
        requestOptions: minta,
        response: Response(requestOptions: minta, statusCode: status, data: isi),
      );
    }

    test('hanya true bila server mengirim penanda email_disabled', () {
      expect(emailTidakAktif(jawab(503, {'error': 'Layanan email sedang tidak aktif.', 'email_disabled': true})), isTrue);
      expect(emailTidakAktif(jawab(503, {'error': 'Gagal mengirim email'})), isFalse);
      expect(emailTidakAktif(jawab(503, {'email_disabled': false})), isFalse);
      expect(emailTidakAktif(StateError('x')), isFalse);
    });
  });

  group('pesanServer', () {
    DioException galat(int? status, [Object? data]) {
      final minta = RequestOptions(path: '/x');
      return DioException(
        requestOptions: minta,
        response: status == null ? null : Response(requestOptions: minta, statusCode: status, data: data),
      );
    }

    test('alasan dari server ditampilkan apa adanya', () {
      expect(pesanServer(galat(400, {'error': 'Email sudah terdaftar'}), 'cadangan'), 'Email sudah terdaftar');
    });

    test('tidak terhubung, kiriman terlalu besar, dan server rusak dibedakan', () {
      expect(pesanServer(galat(null), 'cadangan'), contains('Tidak bisa terhubung'));
      expect(pesanServer(galat(413, 'Request Entity Too Large'), 'cadangan'), contains('terlalu besar'));
      expect(pesanServer(galat(502, 'rusak'), 'cadangan'), contains('kode 502'));
    });

    test('bukan kesalahan jaringan: memakai pesan cadangan', () {
      expect(pesanServer(StateError('x'), 'cadangan'), 'cadangan');
    });
  });
}
