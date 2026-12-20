import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
const html = readFileSync(new URL('./public/index.html', import.meta.url), 'utf8');
const script = html.match(/<script type="module">([\s\S]*?)<\/script>/);
if (!script) throw new Error('Missing app module');
const dir = mkdtempSync(join(tmpdir(), 'rubic-'));
try {
  const path = join(dir, 'app.mjs');
  writeFileSync(path, script[1]);
  execFileSync(process.execPath, ['--check', path], { stdio: 'inherit' });
} finally { rmSync(dir, { recursive: true, force: true }); }
console.log('Rubic HTML module syntax OK');

const source=script[1];
const cameraRestoreStart=source.indexOf('function videoAt(timeline,time){');
const cameraRestore=new Function(source.slice(cameraRestoreStart,source.indexOf('// Only dwell changed:',cameraRestoreStart))+`
const build=(start,length,viewDuration)=>({scenes:[{kind:'guide',key:'test',index:0,start,end:start+length,length,viewDuration}],total:start+length});
const a=build(4,8,1.25),b=build(10,4,1.25),still=build(16,5,0);
let ok=0;
for(const [from,to] of [[a,b],[b,a]])for(const secs of [.1,.6,1.21,1.25,1.26,2,3.5]){
 const x=videoAt(from,from.scenes[0].start+secs),y=videoAt(to,videoVoiceRestoreTime(from,to,from.scenes[0].start+secs));
 if(x.aligning!==y.aligning||x.aligning&&Math.abs(y.local-secs)>1e-9||x.step!==y.step)throw Error('Voice reload changed a guide camera phase at '+secs);
 ok++;
}
if(!Number.isFinite(videoVoiceRestoreTime(still,still,16.5)))throw Error('Fixed view camera retiming must keep finite position');
return ok;
`)();
if(cameraRestore!==14)throw Error('Missing guide-camera reload cases');
console.log('Voice reload: guide camera stays in the same phase and at the same in-motion angle');
const quizPoseStart=source.indexOf('const VIDEO_QUIZ_REVEAL_SECONDS=');
const quizRestoreProbe=new Function(source.slice(quizPoseStart,source.indexOf('function videoPatternMarks',quizPoseStart))+source.slice(cameraRestoreStart,source.indexOf('// Only dwell changed:',cameraRestoreStart))+`
const pair=(start,length,answer)=>({total:start+length,scenes:[{kind:'guide',key:'quiz',index:0,start,end:start+length,length,viewDuration:1.25,...(answer?{quizAnswer:{answer:'3/4'}}:{quiz:3,quizCard:{answer:'3/4'}})}]});
let checked=0;
for(const showing of [false,true])for(const [from,to] of [[pair(2,10,showing),pair(8,6,showing)],[pair(8,6,showing),pair(2,10,showing)]]){
 const fs=from.scenes[0];
 const times=showing?[.1,1.2499,1.5,2.0999,2.1001,2.65]:[.3,1.2499,fs.length-3.0001,fs.length-2.9999,fs.length-1.9999,fs.length-.9999,fs.length-.15];
 for(const l of times){
  const orig=videoQuizPresentation(fs,l),got=videoAt(to,videoVoiceRestoreTime(from,to,fs.start+l)),value=videoQuizPresentation(got.scene,got.local);
  if(orig?.countdown!==value?.countdown||orig?.shownAnswer!==value?.shownAnswer||orig?.phase!==value?.phase)throw Error('Voice reload changed the displayed quiz cue at '+l);
  checked++;
 }
}
return checked;
`)();
if(quizRestoreProbe!==26)throw Error('Missing quiz reload timing coverage');
console.log('Voice reload: quiet quiz countdown and answer visible interval stay intact in both duration directions');


const practiceUIStart=source.indexOf('function vtPracticeUI(){');
const practiceUIProbe=new Function(source.slice(practiceUIStart,source.indexOf('function vtPracticeApproach(){',practiceUIStart))+"let vt,vtTime=0,vtPlaying=false,vtExport=null,vtCapture=null,vtLoading=false,guide,ui={};\nconst document={activeElement:null},notation=m=>m.replace(\"'\",'′');\nfunction $(key){\n if(!ui[key])ui[key]={dataset:{},querySelector:k=>$(key+' '+k),querySelectorAll:()=>[],setAttribute(){},removeAttribute(){}};\n return ui[key];\n}\nconst desc=m=>'Xoay '+notation(m)+' theo chiều kim đồng hồ.';\nconst videoPracticeTurnHint=s=>'Nhìn thẳng mặt '+notation(s.m)+'. Xoay ¼ vòng ngược chiều kim đồng hồ.';\nconst vtPracticeFaceGuideUI=(s,show)=>guide=show;\nlet hiddenCases=0,leaks=0,normalCases=0,reveals=0;\nfor(const f of 'URFDLB')for(const suffix of ['',\"'\",\"2\"])for(const realCube of [false,true]){\n const scene={index:3,m:f+suffix,start:0};\n for(const mode of ['recall','quiz'])for(const phase of ['wait','reveal','compare','loop','approach']){\n  ui={};vt={snapshot:{moves:Array(8),realCube},practice:{scene,phase},formulaHidden:mode==='recall',formulaQuiz:mode==='quiz'};\n  vtPracticeUI();\n  const label=$('#vtPracticeLabel').textContent,hint=$('#vtPracticeHint').textContent,faceTip=guide;\n  hiddenCases++;\n  if(label!=='Nước 4/8'||faceTip||/chiều kim|Nhìn thẳng mặt/.test(hint)||phase==='wait'&&!hint.includes('Tự nhẩm'))leaks++;\n  vt.formulaHidden=false;vt.formulaQuiz=false;vtPracticeUI();\n  if($('#vtPracticeLabel').textContent.endsWith(' · '+notation(scene.m))&&guide===(phase==='wait'))reveals++;\n }\n ui={};vt={snapshot:{moves:Array(8),realCube},practice:{scene,phase:'wait'}};vtPracticeUI();\n if(!$('#vtPracticeLabel').textContent.endsWith(' · '+notation(scene.m))||!$('#vtPracticeHint').textContent.includes('chiều kim')||!guide)throw Error('Ordinary practice regressed');\n normalCases++;\n}\nreturn {hiddenCases,leaks,reveals,normalCases};\n")();
if(practiceUIProbe.leaks||practiceUIProbe.reveals!==practiceUIProbe.hiddenCases||practiceUIProbe.normalCases!==36)throw Error('Practice recall must conceal, then restore, each move: '+JSON.stringify(practiceUIProbe));
console.log('Practice recall: 360 phase/move checks hide notation and direction; ordinary practice and reveal retained');
const exportStart=source.indexOf('async function vtExportRealtime(profile){');
const h=source,i=exportStart;
const read=new Function(h.slice(i,h.indexOf('function vtCancelExport()',i))+`
let vt,vtExport,vtDownload,vtMessage,vtExportSurfaceKey,live,closed,started,queued,docStatus;
const profile={width:432,height:768,bitrate:600000};
const vitals=()=>({closed,started,owners:queued.length,docStatus,vtMessage});
let drawing=0;
const window={AudioContext:class {
 constructor(){this.currentTime=0}
 resume(){return new Promise((resolve,reject)=>queued.push(Object.assign(resolve,{reject})))}
 close(){closed++;return Promise.resolve()}
 createMediaStreamDestination(){return {stream:{getAudioTracks:()=>[{}]}}}
 createGain(){return {gain:{},connect(){}}}
}},vtMime=()=> 'video/webm',HTMLCanvasElement=function(){};
const tracks={requestFrame(){},stop(){}};
HTMLCanvasElement.prototype.captureStream=()=>({});
const canvas=()=>({captureStream:()=>({addTrack(){},getVideoTracks:()=>[tracks],getTracks:()=>[tracks]})});
const document={get hidden(){return docStatus},createElement:()=>canvas()};
const MediaRecorder=class{constructor(){this.state='inactive'}start(){started++;this.state='recording'}};
const vtAudioReady=true,vtPause=()=>{},vtUI=()=>{},vtDraw=()=>drawing++,soundPrefs={},vtMusicBuffer=null,requestAnimationFrame=()=>0;
function init(){vt={timeline:{scenes:[],total:10}};vtExport=null;vtDownload=null;vtMessage='';closed=0;started=0;queued=[];docStatus=false;}
return async()=>{
 init();let p=vtExportRealtime(profile);docStatus=true;queued[0]();await p;const hidden=vitals();
 init();p=vtExportRealtime(profile);const p2=vtExportRealtime(profile);queued[0]();queued[1]();await Promise.all([p,p2]);const overlap=vitals();
 init();p=vtExportRealtime(profile);const p3=vtExportRealtime(profile);queued[1]();await p3;const owner=vtExport;queued[0].reject(Error('Old audio request failed'));await p;const rejected={...vitals(),sameJob:owner&&owner===vtExport};
 init();p=vtExportRealtime(profile);vtDownload={url:'blob:saved'};queued[0]();await p;const downloaded=vitals();
 init();p=vtExportRealtime(profile);vt={};queued[0]();await p;const disposed=vitals();
 init();p=vtExportRealtime(profile);queued[0]();await p;const normal=vitals();
 return {hidden,overlap,rejected,downloaded,disposed,normal};
};
`);
const race=await read()();
if(race.hidden.started||race.hidden.closed!==1||!race.hidden.vtMessage.includes('Quay lại tab')||
 race.overlap.started!==1||race.overlap.closed!==1||
 !race.rejected.sameJob||race.rejected.started!==1||race.rejected.closed!==1||
 race.downloaded.started||race.downloaded.closed!==1||race.disposed.started||race.disposed.closed!==1||
 race.normal.started!==1||race.normal.closed)throw Error('Realtime export startup should only start the current visible export: '+JSON.stringify(race));
console.log('Realtime export startup: hidden tab, competing clicks, late rejection, existing download, disposal and normal start tested.');

