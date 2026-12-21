import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'domain.dart';

class MusicApi {
  static const configured = String.fromEnvironment('EMUSIC_API_ORIGIN', defaultValue: 'https://emusic.aiautotool.com');
  String get origin => kIsWeb && (Uri.base.scheme == 'https' || Uri.base.scheme == 'http') ? Uri.base.origin : configured;

  Future<Map<String, dynamic>> _post(String path, Map<String, dynamic> body) async {
    final response = await http.post(Uri.parse('$origin/api/v1/$path'), headers: {'Content-Type': 'application/json'}, body: jsonEncode(body)).timeout(const Duration(seconds: 80));
    final value = jsonDecode(response.body) as Map<String, dynamic>;
    if (response.statusCode != 200) throw Exception(value['error']?['message'] ?? 'Không thể kết nối AI.');
    return value;
  }

  Future<List<LessonLine>> analyze(List<SourceLine> sources, String level, void Function(int done) onProgress, {
    List<LessonLine> completed = const [], Future<void> Function(List<LessonLine>)? onChunk,
    bool Function()? shouldContinue,
  }) async {
    final all = List<LessonLine>.of(completed);
    for (var i = all.length; i < sources.length; i += 3) {
      if (shouldContinue?.call() == false) throw StateError('Đã dừng phân tích.');
      final chunk = sources.skip(i).take(3).toList();
      final data = await _post('analyze', {'lines': chunk.map((e) => e.text).toList(), 'level': level, 'rightsConfirmed': true});
      final items = data['lines'] as List;
      if (items.length != chunk.length) throw const FormatException('AI trả thiếu câu.');
      for (var n = 0; n < chunk.length; n++) {
        final item = Map<String, dynamic>.from(items[n] as Map);
        all.add(LessonLine.fromJson({...item, 'source': chunk[n].toJson()}));
      }
      await onChunk?.call(List<LessonLine>.of(all));
      onProgress(all.length);
    }
    return all;
  }

  Future<String> tutor(LessonLine line, String question) async {
    final data = await _post('tutor', {'text': line.source.text, 'question': question, 'rightsConfirmed': true});
    return data['answer'] as String;
  }
}
