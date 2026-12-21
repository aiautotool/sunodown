import 'dart:convert';

String? youtubeId(String input) {
  final uri = Uri.tryParse(input.trim());
  if (uri == null || uri.scheme != 'https' || uri.userInfo.isNotEmpty || uri.hasPort) return null;
  final host = uri.host.toLowerCase();
  String? id;
  if (host == 'youtu.be' && uri.pathSegments.length == 1) {
    id = uri.pathSegments.first;
  } else if (['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com'].contains(host)) {
    if (uri.path == '/watch') {
      id = uri.queryParameters['v'];
    } else if (uri.pathSegments.length == 2 && ['shorts', 'embed', 'live'].contains(uri.pathSegments.first)) {
      id = uri.pathSegments[1];
    }
  }
  return id != null && RegExp(r'^[A-Za-z0-9_-]{11}$').hasMatch(id) ? id : null;
}

class SourceLine {
  final String text;
  final int? startMs;
  final int? endMs;
  const SourceLine(this.text, {this.startMs, this.endMs});
  Map<String, dynamic> toJson() => {'text': text, 'startMs': startMs, 'endMs': endMs};
  factory SourceLine.fromJson(Map<String, dynamic> j) => SourceLine(j['text'] as String, startMs: j['startMs'] as int?, endMs: j['endMs'] as int?);
}

int? _time(String value) {
  final p = value.trim().replaceAll(',', '.').split(':');
  if (p.length < 2 || p.length > 3) return null;
  final seconds = double.tryParse(p.last);
  final minutes = int.tryParse(p[p.length - 2]);
  final hours = p.length == 3 ? int.tryParse(p.first) : 0;
  if (seconds == null || !seconds.isFinite || minutes == null || hours == null || seconds < 0 || seconds >= 60 || minutes < 0 || hours < 0) return null;
  final ms = ((hours * 3600 + minutes * 60 + seconds) * 1000).round();
  return ms <= 900000 ? ms : null;
}

List<SourceLine> parseSource(String text) {
  if (text.length > 32000) throw const FormatException('Tối đa 32.000 ký tự.');
  final normalized = text.replaceAll('\r\n', '\n').replaceAll('\r', '\n').replaceFirst('\ufeff', '').trim();
  final lines = <SourceLine>[];
  if (normalized.contains('-->')) {
    for (final b in normalized.split(RegExp(r'\n\s*\n'))) {
      final rows = b.split('\n');
      final i = rows.indexWhere((e) => e.contains('-->'));
      if (i < 0) continue;
      final parts = rows[i].split('-->');
      if (parts.length != 2) throw const FormatException('Timestamp không hợp lệ.');
      final start = _time(parts.first);
      final end = _time(parts.last.trim().split(RegExp(r'\s+')).first);
      if (start == null || end == null || end <= start) throw const FormatException('Timestamp không hợp lệ.');
      final value = rows.skip(i + 1).join(' ').trim();
      if (value.isNotEmpty) lines.add(SourceLine(value, startMs: start, endMs: end));
    }
  } else {
    final tag = RegExp(r'\[(\d{1,3}:\d{2}(?:[.,]\d{1,3})?)\]');
    for (final row in normalized.split('\n')) {
      final tags = tag.allMatches(row).toList();
      if (tags.isEmpty && RegExp(r'^\[[a-zA-Z]+:').hasMatch(row.trim())) continue;
      final value = row.replaceAll(tag, '').trim();
      if (value.isEmpty) continue;
      if (tags.isEmpty) {
        lines.add(SourceLine(value));
      } else {
        for (final m in tags) {
          final ms = _time(m.group(1)!);
          if (ms == null) throw const FormatException('Timestamp LRC không hợp lệ.');
          lines.add(SourceLine(value, startMs: ms));
        }
      }
    }
  }
  if (lines.isEmpty || lines.length > 120 || lines.any((l) => l.text.length > 300)) {
    throw const FormatException('Cần 1–120 câu; mỗi câu không quá 300 ký tự.');
  }
  if (lines.every((l) => l.startMs != null)) {
    lines.sort((a, b) => a.startMs!.compareTo(b.startMs!));
    for (var i = 0; i < lines.length - 1; i++) {
      final item = lines[i];
      final next = lines[i + 1].startMs!;
      if (item.endMs == null && next > item.startMs!) {
        lines[i] = SourceLine(item.text, startMs: item.startMs, endMs: next);
      }
    }
  }
  return lines;
}