const core=source.slice(0,source.indexOf('const $=s=>document.querySelector(s)'));
const gameHelper=source.slice(source.indexOf('function gameStepInfo('),source.indexOf('function solvePage(){'));
const studyHelper=source.slice(source.indexOf('const VIDEO_STUDY_KEY='),source.indexOf('function videoStudyPanel(){'));
const voiceBankHelper=source.slice(source.indexOf('async function videoVoiceSha256('),source.indexOf('async function vtLoadAudio('));
const replayTickHelper=source.slice(source.indexOf('function vtTick(now){'),source.indexOf('// Reading the formula on a short phone'));
const suite=`
const assert=(x,m)=>{if(!x)throw Error(m)};
{
 let vt,vtPlaying,vtTime,vtStamp,vtFrame,finalPause,homeMark,forgot;
 const vtRate=1,vtCapture=null;
 const vtPause=finished=>{finalPause=finished===true;vtPlaying=false};
 const vtTrackStudy=()=>{},vtPlaySound=()=>{},vtUI=()=>{},requestAnimationFrame=()=>1;
 const setHomeVideoStudy=mark=>{homeMark=mark};
 const readVideoStudy=()=>null;
 const forgetOwnVideoStudy=start=>{forgot=start};
 ${replayTickHelper}
 for(const mode of ['home','own']){
  const base=mode==='home'?videoHomeCrossSnapshot():videoClassicSnapshot('white-layer');
  const timeline=videoTimeline(base,{},true),last=timeline.scenes.filter(x=>x.chapter).at(-1);
  const replay={from:last.start,to:timeline.total,next:null};
  vt={snapshot:base,timeline,lessonId:'white-cross',beginner:mode==='home',classic:mode==='home',ownStudy:mode==='own',chapterReplay:replay,lessonEnded:false};
  vtPlaying=true;vtStamp=0;vtTime=timeline.total-.04;finalPause=false;homeMark=null;forgot=null;
  vtTick(80);
  assert(!vtPlaying&&finalPause&&vtTime===timeline.total&&vt.lessonEnded&&vt.chapterReplayed===replay,'last chapter replay reaches normal completion');
  if(mode==='home')assert(homeMark?.done&&homeMark.layout===base.states.at(-1),'home replay offers next lesson with correct layout');
  else assert(forgot===base.start,'real-cube replay clears only the finished cube checkpoint');
  const boundary=timeline.scenes[1],earlier={from:0,to:boundary.start,next:boundary};
  vt.chapterReplay=earlier;vt.lessonEnded=false;vtPlaying=true;homeMark=null;forgot=null;finalPause=false;vtTime=boundary.start-.04;vtStamp=0;
  vtTick(80);
  assert(!vtPlaying&&!vt.lessonEnded&&!finalPause&&vt.chapterHold===boundary&&vtTime===boundary.start&&!homeMark&&!forgot,'nonfinal replay stays paused without finishing lesson');
 }
}
console.log('Last chapter replay unlocks completion tools; earlier replay still stops at the next chapter.');
{
 const cross=videoHomeCrossSnapshot(),corner=videoClassicSnapshot('white-layer'),library=videoClassicSnapshot('white-cross');
 const bridge=cross.states.at(-1),whiteStory={...corner,story:0};
 assert(cross.homeCross&&cross.moves.join(' ')==="B' L' R'"&&cross.chapters.map(c=>c.id).join()==='white-cross','home cross has three matching moves and just one lesson goal');
 assert(cross.states.length===4&&videoWhiteCrossConfirmed(bridge)&&bridge!==nxSolved(3)&&bridge===corner.start,'all 54 stickers and the matching cross are preserved into white corners');
 assert(corner.moves.join(' ')==="L D L' D'"&&corner.states.at(-1)===nxSolved(3),'the four white-corner moves complete the same cube');
 assert(library.states.at(-1)===nxSolved(3)&&library.start!==cross.start&&!library.homeCross,'classic and shared library sample is untouched');
 const tl=videoTimeline(cross,{},true),next=videoTimeline(whiteStory,{},true);
 assert(tl.scenes.at(-1).key===VIDEO_WHITE_DONE&&tl.scenes.at(-1).after===next.scenes[0].before&&tl.scenes.at(-1).toView===next.scenes[0].toView,'voice confirms cross only, same grip at handoff');
 assert([...tl.scenes,...next.scenes].every(s=>videoVoiceBank()[s.key]?.text===s.speech),'same-cube lessons use approved voice');
}

{
 const snap=videoClassicSnapshot('white-layer'),base=videoTeachPlan({...snap,story:0}),coach=videoTeachPlan({...snap,story:1}),challenge=videoTeachPlan({...snap,story:2});
 const ask=challenge.find(s=>s.quizCard?.kind==='white-corners-count'),reveal=challenge.find(s=>s.quizAnswer?.kind==='white-corners-count');
 assert(ask&&reveal&&challenge.indexOf(ask)<challenge.indexOf(reveal),'classic white corner challenge asks before revealing');
 assert(ask.quiz===3&&ask.quizCard.choices.length===3&&new Set(ask.quizCard.choices).size===3&&ask.quizCard.choices.includes(ask.quizCard.answer),'three distinct choices and three-second countdown');
 const expected=videoWhiteCornerCheck(snap.start).matching+'/4';
 assert(ask.quizCard.answer===expected&&reveal.quizAnswer.answer===expected&&ask.before===reveal.before,'white corner question and reveal match the same cube');
 assert(videoQuizPresentation({...ask,length:7},5).countdown===2&&!videoQuizPresentation({...ask,length:7},5).shownAnswer&&videoQuizPresentation(reveal,0).shownAnswer===expected,'countdown hides answer until reveal');
 assert(![...base,...coach].some(s=>s.quizCard?.kind==='white-corners-count'),'other stories do not gain a quiz');
 const states=plan=>JSON.stringify(plan.filter(s=>s.kind==='move').map(s=>[s.before,s.after]));
 assert(states(base)===states(challenge)&&challenge.filter(s=>s.kind==='move').length===snap.moves.length,'challenge does not change any move states');
 assert(challenge.every(s=>videoVoiceBank()[s.key]?.text===s.speech),'every challenge scene uses an approved voice clip');
}
console.log('White corner challenge: same physical cube, hidden answer, fixed timing and approved voice.');

{
 const bytes=new TextEncoder().encode('voice');
 const a=await videoVoiceSha256(bytes),b='b'.repeat(64);
 const roster={z:{audio_sha256:b},a:{audio_sha256:a}};
 const expected=await videoVoiceSha256(new TextEncoder().encode(JSON.stringify([['a',a],['z',b]])));
 assert(await videoVoiceBankMatches(roster,expected),'same complete approved hashes allow UI revisions regardless of manifest order');
 assert(!await videoVoiceBankMatches({a:roster.a},expected),'missing clip rejects');
 assert(!await videoVoiceBankMatches({...roster,z:{audio_sha256:a}},expected),'updated clip rejects');
 assert(!await videoVoiceBankMatches({...roster,z:{audio_sha256:'bad'}},expected),'malformed hash rejects');
 assert(!await videoVoiceBankMatches(roster,expected,null),'no SubtleCrypto fails closed');
 assert(await videoVoiceSha256(new TextEncoder().encode('not the voice'))!==a,'modified audio bytes cannot match');
}
{
 const audio=(length,numberOfChannels=1)=>({length,numberOfChannels});
 const cache=new Map([['old',audio(2)],['needed',audio(2,2)],['warm',audio(2)],['new',audio(1)]]);
 assert(videoPruneVoiceCache(cache,new Set(['needed']),20)===20&&[...cache.keys()].join()==='needed,new','count decoded bytes and evict oldest non-active clips');
 assert(videoPruneVoiceCache(cache,new Set(['needed']),4)===16&&cache.has('needed')&&!cache.has('new'),'large active lesson can exceed budget without losing narration');
 assert(videoPruneVoiceCache(cache,new Set(),4)===0&&!cache.size,'after leaving lesson unused PCM can be released');
 const reuse=new Map([['first',audio(1)],['second',audio(1)]]);
 assert(videoPruneVoiceCache(reuse,new Set(['second']),8)===8&&reuse.size===2,'keep recently decoded clips when the warm cache fits');
 assert(VIDEO_VOICE_CACHE_LIMIT===16*1024*1024,'default decoded cache budget');
}
{
 const intro={kind:'intro',key:'open',index:0,start:0,end:2,length:2,viewDuration:0,voiceAt:0};
 const move={kind:'move',key:'move',index:0,start:2,end:7,length:5,viewDuration:0,voiceAt:0,turnStart:2,turnDuration:1.05};
 const outro={...intro,kind:'outro',key:'close',index:1,start:7,end:9};
 const tl={scenes:[intro,move,outro],total:9},safe=(a,b,k)=>videoPlaybackGapSafe(tl,a,b,k,'full');
 assert(safe(.3,.95,'open:0:intro')&&safe(2.2,2.9,'move:0:move')&&safe(5.2,5.9,'move:0:move'),'allow short already voiced stills before and after turns');
 assert(!safe(.3,.95,'')&&!safe(1.7,2.3,'open:0:intro')&&!safe(.3,1.6,'open:0:intro'),'missing speech, new scene and long freeze all invalidate');
 assert(!safe(3.8,4.45,'move:0:move')&&!safe(4.3,5,'move:0:move')&&!safe(4.8,5.5,'move:0:move'),'never skip entry, motion or completion of a turn');
 assert(!videoPlaybackGapSafe({...tl,scenes:[{...intro,quiz:3},move,outro]},.3,.95,'open:0:intro','full')&&
  !videoPlaybackGapSafe({...tl,scenes:[{...intro,quizAnswer:{answer:'A'}},move,outro]},.3,.95,'open:0:intro','full')&&
  !videoPlaybackGapSafe({...tl,scenes:[{...intro,viewDuration:1},move,outro]},.3,.95,'open:0:intro','full'),'keep quiz and camera transitions intact');
}
console.log('Playback capture: tolerate brief stable frames, reject missed voice, rotations, quiz and camera changes.');
console.log('Voice cache: decoded PCM is bounded between lessons without dropping active audio.');
console.log('Voice bank: compatibility requires the exact full roster of reviewed bytes, independent of UI revision.');
{
 const build=(status,retryAfter='')=>new Response('stub',{status,headers:retryAfter?{'Retry-After':retryAfter}:{}});
 const probe=async (statuses,{live=()=>true,retryAfter='',timeout=1000}={})=>{
  const calls=[];
  const result=await videoVoiceFetch('/voice-bank/test.mp3',timeout,live,async (url,args)=>{calls.push([url,args.cache]);return build(statuses[calls.length-1],calls.length===1?retryAfter:'');});
  return [result.status,...calls.map(x=>x[1])].join(',');
 };
 assert(await probe([503,200])==='200,default,reload','one temporary failure restores audio');
 assert(await probe([502,504])==='504,default,reload','second failure ends recovery');
 assert(await probe([404,200])==='404,default','missing files never retry');
 assert(await probe([503,200],{retryAfter:'30'})==='503,default','server retry pause is respected');
 assert(await probe([503,200],{live:()=>false})==='503,default','abandoned lesson is not retried');
 let reads=0;
 assert(await probe([503,200],{live:()=>++reads===1})==='503,default','navigating away during retry delay cancels');
 assert(await probe([503,200],{timeout:500})==='503,default','no retry beyond time budget');
}
console.log('Voice loading: one bounded retry for gateway errors; all validation and manual fallback remain.');


const notation=m=>m.replace("'",'′');
const gameAssert=(x,m)=>{if(!x)throw Error(m)};
let steps=['U2','F2',"R'"];
gameAssert(gameStepInfo(steps,0).move==='U2'&&!gameStepInfo(steps,0).prev,'first step');
gameAssert(gameStepInfo(steps,1).move==='F2'&&gameStepInfo(steps,1).next&&gameStepInfo(steps,1).prev,'middle step');
gameAssert(gameStepInfo(steps,3).done&&!gameStepInfo(steps,3).next&&gameStepInfo(steps,3).prev,'last step');
gameAssert(!gameStepInfo([],0,true).next,'busy state');

const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
{
 const part={first:1,code:'yellow-cross',name:'Dấu cộng vàng'};
 const repeat={...part,first:7},fish={first:13,code:'sune',stage:'fish-setup',name:'Cá vàng (Sune)'};
 const at=(kind,key,index,start,studyPart)=>({kind,key,index,start,studyPart});
 const timeline={scenes:[
  at('move','move-D-first',0,1,{first:0,name:'Nước chuẩn bị'}),
  at('guide','study-yellow-cross',1,3.071,part),at('move','move-F-beat',1,5.31,part),
  at('move','move-R-beat',2,8.5,part),at('move','move-F-beat',7,20.007,repeat),
  at('move','move-L-beat',13,41.019,fish)
 ]};
 const rows=videoFormulaJumps({formulaStudy:true},timeline);
 assert(same(rows.map(({value,start})=>[value,start]),[['formula:1',3.071],['formula:7',20.007],['formula:13',41.019]]),'exact first narration and independent repeated formula without guide, never a setup move');
 assert(rows[0].title.endsWith('nước 2')&&rows[2].title.includes('tạo mẫu'),'names show true move and distinguish making the fish');
 assert(!videoFormulaJumps({},timeline).length,'old videos keep their current chapter navigation');
}
console.log('Formula jump: exact start with narration, repeated chunks and no unlabeled turns');
{
 const rows=[{start:4.113,title:'Dấu cộng vàng · nước 1'},{start:27.045,title:'Dấu cộng vàng · nước 8'}];
 assert(videoFormulaBoundary(rows,3.9,4.127)===rows[0]&&videoFormulaBoundary(rows,4.113,4.27)===null,'stop at exact boundary once and resume forward');
 assert(videoFormulaBoundary(rows,4.3,28)===rows[1]&&videoFormulaBoundary(rows,33,2)==null,'repeated formula each gets a stop; backward seek does not trigger automatic hold');
}
console.log('Automatic formula stop follows exact entries once, including repeat occurrences');
{
 const part={code:'sune',first:6,end:13};
 const g={kind:'guide',key:'study-sune',index:6,start:4.217,studyPart:part};
 const single={kind:'move',index:6,start:9,studyPart:part};
 const end={kind:'move',index:12,start:33.5,end:37.183,turnStart:1.44,turnDuration:.76,studyPart:part};
 const later={kind:'guide',start:37.183};
 const a=videoFormulaClipWindow({scenes:[g,single,end,later]},part);
 assert(a.start===g.start&&a.end>35.7&&a.end<later.start,'starts at exact spoken guide and stops after the last actual turn, before the following scene');
 assert(videoFormulaClipWindow({scenes:[single,end,later]},part).start===single.start,'repeat without new recording starts at first move');
 assert(!videoFormulaClipWindow({scenes:[g,single,later]},part)&&!videoFormulaClipWindow({scenes:[]},{first:0}),'reject missing last move or no recognized formula');
}
console.log('Formula clip: correct first scene and stable final state before next chapter');
{
 const sample=videoClassicSnapshot('fish');
 const page=videoStudyColorSheet([{code:'sune',first:0,state:sample.start,name:'<script>không chạy</script>',when:'Nhìn mắt cá',goal:'Kiểm tra bốn góc',moves:sample.moves}]);
 assert(page.startsWith('<!doctype html>')&&page.includes("default-src &apos;none&apos;")&&!page.includes('<script>')&&page.includes('&lt;script&gt;'),'offline document is static and safely escaped');
 assert((page.match(/data-face=/g)||[]).length===5&&(page.match(/data-mark="1"/g)||[]).length===1&&page.includes('<details><summary>Mở đáp án</summary>'),'one marked fish corner, all four side boards, hidden sequence by default');
 assert(!videoStudyColorSheet([{state:'?',code:'sune'}]),'unverified colors not printed');
}
console.log('Offline color worksheet: exact SVG facelets, marked eye and safe closed answers');
{
 assert(!paintMissingTarget(6,'?','F')&&!paintMissingTarget(3,'?','F'),'not used for invalid drafts');
 for(const n of [2,3,4,5]){
  const count=n*n,full=[...'URFDLB'].map(f=>f.repeat(count)).join('');
  const wrong=full.slice(0,2*count)+'R'+full.slice(2*count+1);
  const r=paintColorReview(n,wrong);
  assert(same(r.excess,[{color:'R',delta:1}])&&same(r.deficit,[{color:'F',delta:1}]),'exact mismatched count for '+n);
  assert(r.faces.find(v=>v.face==='F')?.marks===1&&r.faces.find(v=>v.face==='R')?.marks===count-n%2&&r.faces.length===2,'only editable candidates, not fixed center, for '+n);
  assert(!paintColorReview(n,full).faces.length&&!paintColorReview(n,full).deficit.length,'balanced counts have no mismatch review for '+n);
 }
 for(const n of [2,3,4,5]){
  const count=n*n,full=[...FACES].map(f=>f.repeat(count)).join('');
  const fOff=FACES.indexOf('F')*count,bOff=FACES.indexOf('B')*count,points=new Set([fOff+1,bOff+count-1]);
  const draft=[...full].map((f,i)=>points.has(i)?'?':f).join('');
  assert(same(paintMissingTarget(n,draft,'F'),{face:'F',cell:1})&&same(paintMissingTarget(n,draft,'R'),{face:'B',cell:count-1}),'active face preferred, otherwise guide order: '+n);
  assert(!paintMissingTarget(n,full,'D'),'complete input has no requested change');
  if(n%2)assert(!paintMissingTarget(n,full.slice(0,count>>1)+'?'+full.slice((count>>1)+1),'U'),'fixed center is never highlighted');
 }
}
console.log('Missing sticker finder: exact blank, remaining faces and fixed centers across four cube sizes');
{
 const cube=toFacelets(apply(solved(),['R','U','F2','L']));
 for(const f of FACES)for(const end of ['',"'","2"]){
  const m=f+end,d=videoPracticeFaceGuide({m,before:cube});
  const at=k=>FACES.indexOf(k)*9;
  assert(d.face===f&&d.tiles===cube.slice(at(f),at(f)+9)&&d.above===cube[at(GUIDED_TOP[f])+4]&&d.right===cube[at(GUIDED_RIGHT[f])+4],'face diagram shows exact current stickers and centers '+m);
  const [,y]=d.inset.at(-1);
  assert(end==='2'?d.angle===180&&d.inset.at(-1)[0]<0:end==="'"?d.angle===-90&&y<0:d.angle===90&&y>0,'clockwise in face-on coordinates for '+m);
 }
 assert(!videoPracticeFaceGuide({m:'Rw',before:cube})&&!videoPracticeFaceGuide({m:'U',before:'?'})&&!videoPracticeFaceGuide(null),'only a real 3×3 outer layer has this diagram');
}
console.log('Face-on practice diagram: 18 exact directions, real facelets and adjacent centers');
{
 const samples=[
  ['yellow-cross-dot','yellow-cross',true],['yellow-cross-el','yellow-cross',true],
  ['yellow-cross-line','yellow-cross',true],['fish','sune',true],['fish-mirror','antisune',true],
  ['middle','middle-left',false],['middle-right','middle-right',false]
 ];
 for(const [id,code,begins] of samples){
  const s=videoClassicSnapshot(id),p=teachStudyParts(s).find(p=>p.code===code&&videoRelatedPractice({...p,state:s.states[p.first]})===id);
  assert(p&&(!begins||p.first===0)&&isSolved(fromFacelets(s.states.at(-1))),'related practice matches a real teach chunk with a verified solved outcome: '+id);
 }
 const fish=videoClassicSnapshot('fish');
 assert(!videoRelatedPractice({code:'sune',stage:'fish-setup',state:fish.start})&&!videoRelatedPractice({code:'sune',stage:'fish',state:fish.states.at(-1)}),'cannot substitute a fish-making turn or a finished face for a fish case');
 assert(!videoRelatedPractice({code:'pll-u',state:fish.start})&&!videoRelatedPractice({code:'yellow-cross',state:'?'.repeat(54)}),'never guesses a permutation variant or takes unknown colors');
}
console.log('Related practice: seven real matching classic cases; no setup or unidentified variants');
{
 const move=(start,kind='move')=>({kind,start});
 const list=[{chapter:'yellow-cross-line',start:2.37},{chapter:'fish',start:18.15}];
 const tl={milestones:list,total:38.25};
 const at=(start,local=0,hide=false,kind='move')=>videoMilestoneProgress(tl,{scene:move(start,kind),local},hide);
 assert(at(0).heading==='Mở bài · 2 mốc'&&at(2.37).heading==='Mốc 1/2 · Dấu cộng vàng','exact first boundary and intro');
 assert(at(18.149).at===0&&at(18.15).heading==='Mốc 2/2 · Cá vàng'&&at(18.15,0,true).heading==='Mốc 2/2','second boundary at exact scene, no answer during recall');
 assert(at(38,0,false,'outro').heading==='Kết bài · 2 mốc'&&at(28.20).fraction>.49&&at(28.20).fraction<.51,'footer tracks the current stage, not guessed move counts');
 assert(videoMilestoneProgress({milestones:list.slice(0,1)},{scene:move(1),local:0})===null,'single-stage and quick video retain the old progress bar');
}
console.log('Video milestones: exact chapter boundaries, local progress and hidden quiz title');
{
 const snap=videoClassicSnapshot('fish');
 assert(videoChapterVoiceAvailable(snap)&&!videoChapterVoiceAvailable({})&&!videoChapterVoiceAvailable(videoClassicSnapshot(VIDEO_RHYTHM_ID)),'only guided lessons offer sparse narration, not quick or spoken rhythm');
 const scenes=videoTimeline(snap).scenes,clear=scenes.filter(s=>videoVoiceScene(s,'milestones')),moves=scenes.filter(s=>s.kind==='move');
 assert(moves.length===7&&scenes.every(s=>videoVoiceScene(s,'full'))&&clear.length===scenes.length-7&&clear.some(s=>s.chapter==='fish')&&clear.some(s=>s.kind==='outro'),'just turn voice skipped, opening guides and wrap unchanged');
 assert(videoCaptionFor({scene:moves[5],local:1,aligning:false},false,'milestones')==='D2','half-turn notation remains exact without narration');
}
console.log('Milestone-only voice: all guides and final narration, seven move clips suppressed without removing any turns');
{
 const start='UUUUUUUUURRRRRRRLFFFFFFFLDDDBBDDDLFDLLLLLLDRBBBBBBBRDF',now=1700000000000;
 const r={v:1,start,at:now,step:6,story:2,clip:'move-L-beat',layout:start};
 assert(videoOwnStudyValue(r,start,now)===r,'same original cube and valid marker');
 for(const invalid of [{...r,step:0},{...r,story:3},{...r,at:now+61000},{...r,at:now-VIDEO_STUDY_TTL},{...r,layout:'?'},{...r,clip:'outro-a'}]){
  assert(!videoOwnStudyValue(invalid,start,now),'invalid resume marker must not continue the lesson');
 }
 assert(!videoOwnStudyValue(r,'U'.repeat(54),now),'different input does not inherit a marker');
 const scene={kind:'move',index:6,key:r.clip,before:r.layout,start:27.089};
 assert(videoStudyScene({scenes:[scene]},r)===scene&&!videoStudyScene({scenes:[{...scene,before:'U'.repeat(54)}]},r),'exact verified next scene restored; changed state is never guessed');
}
console.log('Personal cube resume: original layout, exact next scene and seven-day expiry checked');
{
 const log=[],states=[];
 class TestLock extends EventTarget{
  released=false;
  async release(){this.released=true;log.push('released');this.dispatchEvent(new Event('release'))}
 }
 const lock=makeScreenWakeController(async kind=>{log.push(kind);return new TestLock()},x=>states.push(x));
 await lock.update(true,true);await lock.update(true,true);
 assert(lock.state()==='on'&&same(log,['screen']),'one request while visible even on repeated activation');
 await lock.update(true,false);
 assert(lock.state()==='hidden'&&same(log,['screen','released']),'visible intent releases lock when hidden');
 await lock.update(true,true);await lock.update(false,true);
 assert(lock.state()==='off'&&same(log,['screen','released','screen','released']),'return reacquires; opt-out immediately releases');
 const unsupported=makeScreenWakeController(null);await unsupported.update(true,true);assert(unsupported.state()==='unsupported','unsupported browser never promises lock');
 let unblock;const late=makeScreenWakeController(()=>new Promise(r=>unblock=r)),outstanding=late.update(true,true);
 await Promise.resolve();late.update(false,true);const stale=new TestLock();unblock(stale);await outstanding;
 assert(stale.released&&late.state()==='off','in-flight acquisition cannot re-lock after opt-out');
 let denied=true;const recover=makeScreenWakeController(()=>{if(denied)throw Error('system denied');return new TestLock()});
 await recover.update(true,true);assert(recover.state()==='paused','denied lock is reported, not fatal');
 denied=false;await recover.update(true,true);assert(recover.state()==='on','can retry after returning or user input');
}
console.log('Wake Lock: visible only, one lease, stale requests released, user opt-out and denial covered');

for(const q of cornerQuads){assert(same(projectQuad(q,0,0),q[0]),'quad start');assert(projectQuad(q,1,1).every((v,i)=>Math.abs(v-q[2][i])<1e-8),'quad end');}
const rgb=f=>COLORS[f].slice(1).match(/../g).map(x=>parseInt(x,16));
for(let i=0;i<100;i++){
 const c=apply(solved(),scramble()),s=toFacelets(c);
 const face=f=>s.slice(FACES.indexOf(f)*9,FACES.indexOf(f)*9+9).split('').map(rgb);
 const d=face('D'),l=face('L'),b=face('B');
 const views=[[face('U'),face('F'),face('R')],[range(9).map(n=>d[(n%3)*3+2-Math.floor(n/3)]),l.reverse(),b.reverse()]];
 assert(classify(cornerToScans(views)).facelets===s,'corner orientation reconstruction');
 assert(same(fromFacelets(classify(cornerToScans(views)).facelets),c),'cubie validation');
}

let orientations=0;
for(let t of FACES)for(let l of FACES)for(let r of FACES){
 const order=[t,l,r], map=cornerMap(order);if(!map)continue;orientations++;
 assert(new Set(map.flat()).size===27,'27 distinct cells');
 const s=toFacelets(apply(solved(),scramble()));
 const a=map.map(ids=>ids.map(i=>rgb(s[i])));
 const info=identifyCorner(a);assert(info&&same(info.order,order),'center order');
 const st=newScan();addCorner(st,a,info);
 assert(map.flat().every(i=>same(st.samples[i][0],rgb(s[i]))),'mapped sample');
}
assert(orientations===24,'24 proper rotations');
for(let i=0;i<100;i++){
 const c=apply(solved(),scramble()),s=toFacelets(c);
 const a=s.split('');a[cf[i%8][0]]='?';a[ef[i%12][0]]='?';
 const found=inferUnique(a.join(''));assert(found.status==='unique'&&found.facelets===s,'unique missing stickers');
 const state=newScan();
 for(const order of cornerOrders){let map=cornerMap(order),a=map.map(ids=>ids.map(i=>rgb(s[i])));addCorner(state,a,identifyCorner(a,state.refs));}
 const e=scanEvidence(state);assert(e.known===s&&inferUnique(e.known).facelets===s,'two arbitrary corners');
}
let unknown=range(54).map(i=>i%9===4?FACES[Math.floor(i/9)]:'?').join('');
assert(['ambiguous','unknown'].includes(inferUnique(unknown).status),'no blind guesses');

for(let i=0;i<100;i++){
 let c=apply(solved(),scramble()),m=NAMES[i%18],s=toFacelets(apply(c,[m])),before=toFacelets(c);
 let result=identifyMove(c,m,range(54).map(j=>[j,s[j]]));
 assert(result.status==='correct','exact move verification');
 assert(identifyMove(c,m,range(54).map(j=>[j,before[j]])).status==='waiting','no move');
 assert(identifyMove(c,m,[]).status==='ambiguous','no blind advance');
 const wrong=NAMES[(i+1)%18],ws=toFacelets(apply(c,[wrong]));
 assert(identifyMove(c,m,range(54).map(j=>[j,ws[j]])).status==='wrong','wrong move');
 const map=cornerMap(cornerOrders[i%2]),obs=observedCorner(map.map(ids=>ids.map(j=>rgb(s[j]))),{});
 assert(obs&&obs.every(([j,f])=>s[j]===f),'camera projection orientation');
 let partial=identifyMove(c,m,obs);assert(['correct','ambiguous'].includes(partial.status),'partial view never false advance');
}

for(let i=0;i<100;i++){
 const c=apply(solved(),scramble()),s=toFacelets(c);
 for(const m of NAMES){
  const spec=turnSpec(m);
  assert(geometryTurn(s,m)===toFacelets(apply(c,[m])),'visual geometry vs solver '+m);
  assert(Math.abs(spec.angle)===(m.endsWith('2')?180:90),'angle '+m);
  const p=stickerPosition(m[0],0),mid=rotateVector(p,spec,spec.angle/2);
  assert(Math.abs(Math.hypot(...p)-Math.hypot(...mid))<1e-9,'rigid rotation radius');
  if(m.endsWith('2'))assert(spec.duration>=turnSpec(m[0]).duration*1.5,'half turn timing');
 }
}

for(let i=0;i<100;i++){
 let start=apply(solved(),scramble()),seq=[...NAMES,...scramble(8)],c=apply(start,seq);
 for(let at=seq.length;at>0;at--){
  let b=backStep(start,seq,at);
  assert(b.cursor===at-1,'previous cursor');
  assert(toFacelets(apply(c,[b.move]))===toFacelets(b.state),'previous inverse '+seq[at-1]);
  assert(geometryTurn(toFacelets(c),b.move)===toFacelets(b.state),'previous visual '+seq[at-1]);
  c=b.state;
 }
 assert(toFacelets(c)===toFacelets(start),'rewind initial');
 assert(backStep(start,seq,0)===null,'first step boundary');
}
console.log('Previous step: 2600 reverse moves and all 18 inverse types passed');

const physical={U:[238,238,228],R:[195,27,20],F:[25,145,66],D:[230,219,26],L:[235,105,12],B:[20,80,185]};
for(const f of FACES)assert(pixelColor(...physical[f])===f,'physical RGB '+f);
for(let i=0;i<36;i++){
 const w=340,h=260,buf=new Uint8ClampedArray(w*h*4),s=toFacelets(apply(solved(),scramble())).slice(i%6*9,i%6*9+9);
 const angle=(i%9-4)*.12,c=Math.cos(angle),q=Math.sin(angle),size=19+i%3*3,spacing=size+6,cx=100+i%5*25,cy=100+i%4*15;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  let xx=(x-cx)*c+(y-cy)*q,yy=-(x-cx)*q+(y-cy)*c;
  let col=Math.round(xx/spacing)+1,row=Math.round(yy/spacing)+1;
  if(col<0||col>2||row<0||row>2||Math.abs(xx-(col-1)*spacing)>size/2||Math.abs(yy-(row-1)*spacing)>size/2)continue;
  let rgb=physical[s[row*3+col]],k=(y*w+x)*4;buf.set([...rgb,255],k);
 }
 const p=stickerComponents(buf,w,h),g=fitStickerGrids(p);
 assert(g.length===1,'raster grid '+i+' components '+p.length);
 assert(faceVariants(s).includes(g[0].cells.map(c=>c.f).join('')),'raster colors '+i);
}
for(let i=0;i<30;i++){
 let s=toFacelets(apply(solved(),scramble())),faces={};
 for(let j=0;j<6;j++){let a=[...s.slice(j*9,j*9+9)];for(let n=0;n<(i+j)%4;n++)a=rotateGrid(a);faces[FACES[j]]=a.join('')}
 let r=resolveLiveFaces(faces);assert(r.status==='ambiguous'||r.status==='unique'&&r.facelets===s,'arbitrary face rotations');
}

assert(stickerComponents(new Uint8ClampedArray(120*100*4),120,100).length===0,'black background ignored');
for(let i=0;i<100;i++){
 let c=apply(solved(),scramble()),m=NAMES[i%18],s=toFacelets(apply(c,[m]));
 let grids=[...FACES].slice(0,3).map(f=>({cells:[...s.slice(FACES.indexOf(f)*9,FACES.indexOf(f)*9+9)].map(f=>({f}))}));
 let r=identifyVisionMove(c,m,grids);
 assert(['correct','ambiguous'].includes(r.status),'no false live move');
 assert(identifyVisionMove(c,m,grids.slice(0,1)).status==='ambiguous','one face never advances');
}

for(let i=0;i<48;i++){
 const w=340,h=260,buf=new Uint8ClampedArray(w*h*4),s=toFacelets(apply(solved(),scramble())).slice(i%6*9,i%6*9+9);
 const a=(i%9-4)*.13,c=Math.cos(a),q=Math.sin(a),size=22,spacing=29,cx=150,cy=130;
 const hidden=[0,1,2,3,5,6,7,8][i%8],hidden2=[0,2,6,8][i%4];
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  let xx=(x-cx)*c+(y-cy)*q,yy=-(x-cx)*q+(y-cy)*c;xx-=yy*.18;
  let col=Math.round(xx/spacing)+1,row=Math.round(yy/spacing)+1,j=row*3+col;
  if(col<0||col>2||row<0||row>2||Math.abs(xx-(col-1)*spacing)>size/2||Math.abs(yy-(row-1)*spacing)>size/2)continue;
  let rgb=(j===hidden||j===hidden2)?[190,139,111]:physical[s[j]].map(v=>Math.round(v*(.8+.2*(j%3)/2)));
  buf.set([...rgb,255],(y*w+x)*4);
 }
 let p=stickerComponents(buf,w,h),g=fitStickerGrids(p);
 assert(g.length===1,'occluded mixed grid '+i+' components '+p.length);
 let detected=g[0].cells.map(c=>c.f).join('');
 assert(knownCount(detected)>=7&&faceVariants(detected).some(v=>[...v].every((f,j)=>f==='?'||f===s[j])),'occluded color correctness '+i+' '+detected+' vs '+s);
}
for(let i=0;i<80;i++){
 let s=toFacelets(apply(solved(),scramble())).slice(0,9);
 let a=[...s],b=[...s];a[0]=a[1]='?';b[7]=b[8]='?';
 let merged=mergeFace(a.join(''),rotateGrid(b).join(''));
 assert([...merged].every((f,j)=>f==='?'||f===s[j]),'fusion must not invent colors');
 assert(knownCount(merged)>=7,'fusion retains samples');
}
for(let i=0;i<30;i++){
 let s=toFacelets(apply(solved(),scramble())),faces={};
 for(let j=0;j<6;j++){let a=[...s.slice(j*9,j*9+9)];if(j<3)a[0]='?';for(let k=0;k<(i+j)%4;k++)a=rotateGrid(a);faces[FACES[j]]=a.join('')}
 let r=resolveLiveFaces(faces);assert(r.status==='ambiguous'||r.status==='unique'&&r.facelets===s,'occluded cube completion');
}
console.log('Occlusion: 48 mixed raster cases, 80 safe frame fusions, 30 partial-state cases passed');

for(const p of [[225,213,187],[170,164,158],[110,102,98],[238,231,215]])assert(pixelColor(...p)==='U','white in warm or dim light');
assert(pixelColor(190,139,111)!=='U','skin is not white');
const targetSample=targetedColors([[180,172,164],physical.R,physical.F,physical.B,[170,164,158],physical.L,physical.D,physical.F,physical.U],'U');
assert(targetSample==='URFBULDFU','targeted white capture');
assert(targetedColors(Array(9).fill(physical.R),'U')===null,'wrong target rejected');
let uniqueFive=0,ambiguousFive=0;
for(let i=0;i<60;i++){
 const s=toFacelets(apply(solved(),scramble())),missing=FACES[i%6],faces={};
 for(let j=0;j<6;j++){if(FACES[j]===missing)continue;let a=[...s.slice(j*9,j*9+9)];for(let k=0;k<(i+j)%4;k++)a=rotateGrid(a);faces[FACES[j]]=a.join('')}
 const r=fiveFaceCompletion(faces);
 assert(r.status==='ambiguous'||r.status==='unique'&&r.facelets===s,'five face recovery must never guess');
 if(r.status==='unique')uniqueFive++;else ambiguousFive++;
}
assert(uniqueFive>0,'five face completion possible');
console.log('Five-face recovery: '+uniqueFive+' unique, '+ambiguousFive+' ambiguous; 60 verified; white recovery passed');

// White plastic regression, derived color samples only (no private photo).
const whitePattern='LUDRUUUBR',photoPalette={L:[236,128,55],D:[230,204,63],R:[136,40,40],B:[33,36,89],U:[187,183,184]};
for(let n=0;n<12;n++){
 const w=270,h=480,buf=new Uint8ClampedArray(w*h*4),cx=103+n%3*6,cy=215+n%4*5,spacing=54;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  let col=Math.round((x-cx)/spacing),row=Math.round((y-cy)/spacing),a=Math.abs(x-cx-col*spacing),b=Math.abs(y-cy-row*spacing),rgb=[208,205,197];
  if(col>=0&&col<3&&row>=0&&row<3&&a<27&&b<27){
   let f=whitePattern[row*3+col];const fill=n%2&&f==='B'?[20,25,62]:photoPalette[f];rgb=a>25||b>25?[65,62,63]:a<21&&b<21?fill:[226,224,223];
  }
  buf.set([...rgb,255],(y*w+x)*4);
 }
 const p=stickerComponents(buf,w,h),g=whiteFaceGrid(buf,w,h,p);
 if(n%2)assert(!p.some(x=>x.f==='B'),'dark blue receives no blob');
 assert(g&&g.cells.map(c=>c.f).join('')===whitePattern,'white plastic mixed face '+n+' '+g?.cells.map(c=>c.f).join(''));
 if(n===1){
  for(let y=cy+2*spacing-18;y<=cy+2*spacing+18;y++)for(let x=cx+spacing-18;x<=cx+spacing+18;x++)buf.set([41,43,52,255],(y*w+x)*4);
  const shadow=whiteFaceGrid(buf,w,h,stickerComponents(buf,w,h));
  assert(shadow&&!['B','U'].includes(shadow.cells[7].f),'neutral dark patch is not invented as a blue or white sticker');
 }

}
assert(whiteFaceGrid(new Uint8ClampedArray(200*200*4),200,200,[])===null,'no false white on blank background');
console.log('White plastic regression: 12 mixed-face images using measured RGB passed');
{
 const w=240,h=260,patterns=['UUUDUDUUU','DUDDDDDUD'];
 for(let n=0;n<12;n++){
  const gap=n%3!==2,covered=n%3===1,step=23+n%4*4,angle=(n%4)*.24;
  const u=[Math.cos(angle),Math.sin(angle)],v=[-u[1],u[0]],p=patterns[0];
  const data=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const X=((x-120)*u[0]+(y-125)*u[1])/step,Y=((x-120)*v[0]+(y-125)*v[1])/step,ix=Math.round(X),iy=Math.round(Y);
   const a=Math.abs(X-ix),b=Math.abs(Y-iy),inFace=Math.abs(ix)<=1&&Math.abs(iy)<=1;
   let rgb=[203,201,198];
   if(inFace){
    const f=p[(iy+1)*3+ix+1];
    rgb=gap&&(a>.46||b>.46)?[60,59,57]:f==='D'&&a<.40&&b<.40?[215,180,18]:[211,216,218];
    if(covered&&ix===0&&iy===0&&a<.27&&b<.28)rgb=[136,70,48];
   }
   data.set([...rgb,255],(y*w+x)*4);
  }
  const components=stickerComponents(data,w,h),grid=sparseWhiteFaceGrid(data,w,h,components);
  if(covered||!gap){assert(!grid,'no sparse face over a covered center or flat background '+n);continue}
  assert(grid&&faceVariants(grid.cells.map(c=>c.f).join('')).includes(p),'sparse face with 7 white stickers at rotated angle '+n);
 }
}
console.log('Sparse white face: seam-verified 7-white/2-yellow grid, rotations, flat-background and finger rejection');


const yellowPattern='DBRDDULBU',warmPalette={D:[240,204,46],B:[70,78,157],R:[210,75,63],U:[217,206,186],L:[216,107,26]};
for(let n=0;n<8;n++){
 const w=270,h=480,buf=new Uint8ClampedArray(w*h*4),cx=80+n%3*4,cy=200+n%4*5,spacing=50;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  let col=Math.round((x-cx)/spacing),row=Math.round((y-cy)/spacing),a=Math.abs(x-cx-col*spacing),b=Math.abs(y-cy-row*spacing),rgb=[74,85,102];
  if(col>=0&&col<3&&row>=0&&row<3&&a<25&&b<25){let f=yellowPattern[row*3+col];rgb=a>24||b>24?[85,80,70]:a<20&&b<20?warmPalette[f]:[230,218,196]}
  buf.set([...rgb,255],(y*w+x)*4);
 }
 const g=whiteFaceGrid(buf,w,h,stickerComponents(buf,w,h));
 assert(g&&g.cells.map(c=>c.f).join('')===yellowPattern,'warm yellow center with white stickers '+n+' '+g?.cells.map(c=>c.f).join(''));
}
assert(adaptiveSticker([217,206,186],[230,218,196])==='U','warm white balance');
assert(adaptiveSticker([173,169,170],[230,218,196])==='U','shadowed white balance');
let recovered=0;
for(let i=0;i<30;i++){
 const s=toFacelets(apply(solved(),scramble())),faces={};
 for(let j=0;j<6;j++){let a=[...s.slice(j*9,j*9+9)];a[(i+j)%2===0?0:8]='?';for(let k=0;k<(i+j)%4;k++)a=rotateGrid(a);faces[FACES[j]]=a.join('')}
 let r=recoverPartialFaces(faces);
 assert(r.status==='ambiguous'||r.status==='unique'&&r.facelets===s,'partial 48/54 no guessing');
 if(r.status==='unique'){recovered++;assert(inferredPositions(faces,r.facelets).length>=6,'mark inferred cells')}
}
console.log('Adaptive white on yellow center: 8 cases; partial 48/54: '+recovered+' unique, remaining ambiguous');

const screenshotFaces={U:'BRUDUUBUU',R:'LBBLRURLB',F:'RFFFFFFFU',D:'DBRDDULBU',L:'LBDBLBUUU',B:'DRDLBDBLB'};
const bad=scanOutcome(screenshotFaces);
assert(bad.action==='review'&&bad.status==='invalid','screenshot 54/54 must exit camera for review');
assert(scanCounts(bad.draft).counts.B===13&&scanCounts(bad.draft).counts.U===12,'screenshot mismatch counts');
assert(bad.low.length>0,'highlight surplus candidates');
assert(scanOutcome({},true).action==='review','manual next step works even incomplete');
{
 const synthetic=solved();
 for(const i of [0,2,5,7])synthetic.eo[i]=1;
 const solution=toFacelets(synthetic),raw=draftFaces(solution);
 for(const [i,f] of [...FACES].entries())raw[f]=faceVariants(raw[f]).at(i%faceVariants(raw[f]).length);
 const read=scanOutcome(raw,true),review=beginOrientation(read.draft);
 assert(read.status==='ambiguous'&&review?.history[0].length>2,'ambiguous scan exposes all legal orientations');
 for(const t of review.history[0]){
  let pool=review.history[0],count=0;
  while(pool.length>1){
   const q=scanOrientationQuestion(pool);
   const next=pool.filter(s=>s[q.at]===t[q.at]);
   assert(next.length>0&&next.length<pool.length,'every valid answer strictly narrows options');
   pool=next;
   assert(++count<12,'orientation questions converge');
  }
  assert(pool[0]===t,'only the physically observed state is selected');
 }
 assert(!beginOrientation('?'+read.draft.slice(1))&&!scanOrientationQuestion([solution]),'never quiz an incomplete or resolved scan');
 const one=solved(),two=solved();two.co[0]=1;two.co[2]=2;
 const q=scanOrientationQuestion([toFacelets(one),toFacelets(two)]);
 assert(q&&(q.slot===0||q.slot===2),'different corner states are still distinguishable and specify the side');
}
console.log('Orientation review: exhaustive candidates, every answer path resolves without guessing, corner-only fallback');
{
 const seed=solved();for(const i of [0,2,5,7])seed.eo[i]=1;
 const wanted=toFacelets(seed),r=beginOrientation(wanted),original=r.history[0],q=scanOrientationQuestion(original),key=q.at;
 r.history.push(original.filter(f=>f[key]===wanted[key]));
 const picks=reviewCheckpointPicks(r),now=10*REVIEW_TTL;
 const saved={v:1,at:now,colors:wanted,low:[],picks};
 assert(reviewCheckpointValue(saved,now)===saved,'valid review keeps no camera/video data');
 assert(!reviewCheckpointValue(saved,now+REVIEW_TTL)&&!reviewCheckpointValue({...saved,at:now+120000},now),'expired or future review rejected');
 assert(!reviewCheckpointValue({...saved,colors:'<'+wanted.slice(1)},now)&&!reviewCheckpointValue({...saved,picks:[[92,'F']]},now),'malformed checkpoint rejected');
 const replay=replayReviewCheckpoint(beginOrientation(wanted),picks);
 assert(same(replay.history,r.history),'each previous observation is replayed through the actual current verifier');
 const blocked=replayReviewCheckpoint(beginOrientation(wanted),[[key+1,wanted[key]],...picks]);
 assert(blocked.history.length===1,'incompatible evidence does not pick a cube');
}
console.log('Scan checkpoint: expiry, safe versioned color data, exact answer replay, no stale choice');


for(let i=0;i<40;i++){
 let s=toFacelets(apply(solved(),scramble())),faces=draftFaces(s);
 let r=scanOutcome(faces);
 assert(r.action==='solve'&&r.draft===s||r.action==='review'&&r.status==='ambiguous','full scan must solve or review');
 let partial={...faces};delete partial.U;
 let p=scanOutcome(partial,true);
 assert(p.action==='review','inferred or missing cells require review');
}

const academy=trainingCases();assert(academy.length===17,'17 training cases');
const pll=academy.filter(t=>t.pll);
assert(pll.length===2,'two PLL training cases');
for(const [i,t] of pll.entries()){
 assert(trainYellow(t.start)&&t.start.cp.every((j,k)=>j===k),'PLL holds yellow and all corners');
 assert(t.start.ep[3]===3&&pllEdgeCycle(t.start).length===3,'back edge fixed, three moving edges');
 assert(same(pllEdgeCycle(t.start).map(x=>x.to),i===0?[2,0,1]:[1,2,0]),'correct arrow endpoints and direction '+t.pll.name);
 assert(isSolved(apply(t.start,t.seq))&&t.seq.length===11,'exact 11 turns solve '+t.pll.name);
}
assert(same(pll[0].seq,inverse(pll[1].seq)),'Ua and Ub are inverse in the common orientation');
console.log('PLL: both source sequences solve, back fixed and arrows agree with three real edge destinations');

for(const t of academy){
 assert(!trainingGoal(t.start,t),'initial unsolved '+t.id);
 assert(trainingGoal(apply(t.start,t.seq),t),'goal achieved '+t.id);
 assert(same(fromFacelets(toFacelets(t.start)),t.start),'legal training case '+t.id);
 if(t.group==='Tầng 2')assert(trainLayer(t.start),'first layer intact '+t.id);
 if(t.group==='Tầng cuối')assert(trainF2L(t.start),'two layers intact '+t.id);
 if(t.shape)assert(yellowShape(t.start)===t.shape,'correct OLL shape '+t.id);
 if(t.id.startsWith('sune')||t.id==='antisune')assert(trainYellowCross(t.start),'cross intact '+t.id);
 if(t.id.startsWith('edge-cycle'))assert(trainYellow(t.start),'yellow face intact '+t.id);
 const history=[t.seq[0], 'D2','R'];
 const moved=apply(t.start,history),route=trainingHint(t,history);
 assert(trainingGoal(apply(moved,route),t),'hint recovers deviation '+t.id);
}

for(const t of academy){
 for(let i=0;i<t.seq.length;i++){
  let state=trainingFormulaState(t,t.seq.slice(0,i));
  assert(state.prefix===i&&!state.deviated&&state.next===t.seq[i],'formula progress '+t.id);
 }
 let wrong=NAMES.find(m=>m!==t.seq[0]&&trainingFormulaState(t,[m]).deviated),state=trainingFormulaState(t,[wrong]);
 assert(state.prefix===0&&state.deviated&&state.next===inverse([wrong])[0],'formula recovery '+t.id);
 let back=trainingFormulaState(t,[wrong,inverse([wrong])[0]]);
 assert(back.prefix===0&&!back.deviated&&back.next===t.seq[0],'manual recovery '+t.id);
 assert(trainingFormulaState(t,t.seq,true).next===null,'formula completed '+t.id);
}

let premature=0;
for(const t of academy){
 for(let i=0;i<=t.seq.length;i++){
  const history=t.seq.slice(0,i),state=apply(t.start,history),result=trainingCompletion(state,t,history);
  assert(result.complete===(i===t.seq.length),'completion must wait for final move '+t.id+' '+i+'/'+t.seq.length);
  if(i<t.seq.length&&result.goal)premature++;
 }
}
const corner=academy.find(t=>t.id==='corner-right'),partialCorner=corner.seq.slice(0,3);
const corner3=trainingCompletion(apply(corner.start,partialCorner),corner,partialCorner);
assert(corner3.goal&&!corner3.formula&&!corner3.complete&&corner3.remaining===1,'reported corner 3/4 must remain playable');
assert(trainingCompletion(apply(corner.start,corner.seq),corner,corner.seq).complete,'corner 4/4 completes');

for(const n of PUZZLE_SIZES){
 const base=nxSolved(n);
 for(const m of nxMoves(n)){const moved=nxTurn(n,base,m);assert(nxTurn(n,moved,nxInverse([m])[0])===base,'NxN inverse '+n+m);assert(nxApply(n,base,[m,m,m,m])===base,'NxN four turns '+n+m)}
 for(let i=0;i<12;i++){const seq=nxScramble(n,10),s=nxApply(n,base,seq);assert(nxValidate(n,s),'NxN count '+n);assert(nxApply(n,s,nxKnownSolve(n,s,seq))===base,'NxN history solution '+n)}
 if(n!==3)for(const t of nxCases(n)){assert(t.start!==t.target&&nxApply(n,t.start,t.seq)===t.target,'NxN lesson '+n+t.id)}
}
for(let i=0;i<30;i++){let seq=nxScramble(2,12),s=nxApply(2,nxSolved(2),seq),solution=nxSolveTwo(s);assert(nxApply(2,s,solution)===nxSolved(2),'2x2 solve '+i)}
for(const m of NAMES)assert(nxTurn(3,nxSolved(3),m)===toFacelets(apply(solved(),[m])),'3x3 geometry equivalence '+m);

for(const n of [4,5]){
 for(let i=0;i<4;i++){const state=nxApply(n,nxSolved(n),nxScramble(n,4));let route=nxShallowSolve(n,state);assert(route&&nxApply(n,state,route)===nxSolved(n),'shallow imported cube '+n)}
}

for(const n of [4,5]){
 for(let i=0;i<5;i++){const seq=scramble(15),state=nxApply(n,nxSolved(n),seq),route=nxReducedSolve(n,state);assert(route&&nxApply(n,state,route)===nxSolved(n),'reduced cube solve '+n)}
 assert(nxReducedFacelets(n,nxTurn(n,nxSolved(n),'Rw'))===null,'wide move is unreduced '+n);
}
console.log('Reduction: 10 4x4/5x5 outer-layer scrambles independently solved and verified');

for(const n of [2,4,5]){
 const w=300,h=300,box=174,data=new Uint8Array(w*h*4),f='URFDLB',colors={U:[214,209,202],R:[225,38,49],F:[26,187,77],D:[239,210,31],L:[242,124,33],B:[39,95,224]};
 const expected=range(n*n).map(i=>f[i%6]).join('');
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){let r=Math.floor((y-63)/box*n),c=Math.floor((x-63)/box*n);if(r<0||r>=n||c<0||c>=n)continue;let rgb=colors[expected[r*n+c]],k=(y*w+x)*4;data[k]=rgb[0];data[k+1]=rgb[1];data[k+2]=rgb[2];data[k+3]=255}
 assert(nxGridColors(data,w,h,n)===expected,'grid color raster '+n);
}
console.log('Multi scanner: 2/4/5 size-specific synthetic raster samples passed');
console.log('Imported 4x4/5x5: 8 shallow scrambles solved and verified');

for(const n of PUZZLE_SIZES){
 const seq=nxScramble(n,8),state=nxApply(n,nxSolved(n),seq),snap=videoSnapshot(n,state,nxInverse(seq)),timeline=videoTimeline(snap);
 assert(snap.states.at(-1)===nxSolved(n)&&timeline.scenes.filter(s=>s.kind==='move').length===seq.length,'video timeline '+n);
 for(const s of timeline.scenes){assert(videoAt(timeline,s.start).scene===s,'scene start '+n);if(s.kind==='move'){assert(nxTurn(n,s.before,s.m)===s.after,'video actual state '+n);assert(videoAt(timeline,s.start+s.turnStart+.4).progress>.4,'video animation time');assert(videoAt(timeline,s.end-.01).step===s.index+1,'video resume cursor')}}
}

for(let i=0;i<VIDEO_VIEWS.length;i++){
 const cam=videoCamera(i),expected=VIDEO_VIEWS[i].faces;
 const visible=[...FACES].filter(f=>normals[f].reduce((d,x,j)=>d+x*cam.z[j],0)>.1);
 assert(visible.length===3&&visible.every(f=>expected.includes(f)),'exact view '+i);
 for(const f of FACES)assert(VIDEO_VIEWS[videoViewIndex(f)].faces.includes(f),'target face visible '+f);
}
for(const n of PUZZLE_SIZES){
 const seq=["B","D","F","L","R","U"],initial=nxApply(n,nxSolved(n),nxInverse(seq)),snap=videoSnapshot(n,initial,seq),tl=videoTimeline(snap);
 const near=(a,b)=>a.every((x,i)=>Math.abs(x-b[i])<1e-4);
 assert(same(tl.scenes.filter(s=>s.kind==='move').map(s=>s.m),seq),'camera adds no solve moves');
 assert(new Set(tl.scenes.map(s=>s.toView)).size===3,'all views are reached');
 tl.scenes.forEach((s,i)=>{
  if(i)assert(near(videoPose(videoAt(tl,s.start-1e-6)).camera.z,videoPose(videoAt(tl,s.start)).camera.z),'no jump across scenes');
  if(!s.viewDuration)return;
  assert(s.turnStart>=s.viewDuration||s.kind==='guide','camera finishes before a layer turns');
  const first=videoAt(tl,s.start+.015),mid=videoAt(tl,s.start+.5),p=videoPose(mid);
  assert(first.aligning&&mid.aligning&&mid.progress===0&&mid.step===s.index&&p.state===snap.states[s.index]&&p.move===null,'orientation keeps stickers and step unchanged');
  assert(!near(videoPose(first).camera.z,p.camera.z)&&near(videoPose(videoAt(tl,s.start+s.viewDuration)).camera.z,videoCamera(s.toView).z),'smooth camera turns and lands exactly');
  assert(s.kind!=='move'||s.voiceAt===s.viewDuration,'layer instruction delayed during alignment');
 });
}
console.log('Continuous 3D: stable facelets and steps, three target poses, smooth scene boundaries and separate layer/audio timing passed');
{
 const cases=[...videoClassicCards().map(c=>videoClassicSnapshot(c[0])),videoYellowOrientationSnapshot(),...videoErrorCards().filter(c=>c[0]!==VIDEO_YELLOW_L_ID).map(c=>videoErrorSnapshot(c[0]))];
 for(const snap of cases){
  const line=videoTimeline(snap,{},true);
  const moves=line.scenes.filter(s=>s.kind==='move');
  assert(same(moves.map(s=>s.m),snap.moves)&&moves.every((s,i)=>s.before===snap.states[i]&&s.after===snap.states[i+1]&&s.fromView===s.toView&&s.viewDuration===0),'fixed mode keeps exact solver states and never pans on a move');
  assert(line.scenes.filter(s=>s.viewDuration>0).every(s=>s.kind!=='move'&&(s.chapter||s.kind==='outro')&&s.voiceAt>=s.viewDuration),'only real guide boundaries can reorient before the voice');
 }
 const generic=videoTimeline(videoSnapshot(3,nxApply(3,nxSolved(3),["R","D","F","L","B","U"]),["U'","B'","L'","F'","D'","R'"]),{},true);
 assert(generic.scenes.every(s=>s.toView===0&&!s.key.startsWith('view-')),'no unsolicited change of grip in a raw solver video');
 for(const face of FACES){
  const a=videoTurnArc(3,face),b=videoTurnArc(3,face+"'"),c=videoTurnArc(3,face+'2');
  assert(a.inset.at(-1)[1]>.55&&b.inset.at(-1)[1]<-.55&&c.inset.at(-1)[0]<-.61,'face-on clockwise, inverse and half-turn overlay for '+face);
  assert([a,b,c].every(q=>q.points.every(v=>v.every(Number.isFinite)&&Math.abs(v[nxSpec(3,face).index])>3)),'arc stays on the actual plane of '+face);
 }
}
console.log('Fixed video angle: unchanged cube turns; boundary-only reorientation and verified 6-face arrows');

assert(videoAudioKey("Rw'")==='Rw-prime'&&videoNarration("Rw'").includes('hai lớp')&&videoNarration("Rw'").includes('ngược'),'wide voice');


for(const n of PUZZLE_SIZES){
 const state=nxApply(n,nxSolved(n),nxScramble(n,8));
 for(const move of [null,'R',"B'",'U2',...(n>=4?['Rw',"Dw'"]:[])]){
  const mesh=videoCubeMesh(n,state,move);
  assert(mesh instanceof Float32Array&&mesh.length%33===0&&mesh.length>1000,'valid beveled mesh '+n);
  let caps=0,active=0;
  for(let i=0;i<mesh.length;i+=11){
   assert(Number.isFinite(mesh[i])&&Number.isFinite(mesh[i+1])&&Number.isFinite(mesh[i+2]),'finite position');
   assert(Math.abs(Math.hypot(mesh[i+3],mesh[i+4],mesh[i+5])-1)<.0001,'unit surface normal');
   assert(mesh[i+6]>=0&&mesh[i+6]<=1&&mesh[i+7]>=0&&mesh[i+7]<=1&&mesh[i+8]>=0&&mesh[i+8]<=1,'valid sticker RGB');
   assert(mesh[i+9]===0||mesh[i+9]===1,'material id');if(mesh[i+9]===1)caps++;
   if(mesh[i+10]===1)active++;
  }
  assert(caps===6*n*n*16*9,'exact rounded sticker count '+n);
  assert(move?active>0&&active<mesh.length/11:active===0,'valid turning-layer membership');
 }
}
console.log('3D mesh: 2/3/4/5 cubie bevels, exactly 6n² rounded caps, finite vertices, normalized normals and wide-layer membership passed');

assert(VIDEO_THEMES.length===8&&new Set(VIDEO_THEMES.map(t=>t.id)).size===8,'eight distinct video backgrounds');
assert(videoTheme(null).id==='studio'&&videoTheme('broken-preference').id==='studio','safe default for stale preferences');
assert(VIDEO_THEMES.every(t=>['top','mid','base','glow','ink'].every(k=>/^#[0-9a-f]{6}$/.test(t[k]))),'safe native canvas theme colors');
console.log('Video backdrops: eight named palettes and safe persistence fallback');
const voiceBank=videoVoiceBank();
assert(Object.values(voiceBank).filter(c=>c.role==='move').length===216,'36 moves x 6 narrated variants');
{
 const brief=Object.values(voiceBank).filter(c=>c.variant==='beat');
 assert(brief.length===36&&new Set(brief.map(c=>c.move)).size===36,'one audible mnemonic for every original move');
 for(const [m,word] of [["D","Đê."],["D'","Đê phẩy."],["R","Rờ."],["R'","Rờ phẩy."],["D2","Đê hai."],["Rw'","Rờ hai lớp phẩy."]]){
  assert(brief.find(c=>c.move===m)?.text===word,'correct spoken letters, modifiers and two-layer notation');
 }
 const a=videoClassicSnapshot('fish'), b=videoClassicSnapshot('fish-mirror');
 for(const z of [a,b]){
  const plan=videoTeachPlan(z),turns=plan.filter(x=>x.kind==='move'),long=turns.filter(x=>!x.key.endsWith('-beat'));
  assert(same(turns.map(x=>x.m),z.moves)&&long[0].index===0&&long.length<=2,'fish teaches the exact seven moves without flooding the learner with directions');
  assert(turns.every(x=>voiceBank[x.key].move===x.m),'every chosen clip matches the move that is animated');
 }
 assert(voiceBank['study-sune'].text.includes('Đê, Đê, Đê hai')&&voiceBank['study-antisune'].text.includes('Đê hai, Đê phẩy, Đê phẩy'),'each fish gets its distinct state clue and mnemonic');
 assert(voiceBank['study-yellow-cross'].text.includes('bốn nước giữa, rồi xoay ngược')&&voiceBank['study-middle-left'].text.includes('một màu gặp tâm, màu kia chỉ lối'.replace(/^m/,'M')),'cross and middle edge use real mnemonic cues');
}
const namedFormulas=Object.values(voiceBank).filter(c=>c.role==='group'&&c.id.endsWith('-a'));
assert(Object.keys(voiceBank).length===355&&namedFormulas.length===12,'355 recordings and 12 named formulas');
let lessonSeed=0xcafed00d;
function lessonRand(n){lessonSeed^=lessonSeed<<13;lessonSeed^=lessonSeed>>>17;lessonSeed^=lessonSeed<<5;return (lessonSeed>>>0)%n}
const lessonGoals={'white-cross':teachWhiteCross,'white-layer':teachWhiteLayer,middle:teachF2L,
 'yellow-cross-dot':teachYellowCross,'yellow-cross-el':teachYellowCross,'yellow-cross-line':teachYellowCross,
 'fish-setup':c=>teachYellowCross(c)&&teachFishCount(c)===1,
 fish:teachYellowFace,'fish-mirror':teachYellowFace,'last-permutation':isSolved};
const lessonCases=range(250).map(i=>apply(solved(),range(i<12?i+1:24).map(()=>NAMES[lessonRand(18)])));
for(const a of [...TEACH_FISH,...TEACH_ANTI])lessonCases.push(apply(solved(),inverse(a)));
const lessonSeen=new Set();
const formulaKinds=new Set();
const formulaEntryCases=new Set(),formulaResultCases=new Set();
for(const j of [3,4,5,6,11,12,13,14]){
 const moves=TEACH_PLL[j],start=apply(solved(),inverse(moves)),route=teachBeginner(start);
 const snap={...videoSnapshot(3,toFacelets(start),route.moves),chapters:route.chapters,formulaStudy:true};
 const part=teachStudyParts(snap).find(x=>x.code==='pll-u'),timeline=videoTimeline(snap,{},true);
 const scene=timeline.scenes.find(x=>x.key==='study-pll-u'),turn=timeline.scenes.find(x=>x.studyPart===scene.studyPart&&x.kind==='move'),motion=part.pllMotion;
 const before=fromFacelets(snap.states[part.first]),after=fromFacelets(snap.states[part.end]);
 assert(motion.cycle.length===3&&motion.fixed.from===motion.fixed.to,'mirrored PLL U examples show exactly one actual fixed slot');
 for(const k of [...motion.cycle,motion.fixed])assert(before.ep[ec.indexOf('D'+k.from)]===after.ep[ec.indexOf('D'+k.to)],'each arrow tracks physical edge identity, including held edge');
 assert(videoPllStudyFrame(videoAt(timeline,scene.start+scene.viewDuration+.02))&&videoPllStudyFrame(videoAt(timeline,turn.start+turn.turnStart+.2))===null,'recognition cue never persists through a layer turn');
 if(j===3||j===11)assert(motion.cycle.map(p=>p.from+p.to).join(',')===(j===3?'FL,LR,RF':'FR,RL,LF'),'opposite U variants have opposite arrows and same fixed B');
}
{
 const before=toFacelets(apply(solved(),inverse(TEACH_PLL[7]))),after=toFacelets(solved());
 assert(videoPllStudyMotion(before,after)===null,'T permutation never gets three-edge arrows');
}
for (const [j,moves] of TEACH_MIDDLE.slice(3,11).entries()){
 const c=apply(solved(),inverse(moves)),route=teachBeginner(c);
 const snap={...videoSnapshot(3,toFacelets(c),route.moves),chapters:route.chapters,formulaStudy:true};
 const part=teachStudyParts(snap)[0],side=j<4?'left':'right',timeline=videoTimeline(snap);
 const cue=videoMiddleEntry(snap,part,0);
 assert(part.code==='middle-'+side&&cue?.direction===side&&cue.anchor==='FLBR'[j%4]&&cue.stickers.length===2,'all eight formulas use the correct physical direction with white up');
 assert(cue.stickers.every(k=>snap.states[0]['URFDLB'.indexOf(k.face)*9+k.slot]===k.color)&&videoMiddleEntry(snap,part,1)===null,'highlight only the target stickers before applying the formula');
 const guide=timeline.scenes.find(x=>x.key==='study-middle-'+side),move=timeline.scenes.find(x=>x.kind==='move');
 assert(guide&&move&&videoMiddleEntryFrame(videoAt(timeline,guide.start+guide.viewDuration+.02))?.direction===side&&videoMiddleEntryFrame(videoAt(timeline,move.start+move.turnStart+.16))===null,'named guide matches the action; hide cue before the layer moves');
 assert(videoMiddleEntry(snap,{...part,code:'middle-inverse'},0)===null,'ejection does not claim an insertion direction');
}
{
 const colors='DDBLUBLLDBRLDRRFDLUULBFFFBDULRLDRUUDRFFFLURDRUBBUBRFFB',route=teachBeginner(fromFacelets(colors));
 const snapshot={...videoSnapshot(3,colors,route.moves),chapters:route.chapters,formulaStudy:true};
 const p=teachStudyParts(snapshot).find(x=>x.first===18);
 assert(p.name==='Đưa cạnh ra tầng vàng'&&!p.code&&!videoMiddleEntry(snapshot,p,18),'a forward eight-turn sequence used to release the wrong edge is not taught as a right insertion');
 assert(!videoTimeline(snapshot).scenes.some(s=>s.index===18&&s.key==='study-middle-right'),'no insertion voice or colors appear at an ejection');
}
assert(videoStudyWorksheet([])==='','empty review does not create a worksheet');
{
 const start='FFFUUUUUUBBURRRDFFRRRDFFLLLBBBDDDDDDDFFLLLBBULLLBBURRR',route=teachBeginner(fromFacelets(start));
 const s={...videoSnapshot(3,start,route.moves),chapters:route.chapters,formulaStudy:true,realCube:true};
 const part=teachStudyParts(s).find(p=>p.code==='corner'),cue=part.studyCorner;
 assert(part.first===2&&part.end===6&&cue.target.join('')==='ULB'&&part.when.includes('trắng–cam–xanh dương'),'real corner insertion teaches exact three colors');
 assert(JSON.stringify(cue.stickers)===JSON.stringify([{face:'D',slot:6,color:'L'},{face:'B',slot:8,color:'B'},{face:'L',slot:6,color:'U'}]),'exact physical corner stickers, not example face');
 assert(cue.destination.map(k=>k.face+k.slot+':'+k.color).join(',')==='U0:U,L0:L,B2:B','destination exact back-left top corner, not source');
 const inlet=videoCornerTargetInset(cue,s.states[part.first],videoCamera(2));
 assert(inlet?.slot===0&&inlet.tiles===s.states[part.first].slice(0,9),'hidden back-left corner shown at exact white grid position');
 assert(!videoCornerTargetInset(cue,s.states[part.first],videoCamera(0)),'no inset when top corner visible');
 assert(!videoCornerTargetInset({...cue,destination:null},s.states[part.first],videoCamera(2)),'no reveal in recall or release');
 assert(cue.destination.every(k=>s.states[part.end][FACES.indexOf(k.face)*9+k.slot]===k.color),'real after-state must match marked target');
 for(const fixed of [false,true]){
  const t=videoTimeline(s,{},fixed),m=t.scenes.find(x=>x.kind==='move'&&x.index===part.first);
  assert(videoCornerStudyFrame(videoAt(t,m.start+m.viewDuration+.01))?.destination.length===3,'mark target before turn');
  assert(!videoCornerStudyFrame(videoAt(t,m.start+m.turnStart+.01)),'no target over turning cube');
 }
 assert(teachAt(fromFacelets(s.states[part.end]),'c',[2])&&!teachAt(fromFacelets(s.states[part.first]),'c',[2]),'real corner becomes correctly inserted');
 const row=videoStudyReview(s,videoTimeline(s)).find(p=>p.first===2);
 assert(videoReviewCornerFaces(row)==='UDBL'&&row.state===s.states[2],'worksheet includes target top and all actual three marked faces');
 const text=videoStudyWorksheet([row]),color=videoStudyColorSheet([row]);
 assert((text.match(/\\[[TĐLVCB]\\]/g)||[]).length===3&&(color.match(/data-corner-mark="1"/g)||[]).length===3&&color.includes('data-corner-hint'),'both worksheet forms mark exactly three real stickers');
 assert(teachStudyParts({...s,realCube:false}).every(p=>!p.studyCorner),'sample unchanged');
 console.log('White corner review: exact three real stickers and four pertinent faces; sample unchanged');
}

{
 const start='BUUUUUFUURRRRRRDBFDFFDFFFFLLDBDDLBDDDLLFLLLBUBBRBBLRRU',route=teachBeginner(fromFacelets(start));
 const s={...videoSnapshot(3,start,route.moves),chapters:route.chapters,formulaStudy:true,realCube:true};
 const parts=teachStudyParts(s).filter(p=>p.code==='corner');
 assert(parts.length===2&&parts[0].first===0&&parts[1].first===4&&parts[1].studyCorner.target.join('')==='UFL','two distinct physical corner insertions');
 for(let story=0;story<3;story++)for(const fixed of [true,false]){
  const timeline=videoTimeline({...s,story},{},fixed),move=timeline.scenes.find(x=>x.kind==='move'&&x.index===4);
  assert(timeline.scenes.filter(x=>x.key==='study-corner').length===1,'repeat only concise visual cue');
  assert(timeline.scenes.filter(x=>x.cornerObserve).length===1&&move.cornerObserve===2.5&&Math.abs(move.voiceAt-move.viewDuration-2.5)<.0001,'second actual corner gets 2.5s after alignment');
  const look=videoAt(timeline,move.start+move.viewDuration+1),ready=videoAt(timeline,move.start+move.voiceAt+.01),turn=videoAt(timeline,move.start+move.turnStart+.1);
  assert(videoCornerObserve(look)&&look.progress===0&&videoCaptionFor(look).includes('trắng–xanh lá–cam')&&videoCaptionFor(look).includes('Chưa xoay'),'exact color cue before voice and turn');
  assert(!videoCornerObserve(ready)&&ready.ready&&!videoCornerObserve(turn)&&turn.progress>0,'no observation during voice or turn');
  assert(!videoTimeline({...s,story,realCube:false},{},fixed).scenes.some(x=>x.cornerObserve),'sample pacing unaffected');
 }
 console.log('Repeated physical corner: new exact three-color recognition, 2.5s before voice, sample unchanged');
}

{
 const start='UUUUUULUURRRRRRRRBUFFDFFLFFFDDDDDBFRLLFLLLDBDBBBBBBDLL',route=teachBeginner(fromFacelets(start));
 const s={...videoSnapshot(3,start,route.moves),chapters:route.chapters,formulaStudy:true,realCube:true};
 const parts=teachStudyParts(s).filter(p=>p.code==='corner'),first=parts[0],next=parts[1],cue=first.studyCorner;
 assert(parts.length===2&&first.first===0&&first.end===4&&cue?.release&&!cue.destination&&cue.target.join('')==='UFL','first four-turn action really releases a misplaced corner');
 assert(cue.stickers.map(k=>k.face+k.slot).sort().join(',')==='F0,L2,U6'&&cue.stickers.every(k=>s.states[0][FACES.indexOf(k.face)*9+k.slot]===k.color),'mark exact source corner, not destination');
 assert(TEACH_DOWN.includes(fromFacelets(s.states[4]).cp.indexOf(1))&&!teachAt(fromFacelets(s.states[4]),'c',[1])&&next.studyCorner?.target.join('')==='UFL'&&!next.studyCorner.release,'second action inserts; first only releases');
 assert(first.name.includes('Đưa góc ra')&&first.goal.includes('chưa ghép')&&first.when.includes('xuống tầng vàng')&&next.when.includes('Tìm khe'),'distinguish purposes of identical turn formula');
 const rows=videoStudyReview(s,videoTimeline(s)),r=rows.find(p=>p.first===0),sheet=videoStudyColorSheet([r]),txt=videoStudyWorksheet([r]);
 assert(videoReviewCornerFaces(r).length===4&&videoReviewCornerFaces(r).includes('D')&&videoReviewCornerHint(r).includes('chưa ghép'),'release worksheet includes current and destination layers');
 assert((sheet.match(/data-corner-mark="1"/g)||[]).length===3&&(txt.match(/\[[TĐLVCB]\]/g)||[]).length===3,'both worksheet formats mark exact three current stickers');
 assert(teachStudyParts({...s,realCube:false}).every(p=>!p.studyCorner),'sample pacing and cue unchanged');
 console.log('Real white corner: distinguish release to yellow layer from insertion of same piece');
}

{
 const start='UUUUUUUUURRRRRRBDRFFFFFFFRDDDLDDLDFFLLLLLDBBLBBBBBBDLR',route=teachBeginner(fromFacelets(start));
 const s={...videoSnapshot(3,start,route.moves),chapters:route.chapters,formulaStudy:true,realCube:true};
 const p=teachStudyParts(s)[0],before=fromFacelets(s.states[p.first]),after=fromFacelets(s.states[p.end]),edge=videoMiddleEntry(s,p,p.first);
 assert(p.code==='middle-direct'&&p.first===0&&p.end===8&&edge?.direct&&edge.target.join('')==='FL','recognize actual unaligned insertion instead of a preparatory action');
 assert(edge.stickers.map(k=>k.face+k.slot+k.color).join(',')==='D7F,B7L'&&!edge.direction&&!edge.anchor,'exact two source stickers, no guessed side');
 assert(!teachAt(before,'e',[ec.indexOf('FL')])&&teachAt(after,'e',[ec.indexOf('FL')])&&TEACH_BELT.every(j=>!teachAt(before,'e',[j])||teachAt(after,'e',[j])),'direct insertion solves actual edge without losing a solved edge');
 const tl=videoTimeline(s,{},true),sc=tl.scenes.find(x=>x.kind==='move'&&x.index===0),frame=videoAt(tl,sc.start+sc.viewDuration+.01);
 const target=videoMiddleTargetSlots(s,frame,edge);
 const masked=[{face:'B',slot:5},{face:'L',slot:3}];
 const inset=videoMiddleTargetInset(masked,s.states[0],videoCamera(0));
 assert(inset?.map(k=>k.face+k.slot).join(',')==='B5,L3'&&inset[0].tiles===s.states[0].slice(45,54)&&inset[1].tiles===s.states[0].slice(36,45),'exact hidden side pair and adjacent tiles');
 assert(!videoMiddleTargetInset(target,s.states[0],videoCamera(0))&&!videoMiddleTargetInset([],s.states[0],videoCamera(0)),'no duplicate or invented target inset');
 assert(target.map(k=>k.face+k.slot).join(',')==='F3,L5','outline exact green-orange middle slot, not the actual source');
 assert(!videoMiddleTargetSlots({...s,realCube:false},frame,edge).length&&!videoMiddleTargetSlots(s,frame,{...edge,release:true}).length,'sample and extraction do not imply a destination');
 assert(!videoMiddleTargetSlots({...s,states:s.states.map((v,i)=>i===p.end?s.states[p.first]:v)},frame,edge).length,'require verified physical result');
 assert(sc.middleObserve===2.5&&sc.voiceAt-sc.viewDuration===2.5&&videoMiddleObserve(frame)&&videoMiddleEntryFrame(frame)?.direct&&videoCaptionFor(frame).includes('xanh lá–cam'),'quiet observation before the first real move voice');
 assert(!tl.scenes.some(x=>x.key==='study-middle-direct')&&!videoFormulaHintClip(tl,p),'do not play unrelated left/right or extraction recording');
 assert(videoFormulaJumps(s,tl).some(j=>j.value==='formula:0'&&j.start===sc.start),'seek directly to observation, including first formula');
 const row=videoStudyReview(s,tl)[0],sheet=videoStudyColorSheet([row]),txt=videoStudyWorksheet([row]);
 assert(videoReviewMiddleFaces(row)==='DBFL'&&videoReviewMiddleHint(row).includes('ghép về hai tâm')&&(sheet.match(/data-edge-mark="1"/g)||[]).length===2&&(txt.match(/\[[TĐLVCB]\]/g)||[]).length===2,'exact source marks and target center views in both offline formats');
 const sample={...s,realCube:false};assert(!teachStudyParts(sample).some(x=>x.code==='middle-direct')&&!videoTimeline(sample).scenes.some(x=>x.studyEdge?.direct),'sample timing and labels unchanged');
 let seed=0x8acd2491,checks=0,slots=new Set();
 const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed};
 for(let i=0;i<96;i++){
  let prev='',seq=[];for(let j=0;j<5+(i%8)*3;j++){let n;do{n=NAMES[rnd()%NAMES.length]}while(n[0]===prev);prev=n[0];seq.push(n)}
  const c=apply(solved(),seq),t=teachBeginner(c),snap={...videoSnapshot(3,toFacelets(c),t.moves),chapters:t.chapters,formulaStudy:true,realCube:true},parts=teachStudyParts(snap),time=videoTimeline(snap);
  for(const x of parts.filter(x=>x.stage==='middle'&&x.moves.length===8)){
   const a=fromFacelets(snap.states[x.first]),b=fromFacelets(snap.states[x.end]),gained=TEACH_BELT.filter(j=>!teachAt(a,'e',[j])&&teachAt(b,'e',[j])),lost=TEACH_BELT.filter(j=>teachAt(a,'e',[j])&&!teachAt(b,'e',[j])),freed=TEACH_BELT.filter(j=>TEACH_BELT.includes(a.ep.indexOf(j))&&TEACH_DOWN.includes(b.ep.indexOf(j)));
   const one=gained[0],at=gained.length===1?a.ep.indexOf(one):-1;
   const expect=gained.length===1&&!lost.length&&!freed.length&&TEACH_DOWN.includes(at)&&ef[at].every(k=>Math.floor(k/9)===FACES.indexOf('D')||snap.states[x.first][k]!==FACES[Math.floor(k/9)]);
   assert((x.code==='middle-direct')===expect,'direct insertion recognition matches independent physical edge state');
   if(!expect)continue;const cue=videoMiddleEntry(snap,x,x.first),first=time.scenes.find(q=>q.kind==='move'&&q.index===x.first);
   assert(cue?.direct&&cue.target.join('')===ec[one]&&cue.stickers.map(k=>FACES.indexOf(k.face)*9+k.slot).sort().join()===ef[at].slice().sort().join()&&cue.stickers.every(k=>snap.states[x.first][FACES.indexOf(k.face)*9+k.slot]===k.color),'exact real edge before the direct action');
   assert(first.middleObserve===2.5&&first.studyEdge?.direct&&!videoFormulaHintClip(time,x),'every direct insertion has visual observation and only real move narration');
   slots.add(at);checks++;
  }
 }
 assert(checks>=90&&slots.size===4,'real direct insertions cover all four yellow-layer edges');
 console.log('Real unaligned middle edge: '+checks+' exact actions, all four positions, no false side or extraction voice');
}

{
 const starts=[
  'UUUUUUUUURRRRRRDBDFFFFFFRFFDLLDDLDLLLLLBLDBRFBBBBBDBDR',
  'UUUUUUUUURRRRRRDLFFFFFFFDBRBDFBDFDRLLLLLLDBLLBBBBBDDDR',
  'UUUUUUUUURRRRRRLLFFFFDFFDDBRRDBDDFFLLLLDLBDLBBBBBBFDLR',
  'UUUUUULUURRRRRRRRBUFFDFFLFFFDDDDDBFRLLFLLLDBDBBBBBBDLL',
  'BUUUUUUUURRRRRRDBBFFFFFFFFRDDFDDLLDRULLDLLBLLBBLBBBDRD'
 ];
 // Only the input layouts that decode as valid test cubes are used; the first
 // two have real direct insertions, last two real release then insertion.
 const checked=new Set();let followChecks=0,fixedChecks=0;
 for(const start of starts.filter(s=>s.length===54)){
  const c=fromFacelets(start),route=teachBeginner(c);
  if(!route.moves.length)continue;
  for(const story of [0,1,2]){
   const snap={...videoSnapshot(3,start,route.moves),chapters:route.chapters,formulaStudy:true,realCube:true,story};
   const fixed=videoTimeline(snap,{},true),follow=videoTimeline(snap,{},false);
   for(const t of [fixed,follow]){
    const jumps=videoFormulaJumps(snap,t),rows=videoStudyReview(snap,t);
    for(const j of jumps){
     const frame=videoAt(t,j.start),s=frame.scene;
     if(!(s.middleObserve||s.cornerObserve))continue;
     assert(frame.ready&&!frame.aligning&&frame.step===s.index&&frame.progress===0&&s.index===s.studyPart.first&&s.before===snap.states[s.index]&&frame.local<s.voiceAt,'formula navigation stops on the settled original layout before voice or turn');
     if(s.middleObserve)assert(videoMiddleObserve(frame)&&videoMiddleEntryFrame(frame),'both source edge marks visible on hold');else assert(videoCornerObserve(frame),'corner marks can be drawn on hold');
     assert(j.start===videoFormulaObservationStart(s)&&videoFormulaBoundary(jumps,j.start-.001,j.start+.001)===j&&!videoFormulaBoundary(jumps,j.start,j.start+.001),'autostop only once at the settled entry');
     const row=rows.find(x=>x.first===s.index);if(row)assert(row.start===j.start&&row.state===s.before,'offline card seeks the same settled observation frame');
     const other=t===fixed?follow:fixed,restored=videoAt(other,videoVoiceRestoreTime(t,other,j.start));
     assert(restored.step===frame.step&&restored.ready&&!restored.aligning&&restored.local<restored.scene.voiceAt,'camera switch while observing preserves visible marks and move');
     assert(s.voiceAt-s.viewDuration===2.5,'observation remains 2.5 seconds before voice');
     checked.add(s.studyPart.code);if(t===fixed)fixedChecks++;else if(s.viewDuration>0)followChecks++;
    }
   }
  }
 }
 assert(fixedChecks>=12&&followChecks>=6&&checked.has('middle-direct')&&checked.has('corner'),'direct and repeated corner hold cases with camera-only transitions covered');
 console.log('Settled formula pause: '+fixedChecks+' fixed and '+followChecks+' follow-camera transitions; no move/audio skipped');
}

{
 const examples=[
  ['UUUUUUUUURRRFRRFFDFFFBFRBFLLLDLDDBDRLLLLLDRDDBBBBBBFRD','middle-release','FR','F5R,R3F'],
  ['UUUUUUUUURRRBRFRLBFFFFFRDLFRBDRDFFBDLLLDLRLDBBBBDBLLDD','middle-inverse','BR','F5R,R3B']
 ];
 for(const [start,code,target,marks] of examples){
  const c=fromFacelets(start),t=teachBeginner(c),snap={...videoSnapshot(3,start,t.moves),chapters:t.chapters,formulaStudy:true,realCube:true},part=teachStudyParts(snap)[0],cue=videoMiddleEntry(snap,part,0),tl=videoTimeline(snap,{},true);
  assert(part.code===code&&part.end===8&&cue?.release&&cue.target.join('')===target&&cue.stickers.map(k=>k.face+k.slot+k.color).join(',')===marks,'only the actual misplaced middle edge is marked');
  assert(!cue.direction&&!cue.anchor&&part.goal.includes('chưa ghép')&&part.when.includes('chưa đúng khe'),'do not claim a left/right insertion or solved edge');
  const before=fromFacelets(snap.states[0]),after=fromFacelets(snap.states[8]),piece=ec.indexOf(target);
  assert(TEACH_BELT.includes(before.ep.indexOf(piece))&&TEACH_DOWN.includes(after.ep.indexOf(piece))&&!teachAt(after,'e',[piece])&&TEACH_BELT.every(j=>teachAt(before,'e',[j])===teachAt(after,'e',[j])),'physical output exactly frees one wrong edge, with solved edges untouched');
  const move=tl.scenes.find(s=>s.index===0&&s.kind==='move'),guide=tl.scenes.find(s=>s.studyPart===move.studyPart&&s.kind==='guide'),row=videoStudyReview(snap,tl)[0],j=videoFormulaJumps(snap,tl)[0];
  assert(move.studyEdge.release&&videoMiddleEntryFrame(videoAt(tl,move.start+.01))?.release&&!videoMiddleEntryFrame(videoAt(tl,move.start+move.turnStart+.1)),'release marks only during recognition');
  if(code==='middle-release')assert(!guide&&!videoFormulaHintClip(tl,part)&&move.middleObserve===2.5&&videoCaptionFor(videoAt(tl,j.start)).includes('chưa đúng khe'),'generic extraction has quiet observation rather than false inverse voice');
  else assert(guide?.key==='study-middle-inverse'&&videoMiddleEntryFrame(videoAt(tl,guide.start+.01))?.release,'inverse uses its verified real audio and exact marks');
  assert(row.studyEdge.release&&videoReviewMiddleFaces(row).includes('D')&&videoReviewMiddleHint(row).includes('chưa ghép')&&(videoStudyColorSheet([row]).match(/data-edge-mark="1"/g)||[]).length===2&&(videoStudyWorksheet([row]).match(/\[[TĐLVCB]\]/g)||[]).length===2,'both offline cards mark the two source tiles and show yellow destination layer');
  assert(!teachStudyParts({...snap,realCube:false}).some(p=>p.code==='middle-release')&&!videoMiddleReleaseCue({...snap,realCube:false},{id:'middle',index:0,end:8}),'sample lessons unchanged');
 }
 let seed=0x8acd2491,checks=0,rejected=0,slots=new Set();
 const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed};
 for(let i=0;i<96;i++){
  let prev='',seq=[];for(let j=0;j<5+(i%8)*3;j++){let n;do{n=NAMES[rnd()%NAMES.length]}while(n[0]===prev);prev=n[0];seq.push(n)}
  const c=apply(solved(),seq),t=teachBeginner(c),snap={...videoSnapshot(3,toFacelets(c),t.moves),chapters:t.chapters,formulaStudy:true,realCube:true};
  for(const p of teachStudyParts(snap).filter(p=>p.stage==='middle'&&p.moves.length===8)){
   const a=fromFacelets(snap.states[p.first]),b=fromFacelets(snap.states[p.end]),freed=TEACH_BELT.filter(j=>TEACH_BELT.includes(a.ep.indexOf(j))&&TEACH_DOWN.includes(b.ep.indexOf(j)));
   const expect=freed.length===1&&!teachAt(a,'e',[freed[0]])&&TEACH_BELT.every(j=>teachAt(a,'e',[j])===teachAt(b,'e',[j])),cue=videoMiddleEntry(snap,p,p.first);
   assert(Boolean(cue?.release)===expect,'no false claim of pure release when another piece solves or a solved edge is moved');
   if(!expect){rejected++;continue}
   const piece=freed[0],at=a.ep.indexOf(piece);assert(cue.target.join('')===ec[piece]&&cue.stickers.map(k=>FACES.indexOf(k.face)*9+k.slot).sort().join()===ef[at].slice().sort().join()&&cue.stickers.every(k=>snap.states[p.first][FACES.indexOf(k.face)*9+k.slot]===k.color),'exact two real source tiles');
   checks++;slots.add(at);
  }
 }
 assert(checks===50&&slots.size===4&&rejected>200,'all four middle positions and 50 pure extractions; ambiguous actions unchanged');
 console.log('Real middle edge release: '+checks+' verified pure rejections from wrong slots; '+rejected+' other actions unchanged');
}

{
 const start='UUUUUUUUURRRRRFFRRFFFFFFDRLRBDDDDBDFLLLLLDDLBBBBLBBDBL';
 const t=teachBeginner(fromFacelets(start)),snap={...videoSnapshot(3,start,t.moves),chapters:t.chapters,realCube:true,formulaStudy:true};
 const part=teachStudyParts(snap)[0],cue=videoMiddleEntry(snap,part,0);
 assert(part.code==='middle-swap'&&part.end===8&&cue?.swap&&!cue.release&&!cue.direct&&!cue.direction&&cue.target.join('')==='BR'&&cue.outgoing.join('')==='FL'&&cue.stickers.map(k=>k.face+k.slot+k.color).join(',')==='D1B,F7R','inverse exchange recognizes the correct incoming edge and the distinct freed edge');
 assert(part.when.includes('xanh dương–đỏ')&&part.goal.includes('xanh lá–cam xuống tầng vàng'),'explicit roles are named, rather than merely extracting');
 assert(videoMiddlePoseHint(cue).includes('Ghép xanh dương–đỏ; đưa xanh lá–cam xuống tầng vàng.')&&videoMiddlePoseHint({})===''&&!videoMiddlePoseHint(cue).includes('trái'),'real panel handles exchange without an invalid anchor or direction');
 const before=fromFacelets(start),after=fromFacelets(snap.states[8]),g=ec.indexOf('BR'),f=ec.indexOf('FL');
 assert(aTrue(before,after,g,f),'exact physical exchange');
 function aTrue(a,b,g,f){return TEACH_DOWN.includes(a.ep.indexOf(g))&&a.ep.indexOf(f)===g&&teachAt(b,'e',[g])&&TEACH_DOWN.includes(b.ep.indexOf(f))&&TEACH_BELT.every(j=>!teachAt(a,'e',[j])||teachAt(b,'e',[j]));}
 let observed=0;
 for(const story of [0,1,2])for(const fixed of [true,false]){
  const s={...snap,story},tl=videoTimeline(s,{},fixed),j=videoFormulaJumps(s,tl)[0],frame=videoAt(tl,j.start),row=videoStudyReview(s,tl)[0],move=frame.scene;
  assert(frame.ready&&!frame.aligning&&frame.step===0&&move.middleObserve===2.5&&move.studyEdge.swap&&videoMiddleEntryFrame(frame)?.swap&&videoCaptionFor(frame).includes('xanh lá–cam ra tầng vàng'),'both grips stop on exact marked incoming edge and outgoing-color explanation');
  assert(!videoFormulaHintClip(tl,part)&&!tl.scenes.some(x=>x.key==='study-middle-swap')&&!videoMiddleEntryFrame(videoAt(tl,move.start+move.turnStart+.1)),'no invented recording or stale cue after rotation');
  assert(row.studyEdge.swap&&row.start===j.start&&row.state===start&&videoReviewMiddleFaces(row)==='DFBR'&&videoReviewMiddleHint(row).includes('xanh lá–cam')&&(videoStudyColorSheet([row]).match(/data-edge-mark="1"/g)||[]).length===2,'color worksheet has exactly two incoming tiles, plus named outgoing edge');
  observed++;
 }
 assert(!teachStudyParts({...snap,realCube:false}).some(p=>p.code==='middle-swap')&&!videoMiddleSwapCue({...snap,realCube:false},{id:'middle',index:0,end:8}),'sample lessons stay unchanged');
 let seed=0x8acd2491,checks=0,slots=new Set(),other=0;
 const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed};
 const inspect=c=>{
  const t=teachBeginner(c);if(!t.moves.length)return;const s={...videoSnapshot(3,toFacelets(c),t.moves),chapters:t.chapters,realCube:true,formulaStudy:true};
  for(const p of teachStudyParts(s).filter(p=>p.stage==='middle'&&p.moves.length===8)){
   const a=fromFacelets(s.states[p.first]),b=fromFacelets(s.states[p.end]),g=TEACH_BELT.filter(j=>!teachAt(a,'e',[j])&&teachAt(b,'e',[j])),f=TEACH_BELT.filter(j=>!teachAt(a,'e',[j])&&TEACH_BELT.includes(a.ep.indexOf(j))&&TEACH_DOWN.includes(b.ep.indexOf(j)));
   const inv=TEACH_MIDDLE.slice(11).some(seq=>seq.join(' ')===p.moves.join(' '))&&!TEACH_MIDDLE.slice(3,11).some(seq=>seq.join(' ')===p.moves.join(' '));
   const expected=inv&&g.length===1&&f.length===1&&aTrue(a,b,g[0],f[0]);
   const cue=videoMiddleEntry(s,p,p.first);
   assert(Boolean(cue?.swap)===expected,'only verified inverse exchange may receive this cue');
   if(!expected){other++;continue}
   assert(cue.target.join('')===ec[g[0]]&&cue.outgoing.join('')===ec[f[0]]&&cue.stickers.map(k=>FACES.indexOf(k.face)*9+k.slot).sort().join()===ef[a.ep.indexOf(g[0])].slice().sort().join()&&cue.stickers.every(k=>s.states[p.first][FACES.indexOf(k.face)*9+k.slot]===k.color),'every exchange marks the exact two incoming stickers');
   slots.add(g[0]);checks++;
  }
 };
 for(let i=0;i<96;i++){let prev='',seq=[];for(let j=0;j<5+(i%8)*3;j++){let n;do{n=NAMES[rnd()%NAMES.length]}while(n[0]===prev);prev=n[0];seq.push(n)}inspect(apply(solved(),seq))}
 for(const x of TEACH_MIDDLE.slice(3))for(const y of [[],...TEACH_MIDDLE.slice(3)])inspect(apply(solved(),[...x,...y]));
 assert(checks===56&&slots.size===4&&other>700&&observed===6,'all four target slots and 56 exchanges verified; other actions unchanged');
 console.log('Real inverse middle exchange: '+checks+' verified in all four slots, '+other+' other actions unchanged; 6 settled recognition timelines');
}

{
 // Long Vietnamese color names are never placed directly before another
 // swatch. Both recognition rows occupy separate vertical bands in the
 // same 640x88 panel, even in the compact 432x768 export.
 let count=0;
 for(const a of FACES)for(const b of [...FACES].filter(f=>f!==a)){
  const goal=videoMiddleGoalRows({target:[a,b]});
  assert(goal.title==='ĐÍCH · HAI TÂM'&&goal.rows.map(r=>r.face).join('')===a+b&&goal.rows[0].label===LABELS[a]&&goal.rows[1].label===LABELS[b],'all six full color names in exact target order');
  assert(goal.rows.every(r=>r.x===430&&r.labelX===456&&r.labelX>=r.x+18+8&&r.labelY===r.y+9&&r.fontSize===18&&r.y>=770&&r.y+18<=813),'larger destination labels and patches stay inside panel with gap');
  assert(goal.rows[0].y+18<goal.rows[1].y&&goal.rows[0].labelY+goal.rows[0].fontSize<=goal.rows[1].labelY,'color rows do not overlap');
  count++;
 }
 const release=videoMiddleGoalRows({release:true,target:['F','L']});
 assert(release.rows.length===1&&release.title==='ĐÍCH TẠM'&&release.rows[0].face==='D'&&release.rows[0].label==='Tầng vàng · chưa ghép','pure extraction still means temporary yellow layer, not insertion');
 assert(videoMiddleGoalRows({swap:true,target:['B','R'],outgoing:['F','L']}).rows.map(r=>r.label).join('|')==='Xanh dương|Đỏ','the real exchange fixture labels do not swap identities');
 console.log('Middle destination display: '+count+' ordered color pairs with vertical separation; release remains distinct');
}

{
 let ordinary=0,results=0,phrases=0,half=0,wide=0;
 const inspect=snap=>{
  const tl=videoTimeline(snap,{},true);
  for(const s of tl.scenes.filter(s=>s.kind==='move')){
   const endTurn=s.start+s.turnStart+s.turnDuration,finish=s.end-(s.phrasePause||0);
   assert(videoRealRestRemaining(videoAt(tl,endTurn-.05),true)===null,'no learner countdown until the layer completes');
   const a=videoAt(tl,endTurn+.05),b=videoAt(tl,endTurn+.4),c=videoAt(tl,finish-.03);
   if(s.formulaResult){
    const compare=videoAt(tl,finish-.2),waitEnd=finish-1.35;
    assert(videoResultFrame(a)===s.formulaResult&&videoResultFrame(compare)===s.formulaResult,'same exact boards remain visible throughout the post-turn rest and comparison');
    assert(videoRealRestRemaining(a,true)>.9&&videoRealRestRemaining(b,true)<videoRealRestRemaining(a,true)&&videoRealRestRemaining(videoAt(tl,waitEnd-.03),true)<.05,'result countdown uses only the physical wait');
    assert(videoRealRestRemaining(compare,true)===null&&videoCaptionFor(compare,true,'full',true)===s.formulaResult.text&&videoCaptionFor(a,true,'full',true).includes('Bạn xoay theo, rồi so hai hình')&&videoCaptionFor(a,true,'full',true).includes(notation(s.m)),'result caption first invites the exact turn then checks the new pattern');
    assert(videoRealRestRemaining(a,false)===null&&videoCaptionFor(a,true,'full',false)===s.formulaResult.text&&!videoCaptionFor(a,false,'full',true).includes('Bạn xoay theo'),'sample and hidden-recall behavior unchanged');
    results++;continue;
   }
   const rem=[a,b,c].map(f=>videoRealRestRemaining(f,true));
   assert(rem.every(x=>x!==null)&&rem[0]>.9&&rem[1]<rem[0]&&rem[2]<.05&&rem[2]>0&&a.step===s.index+1&&c.step===a.step,'countdown decreases only on the same completed turn, from full to empty');
   assert(Math.abs((finish-endTurn)-1.4)<1e-6,'the original 1.4-second physical rest is unchanged');
   assert(videoRealRestRemaining(a,false)===null&&videoCaptionFor(a,true,'full',true).includes('Bạn xoay theo')&&videoCaptionFor(a,true,'full',true).includes(notation(s.m))&&!videoCaptionFor(a,false,'full',true).includes('Bạn xoay theo'),'caption names exact finished move, hidden recall does not expose this cue');
   if(s.phrasePause){const ph=videoAt(tl,s.end-.05);assert(videoRealRestRemaining(ph,true)===null&&videoPhraseCue(ph).rest&&videoCaptionFor(ph,true,'full',true).startsWith('Nghỉ một nhịp'),'formula phrase boundary retains its own rest instruction');phrases++}
   assert(videoRealRestRemaining(videoAt(tl,s.end+.001),true)===null,'bar clears before the next scene');
   ordinary++;if(s.m.endsWith('2'))half++;if(s.m.includes('w'))wide++;
  }
 };
 for(const n of PUZZLE_SIZES){
  const seq=n>=4?['Rw','Dw2','F2',"U'"]:['R','F2',"U'"];
  const start=nxApply(n,nxSolved(n),nxInverse(seq)),snap={...videoSnapshot(n,start,seq),realCube:true};
  inspect(snap);
 }
 for(const cube of lessonCases.slice(0,12)){
  const route=teachBeginner(cube);if(!route.moves.length)continue;
  for(const story of [0,1,2])inspect({...videoSnapshot(3,toFacelets(cube),route.moves),chapters:route.chapters,formulaStudy:true,realCube:true,story});
 }
 assert(ordinary>100&&results>0&&phrases>0&&half>0&&wide===4,'test real formula/result/phrase and all four sizes, including half and wide moves');
 console.log('Real follow-along rest: '+ordinary+' exact countdowns, '+results+' result holds and '+phrases+' formula phrase holds remain distinct.');
}
{
 let turns=0,phases=0,extraHolds=0;
 const inspect=base=>{
  const normal={...base,realCube:true},slow={...normal,realRestMs:3000};
  for(const fixed of [true,false]){
   const a=videoTimeline(normal,{},fixed),b=videoTimeline(slow,{},fixed);
   assert(a.scenes.length===b.scenes.length&&Math.abs(b.total-a.total-normal.moves.length*1.6)<1e-7,'longer dwell changes total by exactly 1.6 seconds per turn');
   for(let i=0;i<a.scenes.length;i++){
    const x=a.scenes[i],y=b.scenes[i],move=x.kind==='move';
    assert(x.key===y.key&&x.before===y.before&&x.after===y.after&&x.turnStart===y.turnStart&&x.turnDuration===y.turnDuration&&x.audio===y.audio&&x.voiceAt===y.voiceAt&&x.viewDuration===y.viewDuration,'color, turns, camera and voice stay identical on the new timeline');
    if(!move){assert(x.length===y.length,'guides unchanged');continue;}
    assert(Math.abs(y.length-x.length-1.6)<1e-8,'only post-turn dwell lengthens');turns++;
    const endTurn=x.turnStart+x.turnDuration;
    for(const local of [(x.viewDuration||0)+.01,x.turnStart-.02,x.turnStart+x.turnDuration/2,endTurn+.05,endTurn+.7]){
     const f=videoAt(a,x.start+local),g=videoAt(b,videoRestPaceRestoreTime(a,b,x.start+local));
     assert(g.scene===y&&f.step===g.step&&Math.abs(f.progress-g.progress)<1e-7&&Math.abs(f.local-g.local)<1e-7,'changing pace preserves current move phase, elapsed audio or dwell and exact cube');phases++;
    }
    const longRest=y.start+y.turnStart+y.turnDuration+2.5,shortTime=videoRestPaceRestoreTime(b,a,longRest),short=videoAt(a,shortTime);
    assert(short.scene===x&&short.step===x.index+1&&short.progress===1&&shortTime<x.end,'shortening a late rest holds completed move, not next turn');
    if(x.formulaResult){
     const late=videoAt(b,longRest),early=videoAt(a,x.start+endTurn+.05),comparison=videoAt(b,y.end-.1);
     assert(videoRealRestRemaining(early,true)>.9&&videoRealRestRemaining(late,true)>.15&&videoRealRestRemaining(late,true)<.19&&videoRealRestRemaining(comparison,true)===null,'3 second formula wait then independent comparison');
     assert(videoResultFrame(early)===x.formulaResult&&videoResultFrame(late)===y.formulaResult&&videoResultFrame(comparison)===y.formulaResult,'both exact comparison grids preserved at either speed');
    }
    if(x.formulaResult||x.phrasePause){
     const oldLast=x.end-.12,newLast=videoRestPaceRestoreTime(a,b,oldLast);
     assert(Math.abs(b.scenes[i].end-newLast-.12)<1e-7&&videoAt(b,newLast).step===x.index+1,'extra result or phrase hold preserves exact end-relative position');extraHolds++;
    }
   }
   assert(videoRestPaceRestoreTime(a,b,a.total)===b.total&&videoRestPaceRestoreTime(a,b,0)===0,'finished and start positions retained');
  }
 };
 for(const n of PUZZLE_SIZES){
  const seq=n>=4?['Rw','Dw2','F2',"U'"]:['R','F2',"U'"];
  const start=nxApply(n,nxSolved(n),nxInverse(seq)),snap=videoSnapshot(n,start,seq);
  inspect(snap);
  assert(videoTimeline(snap).total===videoTimeline({...snap,realRestMs:3000}).total,'sample timing unaffected');
 }
 for(const c of lessonCases.slice(0,10)){const r=teachBeginner(c);if(!r.moves.length)continue;for(const story of [0,1,2])inspect({...videoSnapshot(3,toFacelets(c),r.moves),chapters:r.chapters,formulaStudy:true,story})}
 assert(['3000','1400','9999',null,3000,''].map(realRestPreference).join(',')==='3000,1400,1400,1400,1400,1400','strict persisted real-cube pace'); 
 assert(saveRealRestMs(3000)===3000&&readRealRestMs()===3000&&realRestToggleText(3000)==='Chờ xoay: 3 giây'&&realSolveRestButton(false).includes('aria-pressed="true"'),'solver and video share one preference even without storage');
 assert(saveRealRestMs(1400)===1400&&readRealRestMs()===1400&&realRestToggleText(1400)==='Chờ xoay: 1,4 giây'&&realSolveRestButton(true).includes('disabled'),'short wait and disabled control while moving');
 const example=['R',"U'",'F2','D'];
 for(const n of PUZZLE_SIZES)for(let at=1;at<example.length;at++){
  const cue=realSolveHoldCue(example,at,true,true,at,n);
  assert(cue.move===notation(example[at-1])&&cue.description.endsWith(notation(example[at])+'.')&&cue.title.includes('Đến lượt bạn')&&cue.title.includes('tâm ')===(n%2===1),'exact just-finished physical turn and proper next preview');
  assert(!realSolveHoldCue(example,at,false,true,at,n)&&!realSolveHoldCue(example,at,true,false,at,n)&&!realSolveHoldCue(example,at,true,true,at-1,n),'no hold for sample, manual or stale cursor');
 }
 assert(!realSolveHoldCue(example,0,true,true,0)&&!realSolveHoldCue(example,example.length+1,true,true,example.length+1),'no phantom hold before start or beyond solved');
 for(const n of PUZZLE_SIZES)for(const last of (n>=4?['R',"D'",'F2','Rw2']:['R',"D'",'F2'])){
  const seq=['U',last],at=seq.length,cue=realSolveHoldCue(seq,at,true,true,at,n);
  assert(cue.move===notation(last)&&cue.description==='Nước cuối! Xoay theo hình rồi đối chiếu.'&&!cue.description.includes('Tiếp theo')&&cue.title.includes('Đến lượt bạn'),'exact final-turn cue for all real sizes');
  assert(!realSolveHoldCue(seq,at,true,false,at,n)&&!realSolveHoldCue(seq,at,false,true,at,n)&&!realSolveHoldCue(seq,at,true,true,at-1,n),'no final hold on manual, non-real, or stale cursor');
 }
 const wideCue=realSolveHoldCue(['Rw2',"Dw'"],1,true,true,1,4);
 assert(wideCue.move==='Rw2'&&wideCue.description.includes('Dw′')&&!wideCue.title.includes('tâm'),'wide and half-turn exact notation on even cube');
 console.log('Physical auto-play cue: completed move only, next preview, proper center label, no manual/sample/stale cue; real final turn waits.');
 for(const duration of [1400,3000]){
  const start=1234,until=start+duration;
  for(const fraction of [0,.1,.5,.91,1,1.5]){
   const p=realSolveWaitProgress(start+duration*fraction,until,duration);
   assert(Math.abs(p.fraction-Math.max(0,1-fraction))<1e-9&&p.remaining>=0&&p.remaining<=duration,'countdown uses exact same absolute deadline and clamps at zero');
  }
  assert(realSolveWaitProgress(start-100,until,duration).fraction===1,'never overfills during early rendering');
 }
 assert(realSolveWaitProgress(0,0,0).fraction===1&&realSolveHoldBar().includes('aria-hidden="true"')&&!realSolveHoldBar().includes('data-counting'),'static full visual bar before timer starts');
 realSolveHoldAt=1;realSolveHoldDuration=3000;realSolveHoldUntil=9999;
 assert(clearRealSolveHold()&&realSolveHoldAt===null&&realSolveHoldUntil===0&&realSolveHoldDuration===0,'pause clears both marker and absolute countdown');
 console.log('Physical countdown: short/long absolute remaining fraction, redraw-safe and clamped, stop clears every timer marker.');

 assert(videoRealRestMs({realCube:true,realRestMs:3000})===3000&&videoRealRestMs({realCube:true,realRestMs:99999})===1400&&videoRealRestMs({realRestMs:3000})===1400,'safe two-value preference only for physical cube');
 assert(turns>100&&phases===turns*5&&extraHolds>0,'all sizes and both grip modes, real formula holds');
 console.log('Adjustable real rest: '+turns+' verified turns, '+phases+' preserved phases and '+extraHolds+' result/phrase holds; voice and rotation unchanged.');
}
let worksheetChecks=0;
for(const c of lessonCases){
 const route=teachBeginner(c);
 assert(isSolved(apply(c,route.moves)),'lesson reaches solved state');
 if(!route.moves.length){assert(isSolved(c)&&!route.chapters.length,'already solved');continue}
 const snapshot={...videoSnapshot(3,toFacelets(c),route.moves),chapters:route.chapters};
 const plan=videoTeachPlan(snapshot),timeline=videoTimeline(snapshot);
 const parts=teachStudyParts(snapshot),teachingPlan=videoTeachPlan({...snapshot,formulaStudy:true});
 const study={...snapshot,formulaStudy:true},studyTimeline=videoTimeline(study),review=videoStudyReview(study,studyTimeline);
 const keys=parts.filter(x=>x.code);
 for(const part of parts){
  const hint=videoFormulaHintClip(studyTimeline,part);
  assert(part.code?hint?.key==='study-'+part.code&&hint.speech===voiceBank[hint.key].text&&hint.studyPart?.stage===part.stage:hint===null,'on-demand explanation selects the verified stage recording, never setup');
 }
 for(const p of parts)if(p.code==='middle-left'||p.code==='middle-right'){
  assert(videoMiddleEntry(snapshot,p,p.first)?.direction===p.code.slice(7),'any left/right name on a scrambled puzzle has a verified edge, slot and correct grip');
 }
 for(const ps of studyTimeline.scenes){
  const a=videoAt(studyTimeline,ps.start+ps.viewDuration+.005),entry=videoFormulaEntryCue(a);
  if(!entry)continue;
  const p=ps.studyPart;
  formulaEntryCases.add(entry.code);
  assert(ps.index===p.first&&entry.tiles===snapshot.states[p.first].slice(27,36)&&entry.face==='D'&&entry.above==='F'&&entry.right==='R','formula orientation is the exact post-setup state, with real neighboring centers');
  assert(entry.marks.some(x=>x.role==='center')&&(entry.code==='yellow-cross'?!entry.marks.some(x=>x.role==='corner'):entry.marks.filter(x=>x.role==='edge').length===4&&entry.marks.filter(x=>x.role==='corner').length===1),'only real edges for the cross or one actual fish eye');
  if(ps.kind==='move')assert(!videoFormulaEntryCue(videoAt(studyTimeline,ps.start+ps.turnStart+.15)),'orientation clears when the first move turns');
 }
 for(const sc of studyTimeline.scenes.filter(x=>x.formulaResult)){
  const end=sc.start+sc.turnStart+sc.turnDuration,part=sc.studyPart,result=sc.formulaResult;
  const phrasing=videoPhrasePlan(part),expected=part.code==='yellow-cross'?[1,4,1]:part.code==='sune'?[4,3]:[3,4];
  assert(same(phrasing.map(g=>g.end-g.start),expected),'real formula anchored to its exact grouping');
  const endBeats=studyTimeline.scenes.filter(s=>s.studyPart===part&&s.phrasePause);
  assert(endBeats.length===expected.length-1&&endBeats.every((s,i)=>s.index+1===part.first+phrasing[i].end),'a rest goes only between the actual phrases');
  for(const rest of endBeats){
   const middle=videoAt(studyTimeline,rest.start+rest.turnStart+.12),pause=videoAt(studyTimeline,rest.end-.25);
   assert(!videoPhraseCue(middle).rest&&videoPhraseCue(pause).rest&&pause.progress===1&&pause.step===rest.index+1&&rest.end-rest.phrasePause>=rest.start+rest.voiceAt+rest.audio,'rest neither overlaps speech nor starts before a turn completes');
   assert(videoCaptionFor(pause).startsWith('Nghỉ một nhịp')&&!videoCaptionFor(pause,false).startsWith('Nghỉ một nhịp'),'recall captions do not disclose phrase boundaries');
  }
  assert(videoPhrasePlan({...part,moves:part.moves.slice(1)})===null,'near-match does not get a misleading cadence');

  const quiz=videoFormulaQuizModel(study,part);
  assert(quiz?.tiles===result.before.tiles&&quiz.moves.length===part.end-part.first,'recall starts from the exact opening face and uses only this formula');
  for(const [i,answer] of quiz.moves.entries()){
   const options=videoFormulaQuizOptions(quiz.moves,i);
   assert(options.length===3&&new Set(options).size===3&&options.includes(answer)&&options.some(n=>n[0]!==answer[0])&&options.every(n=>NAMES.includes(n)),'three valid distinct options, exactly one correct turn and at least one wrong face');
  }
  assert(!videoFormulaQuizOptions(quiz.moves,quiz.moves.length).length&&!videoFormulaQuizModel(study,{...part,code:''}),'do not quiz a setup turn or after finishing');
  for(const [i,answer] of quiz.moves.entries()){
   const orders=new Set();
   for(const r of [.05,.45,.85])for(const s of [.2,.8]){
    const draws=[r,s],options=videoFormulaQuizOptions(quiz.moves,i,()=>draws.shift());
    assert(!draws.length&&new Set(options).size===3&&options.includes(answer),'draw two choices and retain the answer');
    orders.add(options.join(' '));
   }
   assert(orders.size===6,'all six orders possible; no repeating answer-position pattern');
  }

  const beforeTurn=videoAt(studyTimeline,sc.start+sc.turnStart+.10),afterTurn=videoAt(studyTimeline,end+.05);
  assert(!videoResultFrame(beforeTurn)&&videoResultFrame(afterTurn)===result&&sc.end-end>=1.2,'result stays hidden until the final turn and holds long enough to compare');
  assert(sc.index+1===part.end&&result.before.tiles===snapshot.states[part.first].slice(27,36)&&result.after.tiles===snapshot.states[part.end].slice(27,36),'same exact yellow face at the true formula boundaries');
  const keys=result.code==='yellow-cross'?[1,3,5,7]:[0,2,6,8];
  assert(result.after.marks.every(i=>keys.includes(i)&&result.after.tiles[i]==='D')&&result.after.marks.length===4,'compare only the four actual relevant stickers');
  assert(!videoCaptionFor(beforeTurn).includes('Đủ 4')&&videoCaptionFor(afterTurn)===result.text&&videoCaptionFor(afterTurn,false)!==result.text&&!result.text.includes('đã giải xong'),'spoken turn remains; result never falsely declares completion or gives away recall');
  formulaResultCases.add(result.code);
 }
 if(review.length&&worksheetChecks<34){
  const [quiz,answer]=videoStudyWorksheet(review).split('PHẦN 2 · ĐÁP ÁN');
  assert(quiz.includes('PHẦN 1 · TỰ NHẨM')&&answer&&quiz.includes('phía trên lưới:'),'offline guide gives orientation, and separates clues from answers');
  for(const p of review){
   const note=p.moves.map(m=>m.replace("'",'′')).join(' ');
   assert(quiz.includes(p.when)&&!quiz.split('\\n').includes(note)&&answer.includes(p.name)&&answer.split('\\n').includes(note),'no written move string in the recall part; exact answer available');
   const actualEdge=videoMiddleEntry(snapshot,p,p.first);
   if(actualEdge){
    assert(JSON.stringify(p.studyEdge)===JSON.stringify(actualEdge),'review uses exact physical edge at this formula occurrence');
    const faces=['D',actualEdge.anchor,actualEdge.target.find(f=>f!==actualEdge.anchor)];
    assert(videoReviewMiddleFaces(p)===faces.join(''),'review shows only relevant three faces');
    for(const face of faces){
     const o=FACES.indexOf(face)*9;
     const center=f=>LABELS[p.state[FACES.indexOf(f)*9+4]];
     const tiles=p.state.slice(o,o+9).split('').map((c,i)=>actualEdge.stickers.some(k=>k.face===face&&k.slot===i)?'['+VIDEO_REVIEW_COLORS[c]+']':VIDEO_REVIEW_COLORS[c]);
     const expected=['Mặt '+face+' ('+center(face)+') · phía trên lưới: '+center(GUIDED_TOP[face])+' · bên phải: '+center(GUIDED_RIGHT[face]),...range(3).map(r=>'  '+tiles.slice(r*3,r*3+3).join(' '))].join('\\n');
     assert(quiz.includes(expected),'review marks the two real starting stickers without changing other colors');
    }
   }else{
    const o=FACES.indexOf(p.code.startsWith('pll')?'F':p.code==='corner'?'U':'D')*9;
    const firstRow=p.state.slice(o,o+3).split('').map(c=>VIDEO_REVIEW_COLORS[c]).join(' ');
    assert(quiz.includes('\\n  '+firstRow+'\\n'),'use actual starting stickers, not a generic diagram');
   }
  }
  worksheetChecks++;
 }
 assert(!videoStudyReview(snapshot,studyTimeline).length,'review never changes the classic or quick player');
 assert(review.reduce((n,p)=>n+p.count,0)===keys.length,'exact named occurrences, with no setup turns in review');
 assert(review.every(r=>keys.some(p=>p.first===r.first&&p.code===r.code&&p.when===r.when&&same(p.moves,r.moves))&&r.state===snapshot.states[r.first]&&studyTimeline.scenes.find(s=>s.start===r.start)?.studyPart.first===r.first),'review card restores the actual original pose and exact formula');
 assert(new Set(review.map(p=>JSON.stringify([p.code,p.moves,p.when,p.goal]))).size===review.length,'different orientations or cues stay separate; true duplicates grouped');
 assert(same(parts.flatMap(p=>p.moves),route.moves),'named chunks and setup reconstruct every exact original move');
 assert(parts[0].first===0&&parts.at(-1).end===route.moves.length&&parts.every((p,i)=>p.first+(p.moves.length)===p.end&&(!i||p.first===parts[i-1].end)),'chunks are contiguous without swapping or inventing moves');
 assert(teachingPlan.filter(p=>p.kind==='move').every(p=>p.studyPart&&p.studyPart.moves[p.index-p.studyPart.first]===p.m),'step detail is attached at the exact solver action boundary');
 for(const p of parts){if(p.code){formulaKinds.add(p.code);assert(p.when&&p.goal&&videoVoiceBank()['study-'+p.code],'named formula is accompanied by a reason and real narration');}else assert(p.moves.length<=6||(p.stage==='middle'&&p.moves.length===8&&['Đưa cạnh ra tầng vàng','Chuẩn bị cạnh tầng giữa'].includes(p.name)&&!videoMiddleEntry(snapshot,p,p.first)),'orientation or preparatory extraction is separate from a named insertion');}

 assert(same(plan.filter(p=>p.kind==='move').map(p=>p.m),route.moves),'lesson narration leaves turns intact');
 assert(timeline.scenes.filter(p=>p.chapter).length===route.chapters.length,'chapter markers');
 for(const ch of route.chapters){
  lessonSeen.add(ch.id);const before=fromFacelets(snapshot.states[ch.index]),after=fromFacelets(snapshot.states[ch.end]);
  assert(lessonGoals[ch.id](after),'verified chapter goal '+ch.id);
  if(ch.id==='fish'||ch.id==='fish-mirror'){
   assert(teachYellowCross(before)&&teachFishCount(before)===1,'fish recognition needs cross plus one corner');
   assert(same(ch.formula,route.moves.slice(ch.index,ch.end)),'fish formula exactly matches moves');
  }
  if(ch.cueOffset!==undefined){
   assert(same(ch.formula,route.moves.slice(ch.index+ch.cueOffset,ch.end)),'cross formula exactly matches moves');
   assert(plan.some(p=>p.key==='teach-yellow-cross-form-a'&&p.index===ch.index+ch.cueOffset),'cross formula has a spoken cue');
  }
 }
 if(route.chapters.length){
  const start=route.chapters[0],open=videoTimeline({...snapshot,chapters:route.chapters,story:0}).scenes[0];
  assert(open.coldOpen&&open.key==='story-open-'+start.id&&open.before===snapshot.start&&open.after===open.before,'hook describes only the starting state');
  assert(open.start===0&&open.index===0&&open.fromView===open.toView,'no cut or delay before the first spoken line');
  assert(open.viewFace===(start.viewFace||'U'),'start view shows correct face');
  assert(['coach','challenge'].every((id,i)=>videoTeachPlan({...snapshot,chapters:route.chapters,story:i+1})[0].key==='story-'+id+'-open'),'other modes keep intent and avoid quiz spoilers');
 }
 for(const frame of plan){assert(voiceBank[frame.key]?.text===frame.speech,'lesson uses recorded line');if(frame.kind==='guide')assert(frame.before===frame.after,'guide does not move the cube')}
}
assert(same([...formulaResultCases].sort(),['antisune','sune','yellow-cross']),'both fish and yellow-cross outcome families are actually reached');
assert(same([...formulaEntryCases].sort(),['antisune','sune','yellow-cross']),'entry diagram covered by the three verified families');
assert(worksheetChecks===34,'offline formatting verified across thirty-four real cube lessons');
assert(Object.keys(lessonGoals).every(k=>lessonSeen.has(k)),'fixture set covers all beginner chapters');
assert(same([...formulaKinds].sort(),['antisune','corner','middle-inverse','middle-left','middle-right','pll-t','pll-u','sune','yellow-cross']),'all nine known teaching families, including both insertions and permutations, reached on real cases');
console.log('Beginner route: 258 legal 3×3 cubes, all shapes and exact formulas verified');
{
 for(const id of ['yellow-cross-dot','yellow-cross-el','yellow-cross-line','yellow-l-orient']){
  const snap=id==='yellow-l-orient'?videoYellowOrientationSnapshot():videoClassicSnapshot(id),plan=videoTeachPlan(snap);
  assert(!videoYellowCrossResult(snap.start),id+' does not claim a cross before the moves');
  const end=plan.at(-1);
  assert(end.kind==='outro'&&end.key==='outro-b'&&end.before===snap.states.at(-1)&&end.shapeFace==='D'&&end.patternMark==='cross'&&same(end.yellowCrossResult?.slots,[1,3,5,7]),id+' finishes with a verified four-edge checkpoint');
  assert(plan.slice(0,-1).every(s=>!s.yellowCrossResult),id+' no result before completion');
 }
 const partial=videoClassicSnapshot('fish').start;
 assert(videoYellowCrossResult(partial)?.corners===1,'a real yellow cross needs no matching corners');
 assert(!videoYellowCrossResult(null)&&!videoYellowCrossResult(nxSolved(2)),'no fake completion for missing or other sizes');
 assert(!videoTeachPlan(videoClassicSnapshot('fish')).at(-1).yellowCrossResult,'fish ending is separate');
}
{
 for(const [id,half] of [['fish',5],['fish-mirror',1]]){
  const snap=videoClassicSnapshot(id),ch=snap.chapters[0],tl=videoTimeline({...snap,story:2});
  const question=tl.scenes.find(s=>s.quizCard);
  assert(question&&!videoFishFormulaCue(snap,videoAt(tl,question.start)),id+' no formula or half-turn spoiler in the question');
  for(const scene of tl.scenes.filter(s=>s.kind==='move'||s.kind==='outro')){
   const cue=videoFishFormulaCue(snap,videoAt(tl,scene.start+.01));
   assert(same(cue?.moves,ch.formula)&&cue.half===half&&cue.count===7,id+' entire exact formula is stable through every move and final frame');
  }
  const other=videoClassicSnapshot('last-permutation');
  const forged={...snap,moves:other.moves.slice(0,7)};
  assert(!videoFishFormulaCue(forged,videoAt(tl,tl.total)),id+' rejects unrelated moves');
 }
 // Mimic a prior setup and following PLL: neither may enter the seven-cell strip.
 const fish=videoClassicSnapshot('fish'),prefix=["D","D"],suffix=["R","R'"],f=fish.chapters[0];
 const combined={...fish,moves:[...prefix,...fish.moves,...suffix],chapters:[{id:'fish-setup',index:0,end:2},{...f,index:2,end:9},{id:'last-permutation',index:9,end:11}]};
 for(const [index,allowed] of [[1,false],[2,true],[8,true],[9,false],[10,false]]){
  const cue=videoFishFormulaCue(combined,{scene:{kind:'move',index}});
  assert(!!cue===allowed&&(!cue||same(cue.moves,f.formula)),'chapter strip is bounded exactly at '+index);
 }
}
{
 const colors=toFacelets(apply(solved(),['R','U','F']));
 assert(colors==='UUUUUULLDFBBFRRFRRFFRFFRDDRRRUDDBDDBFFDLLDLLBLLLUBBUBB','known nonuniform single-camera handoff fixture');
 const raw=[...FACES].map((_,i)=>colors.slice(i*9,i*9+9).split('').map(rgbRef)),first=singleManualDraft(raw.slice(0,1));
 assert(first.slice(0,9)==='UUUUUU???'&&knownCount(first)===11,'one real white center preserves six whites, not three unmeasured colors');
 const mixed=singleManualDraft(raw.slice(0,2));
 assert(mixed.slice(9,18)==='??? ?RR?RR'.replace(' ','')&&mixed.slice(0,9)==='UUUUUU???','two measured refs add only confident red');
 assert(singleManualDraft([])===scanDraft({}),'no-camera mode starts with six fixed centers');
 const checkpoint={v:1,manual:true,at:1000,colors:first,low:[6,7,8],picks:[]};
 assert(reviewCheckpointValue(checkpoint,1000)&&!reviewCheckpointValue({...checkpoint,colors:scanDraft({})},1000),'keeps partial assignments but not an empty six-center checkpoint');
 assert(singleManualDraft([raw[1]])===scanDraft({}),'shot in wrong center order does not leak colors into draft');
 const washed=raw[0].map(c=>[...c]);washed[2]=rgbRef('R').map((v,i)=>Math.round((v+rgbRef('U')[i])/2));
 assert(singleManualDraft([washed])[2]==='?','ambiguous light cell remains editable instead of guessed');
 assert(isSolved(apply(fromFacelets(colors),["F'","U'","R'"])),'known fixture solves by inverse');
 console.log('Single camera to manual color: partial calibrated references, wrong center, ambiguous color and exact solve covered');
{
 assert(guidedNextFace(scanDraft({}))==='F','front green first, white points up');
 const solid={F:'FFFFFFFFF',R:'RRRRRRRRR'};
 assert(guidedNextFace(scanDraft(solid),'FR','R')==='B','follow around the four side centers in order');
 assert(guidedNextFace(scanDraft({U:'UUUUUU???'}))==='U','finish a partially read face first');
 assert(guidedTurnFace('123456789')==='741852963','rotate pixels, not target colors; fixed center stays in place');
 for(const f of FACES){
  const center=nxPosition(3,f,4);
  function offset(i){return nxPosition(3,f,i).map((v,j)=>(v-center[j])/2)}
  assert(same(offset(1),normals[GUIDED_TOP[f]])&&same(offset(5),normals[GUIDED_RIGHT[f]]),'physical orientation of '+f+' exactly matches its two displayed adjacent centers');
 }
 const original='UUDUUUUUU',ref=w=>[...w].map(c=>rgbRef(c)),frames=range(5).map(()=>ref(original));
 frames[0][2]=rgbRef('R');frames[1][2]=rgbRef('B'); // noisy sticker withheld, strong white preserved
 const r=guidedScanVote(frames,'U');
 assert(r.colors==='UU?UUUUUU','unstable cell never overwrites a measured sticker');
 assert(guidedScanVote(frames,'F')===null,'wrong center rejected');
 assert(guidedMergeColors('UU?UUUUUU','UUDUUUUUU')==='UUDUUUUUU'&&guidedMergeColors('UURUUUUUU','UUDUUUUUU')===null,'fill holes but refuse conflicting orientation');
 const raw={v:1,at:1,manual:true,colors:scanDraft(solid),low:[],picks:[],aligned:'FR'};
 assert(reviewCheckpointValue(raw,1000)&&!reviewCheckpointValue({...raw,aligned:'FF'},1000)&&!reviewCheckpointValue({...raw,aligned:'U'},1000),'only fully saved distinct alignments persist');
}
console.log('Guided camera: temporal vote, no bad center, no overwrites, exact orientation anchors');
{
 assert(guidedNeedsWhiteGrid('U','UUUUUUUUU')&&guidedNeedsWhiteGrid('U','UUUUUUUU?'),'all nine or eight plausible whites require visible grid');
 assert(!guidedNeedsWhiteGrid('U','UUUDUDUUU')&&!guidedNeedsWhiteGrid('F','FFFFFFFFF'),'do not gate mixed white/yellow or other color paths');
 const side=210;
 const seams=(x,y,ofs=0)=>[70,140].some(k=>Math.abs(x-k-ofs)<3||Math.abs(y-k+ofs)<3);
 assert(!guidedGridSeams(side,(x,y)=>239)&&!guidedGridSeams(side,(x,y)=>160+.19*x+.11*y),'flat wall and diffuse shadow are not cells');
 assert(!guidedGridSeams(side,(x,y)=>Math.abs(x-70)<3?128:231),'one grout line is not a cube grid');
 assert(guidedGridSeams(side,(x,y)=>seams(x,y)?168:234),'white stickers with visible seams accepted');
 assert(guidedGridSeams(side,(x,y)=>(seams(x,y,4)?198:226)+.06*x-.04*y),'slightly offset seams and warm shadows remain visible');
}
{
 for(const n of [2,3,4,5]){
  const side=174,step=side/n,lines=range(n-1).map(i=>(i+1)*step);
  assert(!guidedGridSeams(side,(x,y)=>214+.27*x+.11*y,n),'a shadow gradient is not a white cube '+n);
  assert(!guidedGridSeams(side,(x,y)=>x<side*.46?184:227,n),'a wide shadow edge is not a white cube '+n);
  assert(!guidedGridSeams(side,(x,y)=>Math.abs(x-side*.5)<3?170:220+.22*y,n),'one line is not a white cube '+n);
  for(const [dx,dy] of [[0,0],[2,-2],[-2,2]]){
   const luma=(x,y)=>lines.some(v=>Math.abs(x-v-dx)<2||Math.abs(y-v-dy)<2)?122+.03*x:223+.045*x+.03*y;
   assert(guidedGridSeams(side,luma,n),'a white cube with real separators is accepted '+n+'/'+dx);
  }
 }
}
{
 const side=174,half=side/2;
 for(const n of [2,3,4,5])for(const angle of [-8,-6,-4,-2,0,2,4,6,8]){
  const step=side/n,lines=range(n-1).map(i=>(i+1)*step),r=-angle*Math.PI/180,cos=Math.cos(r),sin=Math.sin(r);
  const rotate=(x,y)=>[half+(x-half)*cos-(y-half)*sin,half+(x-half)*sin+(y-half)*cos];
  const white=(x,y)=>{
   const [u,v]=rotate(x,y);
   return lines.some(k=>Math.abs(k-u)<2||Math.abs(k-v)<2)?124+.03*x:227+.045*x+.025*y;
  };
  assert(paintWhiteGridSeams(side,white,n),'hand-held white grid '+n+'/'+angle);
  assert(!paintWhiteGridSeams(side,(x,y)=>Math.abs(rotate(x,y)[0]-half)<2?132:224+.06*y,n),'one tilted line is not a white cube '+n+'/'+angle);
  assert(!paintWhiteGridSeams(side,(x,y)=>rotate(x,y)[0]<side*.46?184:227,n),'rotated shadow edge is not a white cube '+n+'/'+angle);
 }
}
console.log('Guided white grid: reject a wall or flat glare, preserve actual white cube and mixed faces');

{
 for(const yaw of [-179,-144,-85,-34,0,34,88,145,179])for(const pitch of [-70,-34,0,36,70]){
  const faces=scanCubeProjection(yaw,pitch);
  assert(faces.length>=1&&faces.length<=3&&new Set(faces.map(a=>a.face)).size===faces.length,'only camera-facing cube panels are projected');
  for(const f of faces)assert(f.tiles.length===9&&f.points.flat().every(n=>n>0&&n<360)&&scanCubeHit(faces,...f.center)===f.face,'each visible square has an exact clickable region');
 }
 assert(scanCubeHit(scanCubeProjection(0,0),180,180)==='F'&&scanCubeHit(scanCubeProjection(180,0),180,180)==='B','turning 180 degrees selects the opposing physical face');
 assert(scanCubeHit(scanCubeProjection(34,-34),0,0)===null,'outside the cube never selects a face');
}
// Thin, visible side panels must still win when tapping their sticker caps.
{
 for(const n of [2,3,4,5])for(const size of [280,360,520])for(const [yaw,pitch,face] of [[-145,-73,'L'],[-145,73,'L'],[145,-73,'R'],[145,73,'R']]){
  const faces=scanCubeProjection(yaw,pitch,size,n),panel=faces.find(p=>p.face===face);
  assert(panel&&panel.tiles.length===n*n,'thin, visible side remains selectable');
  for(const points of panel.tiles){
   const xy=[0,1].map(k=>points.reduce((v,p)=>v+p[k],0)/points.length);
   assert(scanCubeHit(faces,...xy)===face,'tap a real cap on the thin face, not its more visible neighbor');
  }
 }
 assert(scanCubeProjection(7,0).length===1,'do not project the back-facing side merely from its orientation');
}
console.log('Scan cube picker geometry: visible face hit-testing, full tilt and all sides');
{
 const redAudit=guidedColorAudit(scanDraft({R:'RRRRRRRRR'}),'B','R???B????');
 assert(redAudit.counts.R===10&&redAudit.excess.join('')==='R'&&redAudit.cells.join(',')==='0'&&redAudit.other.join('')==='R','first excess detected on partial face while excluding center as a repair candidate');
 const returningAudit=guidedColorAudit(scanDraft({R:'RRRRRRRRR',B:'R???B????'}),'B','B???B????');
 assert(returningAudit.counts.R===9&&!returningAudit.excess.length&&!returningAudit.other.length,'replacing the current draft never double-counts a stored face');
 assert(guidedSolidFill(scanDraft({}),'F','????F????')==='FFFFFFFFF','explicit solid fill replaces eight inputs');
 assert(guidedSolidFill(scanDraft({}),'F','F???F?FF?')==='FFFFFFFFF','keeps already measured matching cells');
 assert(guidedSolidFill(scanDraft({}),'F','R???F????')===null,'never overwrite a different existing color on the face');
 assert(guidedSolidFill(scanDraft({U:'F???U????'}),'F','????F????')===null,'refuse to exceed nine when color already sits on another face');
 assert(guidedSolidFill(scanDraft({}),'FF','????F????')===null&&guidedSolidFill(scanDraft({}),'F','FFFFFFFFF')===null,'only a real incomplete face can be filled');
}
console.log('Guided solid face: explicit fill only, known colors preserved, nine-color limit');



}
{
 const test=toFacelets(apply(solved(),['R','U','F'])),view=['U','F','R'].map(f=>test.slice(FACES.indexOf(f)*9,FACES.indexOf(f)*9+9).split('').map(rgbRef));
 const smart=newScan(),info=identifyCorner(view);
 assert(same(info.order,['U','F','R']),'synthetic corner is correctly identified');
 addCorner(smart,view,info);
 const keep=i=>i%9===4||('UFR'.includes(FACES[Math.floor(i/9)])&&'UFR'.includes(test[i]))?test[i]:'?';
 const expected=range(54).map(keep).join('');
 assert(knownCount(expected)>15&&expected.slice(0,9)==='UUUUUU???','fixture is nonuniform');
 assert(scanManualColors('smart',{smart})===expected,'smart three-face mode retains only measured colors');
 assert(scanManualColors('corner',{corners:[view]})===expected,'fixed two-corner mode uses exactly the correct grid mapping');
 const all=[...FACES].map((f,i)=>test.slice(i*9,i*9+9).split('').map(rgbRef));
 const flip=[range(9).map(n=>all[3][n%3*3+2-Math.floor(n/3)]),[...all[4]].reverse(),[...all[5]].reverse()];
 assert(scanManualColors('corner',{corners:[view,flip]})===test,'opposite view is normalized, not mirrored/rotated into wrong slots');
 for(const mode of ['single','corner','smart','live'])assert(scanManualColors(mode,{smart:newScan()})===scanDraft({}),mode+' no-shot fallback');
 assert(firstManualFace(scanDraft({D:'D???D????'}))==='D'&&firstManualFace(scanDraft({}))==='U','partial later face chosen before untouched white face');
}
{
 const twist=videoErrorSnapshot(VIDEO_WHITE_TWIST_ID),initial=videoWhiteCornerCheck(twist.start),checks=videoTeachPlan(twist),cube=fromFacelets(twist.start);
 assert(twist.moves.length===18&&twist.states.at(-1)===nxSolved(3)&&videoWhiteCrossConfirmed(twist.start),'legal exact repair starts with the white cross and ends solved');
 assert(same(cube.cp,solved().cp)&&same(cube.ep,solved().ep)&&cube.eo.every(x=>x===0)&&initial.placed===4&&initial.whiteUp===2,'only corner orientation is wrong; no piece is misplaced');
 assert(same(initial.corners.filter(c=>!c.whiteUp).map(c=>FACES[Math.floor(c.whiteAt/9)]+c.whiteAt%9),['F2','F0']),'both white stickers are really on the visible front, not just highlights');
 assert(checks[0].quizCard.answer==='Sai hướng'&&!checks[0].whiteCorners&&checks[1].whiteCorners.placed===4&&checks.at(-1).whiteCorners.whiteUp===4,'question and reveal separate position from orientation');
 assert(checks.find(c=>c.key==='teach-white-twist-switch').index===8&&checks.filter(c=>c.kind==='move')[8].m==="U'",'middle stage really rotates only the white layer');
 assert(checks.every(x=>videoVoiceBank()[x.key]?.text===x.speech),'all named explanation clips are real bank keys');
}
{
 const snap=videoErrorSnapshot(VIDEO_WHITE_CORNER_ID),tl=videoTimeline(snap),plan=videoTeachPlan(snap);
 assert(snap.moves.length===9&&snap.states.at(-1)===nxSolved(3)&&snap.start.slice(0,9)==='UUUUUUUUU','legal nine-turn correction starts from a deceptively white face');
 assert(videoWhiteCrossConfirmed(snap.start)&&videoWhiteCornerCheck(snap.start).matching===1,'only one white corner is in the correct slot');
 assert(videoErrorCards().includes(VIDEO_WHITE_CORNER_CARD)&&toFacelets(videoErrorCardCube(VIDEO_WHITE_CORNER_CARD))===snap.start,'library and share select actual sample');
 const intro=tl.scenes[0],question=videoQuizPresentation(intro,intro.length-1.5),after=plan.find(s=>s.quizAnswer);
 assert(question.countdown===2&&question.shownAnswer===''&&!intro.whiteCorners,'countdown neither labels wrong corners nor reveals the tally');
 assert(same(videoWhiteCornerSideClues(snap.start).map(x=>x.colors.join('')),['FFB','LRF','RBR','BLL']),'question shows the true corner patterns from all four side faces without counting them');
 assert(after.quizAnswer.answer==='1/4'&&after.whiteCorners.matching===1&&plan.at(-1).whiteCorners.matching===4,'real before/after checks from the same puzzle');
 assert(plan.every(scene=>videoVoiceBank()[scene.key]?.text===scene.speech),'all audio clips exist');
}
{
 const snap=videoClassicSnapshot(VIDEO_PLL_H_ID),plan=videoTeachPlan(snap),start=fromFacelets(snap.start);
 assert(same(videoPllHPairs(snap.start),[['F','B'],['R','L']]),'exact opposite pairs; no visible corners displaced');
 assert(same(start.cp,solved().cp)&&start.co.every(x=>x===0)&&start.eo.every(x=>x===0)&&same(start.ep,[0,1,2,3,6,7,4,5,8,9,10,11]),'only the two intended pairs of edges are displaced');
 assert(!videoPllHPairs(videoClassicSnapshot('last-permutation').start)&&!videoPllHPairs(snap.states.at(-1)),'never label generic PLL or solved state as H');
 assert(snap.moves.length===11&&snap.moves.every(m=>m[0]==='R'||m[0]==='D')&&snap.states.at(-1)===nxSolved(3),'exact R/D-only sequence fixes the verified case');
 assert(plan[1].key==='teach-pll-h-intro'&&plan[1].pllHPairs?.length===2&&plan.at(-1).key==='teach-pll-h-done'&&plan.at(-1).pllSides.matching===4,'name spoken at guide and both color pairs visible');
}
{
 for(const [id,cycle] of [['pll-ua',['R','F','L','R']],['pll-ub',['L','F','R','L']]]){
  const snap=videoClassicSnapshot(id),plan=videoTeachPlan(snap),c=fromFacelets(snap.start);
  const trained=trainingCases().find(t=>t.pll?.name===snap.pllU);
  assert(same(snap.moves,teachAlg(trained.seq.join(' ')))&&same(c.cp,solved().cp)&&c.eo.every(e=>!e),'exact training formula converted to yellow D with fixed corners');
  assert(same(videoPllUCycle(snap.start),cycle)&&videoPllSides(snap.start).rows.find(r=>r.match).face==='B','anchor is fixed and directional edge path uses actual colors');
  assert(plan[0].viewFace==='B'&&plan[1].key==='teach-'+id&&same(plan[1].pllUCycle,cycle)&&plan.at(-1).pllSides.matching===4,'show intact back first, then explain the correct named cycle');
 }
 assert(!videoPllUCycle(videoClassicSnapshot(VIDEO_PLL_H_ID).start)&&!videoPllUCycle(nxSolved(3)),'do not label the H pattern or solved state as U');
}
{
 const snap=videoClassicSnapshot(VIDEO_DAISY_ID),plan=videoTeachPlan(snap),st=snap.states.map(videoDaisyState);
 assert(same(snap.moves,["D'","F2","R2","B2","L2"]),'exact align-and-flip path');
 assert(same(st[0].petals.map(p=>p.edge),['L','F','R','B'])&&st[0].petals.every(p=>p.white&&!p.match),'four real white petals; no matched side before D prime');
 assert(same(st.map(x=>x.placed.join('')),['','','F','FR','FRB','FRBL']),'only flip a matched edge; count comes from actual states');
 assert(same(videoPatternMarks(snap.start,'D','daisy').map(x=>x.slot),[4,1,3,5,7]),'yellow center and the actual four white edge markers');
 assert(plan[0].key==='teach-daisy-open'&&plan[2].key==='teach-daisy-align'&&plan.at(-1).crossConfirmed&&videoNextLesson(VIDEO_DAISY_ID)[0]==='white-layer','narrate the flower and first match before confirming the finished cross');
}

{
 const snap=videoClassicSnapshot(VIDEO_RHYTHM_ID),line=videoTimeline(snap,{},true),plan=videoTeachPlan(snap);
 assert(same(snap.moves,["R","U","R'","U'"])&&same(voiceBank['group-right-up-a'].moves,snap.moves)&&snap.states.at(-1)===nxSolved(3),'named voice instruction matches a legal four-beat solution');
 assert(plan[0].speech.includes('Tay phải bốn nhịp')&&plan.at(-1).key==='recap-right-up','name taught then reinforced by the existing recorded recap');
 assert(line.scenes.every(x=>x.toView===0&&!x.viewDuration),'the entire short lesson holds the same view');
 const dirs=snap.moves.map(m=>{const spec=nxSpec(3,m),p=normals.F,rot=rotateVector(p,spec);return [Math.round(rot[0]),Math.round(rot[1])].join(',')});
 assert(same(dirs,['0,-1','-1,0','0,1','1,0'])&&same(VIDEO_RHYTHM.map(b=>b.cue),['Lên','Qua trái','Xuống','Về phải']),'physical front-edge direction matches every caption');
 assert(nxApply(3,nxSolved(3),Array.from({length:6},()=>snap.moves).flat())===nxSolved(3),'six repeats on a solved cube really return it to its starting state');
}

{
 const snap=videoClassicSnapshot(VIDEO_RHYTHM_ID);
 const wrong=rhythmRecallResult(snap,0,'U');
 assert(!wrong.ok&&wrong.at===0&&wrong.colors===snap.start,'a wrong pick never turns the practice cube');
 for(let i=0;i<4;i++){
  const a=rhythmRecallResult(snap,i,snap.moves[i]);
  assert(a.ok&&a.at===i+1&&a.colors===nxTurn(3,snap.states[i],snap.moves[i]),'correct pick applies exactly one physical layer turn');
 }
 assert(!rhythmRecallResult(snap,0,'L')&&!rhythmRecallResult(snap,4,'R'),'invalid and completed moves do nothing');
}
console.log('Rhythm recall: exactly four chosen moves, wrong pick preserves state');
const shelf=videoClassicCards();
assert(shelf.length===16&&new Set(shelf.map(c=>c[0])).size===16,'sixteen distinct classics');
{
 const t=videoClassicSnapshot(VIDEO_PLL_T_ID),start=t.start,scenes=videoTeachPlan(t);
 assert(t.moves.length===14&&same(videoPllTPairs(start),{corners:[0,2],edges:[1,7]}),'T is two adjacent corners plus two opposite edges in actual D coordinates');
 assert(!videoPllTPairs(videoClassicSnapshot(VIDEO_PLL_H_ID).start)&&!videoPllTPairs(videoClassicSnapshot('pll-ua').start),'T does not misidentify H or Ua');
 assert(scenes[1].key==='study-pll-t'&&same(scenes[1].pllTPairs,videoPllTPairs(start)),'real T narration uses exact diagram and appears once');
 assert(t.states.at(-1)===nxSolved(3)&&scenes.at(-1).pllSides.matching===4&&!scenes.at(-1).pllTPairs,'T demonstrates a fully solved sample and clears the arrows');
}
for(const card of shelf){
 const snap=videoClassicSnapshot(card[0]),chapter=snap.chapters[0],plan=videoTeachPlan(snap);
 const right=card[0]==='middle-right',flower=card[0]===VIDEO_DAISY_ID,rhythm=card[0]===VIDEO_RHYTHM_ID;
 assert(chapter.id===(flower?'white-cross':right?'middle':(card[0]===VIDEO_PLL_H_ID||card[0]===VIDEO_PLL_T_ID||VIDEO_PLL_U[card[0]])?'last-permutation':card[0])&&chapter.index===0&&plan[0].key===(rhythm?'group-right-up-a':flower?'teach-daisy-open':right?'story-coach-open':'story-open-'+chapter.id),'each classic starts at its real chapter with the intended narration');
 assert(snap.start===toFacelets(videoClassicCube(card))&&nxValidate(3,snap.start)&&snap.states.at(-1)===nxSolved(3),'preview, legal start and solved end');
 assert(plan.every(p=>voiceBank[p.key]?.text===p.speech),'existing narration available on every shelf lesson');
}
console.log('Classic video library: sixteen real fixtures, correct chapter, verified solution and voice coverage');
{
 const lesson=videoClassicSnapshot('last-permutation'),before=videoPllSides(lesson.start),after=videoPllSides(lesson.states.at(-1));
 assert(before.matching===1&&same(before.rows.map(r=>r.stickers.join('')),['FLF','RFR','BBB','LRL']),'PLL checks exact side row against its own center');
 assert(after.matching===4&&after.rows.every(r=>r.stickers.every(c=>c===r.center)),'PLL finished cue matches all four rows');
 assert(!videoPllSides(videoClassicSnapshot('fish').start),'do not suggest a PLL checkpoint before the yellow face is finished');
 const seq=videoTeachPlan(lesson).filter(s=>s.pllSides);
 assert(seq.length===2&&seq[0].chapter==='last-permutation'&&seq[0].kind==='guide'&&seq[1].kind==='outro','only before and after the real last layer chapter');
}
console.log('PLL side rows: 1/4 to 4/4, confirms exact stickers and no premature notice');
{
 const from=videoClassicSnapshot('white-cross'),to=videoClassicSnapshot(videoNextLesson('white-cross')[0]);
 assert(from.states.at(-1)!==to.start&&videoNextLesson('white-cross')[0]==='white-layer','next recommendation is a different validated sample');
 assert(videoNextLesson('white-layer')[0]==='middle'&&videoNextLesson('fish')[0]==='fish-mirror'&&videoNextLesson('last-permutation')?.[0]===VIDEO_PLL_H_ID&&videoNextLesson(VIDEO_PLL_H_ID)?.[0]==='pll-ua'&&videoNextLesson('pll-ua')?.[0]==='pll-ub'&&videoNextLesson('pll-ub')?.[0]===VIDEO_PLL_T_ID&&!videoNextLesson(VIDEO_PLL_T_ID)&&!videoNextLesson(null),'progression respects classic stages and stops after last');
 for(const [id,next] of VIDEO_LESSON_NEXT){
  assert(id!==next&&videoNextLesson(id)?.[0]===next,'recommendation points to a valid classic');
  const seen=new Set();for(let k=id;k;k=videoNextLesson(k)?.[0]){assert(!seen.has(k),'next lesson cannot cycle');seen.add(k)}
 }
}
console.log('Next lesson: verified sample transitions without loops');
{
 const solvedColors=nxSolved(3),wrong=[...solvedColors];
 for(let i=0;i<3;i++)cf[i].forEach((at,j)=>{wrong[at]=solvedColors[cf[(i+1)%3][j]]});
 const stillWhite=wrong.join('');fromFacelets(stillWhite);
 const mismatch=videoWhiteCornerCheck(stillWhite);
 assert(mismatch.whiteUp===4&&mismatch.matching===1&&mismatch.corners.filter(x=>!x.match).map(x=>x.slot).join(',')==='8,6,0','legal corner 3-cycle: 4 white on top is not 4 matching corners');
 const classic=videoClassicSnapshot('white-layer'),plan=videoTeachPlan(classic),checked=plan.filter(s=>s.whiteCorners);
 assert(checked.length===2&&checked[0].chapter==='white-layer'&&checked[0].whiteCorners.matching<4&&checked[1].kind==='outro'&&checked[1].whiteCorners.matching===4,'Guide and outro only; all three colors match on completion');
 assert(videoTeachPlan(videoClassicSnapshot('middle')).every(s=>!s.whiteCorners),'other tracks stay independent');
}
console.log('White corners: a legal three-corner cycle is white on top but not in the correct slots');

{
 const snap=videoClassicSnapshot('middle'),ch=snap.chapters[0],cue=videoMiddleEdgeCue(snap,ch);
 assert(same(cue.target,['F','L'])&&same(cue.stickers,[{face:'D',slot:1,color:'L'},{face:'F',slot:7,color:'F'}]),'middle cue points to the true two stickers and matching centers');
 const right=videoClassicSnapshot('middle-right'),rc=videoMiddleEdgeCue(right,right.chapters[0]);
 assert(cue.direction==='left'&&cue.anchor==='F'&&rc.direction==='right'&&rc.anchor==='F','same green center makes opposite relative directions');
 assert(same(rc.target,['F','R'])&&same(rc.stickers,[{face:'D',slot:1,color:'R'},{face:'F',slot:7,color:'F'}]),'mirror matches real red/green stickers in same starting slots');
 assert(teachWhiteLayer(fromFacelets(right.start))&&!teachF2L(fromFacelets(right.start))&&right.moves.length===8&&teachF2L(fromFacelets(right.states.at(-1))),'mirror begins with white layer solved and resolves the middle in eight legal moves');
 assert(videoNextLesson('middle')[0]==='middle-right'&&videoNextLesson('middle-right')[0]==='yellow-cross-line','lesson progression pairs left with right');
 const plan=videoTeachPlan(snap),guide=plan.filter(s=>s.middleEdge);
 assert(guide.length===1&&guide[0].kind==='guide'&&guide[0].viewFace==='D','cue only before the named middle edge moves');
 assert(!videoMiddleEdgeCue(snap,{...ch,id:'fish'})&&!videoMiddleEdgeCue({...snap,n:4},ch)&&!videoMiddleEdgeCue({...snap,states:[...snap.states.slice(0,-1),snap.start]},ch),'skip unrelated chapters, unsupported sizes, and edges not fixed by the chapter');
}
console.log('Middle edge: source colors, target, lesson timing and declared chapter state verified');

{
 const timeline=videoTimeline(videoClassicSnapshot('middle-right'));
 const moving=timeline.scenes.find(s=>s.kind==='move'&&s.viewDuration>0),holding=timeline.scenes.find(s=>s.kind==='guide');
 assert(moving&&holding,'test with actual emitted audio and camera movements');
 const align=videoAt(timeline,moving.start+.1),turn=videoAt(timeline,moving.start+moving.viewDuration+.1),guide=videoAt(timeline,holding.start+.1);
 assert(align.aligning&&videoCaptionFor(align).includes('Chỉ đổi cách cầm khối')&&!videoCaptionFor(align).includes(turn.scene.speech),'during camera repositioning do not tell learner to turn early');
 assert(videoCaptionFor(turn)===(turn.scene.key.endsWith('-beat')?notation(turn.scene.m):turn.scene.speech)&&videoCaptionFor(guide)===guide.scene.speech,'brief cues show the exact move symbol, guides retain the narrated text');
}
console.log('Video captions: actual scene text, with safe guidance while changing camera angles');


{
 for(const [id,answer] of [['middle','Khe trái'],['middle-right','Khe phải']]){
  const base=videoClassicSnapshot(id),snapshot={...base,story:2},timeline=videoTimeline(snapshot);
  const q=timeline.scenes.filter(s=>s.quizCard?.kind==='middle-slot');
  assert(q.length===1&&q[0].quiz===3&&q[0].length-q[0].audio>=2.99,'one three-second middle slot question');
  const scene=q[0],reveal=timeline.scenes.find(s=>s.start===scene.end);
  assert(scene.key==='story-open-middle'&&scene.before===scene.after&&reveal.before===scene.before&&scene.toView===reveal.toView,'question and reveal use the same real cube and framing');
  assert(!scene.middleEdge&&scene.middleGuess.length===2&&!videoQuizPresentation(scene,scene.length-.2).shownAnswer,'only source stickers, no target or answer drawn during countdown');
  assert(videoQuizPresentation(reveal,.2).shownAnswer===answer&&reveal.middleEdge.anchor==='F','correct opposite slots are revealed when looking from green center');
  assert(same(timeline.scenes.filter(s=>s.kind==='move').map(s=>s.m),base.moves),'quiz does not change any real moves');
  for(const story of [0,1])assert(videoTeachPlan({...base,story}).every(s=>s.quizCard?.kind!=='middle-slot'),'observe and coach keep existing pacing');
 }
}
console.log('Middle slot quiz: both real mirrored destinations, three-second hold, same view and no move changes');


{
 const a=videoFishRecallCard(0),b=videoFishRecallCard(1);
 assert(a.answer==='Sune'&&b.answer==='Anti-Sune'&&a.corner===2&&b.corner===6,'distinct actual fish, in the same fixed face view');
 assert(a.half===5&&b.half===1,'different exact location of the first half turn');
 for(const card of [a,b]){
  const snap=videoClassicSnapshot(card.id);
  assert(snap.start===card.start&&same(snap.moves.slice(0,card.formula.length),card.formula),'quiz opens the exact existing narrated lesson with the same cube');
  assert(teachYellowFace(apply(fromFacelets(card.start),card.formula)),'both quiz formulas really complete the yellow face');
 }
 assert(videoFishRecallCard(-1)===null&&videoFishRecallCard(2)===null,'recall contains two supported prompts only');
}
console.log('Fish recall: verified fixed-view corners, held-back formula and actual half-turn positions.');

assert(videoWhiteCrossPairs(toFacelets(apply(solved(),['R'])))===null,'no white-error hint without a real white cross');
for(const [i,[id]] of VIDEO_ERROR_CARDS.entries()){
 const snap=videoErrorSnapshot(id),plan=videoTeachPlan(snap),timeline=videoTimeline(snap);
 assert(snap.moves.length===1&&snap.moves[0]===["U'","U2"][i],'different legal repairs for identical top colors');
 assert(videoWhiteCrossPairs(snap.start).every(p=>p.edge!==p.center)&&videoWhiteCrossPairs(snap.states[1]).every(p=>p.edge===p.center),'real before and after side matches');
 assert(plan[0].quiz===3&&plan[0].errorMode==='question'&&plan[0].before===plan[1].before&&plan[1].quizAnswer.answer==='0/4','question and reveal share exactly the same unmodified cube');
 assert(!videoQuizPresentation(timeline.scenes[0],0).shownAnswer&&timeline.scenes.at(-1).errorPairs.every(p=>p.match),'quiz conceals result; final counts all four');
 assert(plan.every(s=>voiceBank[s.key]?.text===s.speech),'all four error scenes have verified voice');
 const attempts=VIDEO_ERROR_TURNS.map(([move])=>videoErrorAttempt(snap.start,move));
 assert(attempts.filter(x=>x.correct).length===1&&attempts.find(x=>x.correct).move===snap.moves[0],'each legal example has exactly one correct choice');
 for(const x of attempts)assert(same(x.pairs,videoWhiteCrossPairs(nxTurn(3,snap.start,x.move)))&&x.matched===x.pairs.filter(p=>p.match).length,'feedback is the actual cube after this independent hypothetical turn');
 assert(videoErrorAttempt(snap.start,'R')===null&&snap.start===snap.states[0],'unsupported move rejected without changing lesson start');

}
console.log('White-cross errors: two legal fixtures, real side matches, 90° and 180° repairs.');
{
 const fixtures=[videoClassicSnapshot('white-cross'),...VIDEO_ERROR_CARDS.map(c=>videoErrorSnapshot(c[0]))];
 for(const snap of fixtures){
  const scenes=videoTeachPlan(snap),announced=scenes.filter(x=>x.key===VIDEO_WHITE_DONE);
  assert(announced.length===1&&announced[0]===scenes.at(-1)&&announced[0].speech===VIDEO_WHITE_DONE_LINE,'the three short lessons name the stage once at the verified end');
  assert(!videoWhiteCrossConfirmed(snap.start)&&videoWhiteCrossConfirmed(announced[0].before),'4/4 before announcing completion');
 }
 const temporaryStart='UUBUUURRFDRRBRRRFUFFLFFRFFFLLDDDDDDRLLULLULLUDBBDBBBBB';
 const transient=videoSnapshot(3,temporaryStart,"F R D R' D'".split(' '));
 assert(videoWhiteCrossConfirmed(transient.states[1])&&!videoWhiteCrossConfirmed(transient.states[2])&&!videoWhiteCrossConfirmed(transient.states[3]),'negative fixture has a transient correct white cross before losing it');
 assert(!videoVoicePlan(transient).some(s=>s.key===VIDEO_WHITE_DONE),'quick route must not announce the transient cross as a checkpoint');
}
console.log('Named white-cross checkpoint: only at verified 4/4 in guided lessons, never from a transient generic state.');

{
 const snap=videoYellowOrientationSnapshot(),plan=videoTeachPlan(snap),[start,aligned]=snap.states;
 assert(same(videoYellowArms(start),[3,7])&&same(videoYellowArms(aligned),[5,7]),'yellow L really rotates to the required target');
 assert(snap.moves[0]==="D'"&&same(snap.moves.slice(1),VIDEO_YELLOW_L_FORMULA),'one layer adjustment then the explicitly displayed formula');
 assert(!teachYellowCross(apply(fromFacelets(start),VIDEO_YELLOW_L_FORMULA)),'the fixed formula must not solve the unaligned sample');
 assert(teachF2L(fromFacelets(start))&&teachF2L(fromFacelets(aligned))&&snap.states.at(-1)===nxSolved(3),'alignment does not scramble two layers and formula fully solves the sample');
 assert(plan.find(s=>s.orient?.phase==='aligned').before===aligned&&plan.at(-1).orient.sides.length===4,'labels and diagrams use actual snapshots');
 assert(plan.every(s=>voiceBank[s.key]?.text===s.speech),'correct audio keys for both guides and every turn');
}
console.log('Yellow L: demonstrate real wrong orientation, D prime aligns, fixed six turns make cross and solve.');
{
 const snap=videoErrorSnapshot(VIDEO_YELLOW_LINE_ID),[start,aligned]=snap.states,plan=videoTeachPlan(snap),fixed=VIDEO_YELLOW_LINE_FORMULA,cube=fromFacelets(start);
 assert(same(videoYellowArms(start),[1,7])&&same(videoYellowArms(aligned),[3,5]),'vertical line becomes horizontal on actual cube');
 assert(same(videoYellowArms(toFacelets(apply(cube,['D2']))),[1,7])&&!teachYellowCross(apply(cube,['D2',...fixed])),'half turn fails to align');
 assert(snap.moves[0]==="D'"&&same(snap.moves.slice(1),fixed)&&snap.states.at(-1)===nxSolved(3),'exact setup and formula solve the sample');
 assert(plan[0].key==='story-open-yellow-cross-line'&&plan[1].key==='teach-yellow-cross-line-a'&&same(plan[3].group,fixed),'line clips only and true teaching group');
 assert(videoYellowLessonCue(snap,videoAt(videoTimeline(snap),0))?.count===1,'line setup is not part of the six moves');
 const a=videoYellowLineChoice(snap,'D'),b=videoYellowLineChoice(snap,"D'"),c=videoYellowLineChoice(snap,'D2');
 assert(a.match&&b.match&&!c.match&&same(a.slots,b.slots)&&same(c.slots,[1,7]),'two distinct quarter-turns are both correct, half-turn is not');
 assert(a.tiles.join('')==='LFDDDDLLD'&&b.tiles.join('')==='DLLDDDDFL'&&c.tiles.join('')==='LDLLDFDDD','each preview uses the exact distinct cube colors');
 assert(teachYellowCross(apply(fromFacelets(a.state),fixed))&&teachYellowCross(apply(fromFacelets(b.state),fixed))&&snap.states[0]===start,'both aligned results work and neither mutates the video');
 assert(!videoYellowLineChoice(snap,'U')&&!videoYellowLineChoice(videoYellowOrientationSnapshot(false),'D'),'unrelated faces and lessons never enter the drill');
}


for(const card of videoClassicCards()){
 const snap=videoClassicSnapshot(card[0]),scene=videoTimeline(snap).scenes[0];
 if(!scene.patternMark)continue;
 const face=scene.shapeFace,marks=videoPatternMarks(scene.before,face,scene.patternMark),off=FACES.indexOf(face)*9;
 assert(marks[0].role==='center'&&marks[0].slot===4,'center labelled');
 const edgeColor=scene.patternMark==='daisy'?'U':face,expected=[1,3,5,7].filter(i=>scene.before[off+i]===edgeColor);
 assert(same(marks.filter(m=>m.role==='edge').map(m=>m.slot),expected),'only the actually matching edges are marked');
 assert(marks.every(m=>scene.before[off+m.slot]===(m.role==='edge'?edgeColor:face)),'no wrong-color sticker marked');
 if(scene.patternMark==='fish')assert(marks.length===6&&marks.at(-1).role==='corner','fish is center, four edges and one corner');
 for(const mark of marks){
  const front=videoStickerTrace(face,mark.slot,videoCamera(videoViewIndex(face)),360,433,349*1.36);
  const hidden=videoStickerTrace(face,mark.slot,videoCamera(videoViewIndex(face==='D'?'U':'D')),360,433,349*1.36);
  assert(front?.length===4&&front.every(p=>p[0]>150&&p[0]<570&&p[1]>210&&p[1]<660)&&hidden===null,'project only visible sticker outlines');
 }
}
for(const [id] of videoClassicCards()){
 for(const story of range(3)){
  const snap=videoClassicSnapshot(id),timeline=videoTimeline({...snap,story});
  const moves=timeline.scenes.filter(s=>s.kind==='move');
  assert(moves.length===snap.moves.length,'practice observes every solver move');
  for(const [i,scene] of moves.entries()){
   const {before,after}=videoPracticeWindow(scene),pre=videoAt(timeline,before),post=videoAt(timeline,after);
   assert(pre.scene===scene&&pre.ready&&pre.step===i&&pre.progress===0,'pause on correct highlighted layer before turning');
   assert(post.scene===scene&&post.progress===1&&post.step===i+1,'compare exact applied turn without consuming the next one');
   assert(videoPracticeTarget(timeline,before)===scene&&videoPracticeTarget(timeline,after)===(moves[i+1]??null),'seek and continue choose the next unfinished turn');
   assert(videoPracticeStop({scene,phase:'approach'},before-.01)===null,'does not pause early');
   assert(same(videoPracticeStop({scene,phase:'approach'},after+.2),{time:before,phase:'wait'}),'long frame is clamped before turn');
   assert(same(videoPracticeStop({scene,phase:'reveal'},after+.2),{time:after,phase:'compare'}),'long frame is clamped after one turn');
  }
 }
}
console.log('Practice: hold and reveal every classic turn in all three stories');
{
 const scene=videoTimeline(videoClassicSnapshot('fish-mirror')).scenes.find(s=>s.kind==='move'&&s.m==='D2');
 const w=videoPracticeWindow(scene),seen=[];
 let repeat={round:1,stage:'ready',until:VIDEO_REPEAT_PRE_MS},time=w.before,now=0;
 for(let i=0;i<1000&&repeat;i++){
  now+=16;
  const next=videoPracticeRepeatTick(scene,repeat,time,now,.016);
  if(next.repeat?.stage!==repeat.stage)seen.push(repeat.round+':'+repeat.stage);
  if(repeat.stage==='ready')assert(next.time===w.before,'exact ready state');
  if(repeat.stage==='turn')assert(next.time>=time&&next.time<=w.after&&next.time-time<=.016*.75+1e-9,'replay is slower and cannot reach the next move');
  if(next.repeat?.stage==='settled')assert(next.time===w.after,'complete the half turn without overshoot');
  if(repeat.stage==='settled'&&next.repeat?.stage==='ready')assert(next.time===w.before&&next.repeat.round===repeat.round+1,'rewind exactly one move and keep the same state');
  repeat=next.repeat;time=next.time;
 }
 assert(!repeat&&time===w.after&&same(seen,[1,2,3].flatMap(i=>['ready','turn','settled'].map(p=>i+':'+p))),'exactly three slow repeats, one post-turn result, no extra move');
 const gap=videoPracticeRepeatTick(scene,{round:1,stage:'turn'},w.before,9000,8);
 assert(gap.time-w.before<=.06+1e-9,'tab scheduling gap cannot skip the entire slow rotation');
}
console.log('Slow practice loop: exact three repeats of D2, steady before and after, no index drift');

for(const card of videoClassicCards()){
 const snap=videoClassicSnapshot(card[0]);
 for(const s of videoTimeline(snap).scenes.filter(s=>s.kind==='move')){
  const pre=videoPracticeCompare(s,'before'),post=videoPracticeCompare(s,'after');
  assert(pre.state===s.before&&post.state===s.after&&same(pre.camera,post.camera),'before and after use exact cube and one camera');
  assert(same(pre.marks,post.marks)&&pre.marks.length===s.before.split('').filter((x,i)=>x!==s.after[i]).length,'only real color changes are outlined');
  for(const m of pre.marks){
   const i=FACES.indexOf(m.face)*9+m.slot;
   assert(s.before[i]===m.before&&s.after[i]===m.after&&m.before!==m.after,'each mark reports the original and final colors');
  }
 }
}
console.log('Practice comparison: exact before/after facelets, identical camera, and projected marks for changed colors only.');

const w=videoClassicSnapshot('white-cross');
const whiteEnd=videoTimeline(w).scenes.at(-1);
assert(whiteEnd.patternMark==='cross'&&videoPatternMarks(whiteEnd.before,'U','cross').length===5,'completed white cross shows center plus four edges even if entire face is white');
assert(videoPatternMarks(nxSolved(3),'D','fish').length===0,'solved yellow face is not a fish');
console.log('Pattern marks: exact centers, all matching edges and one real fish corner on both views');
const storyStart=apply(solved(),["L","D2","L'","D'","L","D'","L'","F","D","L","D'","L'","F'"]);
const storyRoute=teachBeginner(storyStart),storySnap={...videoSnapshot(3,toFacelets(storyStart),storyRoute.moves),chapters:storyRoute.chapters};
const stories=range(3).map(story=>videoTimeline({...storySnap,story}));
assert(new Set(stories.map(t=>t.scenes[0].key)).size===3,'different story intros for one cube');
assert(new Set(stories.map(t=>t.total.toFixed(2))).size===3,'different pacing for one cube');
for(const t of stories){
 assert(same(t.scenes.filter(s=>s.kind==='move').map(s=>s.m),storyRoute.moves),'each story keeps exact turns');
 assert(t.scenes.filter(s=>s.kind==='move').every(s=>s.turnStart+s.turnDuration<=s.length+.00001),'each move finishes before next scene');
}
// Preparing a turn points at the real layer, not at a sticker colour or a guessed screen region.
for(const n of PUZZLE_SIZES)for(const move of nxMoves(n)){
 const cam=videoCamera(videoViewIndex(move[0])),patches=videoLayerOutline(n,move,cam,360,433,349*1.36);
 assert(patches.length===3&&patches.some(p=>p.face===move[0]),'turn face and both visible side strips '+move);
 assert(patches.every(p=>p.points.length===4&&p.points.every(([x,y])=>x>150&&x<570&&y>210&&y<660)),'bounded layer overlay '+move);
 const plain=videoLayerOutline(n,move[0],cam,360,433,349*1.36);
 if(move.includes('w'))assert(patches.filter(p=>!same(p.points,plain.find(q=>q.face===p.face)?.points)).length===2,'wide move uses wider side strips');
 else assert(same(patches,plain),'angle/direction never change which layer to hold');
}
for(const t of stories)for(const s of t.scenes){
 if(s.kind==='move'){
  if(s.viewDuration)assert(!videoAt(t,s.start+s.viewDuration/2).ready,'orienting is not a layer turn');
  const prep=videoAt(t,s.start+(s.viewDuration+s.turnStart)/2);
  assert(prep.ready&&prep.progress===0&&prep.step===s.index,'prepare before motion and hold step');
  assert(!videoAt(t,s.start+s.turnStart+.18).ready,'no stationary outline during turn');
 }else assert(!videoAt(t,s.start+s.length/2).ready,'no outline outside turns');
}
console.log('Layer spotlight: all faces and widths, only while ready and stationary');
const quizzes=stories[2].scenes.filter(s=>s.quiz);
assert(quizzes.length===2&&quizzes.every(s=>s.length-s.audio>=2.99&&s.before===s.after),'recognition pauses before answer');
for(const q of quizzes){
 const reveal=stories[2].scenes.find(s=>s.chapter&&s.index===q.index&&s.start===q.end);
 assert(reveal&&reveal.before===q.before&&reveal.quizAnswer===q.quizCard,'quiz reveals at the same position and without a turn');
 for(let second=0;second<3;second++){
  const show=videoQuizPresentation(q,q.length-2.95+second);
  assert(show.countdown===3-second&&show.shownAnswer==='','timer counts three, two, one without revealing early');
 }
 const show=videoQuizPresentation(reveal,.1);
 assert(show.shownAnswer===q.quizCard.answer&&show.card.choices.includes(show.shownAnswer),'reveal selects one of the choices');
 assert(videoQuizPresentation(reveal,2.11)===null,'reveal clears so the rest of the formula remains readable');
}
function quizFace(hits){const base=nxSolved(3).split(''),off=FACES.indexOf('D')*9;for(let j=0;j<9;j++)base[off+j]=j===4||hits.includes(j)?'D':'F';return base.join('')}
for(const [edges,shape] of [[[],'Chấm'],[[1,3],'Chữ L'],[[1,7],'Vạch'],[[3,5],'Vạch']]){
 const count=videoQuizCard(quizFace(edges),'D','cross','a'),form=videoQuizCard(quizFace(edges),'D','cross','b');
 assert(count.answer===edges.length+' cạnh'&&form.answer===shape,'actual edges determine answer rather than recorded sentence');
}
for(const [i,slot] of VIDEO_QUIZ_CORNERS.entries()){
 const card=videoQuizCard(quizFace([1,3,5,7,slot]),'D','fish','a');
 assert(card.slot===slot&&card.answer===VIDEO_QUIZ_LETTERS[i],'fish picture and answer use the same corner');
}
assert(!videoQuizCard(quizFace([0,8,1,3,5,7]),'D','fish','b'),'no false fish question with two corners');
assert(stories.slice(0,2).every(t=>t.scenes.every(s=>!s.quizCard&&!s.quizAnswer)),'keep other lesson pacing intact');
console.log('Picture quiz: shape, edge count and all four corners; no answer in countdown; exact same cube on reveal');
console.log('Living video: three distinct pacing profiles, two real recognition reveals, exact turns preserved');
function fixtureVoicePlan(moves){const start=nxApply(3,nxSolved(3),nxInverse(moves));return videoVoicePlan(videoSnapshot(3,start,moves));}
for(const g of namedFormulas){
 const matches=fixtureVoicePlan(g.moves),named=matches.filter(s=>s.group);
 assert(named.length===1&&named[0].title===g.name&&same(named[0].group,g.moves),'exact named formula '+g.groupId);
 assert(['a','b','c'].every(v=>voiceBank['group-'+g.groupId+'-'+v]?.text)&&!!voiceBank['recap-'+g.groupId]?.text,'three introductions and recap '+g.groupId);
 assert(same(matches.filter(s=>s.kind==='move').map(s=>s.m),g.moves),'named cues never replace moves');
 const altered=[...g.moves];altered[0]=altered[0]==='B2'?'D2':'B2';
 const wrong=fixtureVoicePlan(altered);
 assert(!wrong.some(s=>s.key.startsWith('group-'+g.groupId+'-')||s.key==='recap-'+g.groupId),'no name for nearly matching formula '+g.groupId);
 const double=fixtureVoicePlan([...g.moves,...g.moves]).filter(s=>s.key.startsWith('group-'+g.groupId+'-'));
 if(double.length>=2)assert(double[0].key!==double[1].key,'repeat uses a different introduction');
 assert(matches.filter(s=>s.recap).length<2&&matches.filter(s=>s.recap).every(s=>s.before===s.after&&s.index===g.moves.length),'recap never changes cube');
}
console.log('Named formulas: exact matches, near-miss rejection, alternate intros and zero-move recall passed');

let scenarios=0;for(const n of PUZZLE_SIZES){
 const cases=[["R","U","R'","U'"],["F","R","U","R'","U'","F'"],...Array.from({length:30},()=>nxScramble(n,18))];
 if(n>=4)cases.push(["Rw","Uw2","Rw'","Fw2"]);
 for(const seq of cases){const start=nxApply(n,nxSolved(n),nxInverse(seq)),snap=videoSnapshot(n,start,seq),plan=videoVoicePlan(snap),again=videoVoicePlan(snap);
  assert(same(plan,again),'deterministic narration plan');
  assert(same(plan.filter(p=>p.kind==='move').map(p=>p.m),seq),'exact move order, no hallucinations');
  for(const p of plan){const c=voiceBank[p.key];assert(!!c&&c.text===p.speech,'catalog match');assert(p.before===snap.states[p.index],'state snapshot');
   if(p.kind==='guide'){assert(p.before===p.after,'guide cannot move cube');if(p.group)assert(same(p.group,seq.slice(p.index,p.index+p.group.length)),'exact formula group');if(p.face){const k=FACES.indexOf(p.face)*n*n;assert(snap.states[p.index].slice(k,k+n*n)===p.face.repeat(n*n),'state milestone fact');}}
  }
  scenarios++;
 }
}
console.log('Narration matrix: '+Object.keys(voiceBank).length+' clips; '+scenarios+' verified plans; exact sequence and deterministic selection passed');
console.log('Smart Video: all puzzle sizes, verified snapshots, deterministic seek, move audio keys and timeline passed');
console.log('Multi cube: 2/3/4/5 turn permutations, lessons, history and 30 independent 2x2 solutions passed');
console.log('Training completion: all 17 formula prefixes checked; '+premature+' early goal cases guarded, including R U R-prime before final U-prime');
console.log('Academy formula: all 17 sequences and wrong-move recovery passed');

let emptyQuest=academyProgress(academy,{});
assert(emptyQuest.total===17&&emptyQuest.done===0&&emptyQuest.xp===0&&emptyQuest.next.id===academy[0].id,'academy initial');
let questRecords=Object.fromEntries(academy.slice(0,3).map(t=>[t.id,{moves:1}]));
let qstate=academyProgress(academy,questRecords);
assert(qstate.done===3&&qstate.xp===300&&qstate.level===2&&qstate.next.id===academy[3].id,'quest unlock progress');
assert(academyProgress(academy,Object.fromEntries(academy.map(t=>[t.id,{}]))).next===null,'all missions completed');

assert(QUEST_BPM===88&&QUEST_CHORDS.length===16,'original soundtrack metadata');
for(let i=0;i<32;i++){const ev=questMusicEvents(i);assert(ev.length===17&&ev.every((e,j)=>e.at>=0&&e.at<4&&e.duration>0&&e.at+e.duration<=4.1&&e.note>=40&&e.note<=90&&e.amp>0&&e.amp<=.1&&(!j||e.at>=ev[j-1].at)),'music timing '+i)}
assert(same(questMusicEvents(0),questMusicEvents(16)),'seamless loop score');
assert(audioPrefs(null).music&&audioPrefs(null).fx&&audioPrefs(null).volume===.45,'audio defaults');
assert(!audioPrefs({music:false,fx:false,volume:3}).music&&audioPrefs({volume:3}).volume===1&&audioPrefs({volume:-2}).volume===0,'audio prefs bounds');
{
 const snap=videoYellowOrientationSnapshot(),tl=videoTimeline(snap);
 const cue=t=>videoYellowLessonCue(snap,videoAt(tl,t));
 const first=tl.scenes.find(s=>s.kind==='move'&&s.index===0), formula=tl.scenes.find(s=>s.chapter==='yellow-l-formula');
 assert(cue(0).phase==='setup'&&cue(0).count===1&&cue(0).done===0,'setup initially zero of one');
 assert(cue(first.start+first.turnStart+first.turnDuration+.01).done===1,'counts setup only once animation completes');
 assert(cue(formula.start).phase==='formula'&&cue(formula.start).first===1&&cue(formula.start).done===0,'formula starts zero of six independently');
 const moves=tl.scenes.filter(s=>s.kind==='move').slice(1);
 for(const [i,s] of moves.entries()){
  assert(cue(s.start).done===i,'not counted before turning');
  assert(cue(s.start+s.turnStart+s.turnDuration+.01).done===i+1,'formula completed turn counted after animation');
 }
 assert(cue(tl.total).done===6&&videoYellowLessonCue(videoClassicSnapshot('fish'),videoAt(tl,0))===null,'six verified moves, unrelated lessons unaffected');
}
{
 for(const i of [0,1]){
  const actual=videoFishRecallCard(i),choice=i?'Sune':'Anti-Sune',contrast=videoFishContrast(i,choice);
  assert(contrast.current.id===actual.id&&contrast.reference.answer===choice,'contrast frames are real and the reference matches the choice');
  assert(contrast.current.corner!==contrast.reference.corner,'mirror changes the single yellow corner');
  for(const c of [contrast.current,contrast.reference]){
   assert(videoPatternMarks(c.start,'D','fish').filter(m=>m.role==='corner').map(m=>m.slot).join()===String(c.corner),'highlight actual eye only');
  }
  assert(videoFishContrast(i,actual.answer)===null&&videoFishContrast(i,null)===null,'no hint before a wrong answer or after correct');
 }
}
{
 let inFlight=0,max=0,active=true,started=[],finished=[],unlock;
 const first=new Promise(r=>{unlock=r});
 const queue=videoVoiceQueue(Array.from({length:20},(_,i)=>i),8,()=>active,async key=>{
  started.push(key);max=Math.max(max,++inFlight);
  if(key===0)await first;else await Promise.resolve();
  inFlight--;finished.push(key);
 });
 await new Promise(r=>setImmediate(r));
 assert(started.length===20&&max===8&&!finished.includes(0),'a slow clip does not block subsequent positions; cap stays eight');
 unlock();await queue;
 assert(new Set(finished).size===20,'every requested clip finishes exactly once');
 const aborted=[];
 await videoVoiceQueue([0,1,2],2,()=>active,async key=>{aborted.push(key);active=false});
 assert(aborted.length===1,'abandoned lesson stops starting more clips');
 const failed=[];
 let rejected=false;
 try{await videoVoiceQueue([0,1,2],1,()=>true,async key=>{failed.push(key);throw Error('decode')});}catch(e){rejected=e.message==='decode'}
 assert(rejected&&failed.length===1,'a missing or undecodable clip fails safely instead of starting an incomplete video');
}
console.log('Narration queue: eight slots, a slow clip never blocks queued clips, and errors/abandonment stop new work.');
{
 const tokens=videoSearchTokens('Dấu cộng vàng · chữ L');
 assert(same(tokens,['dau','cong','vang','chu','l']),'accent and punctuation folding');
 assert(videoSearchMatch('dau cong vang',tokens)&&!videoSearchMatch('dau cong trang',tokens),'all words must refer to the same lesson');
 assert(videoSearchMatch('Ua',videoSearchTokens('Hoán vị Ua · Ba cạnh'))&&!videoSearchMatch('Ua',videoSearchTokens('Qua trái hoặc Ub')),'short formula labels match a complete token, not a word suffix');
 assert(videoSearchMatch('Anti-Sun',videoSearchTokens('Cá vàng đối xứng · Anti-Sune')),'prefix for longer names and hyphen-insensitive notation');
 const form=videoSearchNotation(" ( F L D L′ ) D’ F' ");
 for(const query of ["FLDL′D′F′","(FLD)L'D’F‘","fLdL′d′F'", "FL D L' D' F'"]){
  assert(videoSearchNotation(query)?.join(' ')===form.join(' '),'pasted notation retains primes: '+query);
  assert(videoSearchMoveMatch(videoSearchNotation(query),videoClassicSnapshot('yellow-cross-line').moves),'pasted notation finds yellow line');
 }
 assert(videoSearchNotation('F2UUR2')?.join(' ')==='F2 U U R2','compact half-turns remain distinct');
 assert(videoSearchNotation('URF')?.join(' ')==='U R F','unmarked uppercase compact moves');
 for(const q of ['full','rub','Ua','PLL','F2′U','R3U','R U 2','R U!','F-L-D']){
  assert(videoSearchNotation(q)===null,'not a valid supported formula: '+q);
 }
 assert(same(form,["F","L","D","L'","D'","F'"]),'accept grouped notation and common prime characters');
 assert(videoSearchNotation('Ua')===null&&videoSearchNotation('Anti-Sun')===null&&videoSearchNotation('dau cong vang')===null,'named searches unchanged');
 assert(videoSearchMoveMatch(form,videoClassicSnapshot('yellow-cross-line').moves),'matches actual played sequence');
 assert(!videoSearchMoveMatch(videoSearchNotation("F L D L D' F'"),videoClassicSnapshot('yellow-cross-line').moves),'plain and prime are distinct');
 assert(!videoSearchMoveMatch(videoSearchNotation("F D L'"),videoClassicSnapshot('yellow-cross-line').moves),'moves must be adjacent and ordered');
 assert(!videoSearchMoveMatch(videoSearchNotation("F2 L"),videoClassicSnapshot('yellow-cross-line').moves),'quarter and half turns are distinct');
}
{
 const prev={total:10,scenes:[
  {kind:'guide',key:'x',index:0,start:0,end:3},
  {kind:'move',key:'R',index:0,start:3,end:7,viewDuration:.5,turnStart:1,turnDuration:1},
  {kind:'guide',key:'x',index:0,start:7,end:10}
 ]};
 const next={total:16,scenes:[
  {kind:'guide',key:'x',index:0,start:0,end:6},
  {kind:'move',key:'R',index:0,start:6,end:11,viewDuration:.5,turnStart:2,turnDuration:1},
  {kind:'guide',key:'x',index:0,start:11,end:16}
 ]};
 assert(videoVoiceRestoreTime(prev,next,0)===0&&videoVoiceRestoreTime(prev,next,10)===16,'keep exact start or end');
 assert(videoVoiceRestoreTime(prev,next,4.5)===8.5&&videoVoiceRestoreTime(prev,next,6)===10,'keep half-turned or settled cube after revised audio duration');
 assert(videoVoiceRestoreTime(prev,next,8.5)===13.5,'same occurrence even if a voice cue repeats');
}
console.log('Audio score: 16 bars, event bounds, loop and saved preferences passed');
console.log('Quest progression: XP, level, next mission and complete worlds passed');
console.log('Academy: 17 legal training cases, goal predicates, shape recognition and deviation hints passed');
{
 const full=toFacelets(solved()),wrong=[...full];
 [wrong[5],wrong[16]]=[wrong[16],wrong[5]];
 let ex;try{fromFacelets(wrong.join(''))}catch(e){ex=e}
 assert(ex&&same(ex.cubeFacelets,[5,10]),'invalid red/red pair points exactly to the U/R edge');
 const duplicates=[...full];[duplicates[23],duplicates[50]]=[duplicates[50],duplicates[23]];
 try{fromFacelets(duplicates.join(''));throw Error('expected duplicate')}catch(e){assert(e.message.includes('cùng cặp màu')&&same(e.cubeFacelets,[23,12,48,14]),'both ambiguous copies are shown, not guessed')}
 const bad=[...full];[bad[5],bad[10]]=[bad[10],bad[5]];
 try{fromFacelets(bad.join(''));throw Error('expected edge flip')}catch(e){assert(e.message.includes('Chiều lật')&&same(e.cubeFacelets,[]),'impossible edge orientation never guesses one tile')}
}
{
 const wrong='UUUUUULLDFBBFRRFRRDFFDFFRRRRRUDDBDDBFFDLLDLLBLLLUBBUBB';
 const legal='UUUUUULLDFBBFRRFRRFFRFFRDDRRRUDDBDDBFFDLLDLLBLLLUBBUBB';
 const r=paintOrientationSuggestion(wrong);
 assert(r?.face==='F'&&r.quarter===3&&r.before==='DFFDFFRRR'&&r.after==='FFRFFRDDR'&&r.candidate===legal&&r.source===wrong,'unique counterclockwise restoration of the green entry grid');
 assert(isSolved(apply(fromFacelets(r.candidate),["F'","U'","R'"])),'corrected colors match the physical R U F scramble');
 const flipped='UUUUURUUURURRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB';
 assert(!paintOrientationSuggestion(flipped)&&!paintOrientationSuggestion(legal)&&!paintOrientationSuggestion(wrong.slice(1)),'no guess for a flipped edge, legal cube, or incomplete input');
}
console.log('Manual grid orientation can preview an exact single-face correction; no guess on physically flipped edge.')
console.log('Scan completion: real screenshot 54/54 invalid -> review; 40 full/partial transitions passed');
console.log('Live vision: 36 raster images, physical color samples, 30 orientation reconstruction cases passed');
console.log('Animation geometry: 1800 move comparisons, including all six 180-degree moves, passed');
console.log('Quick scan 100 cases; all 24 orientations; inference 100 cases; move verification 100 cases passed');



`;
const testDir=mkdtempSync(join(tmpdir(),'rubic-test-'));
try{const file=join(testDir,'test.mjs');writeFileSync(file,core+'\n'+gameHelper+'\n'+studyHelper+'\n'+voiceBankHelper+'\n'+suite);execFileSync(process.execPath,[file],{stdio:'inherit'});}finally{rmSync(testDir,{recursive:true,force:true});}

