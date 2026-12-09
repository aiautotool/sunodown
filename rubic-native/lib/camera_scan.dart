// ignore_for_file: deprecated_member_use
import 'dart:async';
import 'dart:io';

import 'package:camera/camera.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'scan_color.dart';

class CameraScanPage extends StatefulWidget {
  const CameraScanPage({super.key});
  @override
  State<CameraScanPage> createState() => _CameraScanPageState();
}

class _CameraScanPageState extends State<CameraScanPage>
    with WidgetsBindingObserver {
  static const faceNames = [
    'Trắng',
    'Đỏ',
    'Xanh lá',
    'Vàng',
    'Cam',
    'Xanh dương',
  ];
  static const topNames = [
    'Xanh dương',
    'Trắng',
    'Trắng',
    'Xanh lá',
    'Trắng',
    'Trắng',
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
      final all = await availableCameras();
      final rear = all.where(
        (c) => c.lensDirection == CameraLensDirection.back,
      );
      if (rear.isEmpty) throw StateError('Không tìm thấy camera sau.');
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
              ? 'Camera chưa được cấp quyền. Bạn có thể cấp trong Cài đặt hoặc nhập màu.'
              : 'Không mở được camera sau. Về nhập màu hoặc thử lại.',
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
          () => error = 'Chưa đọc được ô màu. Căn lưới và thử chụp lại.',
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
      Navigator.of(context).pop(assignFaceColors(samples));
      return;
    }
    setState(() => candidate = null);
  }

  @override
  Widget build(BuildContext ctx) {
    final c = camera;
    final idx = samples.length.clamp(0, 5);
    return Scaffold(
      appBar: AppBar(title: const Text('Quét 6 mặt · 3×3')),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Text(
              'Mặt ${idx + 1}/6 · tâm ${faceNames[idx]}',
              style: Theme.of(ctx).textTheme.headlineSmall,
            ),
            Text(
              'Đặt phía giáp tâm ${topNames[idx]} ở trên cùng trong hình. Căn chín ô trong lưới, giữ máy thẳng.',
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
              const Text(
                'So hướng chín ô đã chụp với khối thật. Sau sáu mặt bạn sẽ kiểm tra và chỉnh lại màu nếu cần.',
              ),
              Wrap(
                spacing: 8,
                children: [
                  FilledButton(
                    onPressed: accept,
                    child: Text(idx == 5 ? 'Kiểm tra màu' : 'Dùng mặt này'),
                  ),
                  OutlinedButton(
                    onPressed: () =>
                        setState(() => candidate = rotateSample(candidate!)),
                    child: const Text('Xoay ảnh 90°'),
                  ),
                  TextButton(
                    onPressed: () => setState(() => candidate = null),
                    child: const Text('Chụp lại'),
                  ),
                ],
              ),
            ] else if (c != null && c.value.isInitialized) ...[
              if (MediaQuery.orientationOf(ctx) != Orientation.portrait)
                const Text('Giữ điện thoại dọc để căn đúng lưới.')
              else ...[
                ClipRRect(
                  borderRadius: BorderRadius.circular(14),
                  child: CameraPreview(
                    c,
                    child: const CustomPaint(painter: _ScanGrid()),
                  ),
                ),
                const SizedBox(height: 10),
                FilledButton.icon(
                  icon: const Icon(Icons.camera_alt),
                  onPressed: busy ? null : capture,
                  label: Text(busy ? 'Đang đọc màu…' : 'Chụp mặt này'),
                ),
              ],
            ] else if (opening)
              const Center(child: CircularProgressIndicator())
            else
              OutlinedButton(
                onPressed: start,
                child: const Text('Mở lại camera'),
              ),
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(),
              child: const Text('Về nhập tay'),
            ),
            const Text(
              'Ảnh chỉ dùng để đọc màu trên máy và được xóa sau khi đọc. Không gửi ảnh lên mạng.',
            ),
          ],
        ),
      ),
    );
  }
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
      ..color = const Color(0xff84f4d7)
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
