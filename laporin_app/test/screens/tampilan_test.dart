import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:laporin/screens/settings/edit_profile_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('setiap gambar yang dipanggil kode memang ada', () {
    final pola = RegExp(r"'(assets/[^']+)'");
    final hilang = [
      for (final f in Directory('lib').listSync(recursive: true).whereType<File>())
        for (final m in pola.allMatches(f.readAsStringSync()))
          if (!File(m.group(1)!).existsSync()) '${f.path}: ${m.group(1)}',
    ];
    expect(hilang, isEmpty);
  });

  testWidgets('email tidak bisa diubah sendiri dan caranya dijelaskan', (tester) async {
    SharedPreferences.setMockInitialValues({});
    await tester.pumpWidget(const ProviderScope(child: MaterialApp(home: EditProfileScreen())));
    await tester.pump();

    expect(find.text('Untuk mengubah email, minta admin.'), findsOneWidget);
    expect(find.text('Verifikasi Email Baru'), findsNothing);
    expect(find.byIcon(Icons.edit), findsNothing);
  });
}
