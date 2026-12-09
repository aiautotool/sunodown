import 'dart:convert';
import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:rubic/lesson.dart';
import 'package:rubic/video_export.dart';

void main() {
  test('lesson movies align narration, motion, and verified final state', () {
    final timing =
        (jsonDecode(File('assets/export_voice/timing.json').readAsStringSync())
                as Map)
            .cast<String, int>();
    final lines =
        (jsonDecode(File('assets/export_voice/script.json').readAsStringSync())
                as Map)
            .cast<String, String>();
    final data =
        (jsonDecode(File('assets/lessons.json').readAsStringSync()) as List)
            .cast<Map<String, dynamic>>();
    for (final x in data) {
      final l = Lesson.fromJson(x),
          v = LessonMovie.plan(Lesson.fromJson(x), timing, lines: lines);
      expect(v.shots.length, l.moves.length + 2, reason: l.id);
      expect(v.shots.last.cube.isSolved, isTrue, reason: l.id);
      expect(v.shots.first.start, 0);
      expect(v.shots.last.end, v.duration);
      for (var i = 0; i < v.shots.length; i++) {
        final s = v.shots[i];
        if (i > 0) expect(s.start, v.shots[i - 1].end);
        expect(File('assets/export_voice/${s.voice}').existsSync(), isTrue);
        expect(s.turnAt, s.start + timing[s.voice]! + 100000);
        expect(
          s.caption,
          lines[s.voice],
          reason: "captions match the spoken recorded line",
        );
        if (s.move != null) {
          expect(s.phase(s.turnAt - 1), 0);
          expect(s.phase(s.turnAt + turnUs), 1);
          expect(v.shots[i + 1].cube.stickers, s.cube.turn(s.move!).stickers);
        }
      }
      expect(
        v.frames * usPerSecond / exportFps - v.duration,
        inInclusiveRange(0, usPerSecond / exportFps),
      );
    }
  });
}
