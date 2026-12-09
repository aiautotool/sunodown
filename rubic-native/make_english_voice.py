"""Render offline English cues using CMU Flite's SLT voice (FFmpeg libflite).

Only rendered audio is shipped, not the Flite engine. See
https://github.com/festvox/flite/blob/master/COPYING for upstream notices.
Requires Python, FFmpeg with flite and libmp3lame, and ffprobe.
"""
import json
import subprocess
import tempfile
from pathlib import Path

root = Path(__file__).resolve().parent
assets = root / 'assets'
library = '''
white-cross|White cross|Match the white edges and their side colors.|White cross
white-layer|White corners|Place each corner in its matching three-color slot.|White corners · First layer
middle|Middle-layer edges|Match both colors of each edge with their centers.|Middle-layer edges
yellow-cross-dot|Yellow dot|Go from no yellow edges to a yellow cross.|Yellow dot → Yellow cross
yellow-cross-el|Yellow L|Recognize two yellow edges next to each other.|Yellow L → Yellow cross
yellow-cross-line|Yellow line|Turn two opposite yellow edges into a cross.|Yellow line → Yellow cross
fish|Yellow fish · Sune|Recognize the single yellow corner and practice Sune.|Yellow fish · Sune
fish-mirror|Mirror fish · Anti-Sune|Spot the mirror pattern and the early half turn.|Mirror fish · Anti-Sune
last-permutation|Last-layer permutation|Yellow is complete. Match the side colors next.|Last-layer permutation
white-check-a|Misaligned white cross|The top cross is white. Check the four side colors.|Check the edge and center colors
white-check-b|White cross: second case|The same cross shape needs a different correction.|Check the edge and center colors
yellow-l-orient|Yellow L: align it first|Align both yellow edges before applying the algorithm.|Align the yellow edges first|Aligned · Apply the algorithm
'''
catalog = {r[0]: r[1:] for r in (row.split('|') for row in library.strip().splitlines())}
lessons_path = assets / 'lessons.json'
lessons = json.loads(lessons_path.read_text())
for lesson in lessons:
    title, detail, *stages = catalog[lesson['id']]
    lesson.update(title_en=title, detail_en=detail)
    for item, name in zip(lesson['stages'], stages, strict=True):
        item['title_en'] = name
lessons_path.write_text(json.dumps(lessons, indent=2, ensure_ascii=False) + '\n')
lines = {
    'story-open-white-cross': 'Start with the white cross. Check each white edge against the center color on the side.',
    'story-open-white-layer': 'Let us finish the white corners. Each corner belongs where its three colors meet.',
    'story-open-middle': 'This is the middle layer. Match both colors on each edge with the two centers.',
    'story-open-yellow-cross-dot': 'No edge shows yellow on this face yet. We will build a yellow cross one pattern at a time.',
    'story-open-yellow-cross-el': 'Notice the two yellow edges next to each other. That shape is an L. Check its direction before you turn.',
    'story-open-yellow-cross-line': 'Two yellow edges are opposite each other. That makes a line. Watch it turn into a cross.',
    'story-open-fish': 'Find the single yellow corner next to the cross. This fish uses the Soo nay algorithm. The half turn comes near the end.',
    'story-open-fish-mirror': 'This time the yellow fish is mirrored. Use Anti Soo nay. The half turn comes early.',
    'story-open-last-permutation': 'The yellow face is complete. Now match the colors on the sides without disturbing that face.',
    'teach-white-cross-done': 'The white cross is aligned. All four side colors now match their centers.',
    'outro-a': 'Well done. Compare the result with your own cube, then try it again without looking.',
    'outro-b': 'That is it. Try the same sequence again to make the turns feel familiar.',
    'outro-c': 'Nice work. Check your cube against the one on screen, and replay any move you want to practice.',
}
for letter, face in zip('URFDLB', ['top','right','front','bottom','left','back'], strict=True):
    lines[f'move-{letter}-plain'] = f'Turn the {face} face ninety degrees clockwise.'
    lines[f'move-{letter}-prime-plain'] = f'Turn the {face} face ninety degrees counterclockwise.'
    lines[f'move-{letter}2-plain'] = f'Turn the {face} face half a turn.'
assert {x[:-4] for x in (p.name for p in (assets / 'voice').glob('*.mp3')) if not x.startswith('en-')} == set(lines)
def run(*args):
    return subprocess.check_output(args, stderr=subprocess.PIPE).decode()
timing_path = assets / 'export_voice' / 'timing.json'
script_path = assets / 'export_voice' / 'script.json'
timing = json.loads(timing_path.read_text())
script = json.loads(script_path.read_text())
with tempfile.TemporaryDirectory() as temp:
    text = Path(temp) / 'cue.txt'
    for stem, line in lines.items():
        text.write_text(line)
        key = f'en-{stem}'
        common = ('ffmpeg','-nostdin','-v','error','-y','-f','lavfi','-i',
                  f'flite=textfile={text}:voice=slt','-ar','24000','-ac','1','-af','volume=1.35')
        mp3 = assets / 'voice' / f'{key}.mp3'
        aac = assets / 'export_voice' / f'{key}.m4a'
        run(*common,'-c:a','libmp3lame','-b:a','40k',str(mp3))
        run(*common,'-c:a','aac','-b:a','48k','-movflags','+faststart',str(aac))
        raw = json.loads(run('ffprobe','-v','error','-show_entries','stream=sample_rate,channels,duration_ts,time_base',
                             '-of','json',str(aac)))['streams'][0]
        assert raw['sample_rate'] == '24000' and raw['channels'] == 1 and raw['time_base'] == '1/24000'
        timing[aac.name] = round(raw['duration_ts'] * 1_000_000 / 24000)
        script[aac.name] = line.replace('Soo nay', 'Sune')
timing_path.write_text(json.dumps(timing, indent=2, ensure_ascii=False) + '\n')
script_path.write_text(json.dumps(script, indent=2, ensure_ascii=False) + '\n')
print(f'{len(lines)} English cues, each in MP3 and AAC')
