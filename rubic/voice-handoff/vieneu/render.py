import argparse, hashlib, importlib.metadata, json, os, subprocess, tempfile, time
from pathlib import Path
from vieneu import Vieneu
import soundfile as sf

p=argparse.ArgumentParser()
p.add_argument('--catalog', type=Path, default=Path('rubic-voice-handoff/catalog.json'))
p.add_argument('--out',type=Path,default=Path('rubic-vieneu/drafts'))
p.add_argument('--voice',default='Hải Đăng')
p.add_argument('--pilot',action='store_true')
args=p.parse_args()
c=json.loads(args.catalog.read_text())
assert c['version']=='vi-rubi-001' and len(c['clips'])>=229
start=time.monotonic()
tts=Vieneu(backend='onnx',precision='int8')
print('voices:',tts.list_preset_voices(),flush=True)
pilot=['intro-3-a','move-R-first','move-U-next','move-R-prime-flow','move-U-prime-last','group-right-up-a','checkpoint-a','outro-a']
ids=pilot if args.pilot else pilot+[key for key in c['clips'] if key not in pilot]
args.out.mkdir(parents=True,exist_ok=True)
manifest=args.out/'manifest.json'
schema={'version':c['version'],'engine':'VieNeu-TTS v3 Turbo','engine_version':importlib.metadata.version('vieneu'),'voice':args.voice,'approved':False,'clips':{}}
m=json.loads(manifest.read_text()) if manifest.exists() else schema
assert all(m[k]==schema[k] for k in ('version','engine','engine_version','voice','approved'))
for i,key in enumerate(ids,1):
    text=c['clips'][key]['text']
    digest=hashlib.sha256(text.encode()).hexdigest()
    dest=args.out/(key+'.mp3')
    if m['clips'].get(key,{}).get('sha256')==digest and dest.exists():
        continue
    note=time.monotonic()
    audio=tts.infer(text,voice=args.voice)
    with tempfile.TemporaryDirectory(dir=args.out) as tmp:
        raw=Path(tmp)/'clip.wav'
        mp3=Path(tmp)/'clip.mp3'
        tts.save(audio,str(raw))
        subprocess.run(['ffmpeg','-nostdin','-hide_banner','-loglevel','error','-i',str(raw),'-af','loudnorm=I=-18:TP=-1.5:LRA=7','-ar','24000','-ac','1','-codec:a','libmp3lame','-b:a','64k',str(mp3)],check=True)
        meta=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-show_format','-of','json',str(mp3)]))
        length=float(meta['format']['duration'])
        assert meta['streams'][0]['codec_name']=='mp3' and .5<=length<=40,(key,length)
        os.replace(mp3,dest)
    m['clips'][key]={'sha256':digest,'duration':round(length,3),'audio_sha256':hashlib.sha256(dest.read_bytes()).hexdigest(),'approved':False}
    tmpm=manifest.with_suffix('.tmp')
    tmpm.write_text(json.dumps(m,ensure_ascii=False,indent=2)+'\n')
    os.replace(tmpm,manifest)
    print(f'{i}/{len(ids)} {key}: {length:.2f}s; render {time.monotonic()-note:.2f}s',flush=True)
print(f'{len(m["clips"])} checked MP3s; wall {time.monotonic()-start:.1f}s',flush=True)
