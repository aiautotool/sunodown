// ignore_for_file: deprecated_member_use
import 'language.dart';

import 'dart:convert';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'cube.dart';
import 'cube_view.dart';
import 'lesson.dart';
import 'platform.dart';

const exportWidth = 432, exportHeight = 768, exportFps = 15;
const usPerSecond = 1000000, aacBlock = 1024, audioHz = 24000;
int audioGrid(int t) =>
    ((t * audioHz + usPerSecond - 1) ~/ usPerSecond + aacBlock - 1) ~/
    aacBlock *
    aacBlock *
    usPerSecond ~/
    audioHz;
const turnUs = 520000;
double smooth(double x) {
  final k = x.clamp(0.0, 1.0).toDouble();
  return k * k * (3 - 2 * k);
}

class VideoShot {
  const VideoShot(
    this.start,
    this.end,
    this.turnAt,
    this.cube,
    this.title,
    this.caption,
    this.beforeView,
    this.view,
    this.move,
    this.voice,
  );
  final int start, end, turnAt;
  final RubikCube cube;
  final String title, caption, beforeView, view;
  final Move? move;
  final String? voice;
  double phase(int time) => move == null ? 0 : smooth((time - turnAt) / turnUs);
}

class LessonMovie {
  const LessonMovie(this.shots, this.duration);
  final List<VideoShot> shots;
  final int duration;
  int get frames => (duration * exportFps + usPerSecond - 1) ~/ usPerSecond;
  List<Map<String, Object>> get cues => [
    for (final s in shots)
      if (s.voice != null) {'file': s.voice!, 'startUs': s.start},
  ];

  factory LessonMovie.plan(
    Lesson lesson,
    Map<String, int> lengths, {
    Map<String, String> lines = const {},
  }) {
    final shots = <VideoShot>[];
    var cube = lesson.start, position = 0, view = lesson.view;
    void shot(
      String title,
      String caption,
      String target, {
      Move? move,
      String? voice,
    }) {
      final cue = RubicLanguage.audioName(
        voice,
      )?.replaceFirst(RegExp(r'\.mp3$'), '.m4a');
      final measured = cue == null ? null : lengths[cue];
      if (cue != null && measured == null)
        throw FormatException(
          tx(
            'Thiếu thời lượng lời đọc: $cue',
            'Missing narration timing: $cue',
          ),
        );
      final speech = measured ?? 1000000, turnAt = position + speech + 100000;
      final end = audioGrid(turnAt + (move == null ? 410000 : turnUs + 180000));
      shots.add(
        VideoShot(
          position,
          end,
          turnAt,
          cube,
          title,
          lines[cue] ?? caption,
          view,
          target,
          move,
          cue,
        ),
      );
      if (move != null) cube = cube.turn(move);
      position = end;
      view = target;
    }

    shot(lesson.title, lesson.detail, view, voice: lesson.opener);
    for (var i = 0; i < lesson.moves.length; i++) {
      final m = lesson.moves[i], face = faces[m.face];
      final v = const ['B', 'L', 'D'].contains(face) ? face : lesson.view;
      shot(
        tx(
          'Nước ${i + 1} / ${lesson.moves.length} · ${m.notation}',
          'Move ${i + 1} / ${lesson.moves.length} · ${m.notation}',
        ),
        m.instruction,
        v,
        move: m,
        voice: m.speechAsset,
      );
    }
    final goal =
        (lesson.id == 'white-cross' || lesson.id.startsWith('white-check-'))
        ? tx('Dấu cộng trắng đã đúng!', 'The white cross is aligned!')
        : tx('Đã hoàn thành!', 'Well done!');
    shot(
      goal,
      tx(
        'Rubic · Học và luyện từng nước',
        'Rubic · Learn and practice one move at a time',
      ),
      view,
      voice: lesson.finisher,
    );
    return LessonMovie(shots, position);
  }
}

