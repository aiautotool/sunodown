#!/usr/bin/env python3
"""Import human-reviewed recording spans. Never approves a clip."""
import csv, hashlib, json, math, re, subprocess, sys
from pathlib import Path
if len(sys.argv) != 4:
    raise SystemExit('Usage: python3 tach_giong.py audio.mp4 moc-cat.tsv thu_muc_moi')
source, marks, out = map(Path, sys.argv[1:])
catalog = json.loads(Path(__file__).with_name('catalog.json').read_text(encoding='utf-8'))
duration = float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',str(source)]))
with marks.open(encoding='utf-8-sig',newline='') as f:
    rows = [(r['id'], float(r['start_s']), float(r['end_s'])) for r in csv.DictReader(f, delimiter='\t') if r['start_s'].strip() or r['end_s'].strip()]
if not rows:
    raise SystemExit('Chưa điền mốc bắt đầu/kết thúc.')
seen=set()
for key, start, end in rows:
    if key not in catalog['clips'] or not re.fullmatch(r'[A-Za-z0-9-]+',key) or key in seen or not (0 <= start < end <= duration and .5 <= end-start <= 40):
        raise SystemExit(f'Mốc không hợp lệ hoặc ID trùng: {key}')
    seen.add(key)
seq = sorted(rows,key=lambda r:r[1])
if any(a[2] > b[1] for a,b in zip(seq,seq[1:])):
    raise SystemExit('Các đoạn âm thanh đang chồng nhau.')
out.mkdir(parents=True, exist_ok=False)
manifest={'version':catalog['version'],'voice':'chatgpt-read-aloud','approved':False,'clips':{}}
for key,start,end in rows:
    dest=out/(key+'.mp3')
    subprocess.run(['ffmpeg','-nostdin','-hide_banner','-loglevel','error','-ss',str(start),'-i',str(source),'-t',str(end-start),'-vn','-af','loudnorm=I=-18:TP=-1.5:LRA=7','-ar','24000','-ac','1','-codec:a','libmp3lame','-b:a','64k',str(dest)],check=True)
    length=float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',str(dest)]))
    manifest['clips'][key]={'sha256':hashlib.sha256(catalog['clips'][key]['text'].encode()).hexdigest(),'duration':length,'approved':False}
(out/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
