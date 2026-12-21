import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_tts/flutter_tts.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:youtube_player_iframe/youtube_player_iframe.dart';
import 'api.dart';
import 'domain.dart';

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
  void open(Lesson l)=>Navigator.push(context,MaterialPageRoute(builder:(_)=>LessonScreen(lesson:l,prefs:widget.prefs,onSave:(w)async{if(!cards.any((c)=>c.vocab.zh==w.zh&&c.vocab.vi==w.vi)){setState(()=>cards.add(ReviewCard(w,DateTime.now(),0)));await persist();}})));
  Future<void> add()async{final result=await Navigator.push<Lesson>(context,MaterialPageRoute(builder:(_)=>const ImportPage()));if(result==null||!mounted)return;setState(()=>lessons.insert(0,result));await persist();if(mounted)open(result);}
  Widget tile(Lesson l)=>Card(color:Colors.white,child:ListTile(contentPadding:const EdgeInsets.all(14),leading:Container(padding:const EdgeInsets.all(12),decoration:BoxDecoration(color:const Color(0xffe0eee5),borderRadius:BorderRadius.circular(14)),child:const Icon(Icons.music_note,color:mint)),title:Text(l.title,style:const TextStyle(fontWeight:FontWeight.w700)),subtitle:Text(l.id==Lesson.springDawn.id?'YouTube · 4 câu · Bài học có sẵn':l.videoId==null?'Bài mẫu tự soạn':'${l.lines.length} câu · lưu riêng'),trailing:const Icon(Icons.chevron_right),onTap:()=>open(l)));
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
        const SizedBox(height:20),const Center(child:Text('eMusic 0.1.1 · Flutter · Bản thử nghiệm',style:TextStyle(fontSize:12,color:Colors.black54)))
      ]),bottomNavigationBar:NavigationBar(selectedIndex:page,onDestinationSelected:(v)=>setState(()=>page=v),destinations:const[NavigationDestination(icon:Icon(Icons.home_outlined),label:'Hôm nay'),NavigationDestination(icon:Icon(Icons.library_music_outlined),label:'Bài hát'),NavigationDestination(icon:Icon(Icons.repeat),label:'Ôn tập')]));
  }
}
class ImportPage extends StatefulWidget{const ImportPage({super.key});@override State<ImportPage> createState()=>_ImportPageState();}
class _ImportPageState extends State<ImportPage>{
  final url=TextEditingController(), title=TextEditingController(), lyrics=TextEditingController();
  bool rights=false,busy=false;String level='beginner',status='',error='';
  @override void dispose(){url.dispose();title.dispose();lyrics.dispose();super.dispose();}
  Future<void> run()async{
    final id=youtubeId(url.text);
    if(id==null||!rights){setState(()=>error='Cần link HTTPS YouTube hợp lệ và xác nhận quyền sử dụng lời.');return;}
    List<SourceLine> source;try{source=parseSource(lyrics.text);}catch(e){setState(()=>error=e.toString());return;}
    setState((){busy=true;error='';status='Đang tạo bài…';});
    try{final lines=await MusicApi().analyze(source,level,(n){if(mounted)setState(()=>status='Đã phân tích $n/${source.length} câu');});
      if(mounted)Navigator.pop(context,Lesson(DateTime.now().microsecondsSinceEpoch.toString(),title.text.trim().isEmpty?'Bài hát $id':title.text.trim(),id,lines));}
    catch(e){if(mounted)setState(()=>error='Không tạo được bài học: $e');}finally{if(mounted)setState(()=>busy=false);}
  }
  @override Widget build(BuildContext context)=>Scaffold(appBar:AppBar(title:const Text('Thêm bài hát')),body:panel([
    heading('Tạo bài học mới','Dán video và lời được phép sử dụng.'),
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
    if(error.isNotEmpty)Text(error,style:const TextStyle(color:Colors.red)),FilledButton.icon(onPressed:busy?null:run,icon:const Icon(Icons.auto_awesome),label:Text(busy?status:'Tạo bài học bằng AI'))
  ]));
}
class LessonScreen extends StatefulWidget{
  final Lesson lesson;final SharedPreferences prefs;final Future<void> Function(Vocab) onSave;
  const LessonScreen({super.key,required this.lesson,required this.prefs,required this.onSave});
  @override State<LessonScreen> createState()=>_LessonScreenState();
}
class _LessonScreenState extends State<LessonScreen> with WidgetsBindingObserver{
  final tts=FlutterTts();YoutubePlayerController? player;Timer? timer;int index=0;int? stopAt;bool pinyin=true,translation=true,polling=false;
  @override void initState(){super.initState();WidgetsBinding.instance.addObserver(this);index=(widget.prefs.getInt('cursor:${widget.lesson.id}')??0).clamp(0,widget.lesson.lines.length-1).toInt();
    if(widget.lesson.videoId!=null){player=YoutubePlayerController.fromVideoId(videoId:widget.lesson.videoId!,autoPlay:false,params:const YoutubePlayerParams(showControls:true,showFullscreenButton:true));timer=Timer.periodic(const Duration(milliseconds:350),(_)=>tick());}}
  Future<void> tick()async{if(polling||!mounted||player==null)return;polling=true;try{final t=((await player!.currentTime.timeout(const Duration(seconds:2)))*1000).round();if(!mounted)return;if(stopAt!=null&&t>=stopAt!){stopAt=null;await player!.pauseVideo();}
    final i=widget.lesson.lines.lastIndexWhere((l)=>l.source.startMs!=null&&l.source.startMs!<=t&&(l.source.endMs==null||t<l.source.endMs!));if(i>=0&&i!=index&&mounted)await select(i,seek:false);}catch(_){/* Player not ready: manual lesson navigation remains usable. */}finally{polling=false;}}
  @override void didChangeAppLifecycleState(AppLifecycleState state){if(state!=AppLifecycleState.resumed){player?.pauseVideo();tts.stop();}}
  @override void dispose(){WidgetsBinding.instance.removeObserver(this);timer?.cancel();player?.close();tts.stop();super.dispose();}
  Future<void> select(int i,{bool seek=true})async{if(!mounted||i<0||i>=widget.lesson.lines.length)return;setState(()=>index=i);await widget.prefs.setInt('cursor:${widget.lesson.id}',i);final start=widget.lesson.lines[i].source.startMs;if(seek&&player!=null&&start!=null){stopAt=null;await player!.seekTo(seconds:start/1000,allowSeekAhead:true);}}
  Future<void> speak(String text)async{try{await player?.pauseVideo();if(await tts.isLanguageAvailable('zh-CN')!=true)throw Exception('Thiết bị chưa có giọng Mandarin.');await tts.setLanguage('zh-CN');await tts.setSpeechRate(.42);await tts.speak(text);}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text('Không phát âm được: $e')));}}
  @override Widget build(BuildContext context){
    final l=widget.lesson.lines[index];return Scaffold(appBar:AppBar(title:Text(widget.lesson.title,overflow:TextOverflow.ellipsis)),body:panel([
      if(player!=null)...[YoutubePlayer(controller:player!,aspectRatio:MediaQuery.sizeOf(context).width<400?1.4:16/9),Text(l.source.startMs==null?'Chưa có timestamp · học từng câu thủ công':'Timestamp: ${(l.source.startMs!/1000).toStringAsFixed(1)}s',style:const TextStyle(color:Colors.black54))]else const Text('Bài mẫu câu tự soạn',style:TextStyle(color:Colors.black54)),
      if(widget.lesson.id==Lesson.springDawn.id)...[
        const SizedBox(height:8),
        const Text('Thơ: Mạnh Hạo Nhiên (đời Đường) · Video: TingTing Sing 婷婷唱古文',style:TextStyle(color:Colors.black54,fontSize:12)),
        Wrap(spacing:8,children:[
          TextButton.icon(onPressed:()async{await Clipboard.setData(const ClipboardData(text:Lesson.springDawnUrl));if(context.mounted)ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content:Text('Đã sao chép link YouTube.')));},icon:const Icon(Icons.copy),label:const Text('Sao chép link YouTube')),
          TextButton.icon(onPressed:()async{await Clipboard.setData(const ClipboardData(text:'https://emusic.aiautotool.com/?demo=spring-dawn'));if(context.mounted)ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content:Text('Đã sao chép link bài học.')));},icon:const Icon(Icons.share_outlined),label:const Text('Chia sẻ bài demo')),
        ]),
      ],
      const SizedBox(height:15),Text('CÂU ${index+1} / ${widget.lesson.lines.length}',style:const TextStyle(color:mint,fontWeight:FontWeight.w700)),LinearProgressIndicator(value:(index+1)/widget.lesson.lines.length),const SizedBox(height:15),
      Container(padding:const EdgeInsets.all(24),decoration:BoxDecoration(color:ink,borderRadius:BorderRadius.circular(24)),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Text(l.source.text,style:const TextStyle(color:Colors.white,fontSize:32,fontWeight:FontWeight.w700,height:1.4)),if(pinyin)Text(l.pinyin,style:const TextStyle(color:Color(0xffb3e5b0),fontSize:19)),if(translation)...[const SizedBox(height:12),Text(l.vi,style:const TextStyle(color:Colors.white70,fontSize:17))]])),
      Wrap(spacing:8,children:[FilterChip(label:const Text('Pinyin'),selected:pinyin,onSelected:(v)=>setState(()=>pinyin=v)),FilterChip(label:const Text('Bản dịch'),selected:translation,onSelected:(v)=>setState(()=>translation=v))]),
      Wrap(spacing:8,children:[FilledButton.icon(onPressed:()=>speak(l.source.text),icon:const Icon(Icons.volume_up),label:const Text('Nghe mẫu')),OutlinedButton.icon(onPressed:player!=null&&l.source.startMs!=null&&l.source.endMs!=null?()async{stopAt=l.source.endMs;await player!.seekTo(seconds:l.source.startMs!/1000,allowSeekAhead:true);await player!.playVideo();}:null,icon:const Icon(Icons.replay),label:const Text('Nghe lại câu')),OutlinedButton.icon(onPressed:()=>Navigator.push(context,MaterialPageRoute(builder:(_)=>TutorPage(line:l))),icon:const Icon(Icons.auto_awesome),label:const Text('Hỏi AI'))]),
      const SizedBox(height:20),const Text('Từ vựng',style:TextStyle(fontWeight:FontWeight.w800,fontSize:22)),
      ...l.words.map((w)=>Card(child:ListTile(title:Text(w.zh,style:const TextStyle(fontSize:23,color:mint,fontWeight:FontWeight.w700)),subtitle:Text('${w.pinyin} · ${w.vi}'),trailing:Row(mainAxisSize:MainAxisSize.min,children:[IconButton(tooltip:'Phát âm',onPressed:()=>speak(w.zh),icon:const Icon(Icons.volume_up_outlined)),IconButton(tooltip:'Lưu từ',onPressed:()async{await widget.onSave(w);if(context.mounted)ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content:Text('Đã lưu vào bộ ôn tập.')));},icon:const Icon(Icons.bookmark_add_outlined))])))),
      const SizedBox(height:18),const Text('Ngữ pháp & ví dụ',style:TextStyle(fontWeight:FontWeight.w800,fontSize:22)),Card(child:Padding(padding:const EdgeInsets.all(18),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Text(l.grammar),const SizedBox(height:12),Text(l.example,style:const TextStyle(color:mint))]))),
      OutlinedButton.icon(onPressed:()=>Navigator.push(context,MaterialPageRoute(builder:(_)=>QuizPage(lesson:widget.lesson))),icon:const Icon(Icons.quiz_outlined),label:const Text('Kiểm tra từ vựng')),
      Row(children:[Expanded(child:OutlinedButton(onPressed:index>0?()=>select(index-1):null,child:const Text('Câu trước'))),const SizedBox(width:10),Expanded(child:FilledButton(onPressed:index<widget.lesson.lines.length-1?()=>select(index+1):null,child:const Text('Câu tiếp')))])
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
  late List<Vocab> words;int i=0,score=0;String? chosen;
  @override void initState(){super.initState();final map=<String,Vocab>{};for(final l in widget.lesson.lines){for(final w in l.words){map[w.vi]=w;}}words=map.values.toList()..shuffle();}
  @override Widget build(BuildContext context){if(words.length<2||i>=words.length)return Scaffold(appBar:AppBar(title:const Text('Kết quả')),body:Center(child:Text(words.length<2?'Cần ít nhất hai nghĩa từ khác nhau.':'Bạn đúng $score / ${words.length} câu!',style:const TextStyle(fontSize:22))));
    final w=words[i];final choices=[w.vi,...words.where((v)=>v.vi!=w.vi).take(3).map((v)=>v.vi)]..sort();return Scaffold(appBar:AppBar(title:const Text('Kiểm tra từ vựng')),body:panel([heading('Câu ${i+1}/${words.length}','Chọn nghĩa của từ'),Text(w.zh,style:const TextStyle(fontSize:48,fontWeight:FontWeight.bold,color:mint)),Text(w.pinyin),const SizedBox(height:20),for(final c in choices) Padding(padding:const EdgeInsets.only(bottom:8),child:OutlinedButton(onPressed:chosen!=null?null:()=>setState((){chosen=c;if(c==w.vi)score++;}),child:Text(c))),if(chosen!=null)...[Text(chosen==w.vi?'Chính xác!':'Đáp án: ${w.vi}'),FilledButton(onPressed:()=>setState((){i++;chosen=null;}),child:const Text('Tiếp tục'))]]));}
}