class NativeMovieExport {
  static Future<String> run(
    Lesson lesson, {
    required ValueChanged<double> progress,
    required bool Function() cancelled,
  }) async {
    final data =
        jsonDecode(
              await rootBundle.loadString('assets/export_voice/timing.json'),
            )
            as Map;
    final lines =
        jsonDecode(
              await rootBundle.loadString('assets/export_voice/script.json'),
            )
            as Map;
    final movie = LessonMovie.plan(
      lesson,
      data.cast<String, int>(),
      lines: lines.cast<String, String>(),
    );
    if (movie.frames > 2100)
      throw StateError(
        tx(
          'Bài quá dài để xuất trên thiết bị.',
          'This lesson is too long for on-device export.',
        ),
      );
    final channel = NativePlatform.channel;
    try {
      await channel.invokeMethod<void>('videoStart', {
        'width': exportWidth,
        'height': exportHeight,
        'fps': exportFps,
        'durationUs': movie.duration,
        'cues': movie.cues,
      });
      var shotIndex = 0;
      for (var frame = 0; frame < movie.frames; frame++) {
        if (cancelled())
          throw FormatException(
            tx('Đã hủy xuất video.', 'Video export canceled.'),
          );
        final t = (frame * usPerSecond) ~/ exportFps;
        while (shotIndex + 1 < movie.shots.length &&
            t >= movie.shots[shotIndex].end) {
          shotIndex++;
        }
        final shot = movie.shots[shotIndex], rec = ui.PictureRecorder();
        final canvas = Canvas(rec);
        _drawMovie(canvas, shot, t, movie.duration);
        final pic = rec.endRecording();
        try {
          final image = await pic.toImage(exportWidth, exportHeight);
          try {
            final buffer = await image.toByteData(
              format: ui.ImageByteFormat.rawRgba,
            );
            if (buffer == null)
              throw StateError(
                tx(
                  'Không vẽ được khung.',
                  'A video frame could not be rendered.',
                ),
              );
            await channel.invokeMethod<void>(
              'videoFrame',
              buffer.buffer.asUint8List(
                buffer.offsetInBytes,
                buffer.lengthInBytes,
              ),
            );
          } finally {
            image.dispose();
          }
        } finally {
          pic.dispose();
        }
        if (frame % 6 == 0) {
          progress(frame / movie.frames);
          await Future<void>.delayed(Duration.zero);
        }
      }
      if (cancelled())
        throw FormatException(
          tx('Đã hủy xuất video.', 'Video export canceled.'),
        );
      progress(.99);
      final path = await channel.invokeMethod<String>('videoFinish');
      if (path == null || path.isEmpty)
        throw StateError(tx('Thiếu tệp MP4.', 'The MP4 file is missing.'));
      progress(1);
      return path;
    } catch (_) {
      try {
        await channel.invokeMethod<void>('videoCancel');
      } catch (_) {}
      rethrow;
    }
  }

  static Future<void> share(String path) =>
      NativePlatform.channel.invokeMethod<void>('videoShare', path);

  static void _drawMovie(Canvas c, VideoShot s, int t, int total) {
    const rect = Rect.fromLTWH(0, 0, 432, 768);
    c.drawRect(
      rect,
      Paint()
        ..shader = const RadialGradient(
          center: Alignment(0, -.28),
          radius: .9,
          colors: [Color(0xff20455e), Color(0xff0b1527)],
        ).createShader(rect),
    );
    void round(double x, double y, double w, double h, Color color, double r) {
      c.drawRRect(
        RRect.fromRectAndRadius(Rect.fromLTWH(x, y, w, h), Radius.circular(r)),
        Paint()..color = color,
      );
    }

    void text(
      String content,
      double x,
      double y,
      double w,
      double size, {
      Color color = const Color(0xfff1f7fc),
      int lines = 3,
      bool bold = false,
      TextAlign align = TextAlign.left,
    }) {
      final p = TextPainter(
        text: TextSpan(
          text: content,
          style: TextStyle(
            color: color,
            fontSize: size,
            fontWeight: bold ? FontWeight.w800 : FontWeight.w500,
            height: 1.22,
          ),
        ),
        maxLines: lines,
        ellipsis: '…',
        textDirection: TextDirection.ltr,
        textAlign: align,
      )..layout(minWidth: w, maxWidth: w);
      p.paint(c, Offset(x, y));
      p.dispose();
    }

    round(22, 26, 388, 42, const Color(0xff1b3b50), 12);
    text(
      'RUBIC  •  ${s.cube.size}×${s.cube.size}',
      34,
      36,
      360,
      16,
      color: const Color(0xffa7f3e0),
      bold: true,
      lines: 1,
    );
    text(s.title, 24, 88, 384, 26, bold: true, lines: 2);
    const cubePane = Rect.fromLTWH(22, 155, 388, 350);
    double yaw(String f) => const ['B', 'L'].contains(f) ? -2.48 : .60;
    double pitch(String f) => f == 'D' ? .61 : -.59;
    final k = smooth((t - s.start) / 420000);
    c.save();
    c.translate(cubePane.left, cubePane.top);
    CubePainter(
      s.cube,
      yaw(s.beforeView) + (yaw(s.view) - yaw(s.beforeView)) * k,
      pitch(s.beforeView) + (pitch(s.view) - pitch(s.beforeView)) * k,
      s.move,
      s.phase(t),
      s.move != null && t < s.turnAt ? s.move : null,
    ).paint(c, cubePane.size);
    c.restore();
    round(22, 555, 388, 130, const Color(0xff193049), 15);
    text(s.caption, 37, 578, 358, 19, lines: 4);
    round(22, 710, 388, 5, const Color(0xff31506a), 3);
    round(
      22,
      710,
      388 * (t / total).clamp(0.0, 1.0).toDouble(),
      5,
      const Color(0xff79eed2),
      3,
    );
    text(
      'rubic.aiautotool.com',
      22,
      732,
      388,
      12,
      color: const Color(0xffb9cee0),
      align: TextAlign.center,
      lines: 1,
    );
  }
}

