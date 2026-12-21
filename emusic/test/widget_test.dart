import 'package:emusic/main.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  testWidgets('home and text-only demo load', (tester) async {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(const MethodChannel('flutter_tts'), (_) async => 1);
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    await tester.pumpWidget(EMusic(prefs: prefs));
    await tester.pumpAndSettle();
    expect(find.text('eMusic'), findsOneWidget);
    await tester.tap(find.text('Bài hát'));
    await tester.pumpAndSettle();
    expect(find.text('Cùng nhau ngắm sao'), findsOneWidget);
    await tester.tap(find.text('Cùng nhau ngắm sao'));
    await tester.pumpAndSettle();
    expect(find.text('我想和你一起看星星。'), findsOneWidget);
    await tester.scrollUntilVisible(find.text('Nghe mẫu'), 100);
    expect(find.text('Nghe mẫu'), findsOneWidget);
  });
}
