import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../services/api_service.dart';
import '../../utils/report_status.dart';
import '../reports/report_detail_screen.dart';

class NotificationsScreen extends ConsumerStatefulWidget {
  const NotificationsScreen({super.key});

  @override
  ConsumerState<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends ConsumerState<NotificationsScreen> {
  List<Map<String, dynamic>> _notifications = [];
  bool _isLoading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadNotifications();
  }

  Future<void> _loadNotifications() async {
    setState(() {
      _isLoading = true;
      _error = null;
    });

    try {
      // Fetch reports untuk notifikasi
      final reportsResponse = await ApiService().getReports(queryParams: {
        'limit': 50,
        'sort': 'created_at',
        'order': 'desc',
      });

      List<Map<String, dynamic>> notifications = [];
      
      if (reportsResponse.data is Map) {
        final data = reportsResponse.data as Map<String, dynamic>;
        final reports = data['data'] as List? ?? data['reports'] as List? ?? [];
        
        for (var report in reports) {
          final reportData = report as Map<String, dynamic>;
          
          // Buat notifikasi berdasarkan status - simpan semua data report
          final notificationData = {
            'id': 'report_${reportData['id']}',
            'type': 'new_report',
            'title': reportData['title'] as String? ?? 'Laporan Baru',
            'message': '${reportData['title'] ?? 'Laporan baru'} - ${reportData['location'] ?? 'Lokasi tidak disebutkan'}',
            'reportId': reportData['id'],
            'reportData': reportData, // Simpan data lengkap
            'timestamp': DateTime.parse(reportData['created_at'] ?? DateTime.now().toIso8601String()),
            // Normalize 'completed' to 'resolved' for read/unread status
            'isRead': ['resolved', 'completed', 'rejected', 'cancelled'].contains(reportData['status']),
          };
          
          // Update title berdasarkan status
          final status = reportData['status'] as String? ?? 'pending';
          if (status == 'in_progress') {
            notificationData['type'] = 'status_update';
            notificationData['title'] = 'Status Diperbarui';
            notificationData['message'] = 'Laporan "${reportData['title'] ?? 'Laporan'}" sedang diproses';
            notificationData['timestamp'] = DateTime.parse(reportData['updated_at'] ?? reportData['created_at'] ?? DateTime.now().toIso8601String());
          } else if (status == 'awaiting_verification') {
            notificationData['type'] = 'status_update';
            notificationData['title'] = 'Menunggu Verifikasi';
            notificationData['message'] = 'Laporan "${reportData['title'] ?? 'Laporan'}" menunggu verifikasi';
            notificationData['timestamp'] = DateTime.parse(reportData['updated_at'] ?? reportData['created_at'] ?? DateTime.now().toIso8601String());
          } else if (status == 'resolved' || status == 'completed') {
            notificationData['type'] = 'status_update';
            notificationData['title'] = 'Laporan Selesai';
            notificationData['message'] = 'Laporan "${reportData['title'] ?? 'Laporan'}" telah diselesaikan';
            notificationData['timestamp'] = DateTime.parse(reportData['updated_at'] ?? reportData['created_at'] ?? DateTime.now().toIso8601String());
          } else if (status == 'rejected') {
            notificationData['type'] = 'status_update';
            notificationData['title'] = 'Laporan Ditolak';
            notificationData['message'] = 'Laporan "${reportData['title'] ?? 'Laporan'}" ditolak';
            notificationData['timestamp'] = DateTime.parse(reportData['updated_at'] ?? reportData['created_at'] ?? DateTime.now().toIso8601String());
          } else if (status == 'cancelled') {
            notificationData['type'] = 'status_update';
            notificationData['title'] = 'Laporan Dibatalkan';
            notificationData['message'] = 'Laporan "${reportData['title'] ?? 'Laporan'}" dibatalkan';
            notificationData['timestamp'] = DateTime.parse(reportData['updated_at'] ?? reportData['created_at'] ?? DateTime.now().toIso8601String());
          }
          
          notifications.add(notificationData);
        }
      }

      // Sort by timestamp (newest first)
      notifications.sort((a, b) => (b['timestamp'] as DateTime).compareTo(a['timestamp'] as DateTime));

      setState(() {
        _notifications = notifications;
        _isLoading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = pesanServer(e, 'Terjadi kesalahan. Silakan coba lagi.');
        _isLoading = false;
      });
    }
  }

  int get _unreadCount {
    return _notifications.where((n) => n['isRead'] == false).length;
  }

  void _markAsRead(String notificationId) {
    setState(() {
      final index = _notifications.indexWhere((n) => n['id'] == notificationId);
      if (index != -1) {
        _notifications[index]['isRead'] = true;
      }
    });
  }

