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
import 'web_design.dart';

void main() => runApp(const RubicApp());

class RubicApp extends StatefulWidget {
  const RubicApp({super.key, this.lessonSource = Lesson.load});
  final Future<List<Lesson>> Function() lessonSource;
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
    theme: RubicDesign.theme(),
    home: HomePage(
      lessonSource: widget.lessonSource,
      keepScreen: keepScreen,
      onKeep: (v) {
        setState(() => keepScreen = v);
        unawaited(NativePlatform.screen(v));
      },
    ),
  );
}

class HomePage extends StatefulWidget {
  const HomePage({
    super.key,
    required this.keepScreen,
    required this.onKeep,
    required this.lessonSource,
  });
  final Future<List<Lesson>> Function() lessonSource;
  final bool keepScreen;
  final ValueChanged<bool> onKeep;
  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> {
  static const groups = <String, List<String>>{
    'Luyện lỗi thường gặp': [
      'white-check-a',
      'white-check-b',
      'yellow-l-orient',
    ],
    'Hai tầng đầu': ['white-cross', 'white-layer', 'middle'],
    'Dấu cộng vàng': [
      'yellow-cross-dot',
      'yellow-cross-el',
      'yellow-cross-line',
    ],
    'Cá vàng và bước cuối': ['fish', 'fish-mirror', 'last-permutation'],
  };
  late final Future<List<Lesson>> lessons = widget.lessonSource();
  final seen = <String>{};
  int size = 3, tab = 0, recallRound = 0;
  bool library = false, recall = false;
  String? recallChoice;
  void open(Widget page) =>
      Navigator.of(context).push(MaterialPageRoute(builder: (_) => page));

  void select(int i) => setState(() {
    tab = i;
    library = false;
    recall = false;
    recallChoice = null;
  });

  void openLibrary() => setState(() {
    tab = 0;
    library = true;
    recall = false;
    recallChoice = null;
  });

  void runLesson(Lesson l, {bool practice = false}) => open(
    CubePage(
      size: 3,
      lesson: l,
      startPractice: practice,
      onCompleted: () {
        if (mounted && !seen.contains(l.id)) setState(() => seen.add(l.id));
      },
    ),
  );

  Future<void> scan() async {
    final result = await Navigator.of(context).push<ScanResult>(
      MaterialPageRoute<ScanResult>(builder: (_) => const CameraScanPage()),
    );
    if (mounted && result != null) open(ImportPage(review: result.review));
  }

  Widget tools() => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      FilledButton.icon(
        onPressed: scan,
        icon: const Icon(Icons.document_scanner_outlined),
        label: const Text('Quét sáu mặt Rubik'),
      ),
      const SizedBox(height: 8),
      OutlinedButton.icon(
        onPressed: () => open(const ImportPage()),
        icon: const Icon(Icons.palette_outlined),
        label: const Text('Nhập màu khối thật'),
      ),
    ],
  );

  Widget picker() => RubicSizePicker(size, (n) => setState(() => size = n));

  Widget playground() => OutlinedButton.icon(
    icon: const Icon(Icons.view_in_ar),
    label: Text('Mở khối $size×$size'),
    onPressed: () => open(CubePage(size: size)),
  );

  Widget lessonData(Widget Function(List<Lesson>) builder) =>
      FutureBuilder<List<Lesson>>(
        future: lessons,
        builder: (context, s) {
          if (s.hasError) return const Text('Không mở được thư viện bài học.');
          if (!s.hasData)
            return const Center(child: CircularProgressIndicator());
          return builder(s.data!);
        },
      );

  Widget groupList(
    List<Lesson> lessons, {
    bool practice = false,
    bool errors = true,
  }) {
    final lessonsById = {for (final lesson in lessons) lesson.id: lesson};
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final group in groups.entries)
          if (errors || group.key != 'Luyện lỗi thường gặp') ...[
            const SizedBox(height: 24),
            Text(
              group.key,
              style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 8),
            for (final id in group.value)
              if (lessonsById.containsKey(id))
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: RubicLessonTile(
                    lessonsById[id]!,
                    () => runLesson(lessonsById[id]!, practice: practice),
                    key: ValueKey('lesson-$id'),
                  ),
                ),
          ],
      ],
    );
  }

  Widget recallCard(List<Lesson> lessons) {
    final l = lessons.firstWhere(
      (l) => l.id == (recallRound.isEven ? 'fish' : 'fish-mirror'),
    );
    final correct = recallChoice == l.id;
    Widget message(String msg) =>
        Text(msg, style: const TextStyle(color: RubicDesign.muted));
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: const Color(0xff1c2840),
        border: Border.all(color: const Color(0xff485773)),
        borderRadius: BorderRadius.circular(18),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const Text(
            'Nhìn Cá vàng, nhớ công thức',
            style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 5),
          message('Đoán tên từ khối thật trước khi nghe Rubi và xem dãy xoay.'),
          const SizedBox(height: 9),
          if (!recall)
            FilledButton(
              onPressed: () => setState(() {
                recall = true;
                recallChoice = null;
              }),
              child: const Text('Bắt đầu luyện Cá vàng'),
            )
          else ...[
            Center(
              child: StickerGrid(
                size: 3,
                width: 63,
                stickers: l.start.stickers.substring(27, 36),
              ),
            ),
            const SizedBox(height: 8),
            Wrap(
              alignment: WrapAlignment.center,
              spacing: 8,
              children: [
                OutlinedButton(
                  onPressed: () => setState(() => recallChoice = 'fish'),
                  child: const Text('Sune'),
                ),
                OutlinedButton(
                  onPressed: () => setState(() => recallChoice = 'fish-mirror'),
                  child: const Text('Anti-Sune'),
                ),
              ],
            ),
            if (recallChoice != null) ...[
              const SizedBox(height: 8),
              Semantics(
                liveRegion: true,
                child: message(
                  correct
                      ? 'Đúng rồi! Mở bài để tập công thức.'
                      : 'Chưa đúng. Nhìn lại vị trí góc vàng rồi thử lại.',
                ),
              ),
            ],
            if (correct)
              FilledButton(
                onPressed: () => runLesson(l),
                child: const Text('Xem bài này'),
              ),
            TextButton(
              onPressed: () => setState(() {
                recallRound++;
                recallChoice = null;
              }),
              child: const Text('Đổi mẫu Cá vàng'),
            ),
          ],
        ],
      ),
    );
  }

  List<Widget> page() {
    if (library)
      return [
        OutlinedButton(
          onPressed: () => select(0),
          child: const Text('‹ Trang chủ'),
        ),
        const SizedBox(height: 24),
        const RubicHeading(
          '9 BÀI CỔ ĐIỂN · LUYỆN LỖI',
          'Học giải theo video',
          '3×3',
        ),
        const SizedBox(height: 8),
        const Text(
          'Chọn mẫu để nghe công thức và xem khối mẫu xoay. Không cần quét hoặc nhập màu.',
          style: TextStyle(color: RubicDesign.muted, fontSize: 13),
        ),
        const SizedBox(height: 22),
        lessonData(
          (ls) => Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              recallCard(ls),
              const SizedBox(height: 16),
              groupList(ls),
            ],
          ),
        ),
        const SizedBox(height: 18),
        const Text(
          'Bạn muốn giải khối thật?',
          style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 8),
        tools(),
      ];
    if (tab == 1)
      return [
        const RubicHeading('BẢN ĐỒ KỸ NĂNG', 'Hành trình học', '3×3'),
        const SizedBox(height: 8),
        const Text(
          'Bắt đầu từ hai tầng đầu, nhận mặt vàng, rồi tập đổi chỗ tầng cuối.',
          style: TextStyle(color: RubicDesign.muted),
        ),
        lessonData((ls) => groupList(ls, errors: false)),
      ];
    if (tab == 2)
      return [
        RubicHeading('CHƠI VÀ THỰC HÀNH', 'Luyện tập', '$size×$size'),
        const SizedBox(height: 14),
        picker(),
        const SizedBox(height: 10),
        playground(),
        lessonData((ls) => groupList(ls, practice: true)),
      ];
    if (tab == 3)
      return [
        const RubicHeading('CAMERA · NHẬP MÀU', 'Rubik thật', '3×3'),
        const SizedBox(height: 8),
        const Text(
          'Chụp sáu mặt hoặc tự chọn màu. Kiểm tra màu trên điện thoại trước khi giải.',
          style: TextStyle(color: RubicDesign.muted),
        ),
        const SizedBox(height: 14),
        tools(),
      ];
    if (tab == 4)
      return [
        const RubicHeading('HỒ SƠ NGƯỜI CHƠI', 'Thành tích', '★'),
        const SizedBox(height: 12),
        Text(
          '${seen.length}/12 bài mẫu đã xem hết trong phiên này',
          style: const TextStyle(fontWeight: FontWeight.w700),
        ),
        const SizedBox(height: 8),
        const Text(
          'Kết quả ở đây chỉ tính phiên đang mở.',
          style: TextStyle(color: RubicDesign.muted),
        ),
        const SizedBox(height: 12),
        OutlinedButton(
          onPressed: openLibrary,
          child: const Text('Chọn bài video'),
        ),
        const SizedBox(height: 18),
        screenToggle(),
      ];
    return [
      const RubicHeading('RUBIC QUEST', 'Hành trình\nchinh phục Rubik', '3×3'),
      const SizedBox(height: 13),
      RubicHero(openLibrary),
      const SizedBox(height: 26),
      picker(),
      const SizedBox(height: 16),
      playground(),
      const SizedBox(height: 16),
      const Text(
        'Giải khối thật',
        style: TextStyle(fontSize: 21, fontWeight: FontWeight.w800),
      ),
      const SizedBox(height: 9),
      tools(),
    ];
  }

  Widget screenToggle() => SwitchListTile(
    title: const Text('Giữ màn hình sáng'),
    subtitle: const Text('Chỉ trong lúc đang dùng Rubic'),
    value: widget.keepScreen,
    onChanged: widget.onKeep,
  );

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !library && tab == 0,
    onPopInvokedWithResult: (didPop, _) {
      if (!didPop) select(0);
    },
    child: Scaffold(
      appBar: AppBar(
        toolbarHeight: 50,
        titleSpacing: 12,
        title: const FittedBox(
          fit: BoxFit.scaleDown,
          alignment: Alignment.centerLeft,
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(Icons.diamond_outlined, color: RubicDesign.cyan, size: 18),
              SizedBox(width: 7),
              Text(
                'RUBIC',
                style: TextStyle(
                  fontWeight: FontWeight.w800,
                  letterSpacing: 2,
                  fontSize: 20,
                ),
              ),
              Text(
                '.',
                style: TextStyle(
                  fontWeight: FontWeight.w800,
                  color: RubicDesign.cyan,
                  fontSize: 21,
                ),
              ),
            ],
          ),
        ),
        actions: [
          if (MediaQuery.sizeOf(context).width >= 350)
            const RubicKicker('RUBIC MOBILE'),
          const SizedBox(width: 5),
          IconButton(
            tooltip: 'Cài đặt màn hình',
            icon: const Icon(Icons.settings_outlined, color: RubicDesign.cyan),
            onPressed: () => select(4),
          ),
          const SizedBox(width: 5),
        ],
      ),
      body: RubicPageBody(key: ValueKey('$tab/$library'), children: page()),
      bottomNavigationBar: RubicNav(tab, select),
    ),
  );
}

