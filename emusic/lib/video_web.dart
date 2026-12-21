import 'dart:convert';
import 'dart:js_interop';
import 'package:flutter/widgets.dart';
import 'video_session.dart';

@JS('eMusicVideo.mount')
external void _mount(JSObject element, JSString key, JSString videoId);
@JS('eMusicVideo.snapshot')
external JSString _snapshot(JSString key);
@JS('eMusicVideo.command')
external JSBoolean _command(JSString key, JSString command, JSNumber value);
@JS('eMusicVideo.close')
external void _close(JSString key);

VideoSession createVideoSession(String id)=>WebVideoSession(id);

class WebVideoSession implements VideoSession {
  static int _counter=0;
  final String id;
  final String _key='emusic-youtube-${_counter++}';
  late final Widget _surface=HtmlElementView.fromTagName(
    key:ValueKey(_key),tagName:'iframe',
    onElementCreated:(Object element)=>_mount(element as JSObject,_key.toJS,id.toJS),
  );
  WebVideoSession(this.id);
  @override Widget surface(double aspectRatio)=>_surface;
  @override Future<VideoSnapshot> snapshot() async {
    final j=jsonDecode(_snapshot(_key.toJS).toDart) as Map;
    return VideoSnapshot(ready:j['ready']==true,playing:j['playing']==true,buffering:j['buffering']==true,
      timeMs:(j['timeMs'] as num?)?.round()??0,durationMs:(j['durationMs'] as num?)?.round()??0,error:j['error'] as String?);
  }
  Future<void> _send(String name,[int ms=0])async{
    // Synchronous JS command while the user's tap/activation is still active.
    if(!_command(_key.toJS,name.toJS,ms.toJS).toDart)throw StateError('Trình phát chưa sẵn sàng.');
  }
  @override Future<void> play()=>_send('play');
  @override Future<void> pause()=>_send('pause');
  @override Future<void> seek(int ms)=>_send('seek',ms);
  @override Future<void> close()async{_close(_key.toJS);}
}
