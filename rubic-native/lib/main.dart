// ignore_for_file: deprecated_member_use
// Keep the SDK Material library until the separate package is adopted.
import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import 'cube.dart';
import 'camera_scan.dart';
import 'scan_color.dart';
import 'cube_view.dart';
import 'lesson.dart';
import 'platform.dart';
import 'solver.dart';
import 'video_export.dart';

void main() => runApp(const RubicApp());

class RubicApp extends StatefulWidget {
  const RubicApp({super.key});
  @override
  State<RubicApp> createState() => _RubicAppState();
}

class _RubicAppState extends State<RubicApp> with WidgetsBindingObserver {
  var keepScreen = true;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    unawaited(NativePlatform.screen(true));
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    unawaited(NativePlatform.screen(false));
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState s) {
    unawaited(
      NativePlatform.screen(s == AppLifecycleState.resumed && keepScreen),
    );
    if (s != AppLifecycleState.resumed) unawaited(NativePlatform.stop());
  }

  @override
  Widget build(BuildContext c) => MaterialApp(
    title: 'Rubic',
    debugShowCheckedModeBanner: false,
    theme: ThemeData(
      brightness: Brightness.dark,
      useMaterial3: true,
      colorScheme: ColorScheme.fromSeed(
        seedColor: const Color(0xff5ce7cf),
        brightness: Brightness.dark,
      ),
      scaffoldBackgroundColor: const Color(0xff101925),
    ),
    home: HomePage(
      keepScreen: keepScreen,
      onKeep: (v) {
        setState(() => keepScreen = v);
        unawaited(NativePlatform.screen(v));
      },
    ),
  );
}

class HomePage extends StatefulWidget {
  const HomePage({super.key, required this.keepScreen, required this.onKeep});
  final bool keepScreen;
  final ValueChanged<bool> onKeep;
  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> {
  late final Future<List<Lesson>> lessons = Lesson.load();
  var size = 3;
  void open(Widget page) =>
      Navigator.of(context).push(MaterialPageRoute(builder: (_) => page));

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: const Text('RUBIC.'),
      actions: [
        IconButton(
          tooltip: 'Cài đặt',
          icon: const Icon(Icons.settings_outlined),
          onPressed: () {
            showModalBottomSheet<void>(
              context: context,
              builder: (context) {
                var v = widget.keepScreen;
                return StatefulBuilder(
                  builder: (c, refresh) => SafeArea(
                    child: SwitchListTile(
                      title: const Text('Giữ màn hình sáng'),
                      subtitle: const Text('Chỉ trong lúc đang dùng Rubic'),
                      value: v,
                      onChanged: (on) {
                        refresh(() => v = on);
                        widget.onKeep(on);
                      },
                    ),
                  ),
                );
              },
            );
          },
        ),
      ],
    ),
    body: SafeArea(
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 32),
        children: [
          Card(
            color: const Color(0xff183640),
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    'Học giải Rubik 3D',
                    style: Theme.of(context).textTheme.headlineSmall,
                  ),
                  const SizedBox(height: 4),
                  const Text(
                    'Nghe lời hướng dẫn tiếng Việt và tập theo từng nước.',
                  ),
                  const SizedBox(height: 10),
                  SizedBox(
                    height: 142,
                    child: CubeView(cube: RubikCube.solved(3)),
                  ),
                  FilledButton.icon(
                    onPressed: () => open(LibraryPage(lessons)),
                    icon: const Icon(Icons.play_lesson),
                    label: const Text('Chọn bài học 3×3'),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          Text('Chơi tự do', style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: 6),
          Wrap(
            spacing: 6,
            children: [2, 3, 4, 5]
                .map(
                  (n) => ChoiceChip(
                    label: Text('$n×$n'),
                    selected: n == size,
                    onSelected: (_) => setState(() => size = n),
                  ),
                )
                .toList(),
          ),
          OutlinedButton.icon(
            icon: const Icon(Icons.view_in_ar),
            label: Text('Mở khối $size×$size'),
            onPressed: () => open(CubePage(size: size)),
          ),
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: const Icon(Icons.document_scanner_outlined),
            title: const Text('Quét sáu mặt Rubik'),
            subtitle: const Text('Chụp và rà màu trên thiết bị'),
            trailing: const Icon(Icons.chevron_right),
            onTap: () async {
              final result = await Navigator.of(context).push<ColorReview>(
                MaterialPageRoute(builder: (_) => const CameraScanPage()),
              );
              if (mounted && result != null) open(ImportPage(review: result));
            },
          ),
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: const Icon(Icons.palette_outlined),
            title: const Text('Nhập màu khối thật'),
            subtitle: const Text('Giải 3×3 trực tiếp trên thiết bị'),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => open(const ImportPage()),
          ),
        ],
      ),
    ),
  );
}

