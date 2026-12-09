// ignore_for_file: deprecated_member_use
import 'language.dart';

import 'dart:math' as math;

import 'package:flutter/material.dart';

import 'cube.dart';
import 'lesson.dart';

// Rubic web release 78adf474. These Flutter widgets never load web content.
abstract final class RubicDesign {
  static const bg = Color(0xff080e1a);
  static const panel = Color(0xff101c2c);
  static const line = Color(0xff26384c);
  static const cyan = Color(0xff47e8e8);
  static const muted = Color(0xff9baec3);
  static const text = Color(0xffedf5fc);
  static const ink = Color(0xff092633);
  static const button = Color(0xff68e5de);

  static ThemeData theme() {
    final base = ThemeData(
      brightness: Brightness.dark,
      colorScheme: const ColorScheme.dark(
        primary: cyan,
        onPrimary: ink,
        surface: panel,
        onSurface: text,
        secondary: cyan,
        outline: line,
      ),
      scaffoldBackgroundColor: bg,
      useMaterial3: true,
    );
    final shape = RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(13),
    );
    return base.copyWith(
      appBarTheme: const AppBarTheme(
        backgroundColor: bg,
        foregroundColor: text,
        surfaceTintColor: Colors.transparent,
      ),
      textTheme: base.textTheme.apply(bodyColor: text, displayColor: text),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: button,
          foregroundColor: ink,
          minimumSize: const Size(48, 48),
          shape: shape,
          textStyle: const TextStyle(fontWeight: FontWeight.w800),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          backgroundColor: panel,
          foregroundColor: text,
          side: const BorderSide(color: line),
          shape: shape,
          minimumSize: const Size(48, 48),
        ),
      ),
    );
  }
}

class RubicKicker extends StatelessWidget {
  const RubicKicker(this.text, {super.key});
  final String text;
  @override
  Widget build(BuildContext context) => Text(
    text,
    style: const TextStyle(
      color: RubicDesign.cyan,
      fontSize: 10,
      fontWeight: FontWeight.w800,
      letterSpacing: 2,
    ),
  );
}

class RubicHeading extends StatelessWidget {
  const RubicHeading(this.kicker, this.title, this.badge, {super.key});
  final String kicker, title, badge;
  @override
  Widget build(BuildContext context) => Row(
    children: [
      Expanded(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            RubicKicker(kicker),
            const SizedBox(height: 5),
            Text(
              title,
              style: const TextStyle(
                fontSize: 27,
                fontWeight: FontWeight.w800,
                height: 1.05,
                letterSpacing: -.8,
              ),
            ),
          ],
        ),
      ),
      const SizedBox(width: 10),
      Container(
        constraints: const BoxConstraints(minWidth: 55, minHeight: 55),
        alignment: Alignment.center,
        padding: const EdgeInsets.symmetric(horizontal: 9),
        decoration: BoxDecoration(
          color: const Color(0xff142938),
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: const Color(0xff365263)),
        ),
        child: Text(
          badge,
          style: const TextStyle(
            color: RubicDesign.cyan,
            fontSize: 20,
            fontWeight: FontWeight.w800,
          ),
        ),
      ),
    ],
  );
}

class RubicPageBody extends StatelessWidget {
  const RubicPageBody({super.key, required this.children});
  final List<Widget> children;
  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: const BoxDecoration(
      gradient: RadialGradient(
        center: Alignment(0, -.85),
        radius: .82,
        colors: [Color(0xff102c39), RubicDesign.bg],
      ),
    ),
    child: SafeArea(
      top: false,
      bottom: false,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(12, 8, 12, 24),
        children: [
          Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 760),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: children,
              ),
            ),
          ),
        ],
      ),
    ),
  );
}

