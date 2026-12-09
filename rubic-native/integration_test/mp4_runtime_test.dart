// ignore_for_file: deprecated_member_use
import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:rubic/lesson.dart';
import 'package:rubic/platform.dart';
import 'package:rubic/video_export.dart';

void main() {
  final binding = IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  testWidgets('actual Android player and H.264/AAC fixture export', (
    tester,
  ) async {
    await tester.pumpWidget(
      const MaterialApp(home: Scaffold(body: Text('Kiểm tra xuất MP4 Rubic'))),
    );
    expect(find.textContaining('MP4 Rubic'), findsOneWidget);
    final data = await tester.runAsync(() async {
      final lessons = await Lesson.load();
      final lesson = lessons.firstWhere((l) => l.id == 'white-check-a');
      final voice = await NativePlatform.voice(
        'move-U-plain.mp3',
      ).timeout(const Duration(seconds: 10));
      expect(
        voice,
        greaterThan(300),
        reason: 'Android MediaPlayer must accept the real uppercase move cue',
      );
      await NativePlatform.stop();
      double reported = 0;
      final path = await NativeMovieExport.run(
        lesson,
        progress: (p) => reported = p,
        cancelled: () => false,
      ).timeout(const Duration(minutes: 3));
      expect(reported, 1);
      expect(path, endsWith('.mp4'));
      final file = File(path);
      final bytes = await file.readAsBytes();
      expect(bytes.length, greaterThan(80000));
      expect(utf8.decode(bytes.sublist(4, 8)), 'ftyp');
      return <String, dynamic>{
        'movie': base64Encode(bytes),
        'length': bytes.length,
        'voiceMs': voice,
      };
    });
    expect(data, isNotNull);
    binding.reportData = data;
  }, timeout: const Timeout(Duration(minutes: 5)));
}