class LibraryPage extends StatelessWidget {
  const LibraryPage(this.lessons, {super.key});
  final Future<List<Lesson>> lessons;
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Học theo hình')),
    body: FutureBuilder<List<Lesson>>(
      future: lessons,
      builder: (context, s) {
        if (s.hasError)
          return const Center(child: Text('Không mở được thư viện bài học.'));
        if (!s.hasData) return const Center(child: CircularProgressIndicator());
        return ListView(
          padding: const EdgeInsets.fromLTRB(12, 8, 12, 24),
          children: [
            for (final l in s.data!)
              Card(
                child: ListTile(
                  leading: CircleAvatar(
                    backgroundColor: const Color(0xff203849),
                    child: Icon(
                      l.id.contains('fish')
                          ? Icons.lightbulb_outline
                          : Icons.grid_view_rounded,
                    ),
                  ),
                  title: Text(l.title),
                  subtitle: Text(l.detail),
                  trailing: const Icon(Icons.play_circle_outline),
                  onTap: () => Navigator.of(context).push(
                    MaterialPageRoute(
                      builder: (_) => CubePage(size: 3, lesson: l),
                    ),
                  ),
                ),
              ),
          ],
        );
      },
    ),
  );
}

class CubePage extends StatefulWidget {
  const CubePage({super.key, required this.size, this.lesson});
  final int size;
  final Lesson? lesson;
  @override
  State<CubePage> createState() => _CubePageState();
}

