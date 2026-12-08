#!/usr/bin/env python3
"""Explicit opt-in, paid offline voice recording. Outputs DRAFTS only.
pip install 'openai[realtime]' ; ffmpeg must be on PATH.
python rubic/record-narration.py --record --limit 3 --voice marin
"""
import argparse, asyncio, base64, hashlib, json, os, re, subprocess, unicodedata
from pathlib import Path
from openai import AsyncOpenAI

ROOT=Path(__file__).resolve().parent
MODEL="gpt-realtime-2.1-mini"
INSTRUCTIONS=("Bạn là MC Rubi, người hướng dẫn Rubik thân thiện, tiếng Việt tự nhiên. "
 "Đọc CHÍNH XÁC câu được cung cấp, không thêm lời, không giải thích, không đọc ký hiệu bao quanh. "
 "Phát âm đầy đủ các hướng, tốc độ vừa phải, giọng nhất quán, không gằn hay ngân dài. "
 "Ngắt nhẹ cuối câu để nối tự nhiên với câu khác; không thêm âm nhạc.")
def normalize(s):
    return re.sub(r"[\W_]+","",unicodedata.normalize("NFC",s).casefold(),flags=re.UNICODE)

async def record(client, text, voice):
    async with client.realtime.connect(model=MODEL) as conn:
        await conn.session.update(session={"type":"realtime","instructions":INSTRUCTIONS,
            "output_modalities":["audio"],"audio":{"output":{"format":{"type":"audio/pcm","rate":24000},"voice":voice}}})
        await conn.conversation.item.create(item={"type":"message","role":"user","content":[{"type":"input_text","text":text}]})
        await conn.response.create(response={"output_modalities":["audio"]})
        chunks=[]; transcript=""
        async for event in conn:
            if event.type=="response.output_audio.delta":
                chunks.append(base64.b64decode(event.delta))
            elif event.type=="response.output_audio_transcript.done":
                transcript=event.transcript
            elif event.type=="error":
                raise RuntimeError(str(event.error))
            elif event.type=="response.done":
                if event.response.status!="completed":
                    raise RuntimeError("Response not completed: "+str(event.response.status))
                break
        if not chunks or normalize(transcript)!=normalize(text):
            raise RuntimeError("Transcript mismatch; do not publish: "+transcript)
        return b"".join(chunks),transcript

async def main():
    ap=argparse.ArgumentParser()
    ap.add_argument("--record",action="store_true",help="Explicitly authorize paid recording")
    ap.add_argument("--limit",type=int,default=3,help="Maximum new clips per run")
    ap.add_argument("--voice",default="marin")
    ap.add_argument("--only",help="Optional clip ID prefix")
    args=ap.parse_args()
    catalog=json.loads(subprocess.check_output(["node",str(ROOT/"voice-catalog.mjs")]))
    if not args.record:
        print(json.dumps(catalog,ensure_ascii=False,indent=2));return
    if args.limit<=0 or not os.getenv("OPENAI_API_KEY"):
        raise SystemExit("Set OPENAI_API_KEY and positive limit; never place key in browser")
    out=ROOT/"voice-drafts"/catalog["version"]/args.voice;out.mkdir(parents=True,exist_ok=True)
    manifest_path=out/"manifest.json"
    manifest=json.loads(manifest_path.read_text()) if manifest_path.exists() else {"version":catalog["version"],"model":MODEL,"voice":args.voice,"approved":False,"clips":{}}
    done=0
    async with AsyncOpenAI() as client:
        for key,item in catalog["clips"].items():
            if args.only and not key.startswith(args.only):continue
            digest=hashlib.sha256(item["text"].encode()).hexdigest()
            old=manifest["clips"].get(key,{})
            if old.get("sha256")==digest and (out/(key+".mp3")).exists():continue
            if done>=args.limit:break
            print("Recording",key,flush=True)
            pcm,transcript=await asyncio.wait_for(record(client,item["text"],args.voice),timeout=60)
            tmp=out/(key+".tmp.mp3")
            subprocess.run(["ffmpeg","-hide_banner","-loglevel","error","-y","-f","s16le","-ar","24000","-ac","1","-i","pipe:0","-af","loudnorm=I=-18:TP=-1.5:LRA=7","-ar","24000","-ac","1","-codec:a","libmp3lame","-b:a","64k",str(tmp)],input=pcm,check=True)
            duration=float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","csv=p=0",str(tmp)]))
            if not (0.5<=duration<=40):tmp.unlink();raise RuntimeError("Unexpected duration")
            tmp.replace(out/(key+".mp3"))
            manifest["clips"][key]={"sha256":digest,"transcript":transcript,"duration":duration,"approved":False}
            manifest["approved"]=False
            manifest_path.write_text(json.dumps(manifest,ensure_ascii=False,indent=2))
            done+=1
    print("Draft recordings:",done,". Human listening review required before publishing.")
if __name__=="__main__":asyncio.run(main())
