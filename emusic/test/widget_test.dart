import 'package:emusic/main.dart';
import 'package:emusic/domain.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  testWidgets('home and text-only demo load', (tester) async {
    tester.view.physicalSize = const Size(1000, 1400);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(const MethodChannel('flutter_tts'), (_) async => 1);
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    await tester.pumpWidget(EMusic(prefs: prefs));
    await tester.pumpAndSettle();
    expect(find.text('eMusic'), findsOneWidget);
    await tester.tap(find.text('Bài hát'));
    await tester.pumpAndSettle();
    expect(find.text('春晓 · Xuân hiểu'), findsOneWidget);
    expect(find.text('Cùng nhau ngắm sao'), findsOneWidget);
    await tester.tap(find.text('Cùng nhau ngắm sao'));
    await tester.pumpAndSettle();
    expect(find.text('我想和你一起看星星。'), findsOneWidget);
    await tester.scrollUntilVisible(find.text('Nghe mẫu'), 100);
    expect(find.text('Nghe mẫu'), findsOneWidget);
    await tester.tap(find.text('Luyện nghe'));
    await tester.pumpAndSettle();
    expect(find.text('我想和你一起看星星。'), findsNothing);
    await tester.tap(find.text('Hiện lời'));
    await tester.pumpAndSettle();
    expect(find.text('我想和你一起看星星。'), findsOneWidget);
    await tester.ensureVisible(find.text('Đánh dấu đã thuộc'));
    await tester.tap(find.text('Đánh dấu đã thuộc'));
    await tester.pumpAndSettle();
    expect(prefs.getStringList('mastered:demo'),['0']);
  });
  testWidgets('import demo fills all fields but does not assume user consent', (tester) async {
    tester.view.physicalSize = const Size(1000, 1400);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(const MaterialApp(home: ImportPage()));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Dùng link YouTube mẫu'));
    await tester.pumpAndSettle();
    final fields = tester.widgetList<TextField>(find.byType(TextField)).toList();
    expect(fields[0].controller!.text, Lesson.springDawnUrl);
    expect(fields[1].controller!.text, Lesson.springDawn.title);
    expect(fields[2].controller!.text.split('\n').length, 4);
    expect(tester.widget<CheckboxListTile>(find.byType(CheckboxListTile)).value, isFalse);
  });
}
