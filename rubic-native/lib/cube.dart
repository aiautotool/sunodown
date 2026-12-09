import 'language.dart';

import 'dart:math' as math;

const faces = 'URFDLB';

typedef Vec = (double, double, double);

extension Vectors on Vec {
  double at(int axis) => switch (axis) {
    0 => $1,
    1 => $2,
    _ => $3,
  };
  Vec plus(Vec v) => ($1 + v.$1, $2 + v.$2, $3 + v.$3);
  Vec times(double k) => ($1 * k, $2 * k, $3 * k);
  double dot(Vec v) => $1 * v.$1 + $2 * v.$2 + $3 * v.$3;
  Vec rotate(int axis, double radians) {
    final c = math.cos(radians), s = math.sin(radians);
    return switch (axis) {
      0 => ($1, $2 * c - $3 * s, $2 * s + $3 * c),
      1 => ($1 * c + $3 * s, $2, -$1 * s + $3 * c),
      _ => ($1 * c - $2 * s, $1 * s + $2 * c, $3),
    };
  }

  Vec quarterTurn(int axis) => switch (axis) {
    0 => ($1, -$3, $2),
    1 => ($3, $2, -$1),
    _ => (-$2, $1, $3),
  };
}

const normals = <Vec>[
  (0, -1, 0),
  (1, 0, 0),
  (0, 0, 1),
  (0, 1, 0),
  (-1, 0, 0),
  (0, 0, -1),
];

class Move {
  final int face, quarter, width;
  const Move(this.face, this.quarter, [this.width = 1]);

  factory Move.parse(String raw) {
    final s = raw.replaceAll('′', "'");
    if (!RegExp(r"^[URFDLB]w?['2]?$").hasMatch(s)) {
      throw FormatException(tx('Nước xoay không hợp lệ', 'Invalid move'), raw);
    }
    return Move(
      faces.indexOf(s[0]),
      s.endsWith('2')
          ? 2
          : s.endsWith("'")
          ? -1
          : 1,
      s.contains('w') ? 2 : 1,
    );
  }

  int get axis => const [1, 0, 2, 1, 0, 2][face];
  int get side => normals[face].at(axis).toInt();
  double get angle => side * quarter * math.pi / 2;
  bool contains(Vec vec, int size) =>
      (vec.at(axis) - side * (size - 1)).abs() < width * 2 - .01;

  Move get inverse => Move(face, quarter == 2 ? 2 : -quarter, width);
  String get notation =>
      faces[face] +
      (width == 2 ? 'w' : '') +
      (quarter == 2
          ? '2'
          : quarter < 0
          ? '′'
          : '');
  String get ascii => notation.replaceAll('′', "'");
  String get speechAsset => 'move-${ascii.replaceAll("'", "-prime")}-plain.mp3';
  String get instruction {
    final viFace = const ['trên', 'phải', 'trước', 'dưới', 'trái', 'sau'][face];
    final enFace = const [
      'top',
      'right',
      'front',
      'bottom',
      'left',
      'back',
    ][face];
    final viTurn = quarter == 2
        ? 'nửa vòng'
        : quarter < 0
        ? '90° ngược chiều kim đồng hồ'
        : '90° theo chiều kim đồng hồ';
    final enTurn = quarter == 2
        ? '180°'
        : quarter < 0
        ? '90° counterclockwise'
        : '90° clockwise';
    return tx('Xoay mặt $viFace $viTurn', 'Turn the $enFace face $enTurn');
  }
}

Vec stickerPosition(int n, int face, int i) {
  final k = (n - 1).toDouble(), x = 2.0 * (i % n) - k, y = 2.0 * (i ~/ n) - k;
  return switch (face) {
    0 => (x, -k, y),
    1 => (k, y, -x),
    2 => (x, y, k),
    3 => (x, k, -y),
    4 => (-k, y, x),
    _ => (-x, y, -k),
  };
}

int stickerIndex(int n, int face, Vec p) {
  final k = (n - 1).toDouble();
  final (x, y, z) = p;
  final (r, c) = switch (face) {
    0 => (z + k, x + k),
    1 => (y + k, k - z),
    2 => (y + k, x + k),
    3 => (k - z, x + k),
    4 => (y + k, z + k),
    _ => (y + k, k - x),
  };
  return face * n * n + r.toInt() ~/ 2 * n + c.toInt() ~/ 2;
}

class RubikCube {
  final int size;
  final String stickers;
  const RubikCube(this.size, this.stickers);
  static final _permutations = <(int, String), List<int>>{};

  factory RubikCube.solved(int size) {
    if (size < 2 || size > 5) throw ArgumentError.value(size);
    return RubikCube(
      size,
      List.generate(6, (f) => faces[f] * (size * size)).join(),
    );
  }
  bool get isSolved => stickers == RubikCube.solved(size).stickers;

  RubikCube turn(Move move) {
    if (move.width == 2 && size < 4)
      throw ArgumentError(
        tx(
          'Xoay rộng chỉ dùng cho khối 4×4 và 5×5.',
          'Wide turns are only available for 4×4 and 5×5 cubes.',
        ),
      );
    final perm = _permutations.putIfAbsent((size, move.ascii), () {
      final n = size, p = List<int>.generate(stickers.length, (i) => i);
      for (var index = 0; index < p.length; index++) {
        final face = index ~/ (n * n);
        var pos = stickerPosition(n, face, index % (n * n)),
            normal = normals[face];
        if (!move.contains(pos, n)) continue;
        final turns = (move.side * move.quarter) % 4;
        for (var k = 0; k < turns; k++) {
          pos = pos.quarterTurn(move.axis);
          normal = normal.quarterTurn(move.axis);
        }
        final f = normals.indexOf(normal);
        p[stickerIndex(n, f, pos)] = index;
      }
      return p;
    });
    return RubikCube(size, perm.map((i) => stickers[i]).join());
  }

  RubikCube apply(Iterable<Move> moves) =>
      moves.fold(this, (cube, move) => cube.turn(move));
  static List<Move> parse(String seq) => seq.trim().isEmpty
      ? []
      : seq.trim().split(RegExp(r'\s+')).map(Move.parse).toList();
  static List<Move> scramble(int size, {math.Random? random, int count = 20}) {
    final rng = random ?? math.Random(), out = <Move>[];
    while (out.length < count) {
      final face = rng.nextInt(6);
      if (out.isNotEmpty && face == out.last.face) continue;
      out.add(Move(face, const [1, -1, 2][rng.nextInt(3)]));
    }
    return out;
  }
}
