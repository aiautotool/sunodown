// ignore_for_file: deprecated_member_use
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:rubic/language.dart';
import 'package:rubic/lesson.dart';
import 'package:rubic/main.dart';
import 'package:rubic/platform.dart';
import 'package:rubic/video_export.dart';
import 'package:rubic/web_design.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('English is default and Vietnamese persists after restart', (
    t,
  ) async {
    await t.binding.setSurfaceSize(const Size(390, 600));
    addTearDown(() => t.binding.setSurfaceSize(null));
    final messenger =
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
    String? saved;
    messenger.setMockMethodCallHandler(NativePlatform.channel, (call) async {
      if (call.method == 'getLanguage') return saved;
      if (call.method == 'setLanguage') saved = call.arguments as String;
      return null;
    });
    addTearDown(
      () => messenger.setMockMethodCallHandler(NativePlatform.channel, null),
    );
    await t.pumpWidget(const RubicApp());
    await t.pumpAndSettle();
    expect(find.text('Choose a video lesson'), findsOneWidget);
    expect(find.text('Chọn bài video'), findsNothing);
    await t.tap(find.byTooltip('Settings'));
    await t.pumpAndSettle();
    final language = find.byKey(const ValueKey('app-language'));
    await t.ensureVisible(language);
    await t.tap(language);
    await t.pumpAndSettle();
    await t.tap(find.text('Tiếng Việt').last);
    await t.pumpAndSettle();
    expect(saved, 'vi');
    var nav = find.byType(RubicNav);
    expect(
      find.descendant(of: nav, matching: find.text('Trang chủ')),
      findsOneWidget,
    );
    await t.pumpWidget(const SizedBox());
    await t.pumpAndSettle();
    await t.pumpWidget(const RubicApp());
    await t.pumpAndSettle();
    expect(find.text('Chọn bài video'), findsOneWidget);
  });

  test(
    'all English lessons have localized titles, captions and offline speech',
    () async {
      RubicLanguage.current = 'en';
      final lessons = await Lesson.load();
      final timings =
          (jsonDecode(
                    await rootBundle.loadString(
                      'assets/export_voice/timing.json',
                    ),
                  )
                  as Map)
              .cast<String, int>();
      final captions =
          (jsonDecode(
                    await rootBundle.loadString(
                      'assets/export_voice/script.json',
                    ),
                  )
                  as Map)
              .cast<String, String>();
      expect(lessons.first.title, 'White cross');
      expect(lessons.first.chapters.first.title, 'White cross');
      for (final lesson in lessons) {
        expect(lesson.englishTitle, isNotNull);
        expect(lesson.englishDetail, isNotNull);
        final movie = LessonMovie.plan(lesson, timings, lines: captions);
        expect(movie.cues.length, lesson.moves.length + 2);
        for (final cue in movie.cues) {
          final name = cue['file']! as String;
          expect(name, startsWith('en-'));
          expect(captions[name], isNotEmpty);
          expect(
            (await rootBundle.load('assets/export_voice/$name')).lengthInBytes,
            greaterThan(1000),
          );
          expect(
            (await rootBundle.load(
              'assets/voice/${name.replaceFirst('.m4a', '.mp3')}',
            )).lengthInBytes,
            greaterThan(1000),
          );
        }
      }
      RubicLanguage.current = 'vi';
      expect(lessons.first.title, 'Dấu cộng trắng');
      expect(
        LessonMovie.plan(
          lessons.first,
          timings,
          lines: captions,
        ).cues.first['file'],
        'story-open-white-cross.m4a',
      );
      RubicLanguage.current = 'en';
    },
  );
}
