import 'package:flutter/services.dart';

import 'language.dart';

class NativePlatform {
  static const channel = MethodChannel('com.aiautotool.rubic/platform');
  static Future<void> screen(bool value) async {
    try {
      await channel.invokeMethod<void>('screen', value);
    } on PlatformException catch (_) {
    } on MissingPluginException catch (_) {}
  }

  static Future<int> voice(String? file) async {
    if (file == null) return 0;
    try {
      return await channel.invokeMethod<int>(
            'voice',
            RubicLanguage.audioName(file),
          ) ??
          0;
    } on PlatformException catch (_) {
      return 0;
    } on MissingPluginException catch (_) {
      return 0;
    }
  }

  static Future<String?> readLanguage() async {
    try {
      return await channel.invokeMethod<String>('getLanguage');
    } on PlatformException catch (_) {
      return null;
    } on MissingPluginException catch (_) {
      return null;
    }
  }

  static Future<void> saveLanguage(String value) async {
    try {
      await channel.invokeMethod<void>('setLanguage', value);
    } on PlatformException catch (_) {
    } on MissingPluginException catch (_) {}
  }

  static Future<void> stop() async {
    try {
      await channel.invokeMethod<void>('silence');
    } on PlatformException catch (_) {
    } on MissingPluginException catch (_) {}
  }
}
