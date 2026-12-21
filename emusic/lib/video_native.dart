import 'package:flutter/widgets.dart';
import 'package:youtube_player_iframe/youtube_player_iframe.dart';
import 'video_session.dart';

VideoSession createVideoSession(String id)=>NativeVideoSession(id);

class NativeVideoSession implements VideoSession {
  final YoutubePlayerController controller;
  YoutubePlayerValue? _value;
  NativeVideoSession(String id):controller=YoutubePlayerController.fromVideoId(
    videoId:id,autoPlay:false,params:const YoutubePlayerParams(showControls:true,showFullscreenButton:true));
  @override Widget surface(double aspectRatio)=>YoutubeValueBuilder(controller:controller,builder:(context,value){
    _value=value;
    return YoutubePlayer(controller:controller,aspectRatio:aspectRatio);
  });
  @override Future<VideoSnapshot> snapshot() async {
    final v=_value;
    if(v==null||!v.isReady)return const VideoSnapshot();
    if(v.hasError)return VideoSnapshot(error:'YouTube: ${v.error.name}');
    final seconds=await controller.currentTime;
    return VideoSnapshot(ready:true,playing:v.playerState==PlayerState.playing,buffering:v.playerState==PlayerState.buffering,
      timeMs:(seconds*1000).round());
  }
  @override Future<void> play()=>controller.playVideo();
  @override Future<void> pause()=>controller.pauseVideo();
  @override Future<void> seek(int ms)=>controller.seekTo(seconds:ms/1000,allowSeekAhead:true);
  @override Future<void> close()=>controller.close();
}