class RubicNav extends StatelessWidget {
  const RubicNav(this.index, this.onSelect, {super.key});
  final int index;
  final ValueChanged<int> onSelect;
  static List<String> get labels => [
    tx('Trang chủ', 'Home'),
    tx('Hành trình', 'Journey'),
    tx('Luyện tập', 'Practice'),
    tx('Rubik thật', 'Your cube'),
    tx('Thành tích', 'Achievements'),
  ];
  static const icons = [
    Icons.home_outlined,
    Icons.flag_outlined,
    Icons.diamond_outlined,
    Icons.grid_on_rounded,
    Icons.star_rounded,
  ];
  @override
  Widget build(BuildContext context) => Material(
    color: const Color(0xff0d1725),
    child: DecoratedBox(
      decoration: const BoxDecoration(
        border: Border(top: BorderSide(color: RubicDesign.line)),
      ),
      child: SafeArea(
        top: false,
        child: Row(
          children: List.generate(labels.length, (i) {
            final active = index == i;
            final color = active ? RubicDesign.cyan : RubicDesign.muted;
            return Expanded(
              child: Semantics(
                button: true,
                selected: active,
                child: InkWell(
                  onTap: () => onSelect(i),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(
                      vertical: 10,
                      horizontal: 2,
                    ),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(icons[i], color: color, size: 19),
                        const SizedBox(height: 5),
                        Text(
                          labels[i],
                          textAlign: TextAlign.center,
                          maxLines: 2,
                          style: TextStyle(
                            color: color,
                            fontWeight: FontWeight.w700,
                            fontSize: 10,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            );
          }),
        ),
      ),
    ),
  );
}

class RubicHero extends StatelessWidget {
  const RubicHero(this.onOpen, {super.key});
  final VoidCallback onOpen;
  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, box) {
      final compact = box.maxWidth < 336;
      final tablet = box.maxWidth > 550;
      final inset = compact ? 16.0 : 20.0;
      return ClipRRect(
        borderRadius: BorderRadius.circular(22),
        child: DecoratedBox(
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(22),
            border: Border.all(color: const Color(0xff3f6872)),
            gradient: const LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: [Color(0xff174354), Color(0xff121f33)],
            ),
          ),
          child: Stack(
            children: [
              Positioned(
                right: compact
                    ? -19
                    : tablet
                    ? 20
                    : -5,
                top: 19,
                child: IgnorePointer(
                  child: Opacity(
                    opacity: compact ? .18 : .68,
                    child: Transform.rotate(
                      angle: -math.pi / 20,
                      child: SizedBox(
                        width: tablet ? 148 : 94,
                        height: tablet ? 128 : 94,
                        child: const CustomPaint(painter: _WebCubeArt()),
                      ),
                    ),
                  ),
                ),
              ),
              Padding(
                padding: EdgeInsets.all(inset),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Padding(
                      padding: EdgeInsets.only(right: compact ? 0 : 77),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          RubicKicker(
                            tx(
                              'VIDEO 3×3 · BÀI CỔ ĐIỂN',
                              '3×3 VIDEOS · CLASSIC LESSONS',
                            ),
                          ),
                          const SizedBox(height: 7),
                          Text(
                            tx('Học giải theo video', 'Learn with videos'),
                            style: TextStyle(
                              fontSize: 24,
                              fontWeight: FontWeight.w800,
                              height: 1.12,
                            ),
                          ),
                          const SizedBox(height: 8),
                          Text(
                            compact
                                ? tx(
                                    'Chọn mẫu Rubik. Nghe tên công thức và xem cách xoay.',
                                    'Choose a Rubik pattern. Hear the algorithm name and see how to turn.',
                                  )
                                : tx(
                                    'Chọn một mẫu quen thuộc: dấu cộng, chữ L, vạch vàng hay cá vàng. Rubi đọc tên công thức và chỉ đúng tầng cần xoay.',
                                    'Start with a familiar pattern: a cross, an L, a line or Sune. Rubi names the algorithm and highlights the layer to turn.',
                                  ),
                            style: const TextStyle(
                              color: Color(0xffc0d9eb),
                              fontSize: 14,
                              height: 1.43,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 16),
                    FilledButton(
                      key: const ValueKey('home-video-cta'),
                      onPressed: onOpen,
                      style: FilledButton.styleFrom(
                        minimumSize: const Size.fromHeight(56),
                        padding: const EdgeInsets.symmetric(
                          horizontal: 15,
                          vertical: 8,
                        ),
                      ),
                      child: Row(
                        children: [
                          Icon(Icons.play_circle_fill_rounded, size: 18),
                          SizedBox(width: 6),
                          Expanded(
                            child: Text(
                              tx('Chọn bài video', 'Choose a video lesson'),
                              style: TextStyle(fontSize: 16),
                            ),
                          ),
                          Icon(Icons.arrow_forward, size: 18),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      );
    },
  );
}

class _WebCubeArt extends CustomPainter {
  const _WebCubeArt();
  static const top = [
    0xfff9d34f,
    0xff25c77e,
    0xfff9d34f,
    0xfff9d34f,
    0xfff9d34f,
    0xfff4f5fa,
    0xff427df5,
    0xfff9d34f,
    0xfff34b58,
  ];
  static const left = [
    0xff427df5,
    0xff427df5,
    0xfff34b58,
    0xfff4f5fa,
    0xff427df5,
    0xff427df5,
    0xff427df5,
    0xffff963c,
    0xff427df5,
  ];
  static const right = [
    0xfff34b58,
    0xfff34b58,
    0xff25c77e,
    0xfff34b58,
    0xfff34b58,
    0xfff9d34f,
    0xffff963c,
    0xfff34b58,
    0xfff34b58,
  ];
  @override
  void paint(Canvas c, Size size) {
    c.save();
    c.scale(size.width / 160, size.height / 150);
    final line = Paint()
      ..style = PaintingStyle.stroke
      ..color = const Color(0xff101b30)
      ..strokeWidth = 3
      ..strokeJoin = StrokeJoin.round;
    void tile(List<Offset> points, int color) {
      final path = Path()..addPolygon(points, true);
      c.drawPath(path, Paint()..color = Color(color));
      c.drawPath(path, line);
    }

    for (var i = 0; i < 9; i++) {
      final x = (i % 3).toDouble(), y = (i ~/ 3).toDouble();
      final a = 80 + (x - y) * 20, b = 9 + (x + y) * 11;
      tile([
        Offset(a, b),
        Offset(a + 20, b + 11),
        Offset(a, b + 22),
        Offset(a - 20, b + 11),
      ], top[i]);
      final lx = 20 + x * 20, ly = 42 + x * 11 + y * 22;
      tile([
        Offset(lx, ly),
        Offset(lx + 20, ly + 11),
        Offset(lx + 20, ly + 33),
        Offset(lx, ly + 22),
      ], left[i]);
      final rx = 80 + x * 20, ry = 75 - x * 11 + y * 22;
      tile([
        Offset(rx, ry),
        Offset(rx + 20, ry - 11),
        Offset(rx + 20, ry + 11),
        Offset(rx, ry + 22),
      ], right[i]);
    }
    c.restore();
  }

  @override
  bool shouldRepaint(_WebCubeArt oldDelegate) => false;
}

class StickerGrid extends StatelessWidget {
  const StickerGrid({
    super.key,
    required this.size,
    this.stickers,
    this.width = 42,
  });
  final int size;
  final String? stickers;
  final double width;
  static const palette = {
    'U': 0xfff4f5fa,
    'R': 0xfff34b58,
    'F': 0xff25c77e,
    'D': 0xfff9d34f,
    'L': 0xffff963c,
    'B': 0xff427df5,
  };
  @override
  Widget build(BuildContext context) => ExcludeSemantics(
    child: SizedBox.square(
      dimension: width,
      child: GridView.count(
        crossAxisCount: size,
        padding: EdgeInsets.zero,
        physics: const NeverScrollableScrollPhysics(),
        primary: false,
        mainAxisSpacing: 2,
        crossAxisSpacing: 2,
        children: [
          for (var i = 0; i < size * size; i++)
            DecoratedBox(
              decoration: BoxDecoration(
                color: Color(palette[stickers?[i] ?? 'F'] ?? 0xff25c77e),
                borderRadius: BorderRadius.circular(size < 4 ? 2 : 1.3),
              ),
            ),
        ],
      ),
    ),
  );
}

class RubicSizePicker extends StatelessWidget {
  const RubicSizePicker(this.value, this.onSelect, {super.key});
  final int value;
  final ValueChanged<int> onSelect;
  @override
  Widget build(BuildContext context) => Row(
    children: [
      for (var n = 2; n <= 5; n++) ...[
        if (n > 2) const SizedBox(width: 8),
        Expanded(
          child: Semantics(
            selected: n == value,
            child: OutlinedButton(
              onPressed: () => onSelect(n),
              style: OutlinedButton.styleFrom(
                foregroundColor: n == value
                    ? RubicDesign.cyan
                    : RubicDesign.text,
                backgroundColor: n == value
                    ? const Color(0xff16313b)
                    : const Color(0xff17283a),
                side: BorderSide(
                  color: n == value ? RubicDesign.cyan : RubicDesign.line,
                ),
                padding: const EdgeInsets.symmetric(
                  vertical: 10,
                  horizontal: 3,
                ),
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  StickerGrid(size: n, width: 35),
                  const SizedBox(height: 6),
                  Text(
                    '$n×$n',
                    style: const TextStyle(fontWeight: FontWeight.w800),
                  ),
                ],
              ),
            ),
          ),
        ),
      ],
    ],
  );
}

class RubicLessonTile extends StatelessWidget {
  const RubicLessonTile(this.lesson, this.onTap, {super.key});
  final Lesson lesson;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    final index = faces.indexOf(lesson.view) * 9;
    return Material(
      color: const Color(0xff16283b),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(13),
        side: const BorderSide(color: RubicDesign.line),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(11),
          child: Row(
            children: [
              StickerGrid(
                size: 3,
                stickers: lesson.start.stickers.substring(index, index + 9),
              ),
              const SizedBox(width: 11),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      lesson.title,
                      style: const TextStyle(
                        fontWeight: FontWeight.w800,
                        fontSize: 16,
                      ),
                    ),
                    const SizedBox(height: 3),
                    Text(
                      lesson.detail,
                      style: const TextStyle(
                        color: RubicDesign.muted,
                        fontSize: 12,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              const Icon(
                Icons.play_circle_filled_rounded,
                color: RubicDesign.cyan,
                size: 19,
              ),
            ],
          ),
        ),
      ),
    );
  }
}
