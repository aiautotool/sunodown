// ignore_for_file: deprecated_member_use
import 'language.dart';

// Keep the SDK Material library until the separate package is adopted.
import 'dart:math' as math;

import 'package:flutter/material.dart';

import 'cube.dart';

const stickerColors = [
  Color(0xfff5f5fa),
  Color(0xfff25469),
  Color(0xff36cb83),
  Color(0xffffcf46),
  Color(0xffff934e),
  Color(0xff5189f5),
];

class CubeView extends StatefulWidget {
  const CubeView({
    super.key,
    required this.cube,
    this.move,
    this.progress = 0,
    this.prepared,
    this.viewFace = 'F',
  });
  final RubikCube cube;
  final Move? move, prepared;
  final double progress;
  final String viewFace;

  @override
  State<CubeView> createState() => _CubeViewState();
}

class _CubeViewState extends State<CubeView> {
  late double yaw, pitch;
  @override
  void initState() {
    super.initState();
    _camera();
  }

  void _camera() {
    yaw = const ['B', 'L'].contains(widget.viewFace) ? -2.48 : .60;
    pitch = widget.viewFace == 'D' ? .61 : -.59;
  }

  @override
  void didUpdateWidget(CubeView old) {
    super.didUpdateWidget(old);
    if (old.viewFace != widget.viewFace) _camera();
  }

  @override
  Widget build(BuildContext context) => GestureDetector(
    onPanUpdate: (d) => setState(() {
      yaw = (yaw + d.delta.dx * .012) % (2 * math.pi);
      pitch = (pitch - d.delta.dy * .012).clamp(-1.50, 1.50).toDouble();
    }),
    onDoubleTap: () => setState(_camera),
    child: Semantics(
      label: tx(
        'Khối Rubik ${widget.cube.size} nhân ${widget.cube.size}. Kéo để xoay góc nhìn.',
        '${widget.cube.size} by ${widget.cube.size} Rubik cube. Drag to orbit.',
      ),
      child: CustomPaint(
        painter: CubePainter(
          widget.cube,
          yaw,
          pitch,
          widget.move,
          widget.progress,
          widget.prepared,
          fitViewport: true,
        ),
        child: const SizedBox.expand(),
      ),
    ),
  );
}

class CubePainter extends CustomPainter {
  CubePainter(
    this.cube,
    this.yaw,
    this.pitch,
    this.move,
    this.progress,
    this.prepared, {
    this.fitViewport = false,
  });
  final RubikCube cube;
  final double yaw, pitch, progress;
  final bool fitViewport;
  final Move? move, prepared;

  @override
  void paint(Canvas canvas, Size size) {
    final n = cube.size;
    final camera = (
      math.sin(yaw) * math.cos(pitch),
      math.sin(pitch),
      math.cos(yaw) * math.cos(pitch),
    );
    final right = (math.cos(yaw), 0.0, -math.sin(yaw));
    final down = (
      -math.sin(yaw) * math.sin(pitch),
      math.cos(pitch),
      -math.cos(yaw) * math.sin(pitch),
    );
    // A rotated cubie stays inside the same bounding sphere. The projection
    // of that sphere at camera distance 5 fits within 1.85 × extent.
    final edge = size.shortestSide;
    final padding = math.min(12.0, edge * .05);
    final extent = fitViewport
        ? math.max(0.0, edge / 2 - padding) / 1.85
        : edge * .345;
    final center = Offset(
      size.width / 2,
      size.height * (fitViewport ? .5 : .47),
    );
    if (fitViewport) {
      canvas.save();
      canvas.clipRect(Offset.zero & size);
    }
    Offset project(Vec p) {
      final s = extent / n * 5.0 / (5.0 - p.dot(camera) / n);
      return center + Offset(p.dot(right) * s, p.dot(down) * s);
    }

    final shadow = Rect.fromCenter(
      center: center + Offset(0, extent * .96),
      width: extent * 1.7,
      height: extent * .26,
    );
    canvas.drawOval(
      shadow,
      Paint()
        ..color = const Color(0x4d02070e)
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 15),
    );

    final pieces =
        <({double z, Path base, Path inner, Color color, bool mark})>[];
    for (var f = 0; f < 6; f++) {
      final original = normals[f];
      final axes = [0, 1, 2].where((a) => original.at(a) == 0).toList();
      Vec plane(Vec p, int axis, double v) => switch (axis) {
        0 => (p.$1 + v, p.$2, p.$3),
        1 => (p.$1, p.$2 + v, p.$3),
        _ => (p.$1, p.$2, p.$3 + v),
      };
      for (var i = 0; i < n * n; i++) {
        final p = stickerPosition(n, f, i);
        final turn = move, moving = turn != null && turn.contains(p, n);
        final angle = turn == null ? 0.0 : turn.angle * progress;
        Vec rotate(Vec v) => moving ? v.rotate(turn.axis, angle) : v;
        final normal = rotate(original);
        final shell = p.plus(original.times(.99));
        final pos = rotate(shell);
        if (normal.dot(camera.times(5 * n.toDouble()).plus(pos.times(-1))) <= 0)
          continue;
        Path tile(double r) {
          final pts = [(-r, -r), (r, -r), (r, r), (-r, r)]
              .map(
                (e) => project(
                  rotate(plane(plane(shell, axes[0], e.$1), axes[1], e.$2)),
                ),
              )
              .toList();
          final mid = List.generate(
            4,
            (i) => Offset.lerp(pts[i], pts[(i + 1) % 4], .5)!,
          );
          final path = Path()..moveTo(mid[3].dx, mid[3].dy);
          for (var i = 0; i < 4; i++) {
            final a = Offset.lerp(pts[i], mid[(i + 3) % 4], .26)!,
                b = Offset.lerp(pts[i], mid[i], .26)!;
            path.lineTo(a.dx, a.dy);
            path.quadraticBezierTo(pts[i].dx, pts[i].dy, b.dx, b.dy);
          }
          return path..close();
        }

        final raw = stickerColors[faces.indexOf(cube.stickers[f * n * n + i])];
        final shade = (.79 + normal.dot((.35, -.7, .6)) * .17)
            .clamp(.60, 1.0)
            .toDouble();
        pieces.add((
          z: pos.dot(camera),
          base: tile(.985),
          inner: tile(.855),
          color: Color.lerp(Colors.black, raw, shade)!,
          mark: prepared?.contains(p, n) ?? false,
        ));
      }
    }
    pieces.sort((a, b) => a.z.compareTo(b.z));
    for (final p in pieces) {
      canvas.drawPath(p.base, Paint()..color = const Color(0xff060a0f));
      canvas.drawPath(p.inner, Paint()..color = p.color);
      if (p.mark)
        canvas.drawPath(
          p.inner,
          Paint()
            ..color = const Color(0xff92f8df)
            ..strokeWidth = 1.4
            ..style = PaintingStyle.stroke,
        );
    }
    if (fitViewport) canvas.restore();
  }

  @override
  bool shouldRepaint(CubePainter old) =>
      old.cube != cube ||
      old.yaw != yaw ||
      old.pitch != pitch ||
      old.move != move ||
      old.progress != progress ||
      old.fitViewport != fitViewport ||
      old.prepared != prepared;
}