class ExportPage extends StatefulWidget {
  const ExportPage({super.key, required this.lesson});
  final Lesson lesson;
  @override
  State<ExportPage> createState() => _ExportPageState();
}

class _ExportPageState extends State<ExportPage> with WidgetsBindingObserver {
  var progress = 0.0, cancelled = false;
  String? file, error;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) run();
    });
  }

  @override
  void dispose() {
    cancelled = true;
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState s) {
    if (s == AppLifecycleState.paused && file == null) cancelled = true;
  }

  Future<void> run() async {
    try {
      final path = await NativeMovieExport.run(
        widget.lesson,
        progress: (p) {
          if (mounted) setState(() => progress = p);
        },
        cancelled: () => cancelled,
      );
      if (mounted && !cancelled) setState(() => file = path);
    } catch (e) {
      if (mounted)
        setState(
          () => error = cancelled
              ? tx('Đã hủy.', 'Canceled.')
              : e is PlatformException
              ? e.message ?? tx('Chưa thể ghi MP4.', 'Could not save the MP4.')
              : e.toString(),
        );
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(tx('Xuất video Rubic', 'Export Rubic video'))),
    body: SafeArea(
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              widget.lesson.title,
              style: Theme.of(context).textTheme.titleLarge,
            ),
            const SizedBox(height: 12),
            if (file != null) ...[
              Text(
                tx(
                  'Video MP4 đã ghi xong trên thiết bị.',
                  'The MP4 video is ready on this device.',
                ),
              ),
              const SizedBox(height: 12),
              FilledButton.icon(
                icon: const Icon(Icons.share_outlined),
                label: Text(
                  tx('Mở menu lưu hoặc chia sẻ', 'Save or share video'),
                ),
                onPressed: () async {
                  try {
                    await NativeMovieExport.share(file!);
                  } catch (_) {
                    if (mounted)
                      ScaffoldMessenger.of(context).showSnackBar(
                        SnackBar(
                          content: Text(
                            tx(
                              'Không mở được menu lưu/chia sẻ.',
                              'Could not open the save or share menu.',
                            ),
                          ),
                        ),
                      );
                  }
                },
              ),
            ] else if (error != null)
              Text(error!)
            else ...[
              Text(
                tx(
                  'Đang dựng khối 3D và ghép lời đọc ngoại tuyến. Giữ Rubic hiển thị đến khi xong.',
                  'Rendering the 3D cube and adding offline narration. Keep Rubic open until the export finishes.',
                ),
              ),
              const SizedBox(height: 16),
              LinearProgressIndicator(value: progress),
              const SizedBox(height: 6),
              Text('${(progress * 100).floor()}%'),
              TextButton(
                onPressed: cancelled
                    ? null
                    : () => setState(() => cancelled = true),
                child: Text(tx('Hủy xuất', 'Cancel export')),
              ),
            ],
          ],
        ),
      ),
    ),
  );
}
