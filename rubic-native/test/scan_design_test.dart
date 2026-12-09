// ignore_for_file: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:rubic/camera_scan.dart';
import 'package:rubic/cube.dart';
import 'package:rubic/main.dart';
import 'package:rubic/language.dart';
import 'package:rubic/scan_color.dart';
import 'package:rubic/web_design.dart';

void main() {
  setUp(() => RubicLanguage.current = 'vi');
  testWidgets('camera fallback keeps progress and entry action on screen', (
    t,
  ) async {
    await t.binding.setSurfaceSize(const Size(320, 640));
    addTearDown(() => t.binding.setSurfaceSize(null));
    await t.pumpWidget(
      MaterialApp(
        theme: RubicDesign.theme(),
        home: CameraScanPage(cameraSource: () async => []),
      ),
    );
    await t.pumpAndSettle();
    expect(find.text('Quét Rubik'), findsOneWidget);
    expect(find.text('0/6 mặt · 0/54 ô'), findsOneWidget);
    expect(find.text('Về nhập tay').hitTestable(), findsOneWidget);
    expect(find.text('Mở lại camera').hitTestable(), findsOneWidget);
    expect(t.takeException(), isNull);
  });

  testWidgets('review rotates an uncertain sticker without moving center', (
    t,
  ) async {
    await t.binding.setSurfaceSize(const Size(390, 700));
    addTearDown(() => t.binding.setSurfaceSize(null));
    final source = RubikCube.solved(3).stickers.replaceRange(0, 1, 'R');
    final labels = t.ensureSemantics();
    await t.pumpWidget(
      MaterialApp(
        theme: RubicDesign.theme(),
        home: ImportPage(review: ColorReview(source, const [0], false)),
      ),
    );
    expect(find.bySemanticsLabel(RegExp('Ô 1: Đỏ')), findsOneWidget);
    await t.tap(find.text('Xoay mặt 90°'));
    await t.pumpAndSettle();
    expect(find.bySemanticsLabel(RegExp('Ô 3: Đỏ')), findsOneWidget);
    expect(find.bySemanticsLabel(RegExp('Ô 5: Trắng')), findsOneWidget);
    expect(find.text('Xác nhận & giải nhanh').hitTestable(), findsOneWidget);
    final button = find
        .descendant(
          of: find.bySemanticsLabel(RegExp('Ô 3: Đỏ')),
          matching: find.byType(FilledButton),
        )
        .first;
    final widget = t.widget<FilledButton>(button);
    labels.dispose();
    expect(widget.style!.side!.resolve({})!.width, 3);
    expect(t.takeException(), isNull);
  });

  testWidgets(
    'compact review shows color palette and every sticker without scrolling',
    (t) async {
      await t.binding.setSurfaceSize(const Size(390, 600));
      addTearDown(() => t.binding.setSurfaceSize(null));
      await t.pumpWidget(
        MaterialApp(theme: RubicDesign.theme(), home: const ImportPage()),
      );
      expect(find.byTooltip('Tô màu Đỏ').hitTestable(), findsOneWidget);
      expect(find.text('Tâm'), findsOneWidget);
      expect(find.text('Xác nhận & giải nhanh').hitTestable(), findsOneWidget);
      final lastSticker = find.byWidgetPredicate(
        (item) => item is Semantics && item.properties.label == 'Ô 9: Trắng',
      );
      expect(
        t.getBottomRight(lastSticker).dy,
        lessThan(t.getTopLeft(find.text('Xác nhận & giải nhanh')).dy),
      );
      await t.tap(find.byTooltip('Tô màu Đỏ'));
      await t.tap(lastSticker);
      await t.pumpAndSettle();
      expect(
        find.byWidgetPredicate(
          (item) => item is Semantics && item.properties.label == 'Ô 9: Đỏ',
        ),
        findsOneWidget,
      );
      expect(t.takeException(), isNull);
    },
  );

  testWidgets('camera framing crops the image with uniform scale', (t) async {
    await t.binding.setSurfaceSize(const Size(390, 600));
    addTearDown(() => t.binding.setSurfaceSize(null));
    const cameraImage = ValueKey('cameraImage');
    for (final ratio in [9 / 16, 3 / 4, 1.0]) {
      await t.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: CameraScanFraming(
              portraitAspect: ratio,
              preview: const ColoredBox(key: cameraImage, color: Colors.white),
            ),
          ),
        ),
      );
      final square = t.getRect(find.byType(ClipRRect));
      final sensor = t.getRect(find.byKey(cameraImage));
      expect(square.width, equals(square.height));
      expect(square.height, lessThanOrEqualTo(175));
      expect(sensor.center, equals(square.center));
      expect(sensor.width / sensor.height, closeTo(ratio, .001));
      expect(sensor.size.shortestSide * gridFraction, lessThan(square.width));
      expect(t.takeException(), isNull);
    }
  });
}