class CubePage extends StatefulWidget {
  const CubePage({
    super.key,
    required this.size,
    this.lesson,
    this.startPractice = false,
    this.onCompleted,
  });
  final int size;
  final Lesson? lesson;
  final bool startPractice;
  final VoidCallback? onCompleted;
  @override
  State<CubePage> createState() => _CubePageState();
}

class _CubePageState extends State<CubePage>
    with SingleTickerProviderStateMixin, WidgetsBindingObserver {
  late RubikCube cube = widget.lesson?.start ?? RubikCube.solved(widget.size);
  late final AnimationController anim;
  final history = <Move>[];
  Move? turning;
  final playedMoves = <int>{};
  int cursor = 0, epoch = 0;
  bool running = false, muted = false, showBefore = false;
  late bool practice = widget.startPractice;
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
      setState(() {
        playedMoves.add(thisStep);
        cursor++;
      });
      if (playedMoves.length == l.moves.length) widget.onCompleted?.call();
      if (cursor == l.moves.length) {
        if (!muted) unawaited(NativePlatform.voice(l.finisher));
      }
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
        title: l == null
            ? Text('Khối ${widget.size}×${widget.size}')
            : Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Text(
                    'Video hướng dẫn',
                    style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800),
                  ),
                  Text(
                    l.title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 12,
                      color: RubicDesign.muted,
                    ),
                  ),
                ],
              ),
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
              height: (MediaQuery.sizeOf(c).height * (l == null ? .39 : .32))
                  .clamp(176.0, 360.0),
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
              style: TextStyle(color: RubicDesign.muted, fontSize: 11),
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
              if (length > 0)
                Slider(
                  label: 'Nước $cursor/$length',
                  value: cursor.toDouble(),
                  min: 0,
                  max: length.toDouble(),
                  divisions: length,
                  onChanged: turning == null && !running
                      ? (at) {
                          if (at.round() != cursor) jump(at.round());
                        }
                      : null,
                ),
              Container(
                padding: const EdgeInsets.all(11),
                decoration: BoxDecoration(
                  color: const Color(0xff132536),
                  border: Border.all(color: const Color(0xff2a4a58)),
                  borderRadius: BorderRadius.circular(14),
                ),
                child: Row(
                  children: [
                    if (nextMove != null) ...[
                      Container(
                        constraints: const BoxConstraints(
                          minWidth: 56,
                          minHeight: 49,
                        ),
                        alignment: Alignment.center,
                        padding: const EdgeInsets.symmetric(horizontal: 8),
                        decoration: BoxDecoration(
                          color: const Color(0xff153c48),
                          border: Border.all(color: const Color(0xff3d8990)),
                          borderRadius: BorderRadius.circular(11),
                        ),
                        child: Text(
                          nextMove.notation,
                          style: const TextStyle(
                            color: RubicDesign.cyan,
                            fontSize: 25,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                      ),
                      const SizedBox(width: 10),
                    ],
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            complete
                                ? 'Đã hoàn thành'
                                : 'Nước ${cursor + 1}/$length',
                            style: const TextStyle(
                              fontSize: 16,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                          if (nextMove != null)
                            Text(
                              nextMove.instruction,
                              style: const TextStyle(
                                fontSize: 13,
                                color: RubicDesign.muted,
                              ),
                            ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 8),
              Wrap(
                spacing: 7,
                runSpacing: 6,
                children: [
                  if (!practice)
                    FilledButton.icon(
                      onPressed: turning != null && !running ? null : play,
                      icon: Icon(running ? Icons.pause : Icons.play_arrow),
                      label: Text(running ? 'Tạm dừng' : 'Phát'),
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
                      child: Text(showBefore ? 'Sau xoay' : 'Trước xoay'),
                    ),
                  if (complete)
                    TextButton(
                      onPressed: () => jump(0),
                      child: const Text('Tập lại'),
                    ),
                ],
              ),
              const SizedBox(height: 10),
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

  void rotateFace() {
    setState(() {
      final start = face * 9;
      final original = cells.sublist(start, start + 9);
      final flags = List.generate(9, (i) => uncertain.remove(start + i));
      for (var i = 0; i < 9; i++) {
        final previous = (2 - i % 3) * 3 + i ~/ 3;
        cells[start + i] = original[previous];
        if (flags[previous]) uncertain.add(start + i);
      }
      error = null;
    });
  }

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
        widget.review == null ? 'Kiểm tra 54 ô màu' : 'Kiểm tra kết quả quét',
      ),
    ),
    bottomNavigationBar: SafeArea(
      minimum: const EdgeInsets.fromLTRB(16, 6, 16, 8),
      child: FilledButton.icon(
        onPressed: busy ? null : solve,
        icon: const Icon(Icons.arrow_forward),
        label: Text(
          busy ? 'Đang tính trên thiết bị…' : 'Xác nhận & giải nhanh',
        ),
      ),
    ),
    body: SafeArea(
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          const RubicKicker('RUBIC · KIỂM TRA MÀU'),
          const SizedBox(height: 6),
          const Text(
            'Giữ trắng ở trên, xanh lá phía trước. Chọn màu rồi chạm ô cần sửa. Viên tâm cố định.',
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
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                for (var i = 0; i < 6; i++)
                  Semantics(
                    selected: face == i,
                    child: IconButton(
                      tooltip: 'Chọn mặt ${colors[i]}',
                      onPressed: busy ? null : () => setState(() => face = i),
                      icon: Container(
                        alignment: Alignment.center,
                        width: 28,
                        height: 28,
                        decoration: BoxDecoration(
                          color: stickerColors[i].withValues(
                            alpha: face == i ? 1 : .18,
                          ),
                          borderRadius: BorderRadius.circular(7),
                          border: Border.all(
                            color: face == i
                                ? RubicDesign.cyan
                                : RubicDesign.line,
                          ),
                        ),
                        child: Text(
                          faces[i],
                          style: TextStyle(
                            color: face == i ? Colors.black : RubicDesign.text,
                          ),
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ),
          Row(
            children: [
              Expanded(child: Text('Mặt tâm ${colors[face]}')),
              TextButton.icon(
                onPressed: busy ? null : rotateFace,
                icon: const Icon(Icons.rotate_right),
                label: const Text('Xoay mặt 90°'),
              ),
            ],
          ),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                for (var i = 0; i < 6; i++)
                  Semantics(
                    selected: color == i,
                    child: IconButton(
                      tooltip: 'Tô màu ${colors[i]}',
                      isSelected: color == i,
                      onPressed: busy ? null : () => setState(() => color = i),
                      icon: Container(
                        alignment: Alignment.center,
                        width: 28,
                        height: 28,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          color: stickerColors[i],
                          border: Border.all(
                            color: color == i
                                ? RubicDesign.cyan
                                : RubicDesign.line,
                            width: color == i ? 2 : 1,
                          ),
                        ),
                        child: color == i
                            ? const Icon(
                                Icons.check,
                                size: 16,
                                color: Colors.black,
                              )
                            : null,
                      ),
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(height: 4),
          Center(
            child: SizedBox(
              width: MediaQuery.sizeOf(context).height <= 660 ? 174 : 228,
              height: MediaQuery.sizeOf(context).height <= 660 ? 174 : 228,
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
                          padding: EdgeInsets.zero,
                          minimumSize: Size.zero,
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
                                error = null;
                              }),
                        child: i == 4
                            ? const Text('Tâm', maxLines: 1)
                            : const SizedBox.shrink(),
                      ),
                    ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 10),
          Semantics(
            liveRegion: true,
            child: Text(
              error ??
                  (uncertain.isEmpty
                      ? 'Kiểm tra đủ 54 ô trước khi giải.'
                      : 'Còn ${uncertain.length} ô cần kiểm tra.'),
              style: TextStyle(
                color: error == null
                    ? RubicDesign.muted
                    : Theme.of(context).colorScheme.error,
              ),
            ),
          ),
        ],
      ),
    ),
  );
}