  void _markAllAsRead() {
    setState(() {
      for (var notification in _notifications) {
        notification['isRead'] = true;
      }
    });
  }

  void _navigateToReport(int reportId) {
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => ReportDetailScreen(reportId: reportId),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Scaffold(
      backgroundColor: isDark ? Colors.grey[900] : Colors.white,
      appBar: AppBar(
        title: const Text('Notifikasi'),
        backgroundColor: Colors.blue[600],
        foregroundColor: Colors.white,
        elevation: 0,
        actions: [
          if (_unreadCount > 0)
            TextButton.icon(
              onPressed: _markAllAsRead,
              icon: const Icon(Icons.done_all, size: 18),
              label: const Text('Tandai Semua'),
              style: TextButton.styleFrom(
                foregroundColor: Colors.white,
              ),
            ),
          IconButton(
            icon: const Icon(Icons.refresh),
            onPressed: _loadNotifications,
            tooltip: 'Refresh',
            color: Colors.white,
          ),
        ],
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? Center(
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(
                        Icons.error_outline,
                        size: 64,
                        color: Colors.red[300],
                      ),
                      const SizedBox(height: 16),
                      Text(
                        'Error: $_error',
                        style: TextStyle(color: Colors.red[300]),
                        textAlign: TextAlign.center,
                      ),
                      const SizedBox(height: 16),
                      ElevatedButton(
                        onPressed: _loadNotifications,
                        child: const Text('Coba Lagi'),
                      ),
                    ],
                  ),
                )
              : _notifications.isEmpty
                  ? Center(
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Icon(
                            Icons.notifications_none,
                            size: 64,
                            color: isDark ? Colors.grey[600] : Colors.grey[400],
                          ),
                          const SizedBox(height: 16),
                          Text(
                            'Tidak ada notifikasi',
                            style: TextStyle(
                              fontSize: 18,
                              color: isDark ? Colors.grey[400] : Colors.grey[600],
                            ),
                          ),
                        ],
                      ),
                    )
                  : RefreshIndicator(
                      onRefresh: _loadNotifications,
                      color: Colors.blue[600],
                      child: ListView.builder(
                        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                        itemCount: _notifications.length,
                        itemBuilder: (context, index) {
                          final notification = _notifications[index];
                          final isRead = notification['isRead'] as bool;
                          final timestamp = notification['timestamp'] as DateTime;
                          final reportId = notification['reportId'] as int?;
                          final reportData = notification['reportData'] as Map<String, dynamic>?;
                          
                          // Extract user initials
                          final userName = (reportData != null && reportData['user_name'] != null) 
                              ? reportData['user_name'] as String 
                              : 'Warga';
                          final initials = userName
                              .split(' ')
                              .map((part) => part.isNotEmpty ? part[0].toUpperCase() : '')
                              .take(2)
                              .join('');

                          return Container(
                            margin: const EdgeInsets.only(bottom: 12),
                            decoration: BoxDecoration(
                              color: isRead
                                  ? (isDark ? Colors.grey[800] : Colors.white)
                                  : (isDark
                                      ? Colors.blue[900]!.withOpacity(0.2)
                                      : Colors.blue[50]),
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(
                                color: isRead
                                    ? (isDark ? Colors.grey[700]! : Colors.grey[200]!)
                                    : Colors.blue[200]!,
                                width: 1,
                              ),
                              boxShadow: [
                                BoxShadow(
                                  color: Colors.black.withOpacity(0.05),
                                  blurRadius: 4,
                                  offset: const Offset(0, 2),
                                ),
                              ],
                            ),
                            child: Material(
                              color: Colors.transparent,
                              child: InkWell(
                                onTap: () {
                                  _markAsRead(notification['id'] as String);
                                  if (reportId != null) {
                                    _navigateToReport(reportId);
                                  }
                                },
                                borderRadius: BorderRadius.circular(12),
                                child: Padding(
                                  padding: const EdgeInsets.all(12),
                                  child: Row(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      // Avatar
                                      CircleAvatar(
                                        radius: 24,
                                        backgroundColor: isRead
                                            ? (isDark ? Colors.grey[700] : Colors.grey[300])
                                            : Colors.blue[600],
                                        child: Text(
                                          initials.isNotEmpty ? initials : 'W',
                                          style: const TextStyle(
                                            color: Colors.white,
                                            fontSize: 14,
                                            fontWeight: FontWeight.bold,
                                          ),
                                        ),
                                      ),
                                      const SizedBox(width: 12),
                                      // Content
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment: CrossAxisAlignment.start,
                                          children: [
                                            Row(
                                              crossAxisAlignment: CrossAxisAlignment.start,
                                              children: [
                                                Expanded(
                                                  child: Text(
                                                    notification['title'] as String,
                                                    style: TextStyle(
                                                      fontSize: 15,
                                                      fontWeight: isRead ? FontWeight.w500 : FontWeight.bold,
                                                      color: isDark ? Colors.white : Colors.grey[900],
                                                    ),
                                                    maxLines: 2,
                                                    overflow: TextOverflow.ellipsis,
                                                  ),
                                                ),
                                                if (!isRead)
                                                  Container(
                                                    width: 10,
                                                    height: 10,
                                                    decoration: BoxDecoration(
                                                      color: Colors.blue[600],
                                                      shape: BoxShape.circle,
                                                    ),
                                                  )
                                                else
                                                  Icon(
                                                    Icons.check_circle,
                                                    size: 16,
                                                    color: Colors.green[600],
                                                  ),
                                              ],
                                            ),
                                            const SizedBox(height: 6),
                                            Text(
                                              notification['message'] as String,
                                              style: TextStyle(
                                                fontSize: 13,
                                                color: isDark ? Colors.grey[400] : Colors.grey[700],
                                              ),
                                              maxLines: 2,
                                              overflow: TextOverflow.ellipsis,
                                            ),
                                            const SizedBox(height: 8),
                                            Row(
                                              children: [
                                                if (reportData != null && reportData['urgency'] != null)
                                                  Builder(
                                                    builder: (context) {
                                                      final urgency = reportData['urgency'] as String;
                                                      return Container(
                                                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                                                        decoration: BoxDecoration(
                                                          color: urgency == 'high'
                                                              ? Colors.red[100]
                                                              : urgency == 'medium'
                                                                  ? Colors.yellow[100]
                                                                  : Colors.green[100],
                                                          borderRadius: BorderRadius.circular(8),
                                                        ),
                                                        child: Text(
                                                          urgency == 'high'
                                                              ? 'Tinggi'
                                                              : urgency == 'medium'
                                                                  ? 'Sedang'
                                                                  : 'Rendah',
                                                          style: TextStyle(
                                                            fontSize: 11,
                                                            fontWeight: FontWeight.w600,
                                                            color: urgency == 'high'
                                                                ? Colors.red[800]
                                                                : urgency == 'medium'
                                                                    ? Colors.yellow[800]
                                                                    : Colors.green[800],
                                                          ),
                                                        ),
                                                      );
                                                    },
                                                  ),
                                                if (reportData != null && reportData['status'] != null) ...[
                                                  const SizedBox(width: 6),
                                                  Builder(
                                                    builder: (context) {
                                                      final status = reportData['status'] as String;
                                                      final statusColor = ReportStatus.color(status);
                                                      return Container(
                                                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                                                        decoration: BoxDecoration(
                                                          color: statusColor.withOpacity(0.1),
                                                          borderRadius: BorderRadius.circular(8),
                                                          border: Border.all(
                                                            color: statusColor.withOpacity(0.3),
                                                          ),
                                                        ),
                                                        child: Text(
                                                          ReportStatus.label(status),
                                                          style: TextStyle(
                                                            fontSize: 11,
                                                            fontWeight: FontWeight.w600,
                                                            color: statusColor,
                                                          ),
                                                        ),
                                                      );
                                                    },
                                                  ),
                                                ],
                                                // Escalation badge - separate from status, using Wrap for wrapping
                                                if (reportData != null && reportData['escalated'] == true) ...[
                                                  const SizedBox(width: 6),
                                                  ReportStatus.escalationBadge(),
                                                ],
                                                const Spacer(),
                                                Text(
                                                  _formatTimestamp(timestamp),
                                                  style: TextStyle(
                                                    fontSize: 11,
                                                    color: isDark ? Colors.grey[500] : Colors.grey[600],
                                                  ),
                                                ),
                                              ],
                                            ),
                                          ],
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            ),
                          );
                        },
                      ),
                    ),
    );
  }

  String _formatTimestamp(DateTime timestamp) {
    final now = DateTime.now();
    final difference = now.difference(timestamp);

    if (difference.inDays > 7) {
      return '${timestamp.day}/${timestamp.month}/${timestamp.year}';
    } else if (difference.inDays > 0) {
      return '${difference.inDays} hari yang lalu';
    } else if (difference.inHours > 0) {
      return '${difference.inHours} jam yang lalu';
    } else if (difference.inMinutes > 0) {
      return '${difference.inMinutes} menit yang lalu';
    } else {
      return 'Baru saja';
    }
  }
}

