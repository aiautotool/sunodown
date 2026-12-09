// ignore_for_file: deprecated_member_use
import 'language.dart';

import 'dart:async';
import 'dart:io';
import 'dart:math' as math;

import 'package:camera/camera.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'scan_color.dart';
import 'cube_view.dart' show stickerColors;
import 'web_design.dart';

typedef ScanResult = ({ColorReview? review});

class CameraScanPage extends StatefulWidget {
  const CameraScanPage({super.key, this.cameraSource = availableCameras});
  final Future<List<CameraDescription>> Function() cameraSource;
  @override
  State<CameraScanPage> createState() => _CameraScanPageState();
}

class _CameraScanPageState extends State<CameraScanPage>
    with WidgetsBindingObserver {
  static List<String> get faceNames => [
    tx('Trắng', 'White'),
    tx('Đỏ', 'Red'),
    tx('Xanh lá', 'Green'),
    tx('Vàng', 'Yellow'),
    tx('Cam', 'Orange'),
    tx('Xanh dương', 'Blue'),
  ];
  static List<String> get topNames => [
    tx('Xanh dương', 'Blue'),
    tx('Trắng', 'White'),
    tx('Trắng', 'White'),
    tx('Xanh lá', 'Green'),
    tx('Trắng', 'White'),
    tx('Trắng', 'White'),
  ];
  final samples = <List<Rgb>>[];
  List<Rgb>? candidate;
  CameraController? camera;
  bool busy = false, opening = false;
  int generation = 0;
  String? error;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    unawaited(start());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    generation++;
    unawaited(camera?.dispose());
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      if (camera == null) unawaited(start());
    } else if (state == AppLifecycleState.inactive ||
        state == AppLifecycleState.paused) {
      generation++;
      final old = camera;
      if (mounted)
        setState(() {
          camera = null;
          busy = false;
          opening = false;
        });
      unawaited(old?.dispose());
    }
  }

  Future<void> start() async {
    if (opening || camera != null || !mounted) return;
    final run = ++generation;
    setState(() {
      opening = true;
      error = null;
    });
    CameraController? newCamera;
    try {
      final all = await widget.cameraSource();
      final rear = all.where(
        (c) => c.lensDirection == CameraLensDirection.back,
      );
      if (rear.isEmpty)
        throw StateError(
          tx('Không tìm thấy camera sau.', 'No rear camera found.'),
        );
      newCamera = CameraController(
        rear.first,
        ResolutionPreset.medium,
        enableAudio: false,
      );
      await newCamera.initialize();
      await newCamera.lockCaptureOrientation(DeviceOrientation.portraitUp);
      if (!mounted || run != generation) {
        await newCamera.dispose();
        return;
      }
      setState(() => camera = newCamera);
    } catch (e) {
      if (newCamera != null) await newCamera.dispose();
      if (mounted && run == generation)
        setState(
          () => error = e is CameraException && e.code.contains('Access')
              ? tx(
                  'Camera chưa được cấp quyền. Bạn có thể cấp trong Cài đặt hoặc nhập màu.',
                  'Camera access is off. Allow it in Settings or enter colors by hand.',
                )
              : tx(
                  'Không mở được camera sau. Về nhập màu hoặc thử lại.',
                  'The rear camera could not open. Enter colors by hand or try again.',
                ),
        );
    } finally {
      if (mounted && run == generation) setState(() => opening = false);
    }
  }

  Future<void> capture() async {
    final c = camera;
    if (busy || c == null || !c.value.isInitialized || !mounted) return;
    final run = generation;
    setState(() {
      busy = true;
      error = null;
    });
    XFile? photo;
    try {
      photo = await c.takePicture();
      final input = await photo.readAsBytes();
      final read = await compute(sampleCubeFace, input);
      if (mounted && run == generation) setState(() => candidate = read);
    } catch (_) {
      if (mounted && run == generation)
        setState(
          () => error = tx(
            'Chưa đọc được ô màu. Căn lưới và thử chụp lại.',
            'Could not read the colors. Align the grid and retake the photo.',
          ),
        );
    } finally {
      if (photo != null) {
        try {
          await File(photo.path).delete();
        } catch (_) {}
      }
      if (mounted && run == generation) setState(() => busy = false);
    }
  }

  void accept() {
    final read = candidate;
    if (read == null || busy) return;
    samples.add(read);
    if (samples.length == 6) {
      Navigator.of(
        context,
      ).pop<ScanResult>((review: assignFaceColors(samples)));
      return;
    }
    setState(() => candidate = null);
  }

  @override
  Widget build(BuildContext ctx) {
    final c = camera;
    final idx = samples.length.clamp(0, 5);
    return Scaffold(
      appBar: AppBar(
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(tx('Quét Rubik', 'Scan your cube')),
            RubicKicker(tx('RUBIC · TỪNG MẶT', 'RUBIC · ONE FACE AT A TIME')),
          ],
        ),
      ),
      bottomNavigationBar: SafeArea(
        minimum: const EdgeInsets.fromLTRB(16, 6, 16, 8),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (candidate != null)
              FilledButton.icon(
                onPressed: accept,
                icon: const Icon(Icons.check),
                label: Text(
                  idx == 5
                      ? tx('Kiểm tra & giải', 'Review and solve')
                      : tx('Dùng mặt này', 'Use this face'),
                ),
              )
            else if (c != null &&
                c.value.isInitialized &&
                MediaQuery.orientationOf(ctx) == Orientation.portrait)
              FilledButton.icon(
                onPressed: busy ? null : capture,
                icon: const Icon(Icons.camera_alt_outlined),
                label: Text(
                  busy
                      ? tx('Đang đọc màu…', 'Reading colors…')
                      : tx('Chụp mặt này', 'Capture this face'),
                ),
              )
            else if (!opening && c == null)
              OutlinedButton(
                onPressed: start,
                child: Text(tx('Mở lại camera', 'Retry camera')),
              ),
            TextButton(
              onPressed: () =>
                  Navigator.of(ctx).pop<ScanResult>((review: null)),
              child: Text(tx('Về nhập tay', 'Enter colors by hand')),
            ),
          ],
        ),
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            _ScanPanel(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    tx(
                      '${samples.length}/6 mặt · ${samples.length * 9}/54 ô',
                      '${samples.length}/6 faces · ${samples.length * 9}/54 stickers',
                    ),
                    key: const ValueKey('scan-progress'),
                  ),
                  const SizedBox(height: 8),
                  LinearProgressIndicator(
                    value: samples.length / 6,
                    backgroundColor: RubicDesign.line,
                    color: RubicDesign.cyan,
                    borderRadius: BorderRadius.circular(20),
                  ),
                  const SizedBox(height: 10),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: [
                      for (var i = 0; i < 6; i++)
                        Semantics(
                          label:
                              '${faceNames[i]}: ${i < idx
                                  ? tx('Đã chụp', 'Captured')
                                  : i == idx
                                  ? tx('Đang quét', 'Current face')
                                  : tx('Chưa chụp', 'Not captured')}',
                          child: Container(
                            width: 28,
                            height: 28,
                            decoration: BoxDecoration(
                              color: stickerColors[i].withValues(
                                alpha: i <= idx ? 1 : .22,
                              ),
                              border: Border.all(
                                color: i == idx
                                    ? RubicDesign.cyan
                                    : RubicDesign.line,
                                width: i == idx ? 2 : 1,
                              ),
                              borderRadius: BorderRadius.circular(6),
                            ),
                            child: i < idx
                                ? const Icon(
                                    Icons.check,
                                    size: 17,
                                    color: RubicDesign.ink,
                                  )
                                : null,
                          ),
                        ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            Text(
              tx(
                'Mặt ${idx + 1}/6 · tâm ${faceNames[idx]}',
                'Face ${idx + 1}/6 · ${faceNames[idx]} center',
              ),
              style: Theme.of(ctx).textTheme.headlineSmall,
            ),
            Text(
              tx(
                'Đặt phía giáp tâm ${topNames[idx]} ở trên cùng trong hình. Căn chín ô trong lưới, giữ máy thẳng.',
                'Keep the ${topNames[idx]} center on the side above the face you scan. Hold your phone straight and align all nine stickers.',
              ),
            ),
            if (error != null) ...[
              const SizedBox(height: 8),
              Text(
                error!,
                style: TextStyle(color: Theme.of(ctx).colorScheme.error),
              ),
            ],
            const SizedBox(height: 12),
            if (candidate != null) ...[
              Center(
                child: SizedBox(
                  width: 212,
                  height: 212,
                  child: GridView.count(
                    crossAxisCount: 3,
                    physics: const NeverScrollableScrollPhysics(),
                    crossAxisSpacing: 5,
                    mainAxisSpacing: 5,
                    children: [
                      for (final rgb in candidate!)
                        DecoratedBox(
                          decoration: BoxDecoration(
                            color: Color.fromARGB(255, rgb.$1, rgb.$2, rgb.$3),
                            borderRadius: BorderRadius.circular(8),
                          ),
                        ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 8),
              Text(
                tx(
                  'So hướng chín ô đã chụp với khối thật. Sau sáu mặt bạn sẽ kiểm tra và chỉnh lại màu nếu cần.',
                  'Compare the orientation of these nine stickers with your cube. After all six faces, review and correct the colors if needed.',
                ),
              ),
              Wrap(
                spacing: 8,
                children: [
                  OutlinedButton(
                    onPressed: () =>
                        setState(() => candidate = rotateSample(candidate!)),
                    child: Text(tx('Xoay ảnh 90°', 'Rotate photo 90°')),
                  ),
                  TextButton(
                    onPressed: () => setState(() => candidate = null),
                    child: Text(tx('Chụp lại', 'Retake')),
                  ),
                ],
              ),
            ] else if (c != null && c.value.isInitialized) ...[
              if (MediaQuery.orientationOf(ctx) != Orientation.portrait)
                Text(
                  tx(
                    'Giữ điện thoại dọc để căn đúng lưới.',
                    'Hold your phone upright to align the grid.',
                  ),
                )
              else ...[
                CameraScanFraming(
                  portraitAspect: 1 / c.value.aspectRatio,
                  preview: CameraPreview(
                    c,
                    child: const CustomPaint(painter: _ScanGrid()),
                  ),
                ),
              ],
            ] else if (opening)
              const Center(child: CircularProgressIndicator())
            else
              _ScanPanel(
                child: Column(
                  children: [
                    Icon(
                      Icons.center_focus_weak,
                      size: 62,
                      color: RubicDesign.cyan,
                    ),
                    SizedBox(height: 8),
                    Text(tx('Camera chưa mở', 'Camera is not open')),
                  ],
                ),
              ),
            const SizedBox(height: 10),
            Text(
              tx(
                'Ảnh chỉ dùng để đọc màu trên máy và được xóa sau khi đọc. Không gửi ảnh lên mạng.',
                'Photos are only used to read colors on this device and are deleted afterward. Nothing is uploaded.',
              ),
            ),
          ],
        ),
      ),
    );
  }
}

