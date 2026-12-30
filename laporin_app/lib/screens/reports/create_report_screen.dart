import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import 'dart:io';
import 'dart:convert';
import '../../providers/report_provider.dart';
import '../../services/api_service.dart';
import '../../services/location_service.dart';
import '../../widgets/responsive_dialog.dart';

class CreateReportScreen extends ConsumerStatefulWidget {
  final Map<String, dynamic>? initialData;
  
  const CreateReportScreen({super.key, this.initialData});

  @override
  ConsumerState<CreateReportScreen> createState() => _CreateReportScreenState();
}

class _CreateReportScreenState extends ConsumerState<CreateReportScreen> {
  final _formKey = GlobalKey<FormState>();
  late final TextEditingController _titleController;
  late final TextEditingController _descriptionController;
  late final TextEditingController _locationController;
  
  File? _imageFile;
  String? _imageBase64;
  bool _isLoading = false;
  bool _isSubmitting = false; // Flag untuk mencegah duplikasi
  double? _latitude;
  double? _longitude;
  bool _isGettingLocation = false;
  String? _locationError;
  bool _isSensitive = false; // Laporan sensitif/rahasia

  @override
  void initState() {
    super.initState();
    _titleController = TextEditingController(text: widget.initialData?['title'] ?? '');
    _descriptionController = TextEditingController(text: widget.initialData?['description'] ?? '');
    _locationController = TextEditingController(text: widget.initialData?['location'] ?? '');
    
    _isSensitive = widget.initialData?['isSensitive'] == true;
    // Set image jika ada dari initialData
    if (widget.initialData?['imageUrl'] != null) {
      _imageBase64 = widget.initialData!['imageUrl'];
    }
  }

  @override
  void dispose() {
    _titleController.dispose();
    _descriptionController.dispose();
    _locationController.dispose();
    super.dispose();
  }

  Future<void> _pickImage() async {
    final picker = ImagePicker();
    final image = await picker.pickImage(
      source: ImageSource.camera,
      maxWidth: 1600,
      maxHeight: 1600,
      imageQuality: 80,
    );

    if (image != null) {
      setState(() {
        _imageFile = File(image.path);
      });

      // Convert to base64
      final bytes = await _imageFile!.readAsBytes();
      _imageBase64 = 'data:image/jpeg;base64,${base64Encode(bytes)}';
    }
  }

  Future<void> _getCurrentLocation() async {
    setState(() {
      _isGettingLocation = true;
      _locationError = null;
    });

    try {
      final locationService = LocationService();
      final position = await locationService.getCurrentLocation();

      if (position != null) {
        setState(() {
          _latitude = position.latitude;
          _longitude = position.longitude;
          _isGettingLocation = false;
        });

        // Reverse geocoding untuk mendapatkan alamat
        try {
          final response = await ApiService().reverseGeocode(
            _latitude!,
            _longitude!,
          );
          
          if (response.data['address'] != null) {
            setState(() {
              _locationController.text = response.data['address'];
            });
          }
        } catch (e) {
          // Jika reverse geocoding gagal, tetap gunakan koordinat
          print('Reverse geocoding failed: $e');
        }
      } else {
        setState(() {
          _locationError = 'Tidak dapat mendapatkan lokasi. Pastikan GPS aktif dan izin lokasi diberikan.';
          _isGettingLocation = false;
        });
      }
    } catch (e) {
      setState(() {
        _locationError = 'Lokasi belum bisa dibaca. Pastikan GPS aktif dan izin lokasi diberikan.';
        _isGettingLocation = false;
      });
    }
  }

