import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../providers/auth_provider.dart';
import '../../services/api_service.dart';

class RegisterScreen extends ConsumerStatefulWidget {
  const RegisterScreen({super.key});

  @override
  ConsumerState<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends ConsumerState<RegisterScreen> {
  final _formKey = GlobalKey<FormState>();
  final _nameController = TextEditingController();
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();
  String? _rt;
  String? _rw;
  final _codeController = TextEditingController();
  String? _selectedGender;
  bool _sendingCode = false;
  
  @override
  void dispose() {
    _nameController.dispose();
    _emailController.dispose();
    _passwordController.dispose();
    _codeController.dispose();
    super.dispose();
  }

  Future<void> _handleSendCode() async {
    final email = _emailController.text.trim();
    if (!email.contains('@')) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Isi email yang valid dulu.'), backgroundColor: Colors.red),
      );
      return;
    }
    setState(() => _sendingCode = true);
    String pesan;
    Color warna;
    try {
      await ApiService().sendVerificationCode(email);
      pesan = 'Kode verifikasi telah dikirim ke email Anda.';
      warna = Colors.green;
    } catch (e) {
      if (emailTidakAktif(e)) {
        pesan = 'Layanan email sedang tidak aktif. Anda tetap bisa mendaftar tanpa kode.';
      } else {
        pesan = pesanServer(e, 'Gagal mengirim kode verifikasi.');
      }
      warna = Colors.red;
    }
    if (!mounted) return;
    setState(() => _sendingCode = false);
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(pesan), backgroundColor: warna));
  }

  Future<void> _handleRegister() async {
    if (!_formKey.currentState!.validate()) return;

    final berhasil = await ref.read(authProvider.notifier).register({
      'name': _nameController.text.trim(),
      'email': _emailController.text.trim(),
      'password': _passwordController.text,
      'rt_rw': '$_rt/$_rw',
      'jenis_kelamin': _selectedGender == 'L' ? 'laki_laki' : 'perempuan',
      'code': _codeController.text.trim(),
    });
    if (!mounted) return;

    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(berhasil
            ? 'Pendaftaran terkirim. Tunggu verifikasi pengurus RT/RW, lalu masuk.'
            : ref.read(authProvider).error ?? 'Registrasi gagal'),
        backgroundColor: berhasil ? Colors.green : Colors.red,
      ),
    );
    if (berhasil) Navigator.of(context).pop();
  }

  /// RT/RW dipilih dari daftar supaya warga tidak salah ketik formatnya.
  Widget _pilihWilayah(String awalan, String? terpilih, ValueChanged<String?> simpan) {
    return DropdownButtonFormField<String>(
      value: terpilih,
      isExpanded: true,
      menuMaxHeight: 320,
      decoration: InputDecoration(labelText: awalan),
      items: [
        for (var i = 1; i <= 50; i++)
          DropdownMenuItem(
            value: '$awalan${'$i'.padLeft(3, '0')}',
            child: Text('$awalan ${'$i'.padLeft(3, '0')}'),
          ),
      ],
      onChanged: (v) => setState(() => simpan(v)),
      validator: (v) => v == null ? '$awalan harus dipilih' : null,
    );
  }

  @override
  Widget build(BuildContext context) {
    final authState = ref.watch(authProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Daftar sebagai Warga'),
        backgroundColor: Colors.blue[600],
        foregroundColor: Colors.white,
      ),
      body: Container(
        decoration: BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: [
              Colors.blue[50]!,
              Colors.white,
              Colors.indigo[50]!,
            ],
          ),
        ),
        child: SafeArea(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: Form(
              key: _formKey,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  TextFormField(
                    controller: _nameController,
                    decoration: const InputDecoration(
                      labelText: 'Nama Lengkap',
                      prefixIcon: Icon(Icons.person),
                    ),
                    validator: (value) =>
                        value?.isEmpty ?? true ? 'Nama harus diisi' : null,
                  ),
                  const SizedBox(height: 16),
                  TextFormField(
                    controller: _emailController,
                    keyboardType: TextInputType.emailAddress,
                    decoration: const InputDecoration(
                      labelText: 'Email',
                      prefixIcon: Icon(Icons.email),
                    ),
                    validator: (value) {
                      if (value?.isEmpty ?? true) return 'Email harus diisi';
                      if (!value!.contains('@')) return 'Email tidak valid';
                      return null;
                    },
                  ),
                  const SizedBox(height: 16),
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        child: TextFormField(
                          controller: _codeController,
                          keyboardType: TextInputType.number,
                          maxLength: 6,
                          decoration: const InputDecoration(
                            labelText: 'Kode verifikasi email',
                            hintText: '6 digit (bila email aktif)',
                            prefixIcon: Icon(Icons.verified_user),
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Padding(
                        padding: const EdgeInsets.only(top: 8),
                        child: OutlinedButton(
                          onPressed: _sendingCode ? null : _handleSendCode,
                          child: Text(_sendingCode ? 'Mengirim...' : 'Kirim kode'),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),
                  TextFormField(
                    controller: _passwordController,
                    obscureText: true,
                    decoration: const InputDecoration(
                      labelText: 'Password',
                      prefixIcon: Icon(Icons.lock),
                    ),
                    validator: (value) {
                      if (value?.isEmpty ?? true) return 'Password harus diisi';
                      if (value!.length < 8) return 'Password minimal 8 karakter';
                      return null;
                    },
                  ),
                  const SizedBox(height: 16),
                  Row(
                    children: [
                      Expanded(child: _pilihWilayah('RT', _rt, (v) => _rt = v)),
                      const SizedBox(width: 12),
                      Expanded(child: _pilihWilayah('RW', _rw, (v) => _rw = v)),
                    ],
                  ),
                  const SizedBox(height: 16),
                  DropdownButtonFormField<String>(
                    value: _selectedGender,
                    decoration: const InputDecoration(
                      labelText: 'Jenis Kelamin',
                      prefixIcon: Icon(Icons.person_outline),
                    ),
                    items: const [
                      DropdownMenuItem(value: 'L', child: Text('Laki-laki')),
                      DropdownMenuItem(value: 'P', child: Text('Perempuan')),
                    ],
                    onChanged: (value) {
                      setState(() {
                        _selectedGender = value;
                      });
                    },
                    validator: (value) =>
                        value == null ? 'Jenis kelamin harus dipilih' : null,
                  ),
                  const SizedBox(height: 24),
                  
                  ElevatedButton(
                    onPressed: authState.isLoading ? null : _handleRegister,
                    style: ElevatedButton.styleFrom(
                      backgroundColor: Colors.blue[600],
                      foregroundColor: Colors.white,
                      padding: const EdgeInsets.symmetric(vertical: 16),
                      disabledBackgroundColor: Colors.grey[400],
                    ),
                    child: authState.isLoading
                        ? const Row(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              SizedBox(
                                width: 20,
                                height: 20,
                                child: CircularProgressIndicator(
                                  color: Colors.white,
                                  strokeWidth: 2,
                                ),
                              ),
                              SizedBox(width: 12),
                              Text('Memproses...', style: TextStyle(fontSize: 16)),
                            ],
                          )
                        : const Text('Daftar', style: TextStyle(fontSize: 16)),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

