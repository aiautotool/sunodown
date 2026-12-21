import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_tts/flutter_tts.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:youtube_player_iframe/youtube_player_iframe.dart';
import 'api.dart';
import 'domain.dart';
import 'study.dart';

const ink=Color(0xff18282a), mint=Color(0xff17685a), paper=Color(0xfff6f5ef);
void main() async { WidgetsFlutterBinding.ensureInitialized(); runApp(EMusic(prefs:await SharedPreferences.getInstance())); }
class EMusic extends StatelessWidget {
  final SharedPreferences prefs;
  const EMusic({super.key,required this.prefs});
  @override Widget build(BuildContext context)=>MaterialApp(title:'eMusic · Học tiếng Trung',debugShowCheckedModeBanner:false,theme:ThemeData(useMaterial3:true,fontFamily:'NotoSans',fontFamilyFallback:const ['NotoSansSC'],colorScheme:ColorScheme.fromSeed(seedColor:mint,surface:Colors.white),scaffoldBackgroundColor:paper,appBarTheme:const AppBarTheme(backgroundColor:paper,foregroundColor:ink),inputDecorationTheme:InputDecorationTheme(filled:true,fillColor:Colors.white,border:OutlineInputBorder(borderRadius:BorderRadius.circular(16)))),home:Home(prefs:prefs));
}
Widget heading(String title,String detail)=>Padding(padding:const EdgeInsets.only(bottom:20),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Text(title,style:const TextStyle(fontSize:30,fontWeight:FontWeight.w900,letterSpacing:-.8)),const SizedBox(height:8),Text(detail,style:const TextStyle(color:Colors.black54,fontSize:16))]));
Widget panel(List<Widget> children)=>Center(child:ConstrainedBox(constraints:const BoxConstraints(maxWidth:800),child:ListView(padding:const EdgeInsets.all(20),children:children)));
class Home extends StatefulWidget{
  final SharedPreferences prefs;const Home({super.key,required this.prefs});
  @override State<Home> createState()=>_HomeState();
}
class _HomeState extends State<Home>{
  List<Lesson> lessons=[];List<ReviewCard> cards=[];int page=0;
  @override void initState(){super.initState();try{lessons=decodeList(widget.prefs.getString('lessons')).map(Lesson.fromJson).toList();cards=decodeList(widget.prefs.getString('cards')).map(ReviewCard.fromJson).toList();}catch(_){lessons=[];cards=[];}final demo=Lesson.demoFromUri(Uri.base);if(demo!=null)WidgetsBinding.instance.addPostFrameCallback((_) {if(mounted)open(demo);});}
  Future<void> persist()async{await widget.prefs.setString('lessons',jsonEncode(lessons.map((l)=>l.toJson()).toList()));await widget.prefs.setString('cards',jsonEncode(cards.map((c)=>c.toJson()).toList()));}
  Future<void> open(Lesson l) async {await Navigator.push(context,MaterialPageRoute(builder:(_)=>LessonScreen(lesson:l,prefs:widget.prefs,onSave:(w)async{if(!cards.any((c)=>c.vocab.zh==w.zh&&c.vocab.vi==w.vi)){setState(()=>cards.add(ReviewCard(w,DateTime.now(),0)));await persist();}})));if(mounted)setState((){});}
  Future<void> add()async{final result=await Navigator.push<Lesson>(context,MaterialPageRoute(builder:(_)=>ImportPage(prefs:widget.prefs)));if(result==null||!mounted)return;setState(()=>lessons.insert(0,result));await persist();if(mounted)open(result);}
  int learned(Lesson l)=>(widget.prefs.getStringList('mastered:${l.id}')??[]).where((v){final n=int.tryParse(v);return n!=null&&n>=0&&n<l.lines.length;}).toSet().length;
  Widget tile(Lesson l)=>Card(color:Colors.white,child:ListTile(contentPadding:const EdgeInsets.all(14),leading:Container(padding:const EdgeInsets.all(12),decoration:BoxDecoration(color:const Color(0xffe0eee5),borderRadius:BorderRadius.circular(14)),child:const Icon(Icons.music_note,color:mint)),title:Text(l.title,style:const TextStyle(fontWeight:FontWeight.w700)),subtitle:Text('${l.videoId==null?'Bài mẫu tự soạn':'YouTube'} · Đã thuộc ${learned(l)}/${l.lines.length} câu'),trailing:const Icon(Icons.chevron_right),onTap:()=>open(l)));
  Widget stat(String n,String label,IconData icon)=>Expanded(child:Card(child:Padding(padding:const EdgeInsets.all(17),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Icon(icon,color:mint),Text(n,style:const TextStyle(fontSize:28,fontWeight:FontWeight.w900)),Text(label)]))));
  @override Widget build(BuildContext context){
    final due=cards.where((c)=>!c.due.isAfter(DateTime.now())).toList();
    return Scaffold(appBar:AppBar(title:const Row(children:[Icon(Icons.graphic_eq_rounded,color:mint,size:34),SizedBox(width:8),Text('eMusic',style:TextStyle(fontSize:24,fontWeight:FontWeight.w900,letterSpacing:-1))]),actions:[IconButton(tooltip:'Xóa dữ liệu riêng',icon:const Icon(Icons.settings_outlined),onPressed:()async{final yes=await showDialog<bool>(context:context,builder:(c)=>AlertDialog(title:const Text('Xóa bài học và thẻ trên thiết bị?'),actions:[TextButton(onPressed:()=>Navigator.pop(c,false),child:const Text('Hủy')),FilledButton(onPressed:()=>Navigator.pop(c,true),child:const Text('Xóa'))]));if(yes==true&&mounted){setState((){lessons=[];cards=[];});await widget.prefs.clear();}})]),
      body:panel([
        if(page==0)...[
          Container(padding:const EdgeInsets.all(24),decoration:BoxDecoration(color:ink,borderRadius:BorderRadius.circular(26)),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
            const Text('HỌC VỚI ÂM NHẠC',style:TextStyle(color:Color(0xffa4e1ce),fontWeight:FontWeight.w700,letterSpacing:2,fontSize:12)),
            const SizedBox(height:18),const Text('Nghe yêu thích.\nHiểu từng lời.',style:TextStyle(color:Colors.white,fontWeight:FontWeight.w800,fontSize:36,height:1.08,letterSpacing:-1)),const SizedBox(height:14),
            const Text('Cùng AI biến bài hát tiếng Trung thành bài học cá nhân.',style:TextStyle(color:Colors.white70,fontSize:16)),const SizedBox(height:20),
            FilledButton.icon(style:FilledButton.styleFrom(backgroundColor:const Color(0xffb3e5b0),foregroundColor:ink),onPressed:add,icon:const Icon(Icons.add_link),label:const Text('Dán link YouTube'))])),
          const SizedBox(height:14),Row(children:[stat(lessons.length.toString(),'Bài học',Icons.library_music_outlined),stat(due.length.toString(),'Từ cần ôn',Icons.psychology_alt_outlined)]),
          const SizedBox(height:20),heading('Bắt đầu học','Mở bài mẫu có video và lời, không cần nhập gì.'),tile(Lesson.springDawn),tile(Lesson.demo),if(lessons.isNotEmpty)tile(lessons.first)
        ]else if(page==1)...[heading('Bài hát của bạn','Học theo những bài bạn yêu thích.'),FilledButton.icon(onPressed:add,icon:const Icon(Icons.add),label:const Text('Thêm bài hát')),tile(Lesson.springDawn),tile(Lesson.demo),...lessons.map(tile)]
        else ...[heading('Ôn tập','Từ đã lưu sẽ được lên lịch ôn lại.'),if(due.isEmpty)const Card(child:Padding(padding:EdgeInsets.all(20),child:Text('Chưa có từ đến hạn. Lưu từ trong bài học.'))),...due.map((c)=>ReviewTile(key:ValueKey('${c.vocab.zh}:${c.vocab.vi}'),card:c,onRate:(good)async{final i=cards.indexOf(c);if(i<0)return;setState(()=>cards[i]=c.rate(good,DateTime.now()));await persist();}))],
        const SizedBox(height:20),const Center(child:Text('eMusic 0.2.0 · Flutter · Bản thử nghiệm',style:TextStyle(fontSize:12,color:Colors.black54)))
      ]),bottomNavigationBar:NavigationBar(selectedIndex:page,onDestinationSelected:(v)=>setState(()=>page=v),destinations:const[NavigationDestination(icon:Icon(Icons.home_outlined),label:'Hôm nay'),NavigationDestination(icon:Icon(Icons.library_music_outlined),label:'Bài hát'),NavigationDestination(icon:Icon(Icons.repeat),label:'Ôn tập')]));
  }
}
class ImportPage extends StatefulWidget{final SharedPreferences? prefs;const ImportPage({super.key,this.prefs});@override State<ImportPage> createState()=>_ImportPageState();}
class _ImportPageState extends State<ImportPage>{
  final url=TextEditingController(), title=TextEditingController(), lyrics=TextEditingController();
  bool rights=false,busy=false,cancel=false;String level='beginner',status='',error='';
  ImportDraft? draft;
  @override void initState(){super.initState();draft=ImportDraft.decode(widget.prefs?.getString('importDraft'));final d=draft;if(d!=null){url.text=d.url;title.text=d.title;lyrics.text=d.lyrics;level=d.level;status='Đã lưu ${d.completed.length} câu từ lần trước.';}}
  Future<void> checkpoint(ImportDraft d)async{draft=d;await widget.prefs?.setString('importDraft',d.encode());}
  Future<void> clearDraft()async{await widget.prefs?.remove('importDraft');if(mounted)setState((){draft=null;url.clear();title.clear();lyrics.clear();rights=false;level='beginner';status='';error='';});}
  @override void dispose(){url.dispose();title.dispose();lyrics.dispose();super.dispose();}
  Future<void> run()async{
    final id=youtubeId(url.text);
    if(id==null||!rights){setState(()=>error='Cần link HTTPS YouTube hợp lệ và xác nhận quyền sử dụng lời.');return;}
    List<SourceLine> source;try{source=parseSource(lyrics.text);}catch(e){setState(()=>error=e.toString());return;}
    final inputUrl=url.text,inputTitle=title.text,inputLyrics=lyrics.text,inputLevel=level;
    final old=draft;final completed=old!=null&&old.matches(inputUrl,inputLyrics,inputLevel,source)?old.completed:<LessonLine>[];
    setState((){busy=true;cancel=false;error='';status='Đang phân tích ${completed.length}/${source.length} câu…';});
    try{
      await checkpoint(ImportDraft(inputUrl,inputTitle,inputLyrics,inputLevel,completed));
      final lines=await MusicApi().analyze(source,inputLevel,(n){if(mounted)setState(()=>status='Đã phân tích $n/${source.length} câu');},completed:completed,onChunk:(partial)async{if(mounted)await checkpoint(ImportDraft(inputUrl,inputTitle,inputLyrics,inputLevel,partial));},shouldContinue:()=>mounted&&!cancel);
      if(!mounted)return;if(cancel){setState(()=>error='Đã dừng. Có thể tiếp tục từ phần đã lưu.');return;}
      final result=Lesson(DateTime.now().microsecondsSinceEpoch.toString(),inputTitle.trim().isEmpty?'Bài hát $id':inputTitle.trim(),id,lines);
      await widget.prefs?.remove('importDraft');
      if(mounted)Navigator.pop(context,result);
    }catch(e){if(mounted)setState(()=>error=cancel?'Đã dừng. Có thể tiếp tục từ phần đã lưu.':'Không tạo được bài học: $e. Phần đã phân tích được giữ lại.');}finally{if(mounted)setState(()=>busy=false);}
  }
  @override Widget build(BuildContext context)=>Scaffold(appBar:AppBar(title:const Text('Thêm bài hát')),body:panel([
    heading('Tạo bài học mới','Dán video và lời được phép sử dụng.'),
    if(draft!=null&&!busy)Card(child:ListTile(leading:const Icon(Icons.restore),title:Text('Bản nháp · ${draft!.completed.length} câu đã phân tích'),subtitle:const Text('Xác nhận quyền rồi bấm tạo bài để tiếp tục.'),trailing:IconButton(tooltip:'Xóa bản nháp',icon:const Icon(Icons.delete_outline),onPressed:clearDraft))),
    Card(child:ListTile(
      leading:const Icon(Icons.play_circle_outline,color:mint),
      title:const Text('Dùng link YouTube mẫu'),
      subtitle:const Text('春晓 · điền sẵn video, tên và lời thơ'),
      trailing:const Icon(Icons.download_outlined),
      onTap:busy?null:()=>setState((){url.text=Lesson.springDawnUrl;title.text=Lesson.springDawn.title;lyrics.text=Lesson.springDawn.lines.map((l)=>l.source.text).join('\n');rights=false;error='';}),
    )),
    const SizedBox(height:12),
    TextField(controller:url,enabled:!busy,keyboardType:TextInputType.url,decoration:const InputDecoration(labelText:'Link YouTube',prefixIcon:Icon(Icons.link))),const SizedBox(height:12),
    TextField(controller:title,enabled:!busy,maxLength:100,decoration:const InputDecoration(labelText:'Tên bài học (tùy chọn)')),
    DropdownButtonFormField<String>(initialValue:level,decoration:const InputDecoration(labelText:'Trình độ'),items:const[DropdownMenuItem(value:'beginner',child:Text('Mới bắt đầu')),DropdownMenuItem(value:'intermediate',child:Text('Trung cấp')),DropdownMenuItem(value:'advanced',child:Text('Nâng cao'))],onChanged:busy?null:(v)=>setState(()=>level=v!)),
    const SizedBox(height:12),TextField(controller:lyrics,enabled:!busy,minLines:6,maxLines:12,maxLength:32000,decoration:const InputDecoration(labelText:'Lời tiếng Trung / LRC / SRT / VTT',alignLabelWithHint:true)),
    const Text('Video phát trực tiếp qua YouTube. Ứng dụng không tự tải lời hoặc âm thanh từ YouTube.',style:TextStyle(color:Colors.black54)),
    CheckboxListTile(value:rights,onChanged:busy?null:(v)=>setState(()=>rights=v??false),title:const Text('Tôi có quyền gửi lời này cho AI phân tích và lưu bài học riêng trên thiết bị.')),
    if(error.isNotEmpty)Text(error,style:const TextStyle(color:Colors.red)),FilledButton.icon(onPressed:busy?null:run,icon:const Icon(Icons.auto_awesome),label:Text(busy?status:'Tạo bài học bằng AI')),if(busy)OutlinedButton(onPressed:()=>setState(()=>cancel=true),child:Text(cancel?'Đang dừng sau lô hiện tại…':'Dừng và giữ tiến độ'))
  ]));
}
class LessonScreen extends StatefulWidget{
  final Lesson lesson;final SharedPreferences prefs;final Future<void> Function(Vocab) onSave;
  const LessonScreen({super.key,required this.lesson,required this.prefs,required this.onSave});
  @override State<LessonScreen> createState()=>_LessonScreenState();
}
class _LessonScreenState extends State<LessonScreen> with WidgetsBindingObserver{
  final tts=FlutterTts();
  YoutubePlayerController? player;
  Timer? timer;
  late Timeline timeline;
  Set<String> mastered={};
  int index=0, clockMs=0;
  Cue? segment;
  bool repeating=false, pinyin=true, translation=true, polling=false, commanding=false, follow=true,
      listening=false, revealed=false, clockReady=false, foreground=true;
  String get timingKey=>'timing:${widget.lesson.id}';
  String get masteredKey=>'mastered:${widget.lesson.id}';
  @override void initState(){
    super.initState();WidgetsBinding.instance.addObserver(this);
    index=(widget.prefs.getInt('cursor:${widget.lesson.id}')??0).clamp(0,widget.lesson.lines.length-1).toInt();
    timeline=Timeline.fromLesson(widget.lesson,saved:widget.prefs.getString(timingKey));
    mastered=(widget.prefs.getStringList(masteredKey)??[]).where((v){final n=int.tryParse(v);return n!=null&&n>=0&&n<widget.lesson.lines.length;}).toSet();
    if(widget.lesson.videoId!=null){
      player=YoutubePlayerController.fromVideoId(videoId:widget.lesson.videoId!,autoPlay:false,params:const YoutubePlayerParams(showControls:true,showFullscreenButton:true));
      timer=Timer.periodic(const Duration(milliseconds:350),(_)=>tick());
    }
  }
  void message(String value){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(value)));}
  Future<void> playerAction(Future<void> Function() action) async {
    if(commanding||player==null)return;
    setState(()=>commanding=true);
    try{await action().timeout(const Duration(seconds:4));}
    catch(_){message('Video chưa sẵn sàng. Hãy bấm phát trên YouTube hoặc mở link video.');}
    finally{if(mounted)setState(()=>commanding=false);}
  }
  Future<void> tick()async{
    if(polling||commanding||!mounted||!foreground||player==null)return;
    polling=true;
    try{
      final t=((await player!.currentTime.timeout(const Duration(seconds:2)))*1000).round();
      if(!mounted||commanding||!foreground)return;
      if(!clockReady||t~/100!=clockMs~/100)setState((){clockMs=t;clockReady=true;});
      final cue=segment;
      if(cue!=null&&cue.hasRange&&t>=cue.endMs!){
        if(repeating){
          await playerAction(()async{await player!.seekTo(seconds:cue.startMs!/1000,allowSeekAhead:true);await player!.playVideo();});
        }else{
          setState(()=>segment=null);
          await playerAction(()=>player!.pauseVideo());
        }
        return;
      }
      final i=timeline.activeAt(t);
      if(follow&&segment==null&&i!=null&&i!=index)await select(i,seek:false);
    }catch(_){/* Manual lesson navigation remains available if the embed cannot load. */}
    finally{polling=false;}
  }
  @override void didChangeAppLifecycleState(AppLifecycleState state){
    foreground=state==AppLifecycleState.resumed;
    if(!foreground){segment=null;repeating=false;player?.pauseVideo();tts.stop();}
  }
  @override void dispose(){WidgetsBinding.instance.removeObserver(this);timer?.cancel();player?.close();tts.stop();super.dispose();}
  Future<void> select(int i,{bool seek=true})async{
    if(!mounted||i<0||i>=widget.lesson.lines.length)return;
    final start=timeline.cues[i].startMs;
    setState((){index=i;revealed=false;if(seek){segment=null;repeating=false;follow=start!=null;}});
    if(seek&&player!=null&&start!=null){
      await playerAction(()=>player!.seekTo(seconds:start/1000,allowSeekAhead:true));
    }
    await widget.prefs.setInt('cursor:${widget.lesson.id}',i);
  }
  Future<void> playSegment(bool loop)async{
    final cue=timeline.effective(index);
    if(!cue.hasRange||player==null)return;
    if(commanding)return;
    setState((){segment=cue;repeating=loop;follow=true;});
    await playerAction(()async{await tts.stop();await player!.seekTo(seconds:cue.startMs!/1000,allowSeekAhead:true);await player!.playVideo();});
  }
  Future<void> stopSegment()async{
    setState((){segment=null;repeating=false;follow=false;});
    await playerAction(()=>player!.pauseVideo());
  }
  Future<void> speak(String text)async{
    try{
      if(player!=null){setState((){segment=null;repeating=false;});await playerAction(()=>player!.pauseVideo());}
      await tts.stop();
      if(await tts.isLanguageAvailable('zh-CN')!=true)throw Exception('Thiết bị chưa có giọng Mandarin.');
      await tts.setLanguage('zh-CN');await tts.setSpeechRate(.42);await tts.speak(text);
    }catch(e){message('Không phát âm được: $e');}
  }
  Future<void> mark() async {
    final key=index.toString();
    setState((){if(mastered.contains(key)){mastered.remove(key);}else{mastered.add(key);}});
    await widget.prefs.setStringList(masteredKey,mastered.toList());
  }
  Future<void> allLines() async {
    final chosen=await showModalBottomSheet<int>(context:context,isScrollControlled:true,showDragHandle:true,builder:(context)=>SafeArea(child:FractionallySizedBox(heightFactor:.78,child:Column(children:[
      Padding(padding:const EdgeInsets.all(12),child:Text('Toàn bộ lời · ${mastered.length}/${timeline.cues.length} đã thuộc',style:const TextStyle(fontWeight:FontWeight.bold,fontSize:19))),
      Expanded(child:ListView.builder(itemCount:widget.lesson.lines.length,itemBuilder:(context,i){
        final l=widget.lesson.lines[i],cue=timeline.cues[i];
        return ListTile(selected:i==index,leading:Icon(mastered.contains(i.toString())?Icons.check_circle:Icons.music_note,color:mint),
          title:Text(l.source.text),subtitle:Text('${cue.startMs==null?'Chưa có mốc':'${Cue.display(cue.startMs)}s'} · ${l.pinyin}'),
          trailing:const Icon(Icons.chevron_right),onTap:()=>Navigator.pop(context,i));
      }))
    ]))));
    if(chosen!=null&&mounted)await select(chosen);
  }
  Future<void> timingDialog()async{
    if(player==null)return;
    final editIndex=index,cue=timeline.cues[index];
    final start=TextEditingController(text:cue.startMs==null?'':Cue.display(cue.startMs)),
      end=TextEditingController(text:cue.endMs==null?'':Cue.display(cue.endMs));
    String error='';
    final edited=await showDialog<Timeline>(context:context,builder:(context)=>StatefulBuilder(builder:(context,update)=>AlertDialog(
      title:const Text('Đặt thời gian câu'),
      content:SingleChildScrollView(child:Column(mainAxisSize:MainAxisSize.min,crossAxisAlignment:CrossAxisAlignment.start,children:[
        Text(widget.lesson.lines[editIndex].source.text,style:const TextStyle(fontSize:21,fontWeight:FontWeight.bold)),
        const Text('Nhập số giây thực tế của video. Nếu bỏ trống điểm kết thúc, dùng mốc bắt đầu của câu sau.'),
        const SizedBox(height:12),TextField(controller:start,keyboardType:const TextInputType.numberWithOptions(decimal:true),decoration:const InputDecoration(labelText:'Bắt đầu (giây)')),
        if(clockReady)TextButton(onPressed:()=>update(()=>start.text=Cue.display(clockMs)),child:const Text('Lấy thời gian hiện tại làm đầu')),
        TextField(controller:end,keyboardType:const TextInputType.numberWithOptions(decimal:true),decoration:const InputDecoration(labelText:'Kết thúc (giây)')),
        if(clockReady)TextButton(onPressed:()=>update(()=>end.text=Cue.display(clockMs)),child:const Text('Lấy thời gian hiện tại làm cuối')),
        if(error.isNotEmpty)Text(error,style:const TextStyle(color:Colors.red)),
      ])),
      actions:[TextButton(onPressed:()=>Navigator.pop(context),child:const Text('Hủy')),FilledButton(onPressed:(){
        try{Navigator.pop(context,timeline.edit(editIndex,Cue(Cue.parseSeconds(start.text),Cue.parseSeconds(end.text))));}
        catch(e){update(()=>error=e.toString());}
      },child:const Text('Lưu mốc'))],
    )));
    // A dismissed dialog may animate its fields out; dispose after the route has settled.
    Future<void>.delayed(const Duration(milliseconds:300),(){start.dispose();end.dispose();});
    if(edited==null||!mounted)return;
    setState((){timeline=edited;segment=null;repeating=false;follow=false;});
    await widget.prefs.setString(timingKey,timeline.encode());message('Đã lưu mốc thời gian trên thiết bị.');
  }
  Future<void> capture(bool isEnd)async{
    if(!clockReady){message('Hãy mở video để lấy thời gian thực tế.');return;}
    try{
      final old=timeline.cues[index];
      final next=timeline.edit(index,isEnd?Cue(old.startMs,clockMs):Cue(clockMs,old.endMs!=null&&old.endMs!>clockMs?old.endMs:null));
      setState((){timeline=next;follow=false;segment=null;repeating=false;});
      await widget.prefs.setString(timingKey,next.encode());message('Đã lưu ${isEnd?'điểm cuối':'điểm đầu'} câu.');
    }catch(e){message(e.toString());}
  }
  Future<void> openPractice(Widget page)async{
    if(player!=null)await stopSegment();
    await tts.stop();
    if(mounted)await Navigator.push(context,MaterialPageRoute(builder:(_)=>page));
  }
  @override Widget build(BuildContext context){
    final l=widget.lesson.lines[index],cue=timeline.effective(index);
    final showText=!listening||revealed;
    return Scaffold(appBar:AppBar(title:Text(widget.lesson.title,overflow:TextOverflow.ellipsis),actions:[IconButton(tooltip:'Toàn bộ lời',onPressed:allLines,icon:const Icon(Icons.list_alt))]),body:panel([
      if(player!=null)...[
        YoutubePlayer(controller:player!,aspectRatio:16/9),
        Row(children:[Icon(Icons.schedule,color:mint,size:16),const SizedBox(width:6),Expanded(child:Text(clockReady?'Video: ${Cue.display(clockMs)}s · ${cue.startMs==null?'Chưa có mốc':'${Cue.display(cue.startMs)}–${Cue.display(cue.endMs)}s'}':'Đang chờ trình phát YouTube',style:const TextStyle(fontSize:12,color:Colors.black54))),FilterChip(label:const Text('Tự theo lời'),selected:follow,onSelected:(v)=>setState(()=>follow=v))]),
        Wrap(spacing:6,runSpacing:4,children:[
          OutlinedButton.icon(onPressed:timingDialog,icon:const Icon(Icons.edit_outlined),label:const Text('Chỉnh mốc')),
          OutlinedButton(onPressed:commanding||!clockReady?null:()=>capture(false),child:const Text('Đánh đầu')),
          OutlinedButton(onPressed:commanding||!clockReady?null:()=>capture(true),child:const Text('Đánh cuối')),
          TextButton.icon(onPressed:()async{await Clipboard.setData(ClipboardData(text:'https://www.youtube.com/watch?v=${widget.lesson.videoId}'));message('Đã sao chép link YouTube.');},icon:const Icon(Icons.copy),label:const Text('Link YouTube')),
        ]),
        if(widget.lesson.id==Lesson.springDawn.id)const Text('Thơ: Mạnh Hạo Nhiên · Video: TingTing Sing 婷婷唱古文',style:TextStyle(color:Colors.black54,fontSize:12)),
      ]else const Text('Bài mẫu câu tự soạn',style:TextStyle(color:Colors.black54)),
      const SizedBox(height:12),
      Row(children:[Expanded(child:Text('CÂU ${index+1} / ${widget.lesson.lines.length}',style:const TextStyle(color:mint,fontWeight:FontWeight.w700))),Text('Đã thuộc ${mastered.length}/${widget.lesson.lines.length}')]),
      LinearProgressIndicator(value:mastered.length/widget.lesson.lines.length),
      const SizedBox(height:12),
      SegmentedButton<bool>(segments:const[ButtonSegment(value:false,label:Text('Học lời'),icon:Icon(Icons.menu_book)),ButtonSegment(value:true,label:Text('Luyện nghe'),icon:Icon(Icons.headphones))],selected:{listening},onSelectionChanged:(v)=>setState((){listening=v.first;revealed=false;})),
      const SizedBox(height:12),
      Container(padding:const EdgeInsets.all(24),decoration:BoxDecoration(color:ink,borderRadius:BorderRadius.circular(24)),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
        if(showText)...[
          Text(l.source.text,style:const TextStyle(color:Colors.white,fontSize:32,fontWeight:FontWeight.w700,height:1.4)),
          if(pinyin)Text(l.pinyin,style:const TextStyle(color:Color(0xffb3e5b0),fontSize:19)),
          if(translation)...[const SizedBox(height:12),Text(l.vi,style:const TextStyle(color:Colors.white70,fontSize:17))]
        ]else ...[
          const Icon(Icons.headphones,color:Color(0xffb3e5b0),size:32),const SizedBox(height:10),
          const Text('Nghe rồi thử nhắc lại',style:TextStyle(color:Colors.white,fontSize:24,fontWeight:FontWeight.bold)),
          const Text('Nghe câu mẫu hoặc đoạn video đã đặt mốc. Sau đó mở lời để đối chiếu.',style:TextStyle(color:Colors.white70)),
          TextButton(onPressed:()=>setState(()=>revealed=true),child:const Text('Hiện lời',style:TextStyle(color:Color(0xffb3e5b0))))
        ],
      ])),
      if(showText)Wrap(spacing:8,children:[FilterChip(label:const Text('Pinyin'),selected:pinyin,onSelected:(v)=>setState(()=>pinyin=v)),FilterChip(label:const Text('Bản dịch'),selected:translation,onSelected:(v)=>setState(()=>translation=v))]),
      Wrap(spacing:8,runSpacing:4,children:[
        FilledButton.icon(onPressed:()=>speak(l.source.text),icon:const Icon(Icons.volume_up),label:const Text('Nghe mẫu')),
        OutlinedButton.icon(onPressed:player!=null&&cue.hasRange&&!commanding?()=>playSegment(false):null,icon:const Icon(Icons.replay),label:const Text('Nghe lại câu')),
        if(player!=null)OutlinedButton.icon(onPressed:commanding?null:segment!=null?stopSegment:cue.hasRange?()=>playSegment(true):null,icon:Icon(segment!=null?Icons.stop:Icons.repeat),label:Text(segment!=null?'Dừng đoạn':'Lặp câu')),
        if(showText)OutlinedButton.icon(onPressed:()=>openPractice(TutorPage(line:l)),icon:const Icon(Icons.auto_awesome),label:const Text('Hỏi AI')),
      ]),
      if(player!=null&&!cue.hasRange)const Text('Đặt mốc đầu/cuối để luyện lặp câu theo video.',style:TextStyle(fontSize:12,color:Colors.black54)),
      if(showText)...[
        const SizedBox(height:14),
        FilledButton.tonalIcon(onPressed:mark,icon:Icon(mastered.contains(index.toString())?Icons.check_circle:Icons.check_circle_outline),label:Text(mastered.contains(index.toString())?'Đã thuộc câu này':'Đánh dấu đã thuộc')),
      ],
      Row(children:[Expanded(child:OutlinedButton(onPressed:index>0&&!commanding?()=>select(index-1):null,child:const Text('Câu trước'))),const SizedBox(width:10),Expanded(child:FilledButton(onPressed:index<widget.lesson.lines.length-1&&!commanding?()=>select(index+1):null,child:const Text('Câu tiếp')))]),
      if(showText)...[
        const SizedBox(height:20),const Text('Từ vựng',style:TextStyle(fontWeight:FontWeight.w800,fontSize:22)),
        ...l.words.map((w)=>Card(child:ListTile(title:Text(w.zh,style:const TextStyle(fontSize:23,color:mint,fontWeight:FontWeight.w700)),subtitle:Text('${w.pinyin} · ${w.vi}'),trailing:Row(mainAxisSize:MainAxisSize.min,children:[
          IconButton(tooltip:'Phát âm',onPressed:()=>speak(w.zh),icon:const Icon(Icons.volume_up_outlined)),
          IconButton(tooltip:'Lưu từ',onPressed:()async{await widget.onSave(w);message('Đã lưu vào bộ ôn tập.');},icon:const Icon(Icons.bookmark_add_outlined))
        ])))),
        const SizedBox(height:18),const Text('Ngữ pháp & ví dụ',style:TextStyle(fontWeight:FontWeight.w800,fontSize:22)),
        Card(child:Padding(padding:const EdgeInsets.all(18),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Text(l.grammar),const SizedBox(height:12),Text(l.example,style:const TextStyle(color:mint))]))),
      ],
      OutlinedButton.icon(onPressed:()=>openPractice(QuizPage(lesson:widget.lesson)),icon:const Icon(Icons.quiz_outlined),label:const Text('Luyện tập: nghe, từ vựng, điền chữ')),
      if(widget.lesson.id==Lesson.springDawn.id)TextButton.icon(onPressed:()async{await Clipboard.setData(const ClipboardData(text:'https://emusic.aiautotool.com/?demo=spring-dawn'));message('Đã sao chép link bài học.');},icon:const Icon(Icons.share_outlined),label:const Text('Chia sẻ bài demo')),
    ]));
  }
}
class ReviewTile extends StatefulWidget{final ReviewCard card;final void Function(bool) onRate;const ReviewTile({super.key,required this.card,required this.onRate});@override State<ReviewTile> createState()=>_ReviewTileState();}
class _ReviewTileState extends State<ReviewTile>{bool shown=false;@override Widget build(BuildContext context)=>Card(child:Padding(padding:const EdgeInsets.all(18),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Text(widget.card.vocab.zh,style:const TextStyle(fontSize:30,fontWeight:FontWeight.w700)),if(shown)...[Text(widget.card.vocab.pinyin),Text(widget.card.vocab.vi),Row(children:[Expanded(child:OutlinedButton(onPressed:()=>widget.onRate(false),child:const Text('Cần ôn lại'))),const SizedBox(width:8),Expanded(child:FilledButton(onPressed:()=>widget.onRate(true),child:const Text('Đã nhớ')))])]else TextButton(onPressed:()=>setState(()=>shown=true),child:const Text('Hiện nghĩa'))])));}
class TutorPage extends StatefulWidget{final LessonLine line;const TutorPage({super.key,required this.line});@override State<TutorPage> createState()=>_TutorPageState();}
class _TutorPageState extends State<TutorPage>{
  final q=TextEditingController();String answer='';bool busy=false;@override void dispose(){q.dispose();super.dispose();}
  Future<void> ask()async{if(q.text.trim().isEmpty||busy)return;setState((){busy=true;answer='';});try{final r=await MusicApi().tutor(widget.line,q.text.trim());if(mounted)setState(()=>answer=r);}catch(e){if(mounted)setState(()=>answer='AI chưa sẵn sàng: $e');}finally{if(mounted)setState(()=>busy=false);}}
  @override Widget build(BuildContext context)=>Scaffold(appBar:AppBar(title:const Text('Giáo viên AI')),body:panel([heading('Hiểu sâu hơn',widget.line.source.text),TextField(controller:q,maxLength:500,decoration:const InputDecoration(labelText:'Bạn muốn hỏi gì?')),Wrap(spacing:8,children:['Giải thích ngữ pháp','Cho ví dụ giao tiếp','Tại sao dùng từ này?'].map((v)=>ActionChip(label:Text(v),onPressed:()=>q.text=v)).toList()),FilledButton(onPressed:busy?null:ask,child:Text(busy?'Đang trả lời…':'Hỏi giáo viên')),if(answer.isNotEmpty)Card(child:Padding(padding:const EdgeInsets.all(20),child:SelectableText(answer)))]));
}
class QuizPage extends StatefulWidget{final Lesson lesson;const QuizPage({super.key,required this.lesson});@override State<QuizPage> createState()=>_QuizPageState();}
class _QuizPageState extends State<QuizPage>{
  late List<StudyQuestion> questions;
  final tts=FlutterTts();
  int i=0,score=0;String? chosen;
  @override void initState(){super.initState();questions=makeQuestions(widget.lesson);}
  @override void dispose(){tts.stop();super.dispose();}
  Future<void> hear(String text)async{try{await tts.stop();if(await tts.isLanguageAvailable('zh-CN')!=true)throw StateError('Thiết bị chưa có giọng Mandarin.');await tts.setLanguage('zh-CN');await tts.setSpeechRate(.42);await tts.speak(text);}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text('Không phát âm được: $e')));}}
  @override Widget build(BuildContext context){
    if(questions.isEmpty||i>=questions.length)return Scaffold(appBar:AppBar(title:const Text('Kết quả')),body:panel([
      heading(questions.isEmpty?'Chưa đủ từ':'Hoàn thành luyện tập',questions.isEmpty?'Cần ít nhất hai từ khác nhau.':'Bạn đúng $score / ${questions.length} câu.'),
      if(questions.isNotEmpty)FilledButton(onPressed:()=>setState((){questions=makeQuestions(widget.lesson);i=0;score=0;chosen=null;}),child:const Text('Luyện lại')),
      OutlinedButton(onPressed:()=>Navigator.pop(context),child:const Text('Về bài học'))
    ]));
    final q=questions[i];
    return Scaffold(appBar:AppBar(title:const Text('Luyện tập')),body:panel([
      heading('Câu ${i+1}/${questions.length}',q.audio!=null?'Luyện nghe':q.prompt.contains('___')?'Điền chữ còn thiếu':'Chọn nghĩa đúng'),
      LinearProgressIndicator(value:(i+1)/questions.length),
      const SizedBox(height:20),Text(q.prompt,style:const TextStyle(fontSize:30,fontWeight:FontWeight.bold,color:mint)),
      if(q.pinyin.isNotEmpty)Text(q.pinyin),
      if(q.audio!=null)FilledButton.icon(onPressed:()=>hear(q.audio!),icon:const Icon(Icons.headphones),label:const Text('Nghe từ')),
      if(q.audio!=null&&chosen!=null)Text(q.audio!,style:const TextStyle(fontSize:24)),
      const SizedBox(height:20),
      for(final c in q.options)Padding(padding:const EdgeInsets.only(bottom:8),child:OutlinedButton(onPressed:chosen!=null?null:()=>setState((){chosen=c;if(c==q.answer)score++;}),child:Text(c))),
      if(chosen!=null)...[
        Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Text(chosen==q.answer?'Chính xác!':'Đáp án: ${q.answer}',style:TextStyle(fontWeight:FontWeight.bold,color:chosen==q.answer?mint:Colors.red)),Text(q.explanation)]))),
        FilledButton(onPressed:()=>setState((){i++;chosen=null;}),child:const Text('Tiếp tục'))
      ]
    ]));
  }
}
