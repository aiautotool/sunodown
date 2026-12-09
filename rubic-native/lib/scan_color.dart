import 'language.dart';

import 'dart:math' as math;
import 'dart:typed_data';

import 'package:image/image.dart' as img;

import 'cube.dart';

typedef Rgb = (int, int, int);

const gridFraction = .70;
List<Rgb> sampleCubeFace(Uint8List bytes) {
  final raw = img.decodeImage(bytes);
  if (raw == null)
    throw FormatException(
      tx('Ảnh không đọc được.', 'The photo could not be read.'),
    );
  final photo = img.bakeOrientation(raw);
  final size = math.min(photo.width, photo.height) * gridFraction;
  final cell = size / 3;
  final startX = (photo.width - size) / 2, startY = (photo.height - size) / 2;
  return List.generate(9, (i) {
    final cx = (startX + (i % 3 + .5) * cell).round(),
        cy = (startY + (i ~/ 3 + .5) * cell).round();
    final channels = List.generate(3, (_) => <int>[]);
    final step = math.max(1, (cell * .04).round());
    for (var y = -3; y <= 3; y++) {
      for (var x = -3; x <= 3; x++) {
        final p = photo.getPixel(cx + x * step, cy + y * step);
        channels[0].add(p.r.toInt());
        channels[1].add(p.g.toInt());
        channels[2].add(p.b.toInt());
      }
    }
    for (final a in channels) {
      a.sort();
    }
    return (channels[0][24], channels[1][24], channels[2][24]);
  });
}

List<Rgb> rotateSample(List<Rgb> row) =>
    List.generate(9, (i) => row[(2 - i % 3) * 3 + i ~/ 3]);

Vec _lab(Rgb rgb) {
  double linear(int value) {
    final t = value / 255;
    return t <= .04045
        ? t / 12.92
        : math.pow((t + .055) / 1.055, 2.4).toDouble();
  }

  final r = linear(rgb.$1), g = linear(rgb.$2), b = linear(rgb.$3);
  final x = (r * .4124564 + g * .3575761 + b * .1804375) / .95047;
  final y = r * .2126729 + g * .7151522 + b * .0721750;
  final z = (r * .0193339 + g * .1191920 + b * .9503041) / 1.08883;
  double f(double t) =>
      t > .008856 ? math.pow(t, 1 / 3).toDouble() : 7.787 * t + 16 / 116;
  return (116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z)));
}

double _distance(Vec a, Vec b) {
  final l = (a.$1 - b.$1) * .48, x = a.$2 - b.$2, y = a.$3 - b.$3;
  return math.sqrt(l * l + x * x + y * y);
}

class ColorReview {
  const ColorReview(this.facelets, this.uncertain, this.centersTooClose);
  final String facelets;
  final List<int> uncertain;
  final bool centersTooClose;
}

/// Minimum-cost assignment, with an equal quota of eight non-center stickers per color.
ColorReview assignFaceColors(List<List<Rgb>> images) {
  if (images.length != 6 || images.any((a) => a.length != 9))
    throw ArgumentError(
      tx('Cần chụp đủ sáu mặt.', 'Capture all six faces first.'),
    );
  final all = images.expand((a) => a).map(_lab).toList();
  final centers = List.generate(6, (i) => all[9 * i + 4]);
  final free = List.generate(54, (i) => i).where((i) => i % 9 != 4).toList();
  final n = free.length;
  var close = false;
  for (var i = 0; i < 6; i++)
    for (var j = 0; j < i; j++) {
      if (_distance(centers[i], centers[j]) < 13) close = true;
    }
  final costs = free
      .map((i) => centers.map((c) => _distance(all[i], c)).toList())
      .toList();
  final u = List<double>.filled(n + 1, 0), v = List<double>.filled(n + 1, 0);
  final parent = List<int>.filled(n + 1, 0), way = List<int>.filled(n + 1, 0);
  for (var i = 1; i <= n; i++) {
    parent[0] = i;
    var j0 = 0;
    final min = List<double>.filled(n + 1, double.infinity),
        used = List<bool>.filled(n + 1, false);
    do {
      used[j0] = true;
      final i0 = parent[j0];
      var step = double.infinity, j1 = 0;
      for (var j = 1; j <= n; j++) {
        if (used[j]) continue;
        final cost = costs[i0 - 1][(j - 1) ~/ 8];
        final cur = cost * cost - u[i0] - v[j];
        if (cur < min[j]) {
          min[j] = cur;
          way[j] = j0;
        }
        if (min[j] < step) {
          step = min[j];
          j1 = j;
        }
      }
      for (var j = 0; j <= n; j++) {
        if (used[j]) {
          u[parent[j]] += step;
          v[j] -= step;
        } else {
          min[j] -= step;
        }
      }
      j0 = j1;
    } while (parent[j0] != 0);
    do {
      final j1 = way[j0];
      parent[j0] = parent[j1];
      j0 = j1;
    } while (j0 != 0);
  }
  final colors = List.generate(54, (i) => faces[i ~/ 9]), uncertain = <int>[];
  for (var j = 1; j <= n; j++) {
    final row = parent[j] - 1, f = (j - 1) ~/ 8;
    colors[free[row]] = faces[f];
    final ranked = [...costs[row]]..sort();
    if (costs[row][f] > ranked[0] + 1 ||
        ranked[0] > 29 ||
        ranked[1] - ranked[0] < 6)
      uncertain.add(free[row]);
  }
  return ColorReview(colors.join(), uncertain, close);
}