// Center-crop the preview and its overlay together. The square preserves the
// exact central 70% of the shortest image axis used by sampleCubeFace.
class CameraScanFraming extends StatelessWidget {
  const CameraScanFraming({
    super.key,
    required this.portraitAspect,
    required this.preview,
  });
  final double portraitAspect;
  final Widget preview;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, constraints) {
      final height = MediaQuery.sizeOf(context).height;
      final textExpansion = (MediaQuery.textScalerOf(context).scale(14) - 14)
          .clamp(0.0, 22.0);
      final available = (height - 425 - textExpansion * 4).clamp(110.0, 355.0);
      final side = math.min(available, constraints.maxWidth);
      return Center(
        child: Semantics(
          label: tx('Khung căn đủ 9 ô', 'Nine-sticker alignment grid'),
          child: SizedBox.square(
            dimension: side,
            child: ClipRRect(
              borderRadius: BorderRadius.circular(14),
              child: FittedBox(
                fit: BoxFit.cover,
                child: SizedBox(
                  width: 300,
                  height: 300 / portraitAspect,
                  child: preview,
                ),
              ),
            ),
          ),
        ),
      );
    },
  );
}

class _ScanGrid extends CustomPainter {
  const _ScanGrid();
  @override
  void paint(Canvas c, Size size) {
    final width = size.shortestSide * gridFraction,
        r = Rect.fromCenter(
          center: size.center(Offset.zero),
          width: width,
          height: width,
        );
    final p = Paint()
      ..style = PaintingStyle.stroke
      ..color = RubicDesign.cyan
      ..strokeWidth = 2;
    c.drawRect(r, p);
    for (var i = 1; i < 3; i++) {
      final x = r.left + width * i / 3, y = r.top + width * i / 3;
      c.drawLine(Offset(x, r.top), Offset(x, r.bottom), p);
      c.drawLine(Offset(r.left, y), Offset(r.right, y), p);
    }
  }

  @override
  bool shouldRepaint(covariant _ScanGrid oldDelegate) => false;
}

class _ScanPanel extends StatelessWidget {
  const _ScanPanel({required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.all(12),
    decoration: BoxDecoration(
      color: RubicDesign.panel,
      borderRadius: BorderRadius.circular(14),
      border: Border.all(color: RubicDesign.line),
    ),
    child: child,
  );
}
