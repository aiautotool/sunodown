import 'package:emusic/domain.dart';
import 'package:emusic/study.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('timestamp range derives end; gaps and missing marks do not select a line', () {
    final t=Timeline(const [Cue(1000,null),Cue(3000,4000),Cue(null,null),Cue(5000,null)]);
    expect(t.effective(0).endMs,3000);
    expect(t.activeAt(999),isNull);
    expect(t.activeAt(1000),0);
    expect(t.activeAt(3000),1);
    expect(t.activeAt(4500),isNull);
    expect(t.activeAt(5300),3);
    expect(t.effective(3).hasRange,isFalse);
  });
  test('edit validates sequence, bounds and end; persisted override roundtrips', () {
    final base=Timeline.fromLesson(Lesson.springDawn);
    final edited=base.edit(0,const Cue(1000,2000)).edit(1,const Cue(2000,null));
    expect(edited.cues[0].hasRange,isTrue);
    expect(()=>edited.edit(1,const Cue(999,null)),throwsFormatException);
    expect(()=>edited.edit(0,const Cue(1000,3000)),throwsFormatException);
    expect(()=>edited.edit(2,const Cue(null,3000)),throwsFormatException);
    expect(()=>Cue.parseSeconds('NaN'),throwsFormatException);
    expect(Cue.parseSeconds('1,25'),1250);
    expect(Timeline.fromLesson(Lesson.springDawn,saved:edited.encode()).activeAt(1200),0);
    expect(Timeline.fromLesson(Lesson.springDawn,saved:'bad').cues.first.startMs,isNull);
  });
  test('draft resumes only exact source and level, with valid prefix', () {
    const url=Lesson.springDawnUrl;
    final lesson=Lesson.springDawn;
    final lyrics=lesson.lines.map((l)=>l.source.text).join('\n');
    final d=ImportDraft(url,lesson.title,lyrics,'beginner',lesson.lines.take(2).toList());
    final restored=ImportDraft.decode(d.encode())!;
    expect(restored.matches(url,lyrics,'beginner',parseSource(lyrics)),isTrue);
    expect(restored.completed.length,2);
    expect(restored.matches(url,lyrics,'advanced',parseSource(lyrics)),isFalse);
    expect(restored.matches(url,lyrics,'beginner',parseSource('你好')),isFalse);
    expect(ImportDraft.decode('broken'),isNull);
  });
  test('offline quiz mixes listening, vocabulary and cloze; answer appears once', () {
    final q=makeQuestions(Lesson.springDawn);
    expect(q.any((x)=>x.audio!=null),isTrue);
    expect(q.any((x)=>x.prompt.contains('___')),isTrue);
    expect(q.any((x)=>x.pinyin.isNotEmpty),isTrue);
    for(final item in q){
      expect(item.options.length,greaterThan(1));
      expect(item.options.where((x)=>x==item.answer).length,1);
      expect(item.options.toSet().length,item.options.length);
    }
  });
}
