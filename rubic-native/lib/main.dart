// ignore_for_file: deprecated_member_use
import 'language.dart';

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
  const RubicApp({
    super.key,
    this.lessonSource = Lesson.load,
    this.initialLanguage = 'en',
    this.persistLanguage = true,
  });
  final String initialLanguage;
  final bool persistLanguage;
  final Future<List<Lesson>> Function() lessonSource;
  @override
  State<RubicApp> createState() => _RubicAppState();
}

class _RubicAppState extends State<RubicApp> with WidgetsBindingObserver {
  var keepScreen = true;
  bool languageSelected = false;
  late String language;
  @override
  void initState() {
    super.initState();
    language = RubicLanguage.normalize(widget.initialLanguage);
    RubicLanguage.current = language;
    if (widget.persistLanguage) unawaited(restoreLanguage());
    WidgetsBinding.instance.addObserver(this);
    unawaited(NativePlatform.screen(true));
  }

  Future<void> restoreLanguage() async {
    final saved = await NativePlatform.readLanguage();
    if (mounted && saved != null && !languageSelected) {
      setState(
        () => RubicLanguage.current = language = RubicLanguage.normalize(saved),
      );
    }
  }

  void changeLanguage(String next) {
    languageSelected = true;
    setState(
      () => RubicLanguage.current = language = RubicLanguage.normalize(next),
    );
    if (widget.persistLanguage)
      unawaited(NativePlatform.saveLanguage(language));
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
      language: language,
      onLanguage: changeLanguage,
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
    required this.language,
    required this.onLanguage,
    required this.onKeep,
    required this.lessonSource,
  });
  final Future<List<Lesson>> Function() lessonSource;
  final bool keepScreen;
  final String language;
  final ValueChanged<String> onLanguage;
  final ValueChanged<bool> onKeep;
  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> {
  static Map<String, List<String>> get groups => <String, List<String>>{
    tx('Luyện lỗi thường gặp', 'Common mistakes'): [
      'white-check-a',
      'white-check-b',
      'yellow-l-orient',
    ],
    tx('Hai tầng đầu', 'First two layers'): [
      'white-cross',
      'white-layer',
      'middle',
    ],
    tx('Dấu cộng vàng', 'Yellow cross'): [
      'yellow-cross-dot',
      'yellow-cross-el',
      'yellow-cross-line',
    ],
    tx('Cá vàng và bước cuối', 'Sune and the final layer'): [
      'fish',
      'fish-mirror',
      'last-permutation',
    ],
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
        label: Text(tx('Quét sáu mặt Rubik', 'Scan six cube faces')),
      ),
      const SizedBox(height: 8),
      OutlinedButton.icon(
        onPressed: () => open(const ImportPage()),
        icon: const Icon(Icons.palette_outlined),
        label: Text(tx('Nhập màu khối thật', 'Enter cube colors')),
      ),
    ],
  );

  Widget picker() => RubicSizePicker(size, (n) => setState(() => size = n));

  Widget playground() => OutlinedButton.icon(
    icon: const Icon(Icons.view_in_ar),
    label: Text(tx('Mở khối $size×$size', 'Open the $size×$size cube')),
    onPressed: () => open(CubePage(size: size)),
  );

  Widget lessonData(Widget Function(List<Lesson>) builder) =>
      FutureBuilder<List<Lesson>>(
        future: lessons,
        builder: (context, s) {
          if (s.hasError)
            return Text(
              tx(
                'Không mở được thư viện bài học.',
                'The lesson library could not be opened.',
              ),
            );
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
          if (errors ||
              group.key != tx('Luyện lỗi thường gặp', 'Common mistakes')) ...[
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
          Text(
            tx(
              'Nhìn Cá vàng, nhớ công thức',
              'Recognize Sune and recall the algorithm',
            ),
            style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 5),
          message(
            tx(
              'Đoán tên từ khối thật trước khi nghe Rubi và xem dãy xoay.',
              'Name the pattern before hearing Rubi and seeing the moves.',
            ),
          ),
          const SizedBox(height: 9),
          if (!recall)
            FilledButton(
              onPressed: () => setState(() {
                recall = true;
                recallChoice = null;
              }),
              child: Text(
                tx('Bắt đầu luyện Cá vàng', 'Practice Sune patterns'),
              ),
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
                      ? tx(
                          'Đúng rồi! Mở bài để tập công thức.',
                          'Correct! Open the lesson to practice the algorithm.',
                        )
                      : tx(
                          'Chưa đúng. Nhìn lại vị trí góc vàng rồi thử lại.',
                          'Not quite. Look at the yellow corner and try again.',
                        ),
                ),
              ),
            ],
            if (correct)
              FilledButton(
                onPressed: () => runLesson(l),
                child: Text(tx('Xem bài này', 'Watch this lesson')),
              ),
            TextButton(
              onPressed: () => setState(() {
                recallRound++;
                recallChoice = null;
              }),
              child: Text(tx('Đổi mẫu Cá vàng', 'Try the other pattern')),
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
          child: Text(tx('‹ Trang chủ', '‹ Home')),
        ),
        const SizedBox(height: 24),
        RubicHeading(
          tx(
            '9 BÀI CỔ ĐIỂN · LUYỆN LỖI',
            '9 CLASSIC LESSONS · FIX COMMON MISTAKES',
          ),
          tx('Học giải theo video', 'Learn with videos'),
          '3×3',
        ),
        const SizedBox(height: 8),
        Text(
          tx(
            'Chọn mẫu để nghe công thức và xem khối mẫu xoay. Không cần quét hoặc nhập màu.',
            'Pick a pattern to hear the algorithm and watch the cube turn. No scanning or color entry needed.',
          ),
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
        Text(
          tx('Bạn muốn giải khối thật?', 'Want to solve your own cube?'),
          style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 8),
        tools(),
      ];
    if (tab == 1)
      return [
        RubicHeading(
          tx('BẢN ĐỒ KỸ NĂNG', 'SKILL MAP'),
          tx('Hành trình học', 'Learning path'),
          '3×3',
        ),
        const SizedBox(height: 8),
        Text(
          tx(
            'Bắt đầu từ hai tầng đầu, nhận mặt vàng, rồi tập đổi chỗ tầng cuối.',
            'Start with the first two layers, recognize yellow patterns, then practice the final layer.',
          ),
          style: TextStyle(color: RubicDesign.muted),
        ),
        lessonData((ls) => groupList(ls, errors: false)),
      ];
    if (tab == 2)
      return [
        RubicHeading(
          tx('CHƠI VÀ THỰC HÀNH', 'PLAY AND PRACTICE'),
          tx('Luyện tập', 'Practice'),
          '$size×$size',
        ),
        const SizedBox(height: 14),
        picker(),
        const SizedBox(height: 10),
        playground(),
        lessonData((ls) => groupList(ls, practice: true)),
      ];
    if (tab == 3)
      return [
        RubicHeading(
          tx('CAMERA · NHẬP MÀU', 'CAMERA · COLOR ENTRY'),
          tx('Rubik thật', 'Your cube'),
          '3×3',
        ),
        const SizedBox(height: 8),
        Text(
          tx(
            'Chụp sáu mặt hoặc tự chọn màu. Kiểm tra màu trên điện thoại trước khi giải.',
            'Scan all six faces or enter colors by hand. Check the colors on your phone before solving.',
          ),
          style: TextStyle(color: RubicDesign.muted),
        ),
        const SizedBox(height: 14),
        tools(),
      ];
    if (tab == 4)
      return [
        RubicHeading(
          tx('HỒ SƠ NGƯỜI CHƠI', 'PLAYER PROFILE'),
          tx('Thành tích', 'Achievements'),
          '★',
        ),
        const SizedBox(height: 12),
        Text(
          tx(
            '${seen.length}/12 bài mẫu đã xem hết trong phiên này',
            '${seen.length}/12 sample lessons completed this session',
          ),
          style: const TextStyle(fontWeight: FontWeight.w700),
        ),
        const SizedBox(height: 8),
        Text(
          tx(
            'Kết quả ở đây chỉ tính phiên đang mở.',
            'These results are for this session only.',
          ),
          style: TextStyle(color: RubicDesign.muted),
        ),
        const SizedBox(height: 12),
        OutlinedButton(
          onPressed: openLibrary,
          child: Text(tx('Chọn bài video', 'Choose a video lesson')),
        ),
        const SizedBox(height: 18),
        screenToggle(),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Semantics(
            identifier: 'rubic_language_selector',
            container: true,
            child: DropdownButton<String>(
              key: const ValueKey('app-language'),
              value: widget.language,
              isExpanded: true,
              selectedItemBuilder: (context) => [
                Text(tx('Ngôn ngữ · English', 'Language · English')),
                Text(tx('Ngôn ngữ · Tiếng Việt', 'Language · Tiếng Việt')),
              ],
              items: [
                DropdownMenuItem(value: 'en', child: Text('English')),
                DropdownMenuItem(
                  value: 'vi',
                  child: Semantics(
                    identifier: 'rubic_language_vi',
                    container: true,
                    child: Text('Tiếng Việt'),
                  ),
                ),
              ],
              onChanged: (value) {
                if (value != null) widget.onLanguage(value);
              },
            ),
          ),
        ),
      ];
    return [
      RubicHeading(
        'RUBIC QUEST',
        tx('Hành trình\nchinh phục Rubik', 'Your Rubik\nlearning journey'),
        '3×3',
      ),
      const SizedBox(height: 13),
      RubicHero(openLibrary),
      const SizedBox(height: 26),
      picker(),
      const SizedBox(height: 16),
      playground(),
      const SizedBox(height: 16),
      Text(
        tx('Giải khối thật', 'Solve your cube'),
        style: TextStyle(fontSize: 21, fontWeight: FontWeight.w800),
      ),
      const SizedBox(height: 9),
      tools(),
    ];
  }

  Widget screenToggle() => SwitchListTile(
    title: Text(tx('Giữ màn hình sáng', 'Keep screen awake')),
    subtitle: Text(
      tx('Chỉ trong lúc đang dùng Rubic', 'Only while using Rubic'),
    ),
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
            tooltip: tx('Cài đặt màn hình', 'Settings'),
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
            ? Text(
                tx(
                  'Khối ${widget.size}×${widget.size}',
                  '${widget.size}×${widget.size} cube',
                ),
              )
            : Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    tx('Video hướng dẫn', 'Video lesson'),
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
              tooltip: tx('Xuất MP4', 'Export MP4'),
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
              tooltip: muted
                  ? tx('Bật lời đọc', 'Unmute narration')
                  : tx('Tắt lời đọc', 'Mute narration'),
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
            Text(
              tx(
                'Kéo để xem các mặt · Chạm hai lần để về góc ban đầu',
                'Drag to see other faces · Double-tap to reset the view',
              ),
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
                    child: Text(tx('Xáo trộn', 'Scramble')),
                  ),
                  OutlinedButton(
                    onPressed: turning == null && history.isNotEmpty
                        ? undo
                        : null,
                    child: Text(tx('Lùi một nước', 'Undo one move')),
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
                    child: Text(tx('Về khối đã giải', 'Reset to solved')),
                  ),
                ],
              ),
            ] else ...[
              if (length > 0)
                Slider(
                  label: tx('Nước $cursor/$length', 'Move $cursor/$length'),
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
                                ? tx('Đã hoàn thành', 'Completed')
                                : tx(
                                    'Nước ${cursor + 1}/$length',
                                    'Move ${cursor + 1}/$length',
                                  ),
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
                      label: Text(
                        running ? tx('Tạm dừng', 'Pause') : tx('Phát', 'Play'),
                      ),
                    ),
                  if (!complete)
                    OutlinedButton(
                      onPressed: turning != null || running
                          ? null
                          : () => next(),
                      child: Text(
                        practice
                            ? tx('Xem nước này', 'Watch this move')
                            : tx('Nước tiếp theo', 'Next move'),
                      ),
                    ),
                  OutlinedButton(
                    onPressed: cursor > 0 && turning == null
                        ? () => jump(cursor - 1)
                        : null,
                    child: Text(tx('Lùi', 'Back')),
                  ),
                  if (cursor > 0)
                    TextButton(
                      onPressed: turning == null && !running
                          ? () => setState(() => showBefore = !showBefore)
                          : null,
                      child: Text(
                        showBefore
                            ? tx('Sau xoay', 'After the turn')
                            : tx('Trước xoay', 'Before the turn'),
                      ),
                    ),
                  if (complete)
                    TextButton(
                      onPressed: () => jump(0),
                      child: Text(tx('Tập lại', 'Practice again')),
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
                title: Text(
                  tx('Tập theo từng nước', 'Practice one move at a time'),
                ),
                subtitle: Text(
                  tx(
                    'Chỉ xoay tầng được viền, rồi so với khối thật.',
                    'Turn only the highlighted layer, then compare with your cube.',
                  ),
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
  List<String> get colors => [
    tx('Trắng', 'White'),
    tx('Đỏ', 'Red'),
    tx('Xanh lá', 'Green'),
    tx('Vàng', 'Yellow'),
    tx('Cam', 'Orange'),
    tx('Xanh dương', 'Blue'),
  ];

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
      final seq = await compute(solveLocalized, (s, RubicLanguage.current));
      if (!mounted) return;
      if (seq.isEmpty) {
        setState(
          () => error = tx(
            'Khối này đã giải xong.',
            'This cube is already solved.',
          ),
        );
        return;
      }
      await Navigator.of(context).push(
        MaterialPageRoute(
          builder: (_) => CubePage(
            size: 3,
            lesson: Lesson(
              id: 'manual',
              title: tx('Giải khối của bạn', 'Solve your cube'),
              detail: tx(
                'Lời giải xác minh trên thiết bị',
                'Solution verified on this device',
              ),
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
              : tx(
                  'Không giải được khối này. Kiểm tra sáu mặt rồi thử lại.',
                  'This cube could not be solved. Check all six faces and try again.',
                ),
        );
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: Text(
        widget.review == null
            ? tx('Kiểm tra 54 ô màu', 'Check all 54 stickers')
            : tx('Kiểm tra kết quả quét', 'Review scan results'),
      ),
    ),
    bottomNavigationBar: SafeArea(
      minimum: const EdgeInsets.fromLTRB(16, 6, 16, 8),
      child: FilledButton.icon(
        onPressed: busy ? null : solve,
        icon: const Icon(Icons.arrow_forward),
        label: Text(
          busy
              ? tx('Đang tính trên thiết bị…', 'Solving on this device…')
              : tx('Xác nhận & giải nhanh', 'Confirm and solve'),
        ),
      ),
    ),
    body: SafeArea(
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          RubicKicker(tx('RUBIC · KIỂM TRA MÀU', 'RUBIC · CHECK COLORS')),
          const SizedBox(height: 6),
          Text(
            tx(
              'Giữ trắng ở trên, xanh lá phía trước. Chọn màu rồi chạm ô cần sửa. Viên tâm cố định.',
              'Keep white on top and green in front. Pick a color, then tap a sticker to edit. Center stickers stay fixed.',
            ),
          ),
          if (widget.review != null)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Text(
                widget.review!.centersTooClose
                    ? tx(
                        'Một số màu tâm trông giống nhau. Kiểm tra tất cả hoặc quay lại chụp ở nơi đủ sáng.',
                        'Some center colors look similar. Check them all or rescan in better light.',
                      )
                    : tx(
                        'Hãy so sáu mặt với khối thật. Viền vàng đánh dấu ô chưa chắc màu.',
                        'Compare all six faces with your cube. A yellow border marks a sticker to double-check.',
                      ),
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
                      tooltip: tx(
                        'Chọn mặt ${colors[i]}',
                        'Select ${colors[i]} face',
                      ),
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
              Expanded(
                child: Text(
                  tx('Mặt tâm ${colors[face]}', '${colors[face]} center face'),
                ),
              ),
              TextButton.icon(
                onPressed: busy ? null : rotateFace,
                icon: const Icon(Icons.rotate_right),
                label: Text(tx('Xoay mặt 90°', 'Rotate face 90°')),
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
                      tooltip: tx('Tô màu ${colors[i]}', 'Paint ${colors[i]}'),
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
                      label: tx(
                        'Ô ${i + 1}: ${colors[faces.indexOf(cells[face * 9 + i])]}',
                        'Sticker ${i + 1}: ${colors[faces.indexOf(cells[face * 9 + i])]}',
                      ),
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
                            ? Text(tx('Tâm', 'Center'), maxLines: 1)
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
                      ? tx(
                          'Kiểm tra đủ 54 ô trước khi giải.',
                          'Check all 54 stickers before solving.',
                        )
                      : tx(
                          'Còn ${uncertain.length} ô cần kiểm tra.',
                          '${uncertain.length} stickers to double-check.',
                        )),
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