class _CubePageState extends State<CubePage>
    with SingleTickerProviderStateMixin, WidgetsBindingObserver {
  late RubikCube cube = widget.lesson?.start ?? RubikCube.solved(widget.size);
  late final AnimationController anim;
  final history = <Move>[];
  Move? turning;
  int cursor = 0, epoch = 0;
  bool running = false, practice = false, muted = false, showBefore = false;
  List<RubikCube> get snapshots {
    final l = widget.lesson!;
    final state = [l.start];
    for (final m in l.moves) state.add(state.last.turn(m));
    return state;
  }

  String get view {
    if (widget.lesson == null) return 'F';
    if (cursor >= widget.lesson!.moves.length) return widget.lesson!.view;
    final face = faces[widget.lesson!.moves[cursor].face];
    return const ['B', 'L', 'D'].contains(face) ? face : widget.lesson!.view;
  }

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    anim = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 380),
    );
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && !muted)
        unawaited(NativePlatform.voice(widget.lesson?.opener));
    });
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    epoch++;
    anim.dispose();
    unawaited(NativePlatform.stop());
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState s) {
    if (s != AppLifecycleState.resumed && running) pause();
  }

  Future<bool> rotate(Move m, {bool remember = false}) async {
    if (turning != null || !mounted) return false;
    setState(() {
      turning = m;
      showBefore = false;
    });
    anim.duration = Duration(milliseconds: m.quarter == 2 ? 520 : 360);
    try {
      await anim.forward(from: 0).orCancel;
    } on TickerCanceled {
      return false;
    }
    if (!mounted) return false;
    setState(() {
      cube = cube.turn(m);
      turning = null;
      if (remember) history.add(m);
    });
    return true;
  }

  Future<void> next({int? autoplay}) async {
    final l = widget.lesson;
    if (l == null || cursor >= l.moves.length || turning != null) return;
    final thisStep = cursor, m = l.moves[cursor];
    if (!muted) {
      final wait = await NativePlatform.voice(m.speechAsset);
      if (autoplay != null && wait > 0)
        await Future<void>.delayed(Duration(milliseconds: wait));
    }
    if (!mounted || cursor != thisStep || autoplay != null && autoplay != epoch)
      return;
    if (await rotate(m) && mounted) {
      setState(() => cursor++);
      if (cursor == l.moves.length && !muted)
        unawaited(NativePlatform.voice(l.finisher));
    }
  }

  void pause() {
    epoch++;
    if (mounted) setState(() => running = false);
    unawaited(NativePlatform.stop());
  }

  Future<void> play() async {
    if (running) {
      pause();
      return;
    }
    if (turning != null || widget.lesson == null) return;
    if (cursor == widget.lesson!.moves.length) jump(0);
    final run = ++epoch;
    setState(() => running = true);
    while (mounted && run == epoch && cursor < widget.lesson!.moves.length) {
      await next(autoplay: run);
      await Future<void>.delayed(const Duration(milliseconds: 160));
    }
    if (mounted && run == epoch) setState(() => running = false);
  }

  void jump(int i) {
    if (turning != null) return;
    pause();
    setState(() {
      cursor = i;
      cube = snapshots[i];
      showBefore = false;
    });
  }

  void shuffle() {
    if (turning != null) return;
    setState(() {
      history
        ..clear()
        ..addAll(RubikCube.scramble(widget.size));
      cube = RubikCube.solved(widget.size).apply(history);
    });
  }

  Future<void> undo() async {
    if (history.isEmpty || turning != null) return;
    if (await rotate(history.last.inverse) && mounted)
      setState(() => history.removeLast());
  }

  @override
  Widget build(BuildContext c) {
    final l = widget.lesson;
    final length = l?.moves.length ?? 0,
        complete = l != null && cursor == length;
    final visual = showBefore && cursor > 0 ? snapshots[cursor - 1] : cube;
    final nextMove = l != null && !complete ? l.moves[cursor] : null;
    return Scaffold(
      appBar: AppBar(
        title: Text(l?.title ?? 'Khối ${widget.size}×${widget.size}'),
        actions: [
          if (l != null && l.moves.isNotEmpty)
            IconButton(
              tooltip: 'Xuất MP4',
              icon: const Icon(Icons.video_file_outlined),
              onPressed: turning != null
                  ? null
                  : () {
                      pause();
                      Navigator.of(context).push(
                        MaterialPageRoute(
                          builder: (_) => ExportPage(lesson: l),
                        ),
                      );
                    },
            ),
          if (l != null)
            IconButton(
              tooltip: muted ? 'Bật lời đọc' : 'Tắt lời đọc',
              icon: Icon(muted ? Icons.volume_off : Icons.volume_up),
              onPressed: () {
                setState(() => muted = !muted);
                if (muted) unawaited(NativePlatform.stop());
              },
            ),
        ],
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(14),
          children: [
            SizedBox(
              height: 325,
              child: DecoratedBox(
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(20),
                  gradient: const RadialGradient(
                    colors: [Color(0xff234352), Color(0xff101b2c)],
                  ),
                ),
                child: AnimatedBuilder(
                  animation: anim,
                  builder: (c, _) => CubeView(
                    cube: visual,
                    move: turning,
                    progress: Curves.easeInOut.transform(anim.value),
                    prepared: practice && turning == null && !showBefore
                        ? nextMove
                        : null,
                    viewFace: view,
                  ),
                ),
              ),
            ),
            const SizedBox(height: 8),
            const Text(
              'Kéo để xem các mặt · Chạm hai lần để về góc ban đầu',
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 12),
            if (l == null) ...[
              Wrap(
                spacing: 6,
                runSpacing: 4,
                children: [
                  for (final face in faces.split(''))
                    for (final suffix in ['', '′'])
                      OutlinedButton(
                        onPressed: turning != null
                            ? null
                            : () => rotate(
                                Move.parse(face + suffix),
                                remember: true,
                              ),
                        child: Text(face + suffix),
                      ),
                ],
              ),
              const SizedBox(height: 8),
              Wrap(
                spacing: 7,
                children: [
                  FilledButton(
                    onPressed: turning == null ? shuffle : null,
                    child: const Text('Xáo trộn'),
                  ),
                  OutlinedButton(
                    onPressed: turning == null && history.isNotEmpty
                        ? undo
                        : null,
                    child: const Text('Lùi một nước'),
                  ),
                  TextButton(
                    onPressed: turning == null
                        ? () {
                            setState(() {
                              history.clear();
                              cube = RubikCube.solved(widget.size);
                            });
                          }
                        : null,
                    child: const Text('Về khối đã giải'),
                  ),
                ],
              ),
            ] else ...[
              LinearProgressIndicator(value: length == 0 ? 1 : cursor / length),
              const SizedBox(height: 8),
              Text(
                complete
                    ? 'Đã hoàn thành'
                    : 'Nước ${cursor + 1}/$length · ${nextMove!.notation}',
                style: Theme.of(c).textTheme.titleLarge,
              ),
              if (!complete) Text(nextMove!.instruction),
              if (l.chapters.isNotEmpty)
                Wrap(
                  spacing: 5,
                  children: [
                    for (final chapter in l.chapters)
                      ActionChip(
                        label: Text(chapter.title),
                        onPressed: turning != null
                            ? null
                            : () => jump(chapter.index),
                      ),
                  ],
                ),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('Tập theo từng nước'),
                subtitle: const Text(
                  'Chỉ xoay tầng được viền, rồi so với khối thật.',
                ),
                value: practice,
                onChanged: (v) {
                  pause();
                  setState(() => practice = v);
                },
              ),
              Wrap(
                spacing: 7,
                runSpacing: 6,
                children: [
                  if (!practice)
                    FilledButton.icon(
                      onPressed: turning != null && !running ? null : play,
                      icon: Icon(running ? Icons.pause : Icons.play_arrow),
                      label: Text(running ? 'Tạm dừng' : 'Phát từng bước'),
                    ),
                  if (!complete)
                    OutlinedButton(
                      onPressed: turning != null || running
                          ? null
                          : () => next(),
                      child: Text(practice ? 'Xem nước này' : 'Nước tiếp theo'),
                    ),
                  OutlinedButton(
                    onPressed: cursor > 0 && turning == null
                        ? () => jump(cursor - 1)
                        : null,
                    child: const Text('Lùi'),
                  ),
                  if (cursor > 0)
                    TextButton(
                      onPressed: turning == null && !running
                          ? () => setState(() => showBefore = !showBefore)
                          : null,
                      child: Text(showBefore ? 'Xem sau' : 'Xem trước'),
                    ),
                  if (complete)
                    TextButton(
                      onPressed: () => jump(0),
                      child: const Text('Tập lại'),
                    ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class ImportPage extends StatefulWidget {
  const ImportPage({super.key, this.review});
  final ColorReview? review;
  @override
  State<ImportPage> createState() => _ImportPageState();
}

class _ImportPageState extends State<ImportPage> {
  late final cells = (widget.review?.facelets ?? RubikCube.solved(3).stickers)
      .split('');
  late final uncertain = {...?widget.review?.uncertain};
  var face = 0, color = 0;
  bool busy = false;
  String? error;
  final colors = const ['Trắng', 'Đỏ', 'Xanh lá', 'Vàng', 'Cam', 'Xanh dương'];

  Future<void> solve() async {
    setState(() {
      busy = true;
      error = null;
    });
    final s = cells.join();
    try {
      final seq = await compute(solveThree, s);
      if (!mounted) return;
      if (seq.isEmpty) {
        setState(() => error = 'Khối này đã giải xong.');
        return;
      }
      await Navigator.of(context).push(
        MaterialPageRoute(
          builder: (_) => CubePage(
            size: 3,
            lesson: Lesson(
              id: 'manual',
              title: 'Giải khối của bạn',
              detail: 'Lời giải xác minh trên thiết bị',
              start: RubikCube(3, s),
              moves: seq.map(Move.parse).toList(),
            ),
          ),
        ),
      );
    } catch (e) {
      if (mounted)
        setState(
          () => error = e is FormatException
              ? e.message
              : 'Không giải được khối này. Kiểm tra sáu mặt rồi thử lại.',
        );
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: Text(
        widget.review == null ? 'Nhập màu 3×3' : 'Kiểm tra màu đã quét',
      ),
    ),
    body: SafeArea(
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          const Text(
            'Giữ trắng ở trên, xanh lá phía trước. Chọn từng mặt theo tâm, rồi tô đủ 54 ô. Vị trí tâm luôn cố định.',
          ),
          if (widget.review != null)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Text(
                widget.review!.centersTooClose
                    ? 'Một số màu tâm trông giống nhau. Kiểm tra tất cả hoặc quay lại chụp ở nơi đủ sáng.'
                    : 'Hãy so sáu mặt với khối thật. Viền vàng đánh dấu ô chưa chắc màu.',
              ),
            ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 6,
            children: [
              for (var i = 0; i < 6; i++)
                ChoiceChip(
                  label: Text('${faces[i]} · ${colors[i]}'),
                  selected: face == i,
                  onSelected: busy ? null : (_) => setState(() => face = i),
                ),
            ],
          ),
          const SizedBox(height: 10),
          Center(
            child: SizedBox(
              width: 240,
              height: 240,
              child: GridView.count(
                physics: const NeverScrollableScrollPhysics(),
                crossAxisCount: 3,
                crossAxisSpacing: 5,
                mainAxisSpacing: 5,
                children: [
                  for (var i = 0; i < 9; i++)
                    Semantics(
                      label:
                          'Ô ${i + 1}: ${colors[faces.indexOf(cells[face * 9 + i])]}',
                      child: FilledButton(
                        style: FilledButton.styleFrom(
                          backgroundColor:
                              stickerColors[faces.indexOf(cells[face * 9 + i])],
                          disabledBackgroundColor:
                              stickerColors[faces.indexOf(cells[face * 9 + i])],
                          foregroundColor: Colors.black,
                          disabledForegroundColor: Colors.black,
                          side: uncertain.contains(face * 9 + i)
                              ? const BorderSide(
                                  color: Color(0xffffd54f),
                                  width: 3,
                                )
                              : null,
                        ),
                        onPressed: i == 4 || busy
                            ? null
                            : () => setState(() {
                                cells[face * 9 + i] = faces[color];
                                uncertain.remove(face * 9 + i);
                              }),
                        child: Text(i == 4 ? 'Tâm' : ''),
                      ),
                    ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 10),
          Wrap(
            spacing: 6,
            children: [
              for (var i = 0; i < 6; i++)
                ChoiceChip(
                  label: Text(colors[i]),
                  avatar: CircleAvatar(backgroundColor: stickerColors[i]),
                  selected: color == i,
                  onSelected: busy ? null : (_) => setState(() => color = i),
                ),
            ],
          ),
          const SizedBox(height: 10),
          if (error != null)
            Text(
              error!,
              style: TextStyle(color: Theme.of(context).colorScheme.error),
            ),
          FilledButton(
            onPressed: busy ? null : solve,
            child: Text(busy ? 'Đang tính trên thiết bị…' : 'Kiểm tra và giải'),
          ),
        ],
      ),
    ),
  );
}
