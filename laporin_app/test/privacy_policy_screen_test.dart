import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:laporin/screens/settings/privacy_policy_screen.dart';

void main() {
  testWidgets(
      'kebijakan privasi menjelaskan layanan luar, penghapusan akun, dan tanggal tetap',
      (tester) async {
    await tester.pumpWidget(const MaterialApp(home: PrivacyPolicyScreen()));

    expect(find.textContaining('Groq'), findsOneWidget);
    expect(find.textContaining('OpenStreetMap'), findsOneWidget);
    expect(find.textContaining('Google Maps'), findsOneWidget);
    expect(
      find.textContaining(
          'Laporan yang ditandai rahasia di formulir tidak dikirim ke model AI.'),
      findsOneWidget,
    );
    expect(find.textContaining('tidak bisa menghapus akun sendiri'),
        findsOneWidget);
    expect(find.text('Terakhir diperbarui: 31 Desember 2026'), findsOneWidget);
  });
}
