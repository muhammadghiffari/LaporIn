import 'package:flutter/material.dart';

class HelpScreen extends StatelessWidget {
  const HelpScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Bantuan'),
        backgroundColor: Colors.blue[600],
        foregroundColor: Colors.white,
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          _buildSection(
            context,
            title: 'Cara Membuat Laporan',
            icon: Icons.report,
            children: [
              _buildStep(context, '1. Klik tombol "Buat Laporan" di dashboard'),
              _buildStep(context, '2. Isi form laporan dengan lengkap'),
              _buildStep(context, '3. Ambil foto kondisi yang dilaporkan'),
              _buildStep(context, '4. Pilih kategori dan tingkat urgensi'),
              _buildStep(context, '5. Klik "Kirim Laporan"'),
            ],
          ),
          const SizedBox(height: 24),
          _buildSection(
            context,
            title: 'Status Laporan',
            icon: Icons.info,
            children: [
              _buildInfo(context, 'Menunggu', 'Laporan sedang menunggu ditinjau'),
              _buildInfo(context, 'Diproses', 'Laporan sedang ditangani oleh petugas'),
              _buildInfo(context, 'Menunggu verifikasi', 'Laporan sudah dikerjakan, menunggu verifikasi'),
              _buildInfo(context, 'Selesai', 'Laporan telah selesai diverifikasi (termasuk status completed)'),
              _buildInfo(context, 'Ditolak', 'Laporan ditolak dengan alasan tertentu'),
              _buildInfo(context, 'Dibatalkan', 'Laporan dibatalkan oleh pelapor, pengurus RT, atau admin'),
            ],
          ),
          const SizedBox(height: 24),
          _buildSection(
            context,
            title: 'Eskalasi ke RW',
            icon: Icons.arrow_upward,
            children: [
              _buildInfo(context, 'Tanda "Diteruskan ke RW"', 'Muncul jika laporan diteruskan oleh RT ke RW (terpisah dari status)'),
              _buildInfo(context, 'Alur', 'RT dapat meneruskan laporan ke RW saat status Menunggu atau Diproses'),
              _buildInfo(context, 'Verifikasi RW', 'Admin RW hanya memverifikasi laporan yang sudah diteruskan ke RW'),
              _buildInfo(context, 'Verifikasi RT', 'Ketua/Sekretaris RT memverifikasi laporan di wilayah mereka'),
              _buildInfo(context, 'Verifikasi Admin', 'Admin sistem memverifikasi semua laporan'),
            ],
          ),
          const SizedBox(height: 24),
          _buildSection(
            context,
            title: 'Kontak Support',
            icon: Icons.support_agent,
            children: [
              _buildContact(context, 'Bantuan', 'Hubungi pengurus RT/RW Anda'),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildSection(BuildContext context, {
    required String title,
    required IconData icon,
    required List<Widget> children,
  }) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(icon, color: Colors.blue[600], size: 24),
                const SizedBox(width: 12),
                Text(
                  title,
                  style: TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.bold,
                    color: Theme.of(context).brightness == Brightness.dark
                        ? Colors.grey[100]
                        : Colors.grey[900],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 16),
            ...children,
          ],
        ),
      ),
    );
  }

  Widget _buildStep(BuildContext context, String text) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            '• ',
            style: TextStyle(color: Colors.blue[600], fontSize: 16),
          ),
          Expanded(
            child: Text(
              text,
              style: TextStyle(
                fontSize: 14,
                color: Theme.of(context).brightness == Brightness.dark
                    ? Colors.grey[300]
                    : Colors.grey[700],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildInfo(BuildContext context, String label, String value) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            '$label: ',
            style: TextStyle(
              fontWeight: FontWeight.w600,
              color: Theme.of(context).brightness == Brightness.dark
                  ? Colors.grey[200]
                  : Colors.grey[900],
              fontSize: 14,
            ),
          ),
          Expanded(
            child: Text(
              value,
              style: TextStyle(
                fontSize: 14,
                color: Theme.of(context).brightness == Brightness.dark
                    ? Colors.grey[300]
                    : Colors.grey[700],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildContact(BuildContext context, String label, String value) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Row(
        children: [
          Text(
            '$label: ',
            style: TextStyle(
              fontWeight: FontWeight.w600,
              color: Theme.of(context).brightness == Brightness.dark
                  ? Colors.grey[200]
                  : Colors.grey[900],
              fontSize: 14,
            ),
          ),
          Text(
            value,
            style: TextStyle(
              fontSize: 14,
              color: Colors.blue[600],
            ),
          ),
        ],
      ),
    );
  }
}

