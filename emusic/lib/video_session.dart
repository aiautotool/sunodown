import 'package:flutter/widgets.dart';

class VideoSnapshot {
  final bool ready, playing, buffering;
  final int timeMs, durationMs;
  final String? error;
  const VideoSnapshot({this.ready=false,this.playing=false,this.buffering=false,this.timeMs=0,this.durationMs=0,this.error});
}

/// Only talks to the official YouTube embedded player. No media extraction.
abstract class VideoSession {
  Widget surface(double aspectRatio);
  Future<VideoSnapshot> snapshot();
  Future<void> play();
  Future<void> pause();
  Future<void> seek(int ms);
  Future<void> close();
}
