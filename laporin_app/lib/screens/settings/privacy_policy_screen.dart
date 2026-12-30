import 'package:flutter/material.dart';

class PrivacyPolicyScreen extends StatelessWidget {
  const PrivacyPolicyScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Kebijakan Privasi'),
        backgroundColor: Colors.blue[600],
        foregroundColor: Colors.white,
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Kebijakan Privasi LaporIn',
              style: TextStyle(
                fontSize: 24,
                fontWeight: FontWeight.bold,
                color: Theme.of(context).brightness == Brightness.dark
                    ? Colors.grey[100]
                    : Colors.grey[900],
              ),
            ),
            const SizedBox(height: 8),
            Text(
              'Terakhir diperbarui: 31 Desember 2026',
              style: TextStyle(
                fontSize: 12,
                color: Colors.grey[600],
              ),
            ),
            const SizedBox(height: 24),
            _buildSection(
              context,
              title: '1. Pengumpulan Data',
              content:
                  'Kami menyimpan data akun seperti nama, email, RT/RW, dan jenis kelamin jika diisi. '
                  'Kami menerima isi laporan, foto yang Anda lampirkan, dan pesan chat.\n\n'
                  'Jika izin lokasi diberikan dan lokasi tersedia, aplikasi mengirim koordinat GPS ponsel '
                  'ke server LaporIn saat Anda mengirim pesan chat. Saat membuat laporan lewat formulir, '
                  'koordinat dikirim untuk mencari alamat ketika Anda memilih lokasi saat ini dan ikut dikirim '
                  'saat laporan diserahkan.',
            ),
            const SizedBox(height: 24),
            _buildSection(
              context,
              title: '2. Penggunaan Data',
              content:
                  'Data akun digunakan untuk masuk dan memverifikasi pendaftaran warga. Isi laporan dan '
                  'lokasi membantu petugas menindaklanjuti laporan. Warga lain di RT yang sama dapat melihat '
                  'laporan biasa. Laporan rahasia dapat dilihat oleh pelapor dan petugas yang berwenang.',
            ),
            const SizedBox(height: 24),
            _buildSection(
              context,
              title: '3. Perlindungan Data',
              content:
                  'Kata sandi disimpan sebagai hash. Foto laporan diproses sebelum disimpan untuk '
                  'membuang data kamera dan lokasi yang tertanam di dalam foto. Jika Anda mengaktifkan '
                  'masuk dengan wajah di web, server menyimpan angka wajah dalam bentuk terenkripsi.',
            ),
            const SizedBox(height: 24),
            _buildSection(
              context,
              title: '4. Pembagian Data',
              content:
                  'Jika kunci Groq diisi, teks chat dapat dikirim ke Groq, begitu pula judul dan deskripsi '
                  'laporan biasa untuk memeriksa spam. Chat juga dapat menyertakan RT/RW dan statistik '
                  'sebagai konteks untuk Groq. Jika kunci OpenAI diisi, OpenAI dapat menerima judul '
                  'dan deskripsi laporan biasa untuk merangkum dan mengelompokkan laporan. Sebelum dikirim, '
                  'server menyamarkan pola seperti email, nomor telepon, dan alamat bernomor. Penyamaran ini '
                  'bisa melewatkan data pribadi. Laporan yang ditandai rahasia di formulir tidak dikirim ke model AI. '
                  'Teks yang sudah Anda kirim lewat chat tetap dapat diproses sebagai pesan chat.\n\n'
                  'Saat peta web dibuka, browser di ponsel atau komputer memuat gambar peta langsung dari '
                  'OpenStreetMap. Pencarian tempat di peta web mengirim kata kunci ke Nominatim. Untuk mencari '
                  'nama tempat dari koordinat GPS, server mengirim koordinat ke Google Maps jika kuncinya diisi. '
                  'Server memakai Nominatim dari OpenStreetMap jika kunci kosong atau Google Maps tidak memberi hasil.\n\n'
                  'Jika layanan email diaktifkan, penyedia email digunakan untuk mengirim notifikasi yang '
                  'dapat memuat data laporan.',
            ),
            const SizedBox(height: 24),
            _buildSection(
              context,
              title: '5. Hak Anda',
              content:
                  'Anda dapat melihat profil, mengubah nama dan jenis kelamin, serta mengganti kata sandi. '
                  'Warga tidak bisa menghapus akun sendiri. Untuk meminta penghapusan akun, hubungi pengurus RT/RW. '
                  'Server bisa menolak penghapusan akun yang masih memiliki laporan atau riwayat. '
                  'Jika pernah mengaktifkan masuk dengan wajah, Anda dapat menghapus data wajah sendiri di '
                  'Pengaturan versi web. Pilih Masuk dengan wajah, lalu Matikan dan hapus data wajah.',
            ),
            const SizedBox(height: 24),
            _buildSection(
              context,
              title: '6. Kontak',
              content:
                  'Jika Anda memiliki pertanyaan tentang kebijakan privasi ini, '
                  'silakan hubungi pengurus RT/RW Anda.',
            ),
            const SizedBox(height: 32),
          ],
        ),
      ),
    );
  }

  Widget _buildSection(BuildContext context, {required String title, required String content}) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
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
        const SizedBox(height: 12),
        Text(
          content,
          style: TextStyle(
            fontSize: 14,
            color: Theme.of(context).brightness == Brightness.dark
                ? Colors.grey[300]
                : Colors.grey[700],
            height: 1.6,
          ),
        ),
      ],
    );
  }
}

