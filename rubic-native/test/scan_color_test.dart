import 'package:image/image.dart' as img;
import 'package:flutter_test/flutter_test.dart';
import 'package:rubic/cube.dart';
import 'package:rubic/scan_color.dart';

void main() {
  const rgb = <Rgb>[
    (238, 240, 238),
    (231, 40, 48),
    (28, 158, 65),
    (241, 212, 33),
    (231, 110, 21),
    (36, 88, 220),
  ];
  test(
    'six calibrated centers recover all 54 stickers of a legal scramble',
    () {
      final cube = RubikCube.solved(3).apply(RubikCube.parse("F R U B2 D' L"));
      final samples = List.generate(
        6,
        (f) => List.generate(9, (i) {
          final color = rgb[faces.indexOf(cube.stickers[9 * f + i])];
          return (color.$1 + i % 3, color.$2 + i % 5, color.$3 + i % 4);
        }),
      );
      final r = assignFaceColors(samples);
      expect(r.facelets, cube.stickers);
      expect(r.uncertain, isEmpty);
      expect(r.centersTooClose, isFalse);
    },
  );
  test(
    'washed-out capture is uncertain, never trusted solely by color quota',
    () {
      final r = assignFaceColors(
        List.generate(6, (_) => List.filled(9, (120, 120, 120))),
      );
      expect(r.uncertain, hasLength(48));
      expect(r.centersTooClose, isTrue);
      for (final f in faces.split('')) {
        expect(r.facelets.split('').where((c) => c == f), hasLength(9));
      }
    },
  );
  test(
    'center grid samples nine color patches from a decoded native image',
    () {
      final frame = img.Image(width: 400, height: 600);
      const pixels = [
        (230, 233, 228),
        (207, 42, 50),
        (30, 172, 85),
        (244, 211, 45),
        (230, 100, 24),
        (40, 90, 204),
        (230, 233, 228),
        (207, 42, 50),
        (30, 172, 85),
      ];
      for (var y = 160; y < 440; y++) {
        for (var x = 60; x < 340; x++) {
          final col = ((x - 60) * 3) ~/ 280, row = ((y - 160) * 3) ~/ 280;
          final color = pixels[row * 3 + col];
          frame.setPixelRgb(x, y, color.$1, color.$2, color.$3);
        }
      }
      expect(sampleCubeFace(img.encodePng(frame)), pixels);
    },
  );
  test('rotation preserves the center and maps corners clockwise', () {
    final a = List<Rgb>.generate(9, (i) => (i, 0, 0));
    expect(rotateSample(a).map((x) => x.$1), [6, 3, 0, 7, 4, 1, 8, 5, 2]);
    expect(rotateSample(rotateSample(rotateSample(rotateSample(a)))), a);
  });
}
