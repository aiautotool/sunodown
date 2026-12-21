import 'package:emusic/domain.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('YouTube IDs: canonical and hostile URLs', () {
    expect(youtubeId('https://youtu.be/abcdefghijk'), 'abcdefghijk');
    expect(youtubeId('https://www.youtube.com/watch?v=abcdefghijk'), 'abcdefghijk');
    expect(youtubeId('https://youtube.com/shorts/abcdefghijk'), 'abcdefghijk');
    expect(youtubeId('https://youtube.com.evil.test/watch?v=abcdefghijk'), isNull);
    expect(youtubeId('https://youtube.com@evil.test/watch?v=abcdefghijk'), isNull);
  });
  test('video demo has validated public link and direct-link resolver', () {
    final demo = Lesson.springDawn;
    expect(youtubeId(Lesson.springDawnUrl), demo.videoId);
    expect(demo.lines.length, 4);
    expect(demo.lines.every((l) => l.source.startMs == null && l.words.isNotEmpty), isTrue);
    expect(Lesson.demoFromUri(Uri.parse('https://emusic.aiautotool.com/?demo=spring-dawn')), demo);
    expect(Lesson.demoFromUri(Uri.parse('https://emusic.aiautotool.com/?demo=unknown')), isNull);
    expect(Lesson.fromJson(demo.toJson()).videoId, demo.videoId);
  });
  test('plain source never gets invented time', () {
    expect(parseSource('我想学习。').single.startMs, isNull);
  });
  test('LRC with repeated tags', () {
    final lines = parseSource('[00:01.20][00:03.20]你好\n[00:05.00]再见');
    expect(lines.map((l) => l.startMs), [1200, 3200, 5000]);
    expect(lines.first.endMs, 3200);
    expect(lines.last.endMs, isNull);
  });
  test('SRT valid and invalid end', () {
    expect(parseSource('1\n00:00:01,000 --> 00:00:03,000\n你好').single.endMs, 3000);
    expect(() => parseSource('1\n00:00:03,000 --> 00:00:01,000\n你好'), throwsFormatException);
  });
  test('review schedule and lesson codec', () {
    final now = DateTime.utc(2026, 1, 1);
    final card = ReviewCard(const Vocab('你','nǐ','bạn'), now, 0);
    expect(card.rate(true, now).days, 1);
    expect(card.rate(false, now).due, now.add(const Duration(minutes: 10)));
    expect(Lesson.fromJson(Lesson.demo.toJson()).lines.length, 3);
  });
}
