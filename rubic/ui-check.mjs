import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const browser=['google-chrome','chromium','chromium-browser'].find(x=>spawnSync('which',[x]).status===0);
if(!browser)throw Error('Chromium not installed');
const dir=mkdtempSync(join(tmpdir(),'rubic-ui-'));
let proc;let browserLog='';
function launchBrowser(){browserLog='';proc=spawn(browser,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-background-networking','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--remote-debugging-port=0','--user-data-dir='+dir,'about:blank'],{stdio:['ignore','ignore','pipe']});proc.stderr.on('data',b=>{browserLog=(browserLog+b.toString()).slice(-4000)});return proc;}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const assert=(c,m)=>{if(!c)throw Error(m)};
async function until(fn,ms=15000){let end=Date.now()+ms;while(Date.now()<end){try{let v=await fn();if(v)return v}catch{}await sleep(80)}throw Error('Browser condition timed out')}
let ws,server;
try{
 let tabs;
 for(let attempt=1;attempt<=3;attempt++){
  rmSync(join(dir,'DevToolsActivePort'),{force:true});launchBrowser();
  try{
   tabs=await until(async()=>{if(proc.exitCode!==null)return false;const port=readFileSync(join(dir,'DevToolsActivePort'),'utf8').split('\n')[0];if(!port)return false;const r=await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(2000)});const list=await r.json();return list.some(x=>x.type==='page'&&x.webSocketDebuggerUrl)?list:false},45000);
   break;
  }catch(e){console.error('Chromium startup attempt '+attempt+': '+e.message+'\n'+browserLog);proc.kill();await sleep(1200);if(attempt===3)throw Error('Chromium failed to start after 3 attempts');}
 }
 console.log('Chromium ready; running full UI suite');
 ws=new WebSocket(tabs.find(x=>x.type==='page').webSocketDebuggerUrl);
 await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true})});
 let id=0;const pending=new Map(),errors=[];
 ws.addEventListener('message',ev=>{const m=JSON.parse(ev.data);if(m.id){const cb=pending.get(m.id);if(cb){pending.delete(m.id);m.error?cb.reject(Error(m.error.message)):cb.resolve(m.result)}}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text+' '+(m.params.exceptionDetails.exception?.description||''))});
 function send(method,params={}){return new Promise((resolve,reject)=>{let n=++id;pending.set(n,{resolve,reject});ws.send(JSON.stringify({id:n,method,params}))})}
 async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value}
 await send('Page.enable');await send('Runtime.enable');
 await send('Emulation.setTouchEmulationEnabled',{enabled:true,configuration:'mobile'});
 async function viewport(width,height){await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true,screenWidth:width,screenHeight:height});await sleep(150)}
 await viewport(390,600);
 await send('Page.navigate',{url:pathToFileURL(resolve('rubic/public/index.html')).href+'#solve'});
 await until(()=>evaluate("!!document.querySelector('.game-shell')"));
 await evaluate("document.querySelector('[data-action=game-menu]').click()");
 await evaluate("document.querySelector('.game-menu [data-action=shuffle]').click()");
 await evaluate("document.querySelector('.game-calculate').click()");
 await until(()=>evaluate("!!document.querySelector('.game-next')"),30000);
 for(const [w,h] of [[390,600],[320,480],[430,760],[844,390]]){
  await viewport(w,h);
  const state=await evaluate("(()=>{const els=['.game-stage','.game-instruction','.game-strip','.game-dock','[data-action=prev]','.game-next','[data-action=play]'].map(s=>{const e=document.querySelector(s),r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return {s,x:r.x,y:r.y,right:r.right,bottom:r.bottom,w:r.width,h:r.height,hit:e===document.elementFromPoint(x,y)||e.contains(document.elementFromPoint(x,y))}});return {els,w:innerWidth,h:innerHeight,nav:getComputedStyle(document.querySelector('nav')).display,scroll:document.documentElement.scrollHeight,coarse:matchMedia('(pointer:coarse)').matches}})()");
  assert(state.nav==='none','navigation hidden '+w+'x'+h+' '+JSON.stringify(state));
  for(const e of state.els){assert(e.x>=-1&&e.y>=-1&&e.right<=state.w+1&&e.bottom<=state.h+1&&e.w>0&&e.h>0,'viewport bounds '+w+'x'+h+' '+JSON.stringify(e));if(e.s.includes('action')||e.s==='.game-next')assert(e.hit&&e.h>=44,'reachable control '+w+'x'+h+' '+JSON.stringify(e))}
  console.log('Mobile viewport '+w+'x'+h+': cube, formula and all 3 controls visible');
 }
 await viewport(390,600);
 const counter=()=>evaluate("document.querySelector('#solveCount').textContent");
 await evaluate("document.querySelector('.game-next').click()");
 await until(async()=> (await counter()).startsWith('1/'));
 await evaluate("document.querySelector('[data-action=prev]').click()");
 await until(async()=> (await counter()).startsWith('0/'));
 await evaluate("document.querySelector('[data-action=play]').click()");
 await until(async()=> (await counter()).startsWith('1/'));
 await evaluate("document.querySelector('[data-action=play]').click()");
 await sleep(900);
 const paused=await counter();await sleep(850);assert(await counter()===paused,'pause must stop auto advance');
 await evaluate("document.querySelector('[data-action=game-menu]').click()");
 assert(await evaluate("!document.querySelector('.game-menu').hidden"),'menu opens');
 await evaluate("document.querySelector('.game-menu [data-action=restart-solution]').click()");
 assert((await counter()).startsWith('0/'),'restart sequence');
 await evaluate("document.querySelector('.game-top [data-action=home]').click()");
 await until(()=>evaluate("!document.body.classList.contains('game-solve')"));

 await evaluate("document.querySelector('nav [data-action=scan]').click()");
 await until(()=>evaluate("!!document.querySelector('.scan-game')"));
 for(const [w,h] of [[390,600],[320,480],[430,760],[844,390]]){
  await viewport(w,h);
  const state=await evaluate("(()=>{let els=['.scan-stage','.scan-note','#captured','.scan-dock','[data-action=scan-auto]','[data-action=scan-shutter]','.scan-next'].map(s=>{let e=document.querySelector(s),r=e.getBoundingClientRect();return {s,x:r.x,y:r.y,right:r.right,bottom:r.bottom,w:r.width,h:r.height,hit:e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}});return {els,w:innerWidth,h:innerHeight,nav:getComputedStyle(document.querySelector('nav')).display,faces:document.querySelectorAll('#captured .liveface').length}})()");
  assert(state.nav==='none'&&state.faces===6,'scanner layout '+JSON.stringify(state));
  for(const e of state.els){assert(e.x>=-1&&e.y>=-1&&e.right<=state.w+1&&e.bottom<=state.h+1&&e.w>0&&e.h>0,'scanner viewport '+w+'x'+h+' '+JSON.stringify(e));if(e.s.includes('action')||e.s==='.scan-next')assert(e.hit&&e.h>=44,'scanner touch '+JSON.stringify(e))}
  console.log('Scanner viewport '+w+'x'+h+': camera, 6 faces, all 3 controls visible');
 }
 await viewport(390,600);
 await evaluate("document.querySelector('[data-action=scan-auto]').click()");
 assert(await evaluate("document.querySelector('[data-action=scan-auto]').getAttribute('aria-pressed')==='false'"),'auto toggle');
 await evaluate("document.querySelector('[data-action=scan-shutter]').click()");
 await until(()=>evaluate("!!document.querySelector('.scan-stage video').srcObject&&document.querySelector('.scan-stage video').videoWidth>0"));
 await evaluate("window.testScanVideo=document.querySelector('.scan-stage video');window.testScanStream=testScanVideo.srcObject;document.querySelector('[data-action=scan-menu]').click()");
 assert(await evaluate("!document.querySelector('#scanMenu').hidden&&testScanVideo===document.querySelector('.scan-stage video')&&testScanStream===testScanVideo.srcObject"),'menu preserves camera');
 await evaluate("document.querySelector('#scanMenu [data-action=scan-menu]').click()");
 assert(await evaluate("document.querySelector('#scanMenu').hidden"),'scanner menu closes');
 await evaluate("document.querySelector('.scan-next').click()");
 await until(()=>evaluate("!!document.querySelector('#validation')"));
 assert(await evaluate("testScanStream.getTracks().every(t=>t.readyState==='ended')"),'next stops camera');
 console.log('Scanner: auto toggle, fake camera start, menu preserves stream, next to review and camera stop passed');

 await evaluate("document.querySelector('nav [data-action=practice]').click()");
 await until(()=>evaluate("document.querySelectorAll('[data-training-case]').length===17"));
 await evaluate("document.querySelector('[data-training-filter=\"Tầng cuối\"]').click()");
 assert(await evaluate("document.querySelectorAll('[data-training-case]').length===7"),'last layer filter');
 await evaluate("document.querySelector('[data-training-filter=\"Tất cả\"]').click()");
 await evaluate("document.querySelector('[data-training-case=cross-one]').click()");
 for(const [w,h] of [[390,600],[320,480],[430,760],[844,390]]){
  await viewport(w,h);
  const state=await evaluate("(()=>{const a=[...document.querySelectorAll('.training-game .game-stage,.training-target,.formula-strip,.training-turns button,.training-dock button')].map(e=>{let r=e.getBoundingClientRect();return {tag:e.tagName,x:r.x,y:r.y,right:r.right,bottom:r.bottom,w:r.width,h:r.height,hit:e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}});return {a,w:innerWidth,h:innerHeight}})()");
  for(const e of state.a){assert(e.x>=-1&&e.y>=-1&&e.right<=state.w+1&&e.bottom<=state.h+1&&e.w>0&&e.h>0,'training bounds '+w+'x'+h+' '+JSON.stringify(e));if(e.tag==='BUTTON')assert(e.hit&&e.h>=44,'training reach '+JSON.stringify(e))}
  console.log('Training viewport '+w+'x'+h+' passed');
 }
 await viewport(390,600);

 assert(await evaluate("document.querySelectorAll('.cube .face-letter').length===6"),'six center labels');
 assert(await evaluate("[...document.querySelectorAll('.cube .face-letter')].map(e=>e.textContent).sort().join('')==='BDFLRU'"),'center labels match axes');
 assert(await evaluate("document.querySelector('[data-action=training-view-lock]').getAttribute('aria-pressed')==='true'"),'canonical view locked');
 await evaluate("document.querySelector('[data-action=training-view-lock]').click()");
 assert(await evaluate("document.querySelector('[data-action=training-view-lock]').getAttribute('aria-pressed')==='false'"),'inspect view unlocked');
 await evaluate("document.querySelector('[data-action=training-view-reset]').click()");
 assert(await evaluate("document.querySelector('.cube').style.transform==='rotateX(-24deg) rotateY(-34deg)'"),'canonical reset');

 assert(await evaluate("document.querySelector('.formula-chip.current').textContent==='F2'&&document.querySelector('.training-turns .formula-next').textContent==='F2'"),'formula visible by default');
 await evaluate("document.querySelector('[data-action=training-formula-toggle]').click()");
 assert(await evaluate("!document.querySelector('.formula-strip')&&!document.querySelector('.training-turns .formula-next')"),'memorization mode hides hints');
 await evaluate("document.querySelector('[data-action=training-formula-toggle]').click()");
 await evaluate("document.querySelector('[data-training-move=R]').click()");
 await until(()=>evaluate("document.querySelector('.formula-status').classList.contains('deviation')"));
 assert(await evaluate("document.querySelector('.training-turns .formula-next').textContent==='R′'"),'wrong move recovery highlighted');
 await evaluate("document.querySelector('.training-turns .formula-next').click()");
 await until(()=>evaluate("document.querySelector('.formula-chip.current')?.textContent==='F2'"));
 await evaluate("document.querySelector('[data-action=training-reset]').click()");
 await evaluate("document.querySelector('[data-action=training-hint]').click()");
 assert(await evaluate("document.querySelector('.training-target').textContent.includes('F2')"),'hint correct');
 await evaluate("document.querySelector('[data-training-move=F2]').click()");
 await until(()=>evaluate("!!document.querySelector('[data-action=training-next]')"));
 assert(await evaluate("JSON.parse(localStorage.getItem('rubic-training-v1'))['cross-one'].moves===1"),'completion saved');
 await evaluate("document.querySelector('[data-action=training-next]').click()");
 await evaluate("document.querySelector('[data-training-move=F2]').click()");
 await until(()=>evaluate("document.querySelector('.game-counter').textContent==='1 bước'"));
 assert(await evaluate("document.querySelector('.formula-chip.past')?.textContent==='F2'&&document.querySelector('.formula-chip.current')?.textContent==='R2'"),'formula advances after actual move');
 await evaluate("document.querySelector('[data-action=training-undo]').click()");
 await until(()=>evaluate("document.querySelector('.game-counter').textContent==='0 bước'"));
 await evaluate("document.querySelector('[data-action=training-back]').click()");
 assert(await evaluate("document.querySelector('[data-training-case=cross-one]').textContent.includes('Kỷ lục')"),'record on catalog');
 console.log('Training UI: 17 cards, filter, hint, real move completion, undo, next and saved progress passed');

 await evaluate("document.querySelector('nav [data-action=home]').click()");
 await until(()=>evaluate("!!document.querySelector('.quest-hero')"));
 assert(await evaluate("document.querySelector('.academy-level').textContent.includes('100 XP')"),'quest XP from record');
 await evaluate("document.querySelector('.quest-play').click()");
 await until(()=>evaluate("!!document.querySelector('.training-game')"));
 await evaluate("document.querySelector('[data-action=training-back]').click()");
 await until(()=>evaluate("!!document.querySelector('.quest-hero')"));
 await evaluate("document.querySelector('[data-world=\"2\"]').click()");
 await until(()=>evaluate("document.querySelectorAll('.quest-node').length===17"));
 await evaluate("document.querySelector('nav [data-action=profile]').click()");
 await until(()=>evaluate("!!document.querySelector('.academy-score')"));
 assert(await evaluate("document.querySelector('.academy-score').textContent.includes('100')"),'profile progress');
 await evaluate("document.querySelector('nav [data-action=learn]').click()");
 await until(()=>evaluate("!!document.querySelector('.academy-reference')"));
 await evaluate("document.querySelector('.academy-reference').click()");
 await until(()=>evaluate("document.querySelectorAll('[data-lesson]').length===9"));
 
 await evaluate("document.querySelector('[data-lesson=\"0\"]').click()");
 await until(()=>evaluate("!!document.querySelector('.guide-game')"));
 await evaluate("document.querySelector('[data-action=lesson-next]').click()");
 await until(()=>evaluate("document.querySelector('.game-counter').textContent==='1/4'"));
 await evaluate("document.querySelector('[data-action=lesson-prev]').click()");
 await until(()=>evaluate("document.querySelector('.game-counter').textContent==='0/4'"));
 await evaluate("document.querySelector('[data-action=guide]').click()");
 await until(()=>evaluate("!!document.querySelector('[data-lesson]')"));
 await evaluate("document.querySelector('nav [data-action=home]').click()");
 await until(()=>evaluate("!!document.querySelector('.quest-hero')"));
 await evaluate("document.querySelector('[data-action=training-free]').click()");
 await until(()=>evaluate("!!document.querySelector('.free-game')"));
 await evaluate("window.oldFreeCube=document.querySelector('.free-game .cube');document.querySelector('[data-move=R]').click()");
 await until(()=>evaluate("!window.oldFreeCube.isConnected&&!!document.querySelector('.free-game .cube')"));
 console.log('Quest UI: home resume, chapter map, profile, lesson game and free play passed');

 const audioButton=()=>evaluate("(()=>{let e=document.querySelector('.game-top .music-control')||document.querySelector('header .music-control');let r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,pressed:e.getAttribute('aria-pressed')}})()");
 async function touchAudio(){let p=await audioButton();await send('Input.dispatchMouseEvent',{type:'mousePressed',x:p.x,y:p.y,button:'left',clickCount:1});await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x,y:p.y,button:'left',clickCount:1})}
 assert((await audioButton()).pressed==='true','music on by default');
 await touchAudio();await until(()=>evaluate("document.body.dataset.music==='muted'"));
 assert(await evaluate("JSON.parse(localStorage.getItem('rubic-sound-v2')).music===false"),'music mute persisted');
 await touchAudio();await until(()=>evaluate("document.body.dataset.music==='playing'"));
 await evaluate("document.querySelector('.free-game [data-action=training-list]').click()");
 await until(()=>evaluate("!!document.querySelector('nav [data-action=profile]')&&getComputedStyle(document.querySelector('nav')).display!=='none'"));
 await evaluate("document.querySelector('nav [data-action=profile]').click()");
 await until(()=>evaluate("!!document.querySelector('#soundVolume')"));
 await evaluate("document.querySelector('[data-action=fx-toggle]').click()");
 assert(await evaluate("JSON.parse(localStorage.getItem('rubic-sound-v2')).fx===false"),'fx setting persisted');
 await evaluate("(()=>{let v=document.querySelector('#soundVolume');v.value='25';v.dispatchEvent(new Event('input',{bubbles:true}))})()");
 assert(await evaluate("JSON.parse(localStorage.getItem('rubic-sound-v2')).volume===.25"),'volume setting persisted');
 await evaluate("document.querySelector('header [data-action=music-toggle]').click()");
 await until(()=>evaluate("document.body.dataset.music==='muted'"));
 await send('Page.reload');
 await until(()=>evaluate("document.querySelector('header .music-control')?.getAttribute('aria-pressed')==='false'&&document.querySelector('#soundVolume')?.value==='25'"));
 console.log('Audio UI: trusted gesture starts Web Audio, mute, FX, volume and reload persistence passed');

 await evaluate("document.querySelector('nav [data-action=practice]').click()");
 await until(()=>evaluate("!!document.querySelector('[data-training-case=corner-right]')"));
 await evaluate("document.querySelector('[data-training-case=corner-right]').click()");
 for(const [i,m] of ['R','U','R′'].entries()){
  await evaluate("document.querySelector('[data-training-move=\""+m+"\"]').click()");
  await until(()=>evaluate("document.querySelector('.game-counter').textContent==='"+(i+1)+" bước'"));
 }
 assert(await evaluate("document.querySelector('.formula-head').textContent.includes('3/4')&&document.querySelectorAll('.training-turns button:not(:disabled)').length===18&&!document.querySelector('[data-action=training-next]')&&document.querySelector('.formula-next').textContent==='U′'"),'corner 3/4 all controls active');
 await evaluate("document.querySelector('[data-action=training-check]').click()");
 assert(await evaluate("!document.querySelector('[data-action=training-next]')"),'manual check cannot skip last move');
 await evaluate("document.querySelector('[data-action=training-formula-toggle]').click()");
 assert(await evaluate("document.querySelectorAll('.training-turns button:not(:disabled)').length===18"),'memory mode remains playable');
 await evaluate("document.querySelector('[data-training-move=\"U′\"]').click()");
 await until(()=>evaluate("!!document.querySelector('[data-action=training-next]')"));
 assert(await evaluate("document.querySelector('.formula-head').textContent.includes('4/4')&&JSON.parse(localStorage.getItem('rubic-training-v1'))['corner-right'].formulaComplete===true"),'corner final move completes');
 console.log('Regression: corner 3/4 stays playable, manual check cannot skip, 4/4 completes even with hidden formula');

 await evaluate("document.querySelector('[data-action=training-back]').click()");
 await until(()=>evaluate("getComputedStyle(document.querySelector('nav')).display!=='none'"));
 await evaluate("document.querySelector('nav [data-action=home]').click()");
 await until(()=>evaluate("!!document.querySelector('[data-puzzle-size=\"2\"]')"));
 for(const n of [2,4,5]){
  await evaluate("document.querySelector('[data-puzzle-size=\""+n+"\"]').click()");
  await until(()=>evaluate("document.querySelector('.nx-picker .active')?.textContent.includes('"+n+"×"+n+"')"));
  await evaluate("document.querySelector('[data-nx-action=free]').click()");
  await until(()=>evaluate("document.querySelectorAll('.nx-cubie').length==="+(n*n*n-(n-2)*(n-2)*(n-2))));
  await evaluate("document.querySelector('[data-nx-action=shuffle]').click()");
  if(n>=4){await evaluate("document.querySelector('[data-nx-action=wide]').click()");assert(await evaluate("!!document.querySelector('[data-nx-move=Rw]')"),'wide controls '+n);await evaluate("window.nxOldCube=document.querySelector('.nx-stage .cube');document.querySelector('[data-nx-move=Rw]').click()");await until(()=>evaluate("!window.nxOldCube.isConnected"))}
  await evaluate("document.querySelector('.nx-game [data-action=solve]').click()");
  await until(()=>evaluate("!!document.querySelector('.nx-solver')"));
  await evaluate("document.querySelector('[data-nx-action=calculate]').click()");
  await until(()=>evaluate("!!document.querySelector('[data-nx-action=step]')"),30000);
  await evaluate("document.querySelector('[data-nx-action=step]').click()");
  await until(()=>evaluate("document.querySelector('.nx-solver .game-counter').textContent.startsWith('1/')"));
  await evaluate("document.querySelector('[data-nx-action=prev]').click()");
  await until(()=>evaluate("document.querySelector('.nx-solver .game-counter').textContent.startsWith('0/')"));
  await evaluate("document.querySelector('.nx-solver [data-action=home]').click()");
  await until(()=>evaluate("!!document.querySelector('.nx-picker')"));
  await evaluate("document.querySelector('nav [data-action=scan]').click()");
  await until(()=>evaluate("document.querySelectorAll('.nx-scan .scanframe i').length==="+n*n));
  await evaluate("document.querySelector('[data-nx-action=camera]').click()");
  await until(()=>evaluate("!!document.querySelector('.nx-scan video').srcObject&&document.querySelector('.nx-scan video').videoWidth>0"));
  await evaluate("window.nxTestStream=document.querySelector('.nx-scan video').srcObject;document.querySelector('[data-nx-action=review]').click()");
  await until(()=>evaluate("window.nxTestStream.getTracks().every(t=>t.readyState==='ended')"));
  await until(()=>evaluate("document.querySelectorAll('[data-nx-cell]').length==="+6*n*n));
  await evaluate("document.querySelector('nav [data-action=home]').click()");
  await until(()=>evaluate("!!document.querySelector('.nx-picker')"));
  console.log('Multi UI: '+n+'x'+n+' model, moves, solver, scan and '+6*n*n+'-cell editor passed');
 }
 await evaluate("document.querySelector('[data-puzzle-size=\"3\"]').click()");
 await until(()=>evaluate("!!document.querySelector('.quest-hero')&&document.querySelector('.nx-picker .active').textContent.includes('3×3')"));

 // Real audio fetch and real video export over localhost, using the existing UI.
 server=createServer((req,res)=>{
  try{const url=new URL(req.url,'http://localhost'),p=url.pathname==='/'?'index.html':url.pathname.slice(1);if(!/^(index\.html|video-audio\/[A-Za-z0-9-]+\.mp3)$/.test(p)){res.writeHead(404);res.end();return}const data=readFileSync(resolve('rubic/public',p));res.writeHead(200,{'Content-Type':p.endsWith('.mp3')?'audio/mpeg':'text/html; charset=utf-8'});res.end(data)}catch{res.writeHead(404);res.end()}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 await send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/#home'});
 await until(()=>evaluate("!!document.querySelector('[data-puzzle-size=\"2\"]')"));
 await evaluate("document.querySelector('[data-puzzle-size=\"2\"]').click()");
 await until(()=>evaluate("!!document.querySelector('[data-nx-action=free]')"));
 await evaluate("document.querySelector('[data-nx-action=free]').click()");
 await until(()=>evaluate("!!document.querySelector('.nx-game [data-nx-move=R]')"));
 await evaluate("window.vtOld=document.querySelector('.nx-stage .cube');document.querySelector('[data-nx-move=R]').click()");
 await until(()=>evaluate("!window.vtOld.isConnected"));
 await evaluate("document.querySelector('.nx-game [data-action=solve]').click()");
 await until(()=>evaluate("!!document.querySelector('[data-nx-action=calculate]')"));
 await evaluate("document.querySelector('[data-nx-action=calculate]').click()");
 await until(()=>evaluate("!!document.querySelector('[data-vt=open]')"),30000);
 async function clickTrusted(selector){const p=await evaluate("(()=>{let r=document.querySelector("+JSON.stringify(selector)+").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");await send('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',clickCount:1});await send('Input.dispatchMouseEvent',{type:'mouseReleased',...p,button:'left',clickCount:1})}
 await clickTrusted('[data-vt=open]');
 await until(()=>evaluate("!!document.querySelector('#vtExport')&&!document.querySelector('#vtExport').disabled&&document.querySelector('#vtToggle').textContent.includes('Tạm dừng')"),30000);
 await evaluate("document.querySelector('#vtToggle').click()");
 await evaluate("document.querySelector('[data-vt=next]').click()");
 assert(await evaluate("document.querySelector('#vtStep').textContent==='Bước 0/1'&&document.querySelector('#videoCanvas').width===720"),'video step and canvas');
 await evaluate("(()=>{let el=document.querySelector('#vtSeek');el.value=el.max;el.dispatchEvent(new Event('input',{bubbles:true}))})()");
 assert(await evaluate("document.querySelector('#vtStep').textContent==='Bước 1/1'"),'deterministic seek to solved');
 await clickTrusted('#vtExport');
 await until(()=>evaluate("!document.querySelector('#vtDownload').hidden"),120000);
 const result=await evaluate("(async()=>{let r=await fetch(document.querySelector('#vtDownload').href),b=await r.blob(),a=new Uint8Array(await b.arrayBuffer());let s='';for(let i=0;i<a.length;i+=32768)s+=String.fromCharCode(...a.subarray(i,i+32768));return {base64:btoa(s),type:b.type}})()");
 const file=join(dir,result.type.includes('mp4')?'test-export.mp4':'test-export.webm');writeFileSync(file,Buffer.from(result.base64,'base64'));
 const probe=spawnSync('ffprobe',['-v','error','-show_entries','stream=codec_type,width,height','-show_entries','format=duration','-of','json',file],{encoding:'utf8'});assert(probe.status===0,'export ffprobe '+probe.stderr);
 const meta=JSON.parse(probe.stdout);assert(meta.streams.some(s=>s.codec_type==='video'&&s.width===720&&s.height===1280)&&meta.streams.some(s=>s.codec_type==='audio')&&+meta.format.duration>5,'real export video+audio '+JSON.stringify(meta));
 const vol=spawnSync('ffmpeg',['-hide_banner','-i',file,'-vn','-af','volumedetect','-f','null','-'],{encoding:'utf8'});const peak=vol.stderr.match(/max_volume:\s*(-?[\d.]+)\s*dB/);assert(peak&&+peak[1]>-40,'recording must contain audible narration');
 console.log('Smart Video export: real '+result.type+'; '+meta.format.duration+' s; 720x1280; both tracks; peak '+peak[1]+' dB');
 await evaluate("document.querySelector('[data-vt=sync]').click()");
 await until(()=>evaluate("!!document.querySelector('.nx-solver')&&document.querySelector('.nx-solver .game-counter').textContent==='1/1'"));
 console.log('Smart Video: actual solver snapshot, autoplay, seek, audio, export and sync back passed');

 assert(!errors.length,'browser JS errors: '+errors.join('; '));
 console.log('Mobile UI: next, previous, autoplay pause, restart and exit passed');
}finally{server?.close();ws?.close();proc?.kill();await sleep(200);try{rmSync(dir,{recursive:true,force:true})}catch{}}
