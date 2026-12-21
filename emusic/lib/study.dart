import 'dart:convert';
import 'domain.dart';

/// A user-edited interval, measured against the actual player clock.
class Cue {
  final int? startMs, endMs;
  const Cue(this.startMs, this.endMs);
  factory Cue.fromJson(Map<String, dynamic> j) => Cue(j['start'] as int?, j['end'] as int?);
  Map<String, dynamic> toJson() => {'start': startMs, 'end': endMs};
  static const maxMs = 900000;
  bool get hasRange => startMs != null && endMs != null && endMs! > startMs!;
  static int? parseSeconds(String value) {
    final v = value.trim();
    if (v.isEmpty) return null;
    final n = double.tryParse(v.replaceAll(',', '.'));
    if (n == null || !n.isFinite || n < 0 || n > maxMs / 1000) {
      throw const FormatException('Nhập số giây từ 0 đến 900.');
    }
    return (n * 1000).round();
  }
  static String display(int? ms) => ms == null ? '—' : (ms / 1000).toStringAsFixed(2);
}

class Timeline {
  final List<Cue> cues;
  Timeline(List<Cue> cues): cues = List.unmodifiable(cues);
  factory Timeline.fromLesson(Lesson lesson, {String? saved}) {
    final base = lesson.lines.map((l) => Cue(l.source.startMs, l.source.endMs)).toList();
    if (saved != null) {
      try {
        final decoded = jsonDecode(saved) as List;
        if (decoded.length == base.length) {
          final list = decoded.map((e) => Cue.fromJson(Map<String,dynamic>.from(e as Map))).toList();
          if (list.every((c) => (c.startMs == null || (c.startMs! >= 0 && c.startMs! <= Cue.maxMs)) &&
            (c.endMs == null || (c.startMs != null && c.endMs! > c.startMs! && c.endMs! <= Cue.maxMs)))) {
            return Timeline(list);
          }
        }
      } catch (_) { /* A malformed local override never erases source timestamps. */ }
    }
    return Timeline(base);
  }
  String encode() => jsonEncode(cues.map((c) => c.toJson()).toList());
  Cue effective(int i) {
    final c = cues[i];
    if (c.startMs == null) return const Cue(null, null);
    int? next;
    for (var n = i + 1; n < cues.length; n++) {
      final s = cues[n].startMs;
      if (s != null && s > c.startMs!) { next = s; break; }
    }
    final end = c.endMs;
    return Cue(c.startMs, next != null && (end == null || end > next) ? next : end);
  }
  int? activeAt(int ms) {
    // Choose the latest start among the active cues, honoring explicit gaps.
    int? winner, latest;
    for (var i = 0; i < cues.length; i++) {
      final c = effective(i), start = c.startMs;
      if (start != null && start <= ms && (c.endMs == null || ms < c.endMs!) &&
          (latest == null || start >= latest)) { winner = i; latest = start; }
    }
    return winner;
  }
  Timeline edit(int i, Cue updated) {
    final start = updated.startMs, end = updated.endMs;
    if ((start != null && (start < 0 || start > Cue.maxMs)) ||
        (end != null && (start == null || end <= start || end > Cue.maxMs))) {
      throw const FormatException('Kết thúc phải sau bắt đầu (tối đa 900 giây).');
    }
    if (start != null) {
      for (var n = 0; n < cues.length; n++) {
        if (n == i) continue;
        final other = cues[n].startMs;
        if (other == null) continue;
        if ((n < i && other >= start) || (n > i && other <= start)) {
          throw const FormatException('Mốc bắt đầu phải theo thứ tự câu.');
        }
        if (n > i && end != null && end > other) {
          throw const FormatException('Mốc kết thúc không được vượt qua câu sau.');
        }
      }
    }
    final changed = List<Cue>.of(cues)..[i] = updated;
    return Timeline(changed);
  }
}

/// Keep the exact source and level associated with partial AI results.
class ImportDraft {
  final String url, title, lyrics, level;
  final List<LessonLine> completed;
  const ImportDraft(this.url, this.title, this.lyrics, this.level, this.completed);
  bool matches(String url, String lyrics, String level, List<SourceLine> source) {
    if (this.url != url || this.lyrics != lyrics || this.level != level || completed.length > source.length) return false;
    for (var i = 0; i < completed.length; i++) {
      if (jsonEncode(completed[i].source.toJson()) != jsonEncode(source[i].toJson())) return false;
    }
    return true;
  }
  String encode() => jsonEncode({'url':url,'title':title,'lyrics':lyrics,'level':level,'completed':completed.map((l)=>l.toJson()).toList()});
  static ImportDraft? decode(String? raw) {
    try {
      if (raw == null) return null;
      final j = jsonDecode(raw) as Map;
      final level = j['level'] as String;
      if (!['beginner','intermediate','advanced'].contains(level)) return null;
      return ImportDraft(j['url'] as String,j['title'] as String,j['lyrics'] as String,level,
        (j['completed'] as List).map((e)=>LessonLine.fromJson(Map<String,dynamic>.from(e as Map))).toList());
    } catch (_) { return null; }
  }
}

class StudyQuestion {
  final String prompt, pinyin, answer, explanation;
  final List<String> options;
  final String? audio;
  const StudyQuestion(this.prompt,this.pinyin,this.answer,this.explanation,this.options,{this.audio});
}

/// Offline practice generated only from the analyzed text, not additional AI calls.
List<StudyQuestion> makeQuestions(Lesson lesson) {
  final all = <String,Vocab>{};
  for (final l in lesson.lines) {
    for (final w in l.words) { all.putIfAbsent(w.zh,()=>w); }
  }
  final words = all.values.toList()..shuffle();
  final questions = <StudyQuestion>[];
  List<String> choices(String answer, Iterable<String> candidates) {
    final other = candidates.where((c)=>c!=answer).toSet().toList()..shuffle();
    return [answer,...other.take(3)]..shuffle();
  }
  for (var i=0; i<words.length && i<16; i++) {
    final w=words[i];
    if (i % 3 == 1) {
      final options=choices(w.zh,words.map((v)=>v.zh));
      if(options.length>1) questions.add(StudyQuestion('Nghe và chọn chữ Hán','',w.zh,'${w.pinyin} · ${w.vi}',options,audio:w.zh));
    } else if (i % 3 == 2) {
      final line=lesson.lines.firstWhere((l)=>l.source.text.contains(w.zh));
      final options=choices(w.zh,words.map((v)=>v.zh));
      if(options.length>1) questions.add(StudyQuestion(line.source.text.replaceFirst(w.zh,'___'),'',w.zh,line.vi,options));
    } else {
      final options=choices(w.vi,words.map((v)=>v.vi));
      if(options.length>1) questions.add(StudyQuestion(w.zh,w.pinyin,w.vi,'${w.zh} · ${w.pinyin}',options));
    }
  }
  return questions;
}
