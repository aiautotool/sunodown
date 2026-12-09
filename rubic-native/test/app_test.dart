import "dart:ui" show Size;
import 'package:flutter_test/flutter_test.dart';
import 'package:rubic/main.dart';
import 'package:rubic/platform.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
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
    await t.pumpWidget(const RubicApp());
    await t.pumpAndSettle();
    await t.tap(find.text('Chọn bài học 3×3'));
    await t.pumpAndSettle();
    expect(find.text('Dấu cộng trắng'), findsOneWidget);
    await t.tap(find.text('Dấu cộng trắng'));
    await t.pumpAndSettle();
    expect(find.textContaining('Nước 1/'), findsOneWidget);
    await t.tap(find.text('Nước tiếp theo'));
    await t.pump();
    await t.pump(const Duration(milliseconds: 100));
    await t.pump(const Duration(milliseconds: 600));
    await t.pumpAndSettle();
    expect(find.textContaining('Nước 2/'), findsOneWidget);
  });
}
