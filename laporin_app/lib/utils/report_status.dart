import 'package:flutter/material.dart';

/// Status utilities for reports - single source for labels and colors
class ReportStatus {
  // Private constructor to prevent instantiation
  ReportStatus._();

  /// Get Indonesian label for a status
  static String label(String status) {
    switch (status.toLowerCase()) {
      case 'pending':
        return 'Menunggu';
      case 'in_progress':
      case 'processing':
        return 'Diproses';
      case 'awaiting_verification':
        return 'Menunggu verifikasi';
      case 'resolved':
      case 'completed':
        return 'Selesai';
      case 'rejected':
        return 'Ditolak';
      case 'cancelled':
        return 'Dibatalkan';
      default:
        return status;
    }
  }

  /// Get color for a status
  static Color color(String status) {
    switch (status.toLowerCase()) {
      case 'pending':
        return Colors.orange;
      case 'in_progress':
      case 'processing':
        return Colors.blue;
      case 'awaiting_verification':
        return Colors.purple;
      case 'resolved':
      case 'completed':
        return Colors.green;
      case 'rejected':
        return Colors.red;
      case 'cancelled':
        return Colors.red;
      default:
        return Colors.grey;
    }
  }

  /// Get status badge widget with label and color
  static Widget badge(String status) {
    final c = color(status);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: c.withOpacity(0.1),
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: c.withOpacity(0.3)),
      ),
      child: Text(
        label(status),
        style: TextStyle(
          fontSize: 12,
          fontWeight: FontWeight.bold,
          color: c,
        ),
      ),
    );
  }

  /// Get escalation badge widget
  static Widget escalationBadge() {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: Colors.amber[700]!.withOpacity(0.1),
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: Colors.amber[700]!.withOpacity(0.3)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(Icons.arrow_upward, size: 12, color: Colors.amber[700]),
          const SizedBox(width: 4),
          Text(
            'Diteruskan ke RW',
            style: TextStyle(
              fontSize: 10,
              fontWeight: FontWeight.bold,
              color: Colors.amber[700],
            ),
          ),
        ],
      ),
    );
  }

  /// Get action label for history
  static String actionLabel(String? action) {
    if (action == null) return '-';
    switch (action.toLowerCase()) {
      case 'accept':
        return 'Diterima';
      case 'reject':
        return 'Ditolak';
      case 'escalate':
        return 'Diteruskan ke RW';
      case 'work_done':
        return 'Sudah dikerjakan';
      case 'verify_done':
        return 'Sudah beres';
      case 'verify_not_done':
        return 'Belum beres';
      case 'cancel':
        return 'Dibatalkan';
      default:
        return action;
    }
  }

  /// All statuses for filter dropdown
  static const List<String> allStatuses = [
    'pending',
    'in_progress',
    'awaiting_verification',
    'resolved',
    'rejected',
    'cancelled',
  ];

  /// Status filter items for dropdown
  static List<DropdownMenuItem<String>> filterItems() {
    return [
      const DropdownMenuItem(value: null, child: Text('Semua Status')),
      ...allStatuses.map((s) => DropdownMenuItem(value: s, child: Text(label(s)))),
    ];
  }
}