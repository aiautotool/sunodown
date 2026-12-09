import 'dart:convert';
import 'dart:io';

import 'package:flutter/widgets.dart';
import 'package:rubic/lesson.dart';
import 'package:rubic/platform.dart';
import 'package:rubic/video_export.dart';

void main() {
  final binding = WidgetsFlutterBinding.ensureInitialized();
  runApp(
    const Directionality(
      textDirection: TextDirection.ltr,
      child: Center(child: Text('Rubic MP4 smoke')),
    ),
  );
  binding.addPostFrameCallback((_) => runSmoke());
}

Future<void> runSmoke() async {
  final dir = Directory('${Directory.systemTemp.path}/rubic-smoke');
  await dir.create(recursive: true);
  final state = File('${dir.path}/rubic-ios-state.txt');
  Future<void> step(String text) =>
      state.writeAsString('$text\n', mode: FileMode.append, flush: true);
  try {
    await step('Dart first frame');
    final lesson = (await Lesson.load()).firstWhere(
      (l) => l.id == 'white-check-a',
    );
    await step('Lesson loaded');
    final voice = await NativePlatform.voice(
      'move-U-plain.mp3',
    ).timeout(const Duration(seconds: 15));
    if (voice <= 300) throw StateError('Voice returned $voice ms');
    await NativePlatform.stop();
    await step('AVAudioPlayer returned $voice ms');
    var percent = -1;
    final path = await NativeMovieExport.run(
      lesson,
      progress: (p) {
        final bucket = (p * 10).floor();
        if (bucket != percent) {
          percent = bucket;
          stderr.writeln('Rubic native export: ${bucket * 10}%');
        }
      },
      cancelled: () => false,
    ).timeout(const Duration(minutes: 4));
    final file = File(path);
    final len = await file.length();
    if (len <= 80000) throw StateError('MP4 is only $len bytes');
    await file.copy('${dir.path}/rubic-native-smoke.mp4');
    await File('${dir.path}/voice.json').writeAsString(
      jsonEncode({'acceptedMoveVoiceMs': voice, 'movieBytes': len}),
      flush: true,
    );
    await step('PASS');
  } catch (error, stack) {
    await step('FAIL: $error\n$stack');
  }
}
