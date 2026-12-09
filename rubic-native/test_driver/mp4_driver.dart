import 'dart:convert';
import 'dart:io';
import 'package:integration_test/integration_test_driver.dart';

Future<void> main() => integrationDriver(
  responseDataCallback: (data) async {
    if (data == null || data['movie'] is! String || data['voiceMs'] is! int) {
      throw StateError('Rubic export did not return runtime evidence.');
    }
    final output =
        Platform.environment['RUBIC_SMOKE_OUTPUT'] ?? 'build/native-smoke';
    await Directory(output).create(recursive: true);
    final size = data['length'];
    final bytes = base64Decode(data['movie'] as String);
    if (bytes.length != size)
      throw StateError('MP4 truncated while collecting evidence.');
    await File(
      '$output/rubic-native-smoke.mp4',
    ).writeAsBytes(bytes, flush: true);
    await File('$output/voice.json').writeAsString(
      jsonEncode({'acceptedMoveVoiceMs': data['voiceMs'], 'movieBytes': size}),
    );
  },
);
