import { readFileSync,mkdirSync,writeFileSync,mkdtempSync,rmSync,statSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
const html=readFileSync(new URL('./public/index.html',import.meta.url),'utf8');
const start=html.indexOf('function videoNarration('),end=html.indexOf('function videoSnapshot(',start);
if(start<0||end<0)throw Error('Missing narration');
const {videoNarration,videoAudioKey}=new Function(html.slice(start,end)+';return {videoNarration,videoAudioKey}')();
const output=new URL('./public/video-audio/',import.meta.url);mkdirSync(output,{recursive:true});
const tts=spawnSync('espeak-ng',['--version']).status===0?'espeak-ng':'espeak';
const dir=mkdtempSync(join(tmpdir(),'rubic-mc-'));
try{
 const moves=['intro','outro',...[...'URFDLB'].flatMap(f=>[f,f+"'",f+'2',f+'w',f+"w'",f+'w2'])];
 for(const m of moves){const key=videoAudioKey(m),wav=join(dir,key+'.wav'),mp3=new URL(key+'.mp3',output);
  execFileSync(tts,['-v','vi','-s','155','-p','43','-w',wav,videoNarration(m)],{stdio:'inherit'});
  execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-i',wav,'-af','afade=t=in:d=0.03','-codec:a','libmp3lame','-b:a','64k',mp3.pathname],{stdio:'inherit'});
  if(statSync(mp3).size<1024)throw Error('Invalid narration '+key);
 }
 console.log('Generated and validated '+moves.length+' Vietnamese narration MP3 clips');
}finally{rmSync(dir,{recursive:true,force:true})}
