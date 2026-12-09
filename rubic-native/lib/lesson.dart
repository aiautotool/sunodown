import 'dart:convert';

import 'package:flutter/services.dart';

import 'cube.dart';
import 'language.dart';

class Chapter {
  const Chapter(this.index, this._title, [this.englishTitle]);
  final int index;
  final String _title;
  final String? englishTitle;
  String get title => tx(_title, englishTitle ?? _title);
}

class Lesson {
  const Lesson({
    required this.id,
    required String title,
    required String detail,
    this.englishTitle,
    this.englishDetail,
    required this.start,
    required this.moves,
    this.view = 'F',
    this.chapters = const [],
    this.opener,
    this.finisher,
  }) : _title = title,
       _detail = detail;
  final String id, _title, _detail, view;
  final String? englishTitle, englishDetail;
  String get title => tx(_title, englishTitle ?? _title);
  String get detail => tx(_detail, englishDetail ?? _detail);
  final RubikCube start;
  final List<Move> moves;
  final List<Chapter> chapters;
  final String? opener, finisher;
  static Lesson fromJson(Map<String, dynamic> j) => Lesson(
    id: j['id'] as String,
    title: j['title'] as String,
    detail: j['detail'] as String,
    englishTitle: j['title_en'] as String?,
    englishDetail: j['detail_en'] as String?,
    start: RubikCube(3, j['start'] as String),
    moves: (j['moves'] as List).cast<String>().map(Move.parse).toList(),
    chapters: (j['stages'] as List)
        .map(
          (dynamic c) => Chapter(
            c['index'] as int,
            c['title'] as String,
            c['title_en'] as String?,
          ),
        )
        .toList(),
    view: j['view'] as String,
    opener: j['opener'] as String,
    finisher: j['finisher'] as String,
  );
  static Future<List<Lesson>> load() async {
    final raw =
        jsonDecode(await rootBundle.loadString('assets/lessons.json')) as List;
    return raw.cast<Map<String, dynamic>>().map(fromJson).toList();
  }
}
