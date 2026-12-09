import 'dart:convert';
import 'dart:io';
import 'dart:math';
import 'package:flutter_test/flutter_test.dart';
import 'package:rubic/cube.dart';
import 'package:rubic/lesson.dart';
import 'package:rubic/solver.dart';

void main() {
  test('Dart geometry matches the V4.1 sticker oracle for every size', () {
    final data =
        jsonDecode(File('test/cube_reference.json').readAsStringSync()) as List;
    for (final x in data) {
      final size = x['n'] as int;
      final moves = (x['seq'] as List).cast<String>().map(Move.parse);
      expect(RubikCube.solved(size).apply(moves).stickers, x['end']);
    }
  });
  test('Every move has an inverse and ordinary turns have order four', () {
    for (var size = 2; size <= 5; size++) {
      final c = RubikCube.solved(
        size,
      ).apply(RubikCube.scramble(size, random: Random(size)));
      for (final f in faces.split('')) {
        for (final suffix in ['', if (size >= 4) 'w']) {
          final m = Move.parse(f + suffix);
          expect(c.turn(m).turn(m.inverse).stickers, c.stickers);
          expect(c.apply(List.filled(4, m)).stickers, c.stickers);
        }
      }
    }
  });
  test('All bundled 3×3 lessons reach solved and have their voice cues', () {
    final data =
        jsonDecode(File('assets/lessons.json').readAsStringSync()) as List;
    expect(data, hasLength(12));
    for (final d in data.cast<Map<String, dynamic>>()) {
      final l = Lesson.fromJson(d);
      expect(l.start.apply(l.moves).isSolved, isTrue, reason: l.id);
      expect(
        l.chapters.every((c) => c.index >= 0 && c.index < l.moves.length),
        isTrue,
        reason: l.id,
      );
      for (final f in [
        l.opener,
        l.finisher,
        ...l.moves.map((m) => m.speechAsset),
      ]) {
        expect(
          File('assets/voice/$f').existsSync(),
          isTrue,
          reason: '${l.id}: $f',
        );
      }
    }
  });
  test('Three seeded legal states are solved and rechecked offline', () {
    for (final seed in [2, 8, 13]) {
      final c = RubikCube.solved(
        3,
      ).apply(RubikCube.scramble(3, count: 10, random: Random(seed)));
      expect(
        c.apply(solveThree(c.stickers).map(Move.parse)).isSolved,
        isTrue,
        reason: 'seed $seed',
      );
    }
  });
  test('Invalid facelets are refused before reporting a solution', () {
    final c = RubikCube.solved(3).stickers;
    expect(() => solveThree(c.substring(1)), throwsFormatException);
    final a = c.split('');
    final x = a[7];
    a[7] = a[19];
    a[19] = x;
    expect(() => solveThree(a.join()), throwsFormatException);
  });
}
