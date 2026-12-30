import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:laporin/screens/auth/register_screen.dart';

void main() {
  testWidgets('RT dan RW dipilih dari daftar, bukan diketik', (tester) async {
    await tester.pumpWidget(const ProviderScope(child: MaterialApp(home: RegisterScreen())));

    final rt = find.widgetWithText(DropdownButtonFormField<String>, 'RT');
    final rw = find.widgetWithText(DropdownButtonFormField<String>, 'RW');
    expect(rt, findsOneWidget);
    expect(rw, findsOneWidget);
    expect(find.widgetWithText(TextFormField, 'RT/RW (contoh: RT001/RW005)'), findsNothing);

    await tester.ensureVisible(rt);
    await tester.tap(rt);
    await tester.pumpAndSettle();
    await tester.tap(find.text('RT 003').last);
    await tester.pumpAndSettle();
    expect(find.text('RT 003'), findsOneWidget);
  });
}
