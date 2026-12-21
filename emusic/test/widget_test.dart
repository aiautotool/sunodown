import 'package:emusic/main.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  testWidgets('home and text-only demo load', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    await tester.pumpWidget(EMusic(prefs: prefs));
    await tester.pumpAndSettle();
    expect(find.text('eMusic'), findsOneWidget);
    await tester.ensureVisible(find.text('Cùng nhau ngắm sao'));
    await tester.tap(find.text('Cùng nhau ngắm sao'));
    await tester.pumpAndSettle();
    expect(find.text('我想和你一起看星星。'), findsOneWidget);
    expect(find.text('Nghe mẫu'), findsOneWidget);
  });
}