class Vocab {
  final String zh, pinyin, vi;
  const Vocab(this.zh, this.pinyin, this.vi);
  factory Vocab.fromJson(Map<String, dynamic> j) => Vocab(j['zh'] as String, j['pinyin'] as String, j['vi'] as String);
  Map<String, dynamic> toJson() => {'zh': zh, 'pinyin': pinyin, 'vi': vi};
}

class LessonLine {
  final SourceLine source;
  final String pinyin, vi, grammar, example;
  final List<Vocab> words;
  const LessonLine(this.source, this.pinyin, this.vi, this.grammar, this.example, this.words);
  factory LessonLine.fromJson(Map<String, dynamic> j) => LessonLine(
    SourceLine.fromJson(Map<String, dynamic>.from(j['source'] as Map)),
    j['pinyin'] as String, j['vi'] as String, j['grammar'] as String,
    j['example'] as String, (j['words'] as List).map((w) => Vocab.fromJson(Map<String, dynamic>.from(w as Map))).toList(),
  );
  Map<String, dynamic> toJson() => {'source': source.toJson(), 'pinyin': pinyin, 'vi': vi, 'grammar': grammar, 'example': example, 'words': words.map((e) => e.toJson()).toList()};
}

class Lesson {
  final String id, title;
  final String? videoId;
  final List<LessonLine> lines;
  const Lesson(this.id, this.title, this.videoId, this.lines);
  factory Lesson.fromJson(Map<String, dynamic> j) => Lesson(j['id'] as String, j['title'] as String, j['videoId'] as String?, (j['lines'] as List).map((e) => LessonLine.fromJson(Map<String, dynamic>.from(e as Map))).toList());
  Map<String, dynamic> toJson() => {'id': id, 'title': title, 'videoId': videoId, 'lines': lines.map((e) => e.toJson()).toList()};
  /// Ancient Tang-era poem; the modern recording is streamed from its official YouTube channel.
  static const springDawnUrl = 'https://www.youtube.com/watch?v=PNUYlC6MuxI';
  static const springDawn = Lesson('spring-dawn', '春晓 · Xuân hiểu', 'PNUYlC6MuxI', [
    LessonLine(SourceLine('春眠不觉晓。'), 'Chūn mián bù jué xiǎo.', 'Giấc ngủ mùa xuân, chẳng hay trời đã sáng.', '不觉: không nhận ra; 晓 chỉ lúc trời sáng, thường gặp trong văn thơ.', '我不知不觉睡着了。— Tôi ngủ thiếp đi lúc nào không hay.', [Vocab('春', 'chūn', 'mùa xuân'), Vocab('眠', 'mián', 'ngủ'), Vocab('晓', 'xiǎo', 'bình minh')]),
    LessonLine(SourceLine('处处闻啼鸟。'), 'Chùchù wén tí niǎo.', 'Khắp nơi nghe tiếng chim hót.', '处处 nghĩa là khắp mọi nơi; 闻 trong câu thơ có nghĩa là nghe.', '公园里处处都是花。— Trong công viên, khắp nơi đều có hoa.', [Vocab('处处', 'chùchù', 'khắp nơi'), Vocab('闻', 'wén', 'nghe (văn thơ)'), Vocab('鸟', 'niǎo', 'chim')]),
    LessonLine(SourceLine('夜来风雨声。'), 'Yè lái fēng yǔ shēng.', 'Đêm qua vang tiếng gió mưa.', '风雨声 là cụm danh từ ghép: tiếng gió và mưa; 夜来 ở đây chỉ đêm qua.', '我听见了雨声。— Tôi nghe thấy tiếng mưa.', [Vocab('夜', 'yè', 'đêm'), Vocab('风', 'fēng', 'gió'), Vocab('雨', 'yǔ', 'mưa'), Vocab('声', 'shēng', 'âm thanh')]),
    LessonLine(SourceLine('花落知多少。'), 'Huā luò zhī duōshao.', 'Biết bao nhiêu bông hoa đã rụng?', '多少 hỏi số lượng; câu thơ có hàm ý không biết đã rụng bao nhiêu hoa.', '你认识多少个汉字？— Bạn biết bao nhiêu chữ Hán?', [Vocab('花', 'huā', 'hoa'), Vocab('落', 'luò', 'rơi, rụng'), Vocab('知', 'zhī', 'biết'), Vocab('多少', 'duōshao', 'bao nhiêu')]),
  ]);
  static Lesson? demoFromUri(Uri uri) => uri.queryParameters['demo'] == springDawn.id ? springDawn : null;
  static Lesson demo = const Lesson('demo', 'Cùng nhau ngắm sao', null, [
    LessonLine(SourceLine('我想和你一起看星星。'), 'Wǒ xiǎng hé nǐ yìqǐ kàn xīngxing.', 'Tôi muốn cùng bạn ngắm những vì sao.', 'Chủ ngữ + 想 + cụm động từ: diễn tả mong muốn.', '我想学习中文。— Tôi muốn học tiếng Trung.', [Vocab('想', 'xiǎng', 'muốn'), Vocab('一起', 'yìqǐ', 'cùng nhau'), Vocab('星星', 'xīngxing', 'ngôi sao')]),
    LessonLine(SourceLine('明天我们再见。'), 'Míngtiān wǒmen zàijiàn.', 'Ngày mai chúng ta gặp lại.', 'Thời gian + chủ ngữ + động từ.', '明天我去学校。— Ngày mai tôi đến trường.', [Vocab('明天', 'míngtiān', 'ngày mai'), Vocab('我们', 'wǒmen', 'chúng ta'), Vocab('再见', 'zàijiàn', 'gặp lại')]),
    LessonLine(SourceLine('每天学习一点中文。'), 'Měitiān xuéxí yìdiǎn Zhōngwén.', 'Mỗi ngày học một chút tiếng Trung.', '每天 + hoạt động diễn tả thói quen.', '每天我读书。— Mỗi ngày tôi đọc sách.', [Vocab('每天', 'měitiān', 'mỗi ngày'), Vocab('学习', 'xuéxí', 'học tập'), Vocab('一点', 'yìdiǎn', 'một chút')]),
  ]);
}

class ReviewCard {
  final Vocab vocab;
  final DateTime due;
  final int days;
  const ReviewCard(this.vocab, this.due, this.days);
  factory ReviewCard.fromJson(Map<String, dynamic> j) => ReviewCard(Vocab.fromJson(Map<String, dynamic>.from(j['vocab'] as Map)), DateTime.parse(j['due'] as String), j['days'] as int);
  Map<String, dynamic> toJson() => {'vocab': vocab.toJson(), 'due': due.toUtc().toIso8601String(), 'days': days};
  ReviewCard rate(bool correct, DateTime now) {
    final next = correct ? (days == 0 ? 1 : (days * 2).clamp(1, 365).toInt()) : 0;
    return ReviewCard(vocab, now.add(correct ? Duration(days: next) : const Duration(minutes: 10)), next);
  }
}
List<Map<String, dynamic>> decodeList(String? raw) {
  if (raw == null) return [];
  return (jsonDecode(raw) as List).map((e) => Map<String, dynamic>.from(e as Map)).toList();
}
