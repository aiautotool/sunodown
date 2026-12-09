// ignore_for_file: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:rubic/web_design.dart';
import 'package:rubic/main.dart';
import 'package:rubic/lesson.dart';
import 'package:rubic/platform.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late List<Lesson> fixture;
  setUpAll(() async {
    fixture = await Lesson.load();
  });
  setUp(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(
          NativePlatform.channel,
          (call) async => call.method == 'voice' ? 0 : null,
        );
  });
  tearDown(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(NativePlatform.channel, null);
  });
  testWidgets('native home opens a real lesson and can apply its first move', (
    t,
  ) async {
    await t.binding.setSurfaceSize(const Size(430, 900));
    addTearDown(() => t.binding.setSurfaceSize(null));
    await t.pumpWidget(
      RubicApp(
        initialLanguage: 'vi',
        persistLanguage: false,
        lessonSource: () async => fixture,
      ),
    );
    await t.pumpAndSettle();
    await t.tap(find.text('Chọn bài video'));
    await t.pumpAndSettle();
    expect(find.text('Dấu cộng trắng'), findsOneWidget);
    await t.ensureVisible(find.text('Dấu cộng trắng'));
    await t.pumpAndSettle();
    await t.tap(find.text('Dấu cộng trắng'));
    await t.pumpAndSettle();
    expect(find.textContaining('Nước 1/'), findsOneWidget);
    await t.ensureVisible(find.text('Nước tiếp theo'));
    await t.pumpAndSettle();
    await t.tap(find.text('Nước tiếp theo'));
    await t.pump();
    await t.pump(const Duration(milliseconds: 100));
    await t.pump(const Duration(milliseconds: 600));
    await t.pumpAndSettle();
    expect(find.textContaining('Nước 2/'), findsOneWidget);
  });
  testWidgets('web layout: video first, five working tabs on a compact phone', (
    t,
  ) async {
    await t.binding.setSurfaceSize(const Size(390, 600));
    addTearDown(() => t.binding.setSurfaceSize(null));
    await t.pumpWidget(
      RubicApp(
        initialLanguage: 'vi',
        persistLanguage: false,
        lessonSource: () async => fixture,
      ),
    );
    await t.pumpAndSettle();
    final cta = find.byKey(const ValueKey('home-video-cta'));
    final nav = find.byType(RubicNav);
    expect(t.getBottomRight(cta).dy, lessThan(t.getTopLeft(nav).dy));
    expect(
      t.getTopLeft(cta).dy,
      lessThan(t.getTopLeft(find.byType(RubicSizePicker)).dy),
    );
    for (final label in RubicNav.labels) {
      expect(
        find.descendant(of: nav, matching: find.text(label)),
        findsOneWidget,
      );
    }
    Future<void> tab(String label) async {
      await t.tap(find.descendant(of: nav, matching: find.text(label)));
      await t.pumpAndSettle();
      expect(t.takeException(), isNull);
    }

    await tab('Hành trình');
    expect(find.text('Hành trình học'), findsOneWidget);
    await tab('Luyện tập');
    expect(find.text('Mở khối 3×3'), findsOneWidget);
    await tab('Rubik thật');
    await t.tap(find.text('Nhập màu khối thật'));
    await t.pumpAndSettle();
    expect(find.byType(ImportPage), findsOneWidget);
    await t.pageBack();
    await t.pumpAndSettle();
    await tab('Thành tích');
    expect(find.text('Giữ màn hình sáng'), findsOneWidget);
    await tab('Trang chủ');
    await t.tap(cta);
    await t.pumpAndSettle();
    expect(find.text('Luyện lỗi thường gặp'), findsOneWidget);
    await t.ensureVisible(find.text('Bắt đầu luyện Cá vàng'));
    await t.pumpAndSettle();
    await t.tap(find.text('Bắt đầu luyện Cá vàng'));
    await t.pumpAndSettle();
    await t.ensureVisible(find.text('Anti-Sune'));
    await t.pumpAndSettle();
    await t.tap(find.text('Anti-Sune'));
    await t.pumpAndSettle();
    expect(find.text('Xem bài này'), findsNothing);
    await t.ensureVisible(find.text('Sune'));
    await t.pumpAndSettle();
    await t.tap(find.text('Sune'));
    await t.pumpAndSettle();
    final open = find.text('Xem bài này');
    expect(open, findsOneWidget);
    await t.ensureVisible(open);
    await t.pumpAndSettle();
    await t.tap(open);
    await t.pumpAndSettle();
    expect(find.text('Video hướng dẫn'), findsOneWidget);
    expect(t.widget<CubePage>(find.byType(CubePage)).lesson?.id, 'fish');
    expect(t.takeException(), isNull);
  });
  testWidgets(
    'video button stays reachable without overflow at 320pt and larger text',
    (t) async {
      await t.binding.setSurfaceSize(const Size(320, 640));
      t.platformDispatcher.textScaleFactorTestValue = 1.25;
      addTearDown(() {
        t.platformDispatcher.clearTextScaleFactorTestValue();
        return t.binding.setSurfaceSize(null);
      });
      await t.pumpWidget(
        RubicApp(
          initialLanguage: 'vi',
          persistLanguage: false,
          lessonSource: () async => fixture,
        ),
      );
      await t.pumpAndSettle();
      await t.ensureVisible(find.byKey(const ValueKey('home-video-cta')));
      await t.pumpAndSettle();
      expect(
        t.getBottomRight(find.byKey(const ValueKey('home-video-cta'))).dy,
        lessThan(t.getTopLeft(find.byType(RubicNav)).dy),
      );
      expect(t.takeException(), isNull);
    },
  );
}