  Future<void> _submitReport() async {
    if (!_formKey.currentState!.validate()) return;
    
    // Prevent duplicate submission
    if (_isSubmitting || _isLoading) {
      return;
    }

    setState(() {
      _isLoading = true;
      _isSubmitting = true;
    });

    try {
      final success = await ref.read(reportProvider.notifier).createReport({
        'title': _titleController.text.trim(),
        'description': _descriptionController.text.trim(),
        'location': _locationController.text.trim(),
        'imageUrl': _imageBase64,
        'latitude': _latitude,
        'longitude': _longitude,
        'isSensitive': _isSensitive, // Laporan sensitif/rahasia
        // Kategori dan urgensi akan di-set oleh AI di backend
      });

      if (success && mounted) {
        // Check response untuk location warning
        final lastResponse = ref.read(reportProvider.notifier).getLastResponse();
        final locationWarning = lastResponse?['locationWarning'];
        final locationMismatch = lastResponse?['locationMismatch'] == true;
        
        if (locationMismatch && locationWarning != null) {
          // Show warning dialog untuk location mismatch
          showResponsiveDialog(
            context: context,
            title: 'Peringatan Lokasi',
            icon: Icons.warning_amber_rounded,
            iconColor: Colors.orange,
            content: Text(locationWarning),
            actions: [
              ElevatedButton(
                onPressed: () {
                  Navigator.pop(context);
                  Navigator.of(context).pop(true);
                },
                style: ElevatedButton.styleFrom(
                  backgroundColor: Colors.orange,
                  foregroundColor: Colors.white,
                ),
                child: const Text('OK'),
              ),
            ],
          );
        } else {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text('Laporan berhasil dibuat!'),
              backgroundColor: Colors.green,
            ),
          );
          Navigator.of(context).pop(true);
        }
      } else {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text(
                ref.read(reportProvider).error ?? 'Gagal membuat laporan',
              ),
              backgroundColor: Colors.red,
              duration: const Duration(seconds: 5),
            ),
          );
        }
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(pesanServer(e, 'Terjadi kesalahan. Silakan coba lagi.')),
            backgroundColor: Colors.red,
          ),
        );
      }
    } finally {
      if (mounted) {
        setState(() {
          _isLoading = false;
          _isSubmitting = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Buat Laporan Baru'),
        backgroundColor: Colors.blue[600],
        foregroundColor: Colors.white,
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Form(
          key: _formKey,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              TextFormField(
                controller: _titleController,
                decoration: const InputDecoration(
                  labelText: 'Judul Laporan',
                  hintText: 'Contoh: Jalan Rusak di RT 05',
                  prefixIcon: Icon(Icons.title),
                ),
                validator: (value) =>
                    value?.isEmpty ?? true ? 'Judul harus diisi' : null,
              ),
              const SizedBox(height: 16),
              TextFormField(
                controller: _descriptionController,
                maxLength: 5000,
                maxLines: 5,
                decoration: const InputDecoration(
                  labelText: 'Deskripsi',
                  hintText: 'Jelaskan masalah secara detail...',
                  prefixIcon: Icon(Icons.description),
                ),
                validator: (value) =>
                    value?.isEmpty ?? true ? 'Deskripsi harus diisi' : null,
              ),
              const SizedBox(height: 16),
              TextFormField(
                controller: _locationController,
                decoration: InputDecoration(
                  labelText: 'Lokasi',
                  hintText: 'Contoh: Jl. Merdeka No. 15, RT 05/RW 02',
                  prefixIcon: const Icon(Icons.location_on),
                  suffixIcon: _isGettingLocation
                      ? const Padding(
                          padding: EdgeInsets.all(12),
                          child: SizedBox(
                            width: 20,
                            height: 20,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          ),
                        )
                      : IconButton(
                          icon: const Icon(Icons.my_location),
                          onPressed: _getCurrentLocation,
                          tooltip: 'Gunakan lokasi saat ini',
                        ),
                ),
                validator: (value) =>
                    value?.isEmpty ?? true ? 'Lokasi harus diisi' : null,
                readOnly: _isGettingLocation,
              ),
              if (_locationError != null)
                Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: Text(
                    _locationError!,
                    style: TextStyle(color: Colors.red[700], fontSize: 12),
                  ),
                ),
              if (_latitude != null && _longitude != null)
                Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: Row(
                    children: [
                      Icon(Icons.check_circle, color: Colors.green[600], size: 16),
                      const SizedBox(width: 8),
                      Text(
                        'Koordinat: ${_latitude!.toStringAsFixed(6)}, ${_longitude!.toStringAsFixed(6)}',
                        style: TextStyle(color: Colors.green[700], fontSize: 12),
                      ),
                    ],
                  ),
                ),
              const SizedBox(height: 16),
              // Info: Kategori dan urgensi akan ditentukan otomatis oleh AI
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: Colors.blue[50],
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: Colors.blue[200]!),
                ),
                child: Row(
                  children: [
                    Icon(Icons.info_outline, color: Colors.blue[700], size: 20),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        'Kategori dan tingkat urgensi akan ditentukan otomatis oleh AI berdasarkan deskripsi Anda',
                        style: TextStyle(
                          fontSize: 12,
                          color: Colors.blue[900],
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
              if (_imageFile != null)
                Stack(
                  children: [
                    Container(
                      height: 200,
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(12),
                        image: DecorationImage(
                          image: FileImage(_imageFile!),
                          fit: BoxFit.cover,
                        ),
                      ),
                    ),
                    Positioned(
                      top: 8,
                      right: 8,
                      child: IconButton(
                        icon: const Icon(Icons.close, color: Colors.white),
                        onPressed: () {
                          setState(() {
                            _imageFile = null;
                            _imageBase64 = null;
                          });
                        },
                        style: IconButton.styleFrom(
                          backgroundColor: Colors.black54,
                        ),
                      ),
                    ),
                  ],
                )
              else
                OutlinedButton.icon(
                  onPressed: _pickImage,
                  icon: const Icon(Icons.camera_alt),
                  label: const Text('Ambil Foto'),
                ),
              const SizedBox(height: 16),
              // Checkbox Laporan Sensitif
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: Colors.orange[50],
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: Colors.orange[200]!),
                ),
                child: Row(
                  children: [
                    Checkbox(
                      value: _isSensitive,
                      onChanged: (value) {
                        setState(() {
                          _isSensitive = value ?? false;
                        });
                      },
                      activeColor: Colors.orange[700],
                    ),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Icon(Icons.lock_outline, color: Colors.orange[700], size: 18),
                              const SizedBox(width: 4),
                              Text(
                                'Laporan Sensitif/Rahasia',
                                style: TextStyle(
                                  fontSize: 14,
                                  fontWeight: FontWeight.bold,
                                  color: Colors.orange[900],
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 4),
                          Text(
                            'Centang jika laporan ini bersifat sensitif. Hanya admin RT/RW yang dapat melihat laporan ini.',
                            style: TextStyle(
                              fontSize: 12,
                              color: Colors.orange[800],
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
              ElevatedButton(
                onPressed: _isLoading ? null : _submitReport,
                style: ElevatedButton.styleFrom(
                  backgroundColor: Colors.blue[600],
                  foregroundColor: Colors.white,
                  padding: const EdgeInsets.symmetric(vertical: 16),
                ),
                child: _isLoading
                    ? const CircularProgressIndicator(color: Colors.white)
                    : const Text('Kirim Laporan', style: TextStyle(fontSize: 16)),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

