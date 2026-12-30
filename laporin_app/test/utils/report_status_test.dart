import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:laporin/utils/report_status.dart';
import 'package:laporin/models/report.dart';

void main() {
  group('ReportStatus', () {
    group('label', () {
      test('returns Indonesian label for pending', () {
        expect(ReportStatus.label('pending'), 'Menunggu');
      });

      test('returns Indonesian label for in_progress', () {
        expect(ReportStatus.label('in_progress'), 'Diproses');
      });

      test('returns Indonesian label for processing', () {
        expect(ReportStatus.label('processing'), 'Diproses');
      });

      test('returns Indonesian label for awaiting_verification', () {
        expect(ReportStatus.label('awaiting_verification'), 'Menunggu verifikasi');
      });

      test('returns Indonesian label for resolved', () {
        expect(ReportStatus.label('resolved'), 'Selesai');
      });

      test('returns Indonesian label for completed (legacy)', () {
        expect(ReportStatus.label('completed'), 'Selesai');
      });

      test('returns Indonesian label for rejected', () {
        expect(ReportStatus.label('rejected'), 'Ditolak');
      });

      test('returns Indonesian label for cancelled', () {
        expect(ReportStatus.label('cancelled'), 'Dibatalkan');
      });

      test('returns raw status for unknown', () {
        expect(ReportStatus.label('unknown_status'), 'unknown_status');
      });
    });

    group('color', () {
      test('returns orange for pending', () {
        expect(ReportStatus.color('pending'), Colors.orange);
      });

      test('returns blue for in_progress', () {
        expect(ReportStatus.color('in_progress'), Colors.blue);
      });

      test('returns blue for processing', () {
        expect(ReportStatus.color('processing'), Colors.blue);
      });

      test('returns purple for awaiting_verification', () {
        expect(ReportStatus.color('awaiting_verification'), Colors.purple);
      });

      test('returns green for resolved', () {
        expect(ReportStatus.color('resolved'), Colors.green);
      });

      test('returns green for completed (legacy)', () {
        expect(ReportStatus.color('completed'), Colors.green);
      });

      test('returns red for rejected', () {
        expect(ReportStatus.color('rejected'), Colors.red);
      });

      test('returns red for cancelled', () {
        expect(ReportStatus.color('cancelled'), Colors.red);
      });

      test('returns grey for unknown', () {
        expect(ReportStatus.color('unknown'), Colors.grey);
      });
    });

    group('actionLabel', () {
      test('returns Diterima for accept', () {
        expect(ReportStatus.actionLabel('accept'), 'Diterima');
      });

      test('returns Ditolak for reject', () {
        expect(ReportStatus.actionLabel('reject'), 'Ditolak');
      });

      test('returns Diteruskan ke RW for escalate', () {
        expect(ReportStatus.actionLabel('escalate'), 'Diteruskan ke RW');
      });

      test('returns Sudah dikerjakan for work_done', () {
        expect(ReportStatus.actionLabel('work_done'), 'Sudah dikerjakan');
      });

      test('returns Sudah beres for verify_done', () {
        expect(ReportStatus.actionLabel('verify_done'), 'Sudah beres');
      });

      test('returns Belum beres for verify_not_done', () {
        expect(ReportStatus.actionLabel('verify_not_done'), 'Belum beres');
      });

      test('returns - for null', () {
        expect(ReportStatus.actionLabel(null), '-');
      });

      test('returns raw action for unknown', () {
        expect(ReportStatus.actionLabel('unknown_action'), 'unknown_action');
      });
    });

    group('filterItems', () {
      test('includes all statuses with Indonesian labels', () {
        final items = ReportStatus.filterItems();
        expect(items.length, 7); // null + 6 statuses
        expect(items.first.value, null);
        expect(items.first.child, isA<Text>().having((w) => w.data, 'text', 'Semua Status'));
        
        final statusItems = items.skip(1).toList();
        expect(statusItems[0].value, 'pending');
        expect(statusItems[1].value, 'in_progress');
        expect(statusItems[2].value, 'awaiting_verification');
        expect(statusItems[3].value, 'resolved');
        expect(statusItems[4].value, 'rejected');
        expect(statusItems[5].value, 'cancelled');
      });
    });

    group('allStatuses', () {
      test('contains awaiting_verification', () {
        expect(ReportStatus.allStatuses, contains('awaiting_verification'));
      });

      test('contains completed (legacy) is handled via resolved', () {
        // completed is handled as alias for resolved in label/color
        expect(ReportStatus.allStatuses, isNot(contains('completed')));
      });
    });
  });

  group('Report model missing fields', () {
    test('fromJson handles missing escalated field', () {
      final json = {
        'id': 1,
        'user_id': 1,
        'title': 'Test',
        'description': 'Test',
        'location': 'Test',
        'category': 'Test',
        'urgency': 'tinggi',
        'status': 'pending',
        'created_at': '2024-01-01T00:00:00.000Z',
        'updated_at': '2024-01-01T00:00:00.000Z',
      };
      
      // This should not throw even if escalated fields are missing
      expect(() => Report.fromJson(json), returnsNormally);
    });

    test('fromJson handles missing history field', () {
      final json = {
        'id': 1,
        'user_id': 1,
        'title': 'Test',
        'description': 'Test',
        'location': 'Test',
        'category': 'Test',
        'urgency': 'tinggi',
        'status': 'pending',
        'created_at': '2024-01-01T00:00:00.000Z',
        'updated_at': '2024-01-01T00:00:00.000Z',
      };
      
      final report = Report.fromJson(json);
      expect(report.history, isNull);
    });
  });
}