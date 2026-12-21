import 'package:emusic/main.dart';
import 'package:emusic/domain.dart';
import 'package:emusic/video_session.dart';
import 'package:emusic/study.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';

class FakeVideo implements VideoSession {
  bool playing=false;
  int time=0, pauses=0,seeks=0,plays=0;
  final _surface=const ColoredBox(key:ValueKey('fake-player'),color:Colors.black);
  @override Widget surface(double a)=>_surface;
  @override Future<VideoSnapshot> snapshot()async=>VideoSnapshot(ready:true,playing:playing,timeMs:time,durationMs:20000);
  @override Future<void> play()async{playing=true;plays++;}
  @override Future<void> pause()async{playing=false;pauses++;}
  @override Future<void> seek(int ms)async{time=ms;seeks++;}
  @override Future<void> close()async{}
}
void main(){
  testWidgets('music stays mounted and playing while studying on small screen', (tester)async{
    tester.view.physicalSize=const Size(390,844);
    tester.view.devicePixelRatio=1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(const MethodChannel('flutter_tts'), (_) async=>1);
    final timing=Timeline(const [Cue(0,3000),Cue(3000,6000),Cue(6000,9000),Cue(9000,12000)]);
    SharedPreferences.setMockInitialValues({'timing:spring-dawn':timing.encode()});
    final prefs=await SharedPreferences.getInstance();
    final fake=FakeVideo();
    await tester.pumpWidget(MaterialApp(home:LessonScreen(lesson:Lesson.springDawn,prefs:prefs,onSave:(_)async{},videoSession:fake)));
    await tester.pump(const Duration(milliseconds:400));
    await tester.pump();
    final surface=find.byKey(const ValueKey('fake-player'));
    expect(surface,findsOneWidget);
    final original=tester.element(surface);
    await tester.tap(find.byTooltip('Phát nhạc YouTube'));
    await tester.pump();
    fake.time=3200;
    await tester.pump(const Duration(milliseconds:400));
    await tester.pump();
    expect(fake.playing,isTrue);
    expect(find.text('Đang phát YouTube'),findsOneWidget);
    expect(find.text('处处闻啼鸟。'),findsOneWidget);
    // Traversing words/grammar cannot remove the visible iframe.
    await tester.drag(find.byKey(const ValueKey('learning-scroll')),const Offset(0,-600));
    await tester.pumpAndSettle();
    expect(tester.element(surface),same(original));
    expect(fake.playing,isTrue);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
    await tester.pump();
    expect(fake.pauses,0);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pump();
    expect(fake.seeks,0);
    await tester.pumpWidget(const SizedBox());
    await tester.pump();
  });
}
