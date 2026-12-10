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
function launchBrowser(){browserLog='';proc=spawn(browser,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-first-run','--no-default-browser-check','--disable-background-networking','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--remote-debugging-port=0','--user-data-dir='+dir,'about:blank'],{stdio:['ignore','ignore','pipe']});proc.stderr.on('data',b=>{browserLog=(browserLog+b.toString()).slice(-4000)});return proc;}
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
 // Run the full export flow against the deployed preview, not mocked audio.
 const production=!!process.env.RUBIC_PRODUCTION_URL;
 const target=new URL(process.env.RUBIC_PRODUCTION_URL||process.env.RUBIC_PREVIEW_URL||'');
 assert(target.protocol==='https:'&&(production?target.hostname==='rubic.aiautotool.com':/^rubic-v41-preview\.[a-z0-9-]+\.workers\.dev$/.test(target.hostname)),'Only the selected Rubic host may be exercised');
 target.hash='home';
 const mp3Responses=[];
 await send('Network.enable');
 ws.addEventListener('message',ev=>{const m=JSON.parse(ev.data);if(m.method==='Network.responseReceived'&&m.params.response.url.includes('/voice-bank/')&&m.params.response.url.includes('.mp3'))mp3Responses.push(m.params.response)});
 // Deterministic foreground lifecycle check, independent of whether this CI display can sleep.
 await send('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{
  window.rubicWakeTrace=[];let visibility=null;
  const read=Object.getOwnPropertyDescriptor(Document.prototype,'visibilityState').get;
  Object.defineProperty(document,'visibilityState',{configurable:true,get(){return visibility??read.call(document)}});
  window.rubicSetVisible=show=>{visibility=show?'visible':'hidden';document.dispatchEvent(new Event('visibilitychange'))};
  Object.defineProperty(navigator,'wakeLock',{configurable:true,value:{async request(kind){
   window.rubicWakeTrace.push(kind);const token=new EventTarget();
   token.released=false;token.release=async()=>{if(!token.released){token.released=true;window.rubicWakeTrace.push('release');token.dispatchEvent(new Event('release'))}};
   return token;
  }}});
 })()`});
 // Preserve independent coverage of the optional Follow Face mode before testing the new default.
 await send('Page.addScriptToEvaluateOnNewDocument',{source:"try{localStorage.setItem('rubic-guide-camera','follow')}catch{}"});
 await send('Page.navigate',{url:target.href});
 if(process.env.RUBIC_EXPECTED_RELEASE)await until(()=>evaluate("document.querySelector('meta[name=rubic-release]')?.content==="+JSON.stringify(process.env.RUBIC_EXPECTED_RELEASE)),25000);
 await until(()=>evaluate("!!document.querySelector('[data-puzzle-size=\"2\"]')"));
 async function clickTrusted(selector){await until(()=>evaluate('!!document.querySelector('+JSON.stringify(selector)+')'));const p=await evaluate("(()=>{let r=document.querySelector("+JSON.stringify(selector)+");r.scrollIntoView({block:'center'});r=r.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");await send('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',clickCount:1});await send('Input.dispatchMouseEvent',{type:'mouseReleased',...p,button:'left',clickCount:1})}

 await until(()=>evaluate("document.documentElement.dataset.wakeStatus==='on'"));
 assert(await evaluate("rubicWakeTrace.join(',')==='screen'"),'foreground default acquires exactly one screen lock');
 await evaluate("rubicSetVisible(false)");
 await until(()=>evaluate("document.documentElement.dataset.wakeStatus==='hidden'"));
 assert(await evaluate("rubicWakeTrace.join(',')==='screen,release'"),'hiding app releases it');
 await evaluate("rubicSetVisible(true)");
 await until(()=>evaluate("document.documentElement.dataset.wakeStatus==='on'"));
 await clickTrusted('[data-action=profile]');
 await until(()=>evaluate("document.querySelector('#rubicWakeToggle')?.getAttribute('aria-pressed')==='true'"));
 await clickTrusted('#rubicWakeToggle');
 await until(()=>evaluate("document.documentElement.dataset.wakeStatus==='off'"));
 assert(await evaluate("localStorage.getItem('rubic-keep-screen-on')==='off'&&rubicWakeTrace.join(',')==='screen,release,screen,release'"),'off saves preference and releases immediately');
 await clickTrusted('#rubicWakeToggle');
 await until(()=>evaluate("document.documentElement.dataset.wakeStatus==='on'"));
 await evaluate("dispatchEvent(new Event('pagehide'))");
 await until(()=>evaluate("document.documentElement.dataset.wakeStatus==='hidden'"));
 await evaluate("dispatchEvent(new Event('pageshow'))");
 await until(()=>evaluate("document.documentElement.dataset.wakeStatus==='on'"));
 assert(await evaluate("rubicWakeTrace.join(',')==='screen,release,screen,release,screen,release,screen'"),'page restored reacquires once');
 await clickTrusted('[data-action=home]');
 await until(()=>evaluate("!!document.querySelector('.home-video')"));
 const hero='[data-vt=library]';
 assert(await evaluate("(()=>{const a=document.querySelector('.home-video'),q=document.querySelector('.quest-hero');return !!a&&!!q&&a.getBoundingClientRect().top<q.getBoundingClientRect().top&&a.querySelector('button').getBoundingClientRect().bottom<=600})()"),'video library is the first playable option on phone');
 if(process.env.RUNNER_TEMP){
  const screenshot=await send('Page.captureScreenshot',{format:'png'});
  writeFileSync(resolve(process.env.RUNNER_TEMP,'rubic-v41-mesh-video-home.png'),Buffer.from(screenshot.data,'base64'));
 }
 await clickTrusted(hero);
 await until(()=>evaluate("location.hash==='#video-lessons'&&document.querySelectorAll('[data-classic-id]').length===15"));
 if(process.env.RUNNER_TEMP){
  const screenshot=await send('Page.captureScreenshot',{format:'png'});
  writeFileSync(resolve(process.env.RUNNER_TEMP,'rubic-v41-mesh-video-library.png'),Buffer.from(screenshot.data,'base64'));
 }
 assert(await evaluate("!!document.querySelector('.video-library-own [data-action=scan]')&&!!document.querySelector('.video-library-own [data-action=edit]')"),'original scan and manual color routes accessible from library');


 const lessonLengths=()=>evaluate("[...document.querySelectorAll('.video-lesson-tile')].map(e=>[e.dataset.classicId||e.dataset.errorId,Number(e.dataset.lessonMoves),e.querySelector('.video-lesson-length').textContent])");
 const allLengths=await lessonLengths();
 assert(allLengths.length===20&&allLengths.every(([id,n,label])=>n>=1&&label===n+' nước xoay'),'all twenty real lesson lengths are visible and valid');
 assert(allLengths.some(([id,n])=>id==='white-check-a'&&n===1)&&allLengths.some(([id,n])=>id==='yellow-l-orient'&&n===7),'exact unusual one- and seven-move lesson lengths');
 await clickTrusted('[data-show-short=true]');
 const shortLengths=await lessonLengths();
 assert(JSON.stringify(shortLengths)===JSON.stringify(allLengths.filter(([,n])=>n<=4)),'short mode preserves the correct groups and filters every lesson');
 assert(shortLengths.some(([id])=>id==='white-cross')&&shortLengths.some(([id])=>id==='white-layer')&&shortLengths.length<allLengths.length,'short mode includes first beginner foundations but not full library '+JSON.stringify(shortLengths));
 assert(await evaluate("document.activeElement.dataset.showShort==='true'&&document.activeElement.getAttribute('aria-pressed')==='true'&&document.querySelector('#videoLengthCount').textContent.includes('/ 20 bài')"),'filter remains focused and announces result');
 await clickTrusted('[data-show-short=false]');
 assert(JSON.stringify(await lessonLengths())===JSON.stringify(allLengths),'all mode restores original curriculum order');
 console.log('Video library lengths: '+JSON.stringify(allLengths.map(x=>x.slice(0,2)))+'; exact short filter, accessible state and curriculum order verified');

 await clickTrusted('.video-library a[href="#turn-drill"]');
 const getTurn=()=>evaluate("(()=>{const q=document.querySelector('#turnDrillQuestion'),v=q?.querySelector('svg');return q?{round:+q.dataset.round,result:q.dataset.result,before:v.dataset.before,after:v.dataset.after,angle:+v.querySelector('g').dataset.angle,text:q.textContent}:null})()");
 await until(async()=>(await getTurn())?.round===0);
 let d=await getTurn();assert(d.text.includes('R′')&&d.text.includes('mặt phải'),'first question identifies notation and physical face');
 await clickTrusted('[data-turn-answer="90"]');
 d=await getTurn();assert(d.result==='retry'&&d.angle===0&&d.after===''&&d.text.includes('Dấu ′'),'wrong answer gives a hint and does not turn the face');
 const correct=[-90,90,180,90,-90,180];
 function rotatedFace(face,angle){return [...face].reduce((out,c,i)=>{const x=i%3,y=Math.floor(i/3);out[angle===90?x*3+2-y:angle===-90?(2-x)*3+y:8-i]=c;return out},[]).join('')}
 for(let i=0;i<correct.length;i++){
  await clickTrusted('[data-turn-answer="'+correct[i]+'"]');
  d=await getTurn();
  assert(d.round===i&&d.result==='correct'&&d.angle===correct[i]&&d.before!==d.after&&d.after===rotatedFace(d.before,d.angle),'display matches actual Rubik permutation on every face '+JSON.stringify(d));
  if(i===0){
   await until(()=>evaluate("document.querySelector('#turnDemoFace')?.style.transform==='rotate(-90deg)'"));
   await clickTrusted('[data-turn-command="replay"]');
   await until(()=>evaluate("document.querySelector('#turnDemoFace')?.style.transform==='rotate(-90deg)'"));
  }
  if(i===3||i===5)assert(d.text.includes('nhìn trực diện')||d.text.includes('hướng về bạn'),'rear and bottom have face-on setup');
  await clickTrusted('[data-turn-command="next"]');
 }
 await until(()=>evaluate("document.querySelector('.turn-drill h2')?.textContent.startsWith('5/6 đúng ngay lần đầu')"));
 await clickTrusted('[data-turn-command="restart"]');
 await until(async()=>(await getTurn())?.result==='waiting');
 assert((await getTurn()).text.includes('0 đúng lần đầu'),'restart clears score');
 await clickTrusted('.turn-drill a[href="#video-lessons"]');
 await until(()=>evaluate("location.hash==='#video-lessons'&&document.querySelectorAll('[data-classic-id]').length===15"));
 console.log('Turn notation: all 6 face snapshots match the animated angles; wrong answer does not move the face, score and retry verified on phone width');

 await clickTrusted('[data-classic-id=middle]');
 await until(()=>evaluate("document.querySelector('#vtStatus')?.textContent.includes('Hải Đăng')"));
 if(await evaluate("document.querySelector('#vtToggle').textContent.includes('Tạm dừng')"))await clickTrusted('#vtToggle');


 const dockLayout=()=>evaluate(`(()=>{
  const dock=document.querySelector('.vt-controls'),canvas=document.querySelector('#videoCanvas'),play=document.querySelector('#vtToggle'),exp=document.querySelector('#vtExport');
  const bounds=e=>{const r=e.getBoundingClientRect();return {top:r.top,bottom:r.bottom,height:r.height,x:r.x,width:r.width}};
  const clickable=e=>{const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return e.contains(document.elementFromPoint(x,y))};
  dock.scrollTop=0;const initial={video:bounds(canvas),play:bounds(play),dock:bounds(dock),window:innerHeight,playVisible:clickable(play)};
  dock.scrollTop=dock.scrollHeight;const atBottom={scroll:dock.scrollTop,play:bounds(play),playVisible:clickable(play),exportVisible:clickable(exp),export:bounds(exp)};
  dock.scrollTop=0;
  return {initial,atBottom};
 })()`);
 const phoneLayout=await dockLayout();
 assert(phoneLayout.initial.video.height>=250&&phoneLayout.initial.playVisible&&phoneLayout.initial.play.height>=44&&phoneLayout.initial.dock.bottom<=600,'portrait keeps the 3D stage and primary control visible: '+JSON.stringify(phoneLayout));
 assert(phoneLayout.atBottom.scroll>60&&phoneLayout.atBottom.playVisible&&phoneLayout.atBottom.exportVisible,'play stays pinned and export is clickable after scrolling: '+JSON.stringify(phoneLayout.atBottom));
 await viewport(844,390);
 const wideLayout=await dockLayout();
 assert(wideLayout.initial.video.height>260&&wideLayout.initial.playVisible&&wideLayout.initial.video.x<wideLayout.initial.dock.x&&wideLayout.initial.dock.bottom<=390,'landscape places video and controls side by side: '+JSON.stringify(wideLayout));
 await viewport(390,600);
 console.log('Video phone layout: portrait height '+phoneLayout.initial.video.height.toFixed(1)+'px, buttons and real export reachable, landscape height '+wideLayout.initial.video.height.toFixed(1)+'px side by side.');

 assert(await evaluate("document.querySelector('#vtCaptionPanel').hidden&&document.querySelector('#vtCaptionToggle').getAttribute('aria-pressed')==='false'"),'text captions are opt-in');
 await clickTrusted('#vtCaptionToggle');
 assert(await evaluate("!document.querySelector('#vtCaptionPanel').hidden&&document.querySelector('#vtCaptionToggle').getAttribute('aria-pressed')==='true'&&document.querySelector('#vtCaptionLine').getAttribute('aria-live')==='polite'"),'text is visible and accessible');
 await clickTrusted('#vtMute');
 const captionTest=await evaluate(`(()=>{
  const p=document.querySelector('#vtCaptionPanel'),line=document.querySelector('#vtCaptionLine'),seek=document.querySelector('#vtSeek'),sel=document.querySelector('#vtChapters'),canvas=document.querySelector('#videoCanvas');
  seek.value=0;seek.dispatchEvent(new Event('input',{bubbles:true}));const intro=line.textContent;
  sel.value='middle';sel.dispatchEvent(new Event('change',{bubbles:true}));const chapter=line.textContent;
  const font=parseFloat(getComputedStyle(line).fontSize),bounds=p.getBoundingClientRect(),video=canvas.getBoundingClientRect(),toggle=document.querySelector('#vtCaptionToggle').getBoundingClientRect();
  return {intro,chapter,font,y:bounds.top,videoBottom:video.bottom,videoHeight:video.height,right:bounds.right,toggleWidth:toggle.width,transport:document.querySelector('.vt-transport').getBoundingClientRect().bottom,saved:localStorage.getItem('rubic-video-caption-text')};
 })()`);
 assert(captionTest.intro.includes('Tầng trắng đã xong rồi')&&captionTest.chapter!==captionTest.intro&&captionTest.chapter.toLowerCase().includes('tầng giữa'),'caption follows exact seek position while muted');
 assert(captionTest.font>=16&&captionTest.videoHeight>130&&captionTest.transport<=600&&captionTest.y>=captionTest.videoBottom&&captionTest.right<=390&&captionTest.toggleWidth>=44&&captionTest.saved==='on','caption and playback controls fit around a visible 3D video on a phone '+JSON.stringify(captionTest));
 await clickTrusted('#vtMute');

 const mid=await evaluate(`(()=>{
  const p=document.querySelector('#vtChapters'),seek=document.querySelector('#vtSeek'),c=document.querySelector('#videoCanvas');
  p.value='middle';p.dispatchEvent(new Event('change',{bubbles:true}));
  const offset=+seek.value;
  seek.value=offset+1.4;seek.dispatchEvent(new Event('input',{bubbles:true}));
  const y=Math.round(c.height*780/1280),x=i=>Math.round(c.width*i/720);
  const color=i=>Array.from(c.getContext('2d').getImageData(x(i),y,1,1).data.slice(0,3));
  const result={pair:c.dataset.middleEdge,target:c.dataset.middleTarget,outlined:c.dataset.middleOutlined,direction:c.dataset.middleDirection,anchor:c.dataset.middleAnchor,colors:[color(77),color(115)],time:+seek.value,png:c.toDataURL('image/png').split(',')[1]};
  seek.value=0;seek.dispatchEvent(new Event('input',{bubbles:true}));result.noOpenerMark=!c.dataset.middleEdge;
  return result;
 })()`);
 assert(mid.pair==='LF'&&mid.target==='FL'&&mid.outlined==='D1,F7'&&mid.direction==='left'&&mid.anchor==='F'&&mid.noOpenerMark,'verifiable middle stickers and only during guide '+JSON.stringify({...mid,png:undefined}));
 assert(mid.colors[0][0]>220&&mid.colors[0][1]>100&&mid.colors[0][2]<100&&mid.colors[1][0]<85&&mid.colors[1][1]>150,'draws actual orange and green chips');
 if(process.env.RUNNER_TEMP)writeFileSync(resolve(process.env.RUNNER_TEMP,'rubic-v41-mesh-middle-edge.png'),Buffer.from(mid.png,'base64'));
 assert(mp3Responses.some(x=>x.status===200&&/teach-middle-[ab]\.mp3/.test(x.url)),'retains real middle-edge narration');
 console.log('Middle lesson: actual orange and green edge, outlined both stickers, targets matching centers at '+mid.time+' s');
 await clickTrusted('[data-vt=back]');
 await until(()=>evaluate("location.hash==='#video-lessons'&&!!document.querySelector('[data-classic-id=fish-mirror]')"));

 await clickTrusted('[data-classic-id=middle-right]');
 await until(()=>evaluate("document.querySelector('#vtStatus')?.textContent.includes('Hải Đăng')"));
 if(await evaluate("document.querySelector('#vtToggle').textContent.includes('Tạm dừng')"))await clickTrusted('#vtToggle');

 assert(await evaluate("!document.querySelector('#vtCaptionPanel').hidden&&document.querySelector('#vtCaptionLine').textContent.length>30"),'the selection follows to another video');
 await clickTrusted('#vtCaptionToggle');
 assert(await evaluate("document.querySelector('#vtCaptionPanel').hidden&&localStorage.getItem('rubic-video-caption-text')==='off'"),'turning captions off restores more space and persists');
 console.log('Video captions: text follows chapter seek when muted, stays visibly below 3D, persists across lessons and can be turned off');

 const mirror=await evaluate(`(()=>{
  const p=document.querySelector('#vtChapters'),seek=document.querySelector('#vtSeek'),c=document.querySelector('#videoCanvas');
  p.value='middle';p.dispatchEvent(new Event('change',{bubbles:true}));
  seek.value=+seek.value+1.4;seek.dispatchEvent(new Event('input',{bubbles:true}));
  const color=x=>Array.from(c.getContext('2d').getImageData(Math.round(c.width*x/720),Math.round(c.height*780/1280),1,1).data.slice(0,3));
  return {pair:c.dataset.middleEdge,target:c.dataset.middleTarget,outlined:c.dataset.middleOutlined,direction:c.dataset.middleDirection,anchor:c.dataset.middleAnchor,chips:[color(77),color(115)],png:c.toDataURL('image/png').split(',')[1]};
 })()`);
 assert(mirror.pair==='RF'&&mirror.target==='FR'&&mirror.outlined==='D1,F7'&&mirror.direction==='right'&&mirror.anchor==='F','mirror highlights the real red and green on the same face orientation '+JSON.stringify({...mirror,png:undefined}));
 assert(mirror.chips[0][0]>220&&mirror.chips[0][1]<110&&mirror.chips[1][1]>150,'the actual render has red and green, not the original orange');
 assert(mp3Responses.some(x=>x.status===200&&/story-coach-open\.mp3/.test(x.url)),'mirrored lesson uses real coach introduction');
 if(process.env.RUNNER_TEMP)writeFileSync(resolve(process.env.RUNNER_TEMP,'rubic-v41-mesh-middle-right.png'),Buffer.from(mirror.png,'base64'));
 console.log('Middle mirror: same green anchor, actual red/green edge, right destination; real narration loaded.');

 await clickTrusted('#vtStory');
 await until(()=>evaluate("document.querySelector('.vt-top small').textContent.includes('Thử thách 3 giây')&&!document.querySelector('#vtStory')?.disabled"),45000);
 if(await evaluate("document.querySelector('#vtToggle').textContent.includes('Tạm dừng')"))await clickTrusted('#vtToggle');
 const quizMirror=await evaluate(`(()=>{
  const p=document.querySelector('#vtChapters'),seek=document.querySelector('#vtSeek'),c=document.querySelector('#videoCanvas');
  p.value='middle';p.dispatchEvent(new Event('change',{bubbles:true}));const t=+seek.value;
  const at=time=>{seek.value=time;seek.dispatchEvent(new Event('input',{bubbles:true}));return {
    phase:c.dataset.videoQuiz,answer:c.dataset.videoQuizAnswer,choices:c.dataset.videoQuizChoices,countdown:c.dataset.videoCountdown,view:c.dataset.videoView,
    questionOutline:c.dataset.middleQuestionOutlined,target:c.dataset.middleTarget,direction:c.dataset.middleDirection,
    step:document.querySelector('#vtStep').textContent,png:c.toDataURL('image/png').split(',')[1]};};
  return {question:at(t-.20),reveal:at(t+.18),later:at(t+2.4),t};
 })()`);
 const {question:guess,reveal:found,later}=quizMirror;
 assert(guess.phase==='question'&&guess.answer===''&&guess.choices==='Khe trái|Khe phải'&&guess.countdown==='1'&&guess.questionOutline==='D1,F7'&&!guess.target&&!guess.direction,'real source marked on question without visible answer');
 assert(found.phase==='reveal'&&found.answer==='Khe phải'&&found.target==='FR'&&found.direction==='right'&&found.view===guess.view&&guess.step===found.step,'same position and cube, actual right fork revealed');
 assert(!later.phase&&later.target==='FR'&&later.step===guess.step,'after the reveal still shows two true destination colors');
 assert(mp3Responses.some(x=>x.status===200&&/story-open-middle\.mp3/.test(x.url)),'middle question uses real narrator audio');
 if(process.env.RUNNER_TEMP){
   writeFileSync(resolve(process.env.RUNNER_TEMP,'rubic-v41-mesh-middle-guess.png'),Buffer.from(guess.png,'base64'));
   writeFileSync(resolve(process.env.RUNNER_TEMP,'rubic-v41-mesh-middle-reveal.png'),Buffer.from(found.png,'base64'));
 }
 console.log('Middle quiz: source only at '+(quizMirror.t-.2).toFixed(2)+' s, right answer plus matching centers on same cube at '+(quizMirror.t+.18).toFixed(2)+' s');

 await clickTrusted('[data-vt=back]');
 await until(()=>evaluate("location.hash==='#video-lessons'&&!!document.querySelector('[data-classic-id=middle-right]')"));

 await clickTrusted('[data-classic-id=last-permutation]');
 await until(()=>evaluate("document.querySelector('#vtStatus')?.textContent.includes('Hải Đăng')"));
 if(await evaluate("document.querySelector('#vtToggle').textContent.includes('Tạm dừng')"))await clickTrusted('#vtToggle');
 const pllCue=await evaluate(`(()=>{
  const p=document.querySelector('#vtChapters'),seek=document.querySelector('#vtSeek'),c=document.querySelector('#videoCanvas');
  const at=t=>{seek.value=t;seek.dispatchEvent(new Event('input',{bubbles:true}));return {count:c.dataset.pllMatches,rows:c.dataset.pllRows,view:c.dataset.videoView,outline:c.dataset.pllOutlined||'',spoken:document.querySelector('#vtPllStatus').textContent,png:c.toDataURL('image/png').split(',')[1]}};
  const opening=at(0).count;
  p.value='last-permutation';p.dispatchEvent(new Event('change',{bubbles:true}));
  const guideTime=+seek.value+1.35,start=at(guideTime),endTime=+seek.max-.07,end=at(endTime);
  return {opening,start,end,guideTime,endTime};
 })()`);
 assert(!pllCue.opening&&pllCue.start.count==='1/4'&&pllCue.start.rows==='FLF,RFR,BBB,LRL'&&pllCue.start.outline==='F7,R7','PLL shows real nonmatching stickers with one side fixed');
 assert(pllCue.end.count==='4/4'&&pllCue.end.rows==='FFF,RRR,BBB,LLL'&&pllCue.end.view===pllCue.start.view&&!pllCue.end.outline&&pllCue.end.spoken.includes('4 trên 4'),'PLL ends with all four real rows matched');

 const holdGuide=await evaluate(`(()=>{
  const e=document.querySelector('#vtSeek'),c=document.querySelector('#videoCanvas'),q=k=>c.dataset[k];
  const at=t=>{e.value=t;e.dispatchEvent(new Event('input',{bubbles:true}));return {
   view:q('videoView'),centers:q('videoCenters'),mode:q('videoCenterMode'),layer:q('videoLayer'),
   status:document.querySelector('#vtViewCentersStatus').textContent,
   swatches:[72,278,484].map(x=>Array.from(c.getContext('2d').getImageData(x,699,1,1).data).slice(0,3).join(','))
  }};
  const final=at(+e.max-.1);
  let transition=null;
  for(let t=1;t<Math.min(+e.max,32);t+=.43){
   const x=at(t);
   if(x.mode==='target'&&x.view==='1'){transition=x;break}
  }
  return {final,transition};
 })()`);
 assert(holdGuide.final.view==='2'&&holdGuide.final.centers==='D:D,F:F,R:R'&&holdGuide.final.mode==='view'&&holdGuide.final.swatches.join('|')==='249,211,79|37,199,126|243,75,88','lower-front-right view renders real yellow, green and red center chips: '+JSON.stringify(holdGuide.final));
 assert(holdGuide.transition?.centers==='U:U,B:B,L:L'&&holdGuide.transition.swatches.join('|')==='244,245,250|66,125,245|255,150,60'&&!holdGuide.transition.layer&&holdGuide.transition.status.includes('chưa xoay tầng'),'rear-left target presents white, blue and orange before any layer motion: '+JSON.stringify(holdGuide.transition));
 console.log('Camera hold guide: actual canvas RGB swatches for DFR and UBL, drawn before the layer turns');
 const pllAudio=mp3Responses.filter(x=>x.status===200&&/teach-last-permutation-[ab]\.mp3/.test(x.url));
 assert(pllAudio.length>0,'keeps actual PLL narration');
 if(process.env.RUNNER_TEMP)for(const k of ['start','end'])writeFileSync(resolve(process.env.RUNNER_TEMP,'rubic-v41-mesh-pll-'+k+'.png'),Buffer.from(pllCue[k].png,'base64'));
 console.log('PLL side rows: 1/4 to 4/4 from the actual cube, at '+pllCue.guideTime+' and '+pllCue.endTime+' seconds');
 await clickTrusted('[data-vt=back]');
 await until(()=>evaluate("location.hash==='#video-lessons'&&!!document.querySelector('[data-classic-id=fish-mirror]')"));
 await clickTrusted('[data-classic-id=white-layer]');
 await until(()=>evaluate("document.querySelector('#vtStatus')?.textContent.includes('Hải Đăng')"));
 if(await evaluate("document.querySelector('#vtToggle').textContent.includes('Tạm dừng')"))await clickTrusted('#vtToggle');
 const cornerCue=await evaluate(`(()=>{
  const p=document.querySelector('#vtChapters'),e=document.querySelector('#vtSeek'),c=document.querySelector('#videoCanvas');
  const take=()=>({count:c.dataset.whiteCornerMatches,up:c.dataset.whiteCornerUp,colors:c.dataset.whiteCornerColors,outline:c.dataset.whiteCornerOutlined,spoken:document.querySelector('#vtPllStatus').textContent});
  const at=t=>{e.value=t;e.dispatchEvent(new Event('input',{bubbles:true}));return take()};
  const intro=at(0);p.value='white-layer';p.dispatchEvent(new Event('change',{bubbles:true}));
  const before=at(+e.value+1.35),end=at(+e.max-.07);
  return {intro,before,end};
 })()`);
 assert(!cornerCue.intro.count&&cornerCue.before.count==='3/4'&&cornerCue.before.up==='3/4'&&cornerCue.before.outline==='U6'&&cornerCue.before.colors==='URF,FDL,ULB,UBR','shows the actual unresolved white corners at the guide: '+JSON.stringify(cornerCue.before));
 assert(cornerCue.end.count==='4/4'&&cornerCue.end.up==='4/4'&&cornerCue.end.colors==='URF,UFL,ULB,UBR'&&!cornerCue.end.outline&&cornerCue.end.spoken.includes('4 trên 4 góc đúng khe'),'resolved positions match all three stickers: '+JSON.stringify(cornerCue.end));
 assert(mp3Responses.some(x=>x.status===200&&/teach-white-layer-[ab]\.mp3/.test(x.url)),'retains actual white-layer narration');
 console.log('White-corner guide compares the three colors at each slot: '+JSON.stringify(cornerCue));
 await clickTrusted('[data-vt=back]');
 await until(()=>evaluate("location.hash==='#video-lessons'&&!!document.querySelector('[data-classic-id=fish-mirror]')"));

 await clickTrusted('[data-classic-id=white-cross]');
 await until(()=>evaluate("document.querySelector('#vtStatus')?.textContent.includes('Hải Đăng')"));
 if(await evaluate("document.querySelector('#vtToggle').textContent.includes('Tạm dừng')"))await clickTrusted('#vtToggle');
 assert(await evaluate("document.querySelector('#vtNextLesson').hidden"),'there is no recommendation interrupting the lesson');
 await evaluate("(()=>{const e=document.querySelector('#vtSeek');e.value=e.max;e.dispatchEvent(new Event('input',{bubbles:true}))})()");
 assert(await evaluate("document.querySelector('#vtNextLesson').hidden"),'seeking directly to end does not trigger the lesson recommendation');
 await evaluate("(()=>{const e=document.querySelector('#vtSeek');e.value=Number(e.max)-.46;e.dispatchEvent(new Event('input',{bubbles:true}))})()");
 await clickTrusted('#vtToggle');
 await until(()=>evaluate("!document.querySelector('#vtNextLesson')?.hidden&&document.querySelector('#vtToggle').textContent==='▶ Phát'"));
 const nextTip=await evaluate("(()=>{const e=document.querySelector('#vtNextLesson'),b=e.querySelector('button');return {id:b.dataset.nextLesson,copy:e.textContent,height:b.getBoundingClientRect().height}})()");
 assert(nextTip.id==='white-layer'&&nextTip.copy.includes('Góc trắng')&&nextTip.copy.includes('KHỐI MẪU MỚI')&&nextTip.height>=44,'completed cross specifically recommends a different corner sample on mobile');
 assert(await evaluate("location.hash==='#video'&&document.querySelector('#vtChapters').options[1].value==='white-cross'"),'never automatically changes the current lesson');
 await clickTrusted('[data-next-lesson=white-layer]');
 await until(()=>evaluate("document.querySelector('#vtChapters')?.options[1]?.value==='white-layer'&&document.querySelector('#vtStatus').textContent.includes('Hải Đăng')"));
 assert(await evaluate("document.querySelector('#vtNextLesson').hidden&&document.querySelector('#vtStep').textContent==='Bước 0/4'"),'opens the fresh four-move corner sample at its own starting state, not the completed cube');
 await clickTrusted('[data-vt=back]');
 await until(()=>evaluate("location.hash==='#video-lessons'&&!!document.querySelector('[data-classic-id=fish-mirror]')"));
 console.log('Next lesson: real playback ending, deliberate click into a new validated corner sample, no jump on scrub');


 await evaluate("localStorage.removeItem('rubic-video-study-v1')");
 await clickTrusted('[data-classic-id=white-layer]');
 await until(()=>evaluate("document.querySelector('#vtStatus')?.textContent.includes('Hải Đăng')"));
 await clickTrusted('#vtStory');
 await until(()=>evaluate("document.querySelector('.vt-top small')?.textContent.includes('Luyện cùng Rubi')&&document.querySelector('#vtStatus')?.textContent.includes('Hải Đăng')"));
 const stored="JSON.parse(localStorage.getItem('rubic-video-study-v1'))";
 await until(()=>evaluate(stored+"?.id==='white-layer'&&"+stored+".step===1"),42000);
 const originalMark=await evaluate(stored);
 assert(originalMark.story===1&&originalMark.layout.length===54&&originalMark.clip.startsWith('move-'),'real watched turn stores only a sample bookmark and exact teaching variant');
 await send('Page.reload',{ignoreCache:true});
 await until(()=>evaluate("location.hash==='#video-lessons'&&!!document.querySelector('[data-vt=study-resume]')"));
 assert(await evaluate("document.querySelector('.video-study-resume').textContent.includes('Tiếp tục từ nước 2')"),'reload during lesson brings back the library with the exact next turn');
 await clickTrusted('[data-vt=study-resume]');
 await until(()=>evaluate("location.hash==='#video'&&document.querySelector('#vtStatus')?.textContent.includes('Hải Đăng')&&document.querySelector('#vtStep')?.textContent==='Bước 1/4'"));
 assert(await evaluate("document.querySelector('.vt-top small').textContent.includes('Luyện cùng Rubi')&&Number(document.querySelector('#vtSeek').value)>0&&document.querySelector('#vtToggle').textContent.includes('Tạm dừng')"),'resumes at the start of turn two with the original story and real voice');
 await clickTrusted('#vtToggle');
 await evaluate("(()=>{const e=document.querySelector('#vtSeek');e.value=Number(e.max)-.5;e.dispatchEvent(new Event('input',{bubbles:true}))})()");
 await clickTrusted('#vtToggle');
 await until(()=>evaluate("!localStorage.getItem('rubic-video-study-v1')&&document.querySelector('#vtToggle')?.textContent==='▶ Phát'"));
 await clickTrusted('[data-vt=back]');
 await until(()=>evaluate("location.hash==='#video-lessons'&&!!document.querySelector('[data-classic-id=fish-mirror]')"));
 assert(await evaluate("!document.querySelector('[data-vt=study-resume]')"),'finished lesson removes its own bookmark');
 const stale={...originalMark,at:Date.now()-8*24*60*60*1000};
 await evaluate('localStorage.setItem("rubic-video-study-v1",'+JSON.stringify(JSON.stringify(stale))+')');
 await send('Page.reload',{ignoreCache:true});
 await until(()=>evaluate("!!document.querySelector('[data-classic-id=white-layer]')&&!localStorage.getItem('rubic-video-study-v1')"));
 assert(await evaluate("!document.querySelector('[data-vt=study-resume]')"),'expired bookmark is removed instead of restoring a stale view');
 await evaluate('localStorage.setItem("rubic-video-study-v1",'+JSON.stringify(JSON.stringify(originalMark))+')');
 await send('Page.reload',{ignoreCache:true});
 await until(()=>evaluate("!!document.querySelector('[data-vt=study-forget]')"));
 await clickTrusted('[data-vt=study-forget]');
 assert(await evaluate("!document.querySelector('[data-vt=study-resume]')&&!localStorage.getItem('rubic-video-study-v1')"),'forget removes the local checkpoint from UI and storage');
 console.log('Video resume: actual narrated play → reload → verified next turn and original story; finished, expired and cleared records removed');

 const warmLesson='[data-classic-id=fish-mirror]';
 await clickTrusted(warmLesson);
 await until(()=>evaluate("document.querySelector('#vtStatus')?.textContent.includes('Hải Đăng')"));
 assert(await evaluate("document.querySelector('#vtChapters').options[1].value==='fish-mirror'&&!document.querySelector('[data-vt=sync]')"),'sample is isolated from a personal cube');
 assert(mp3Responses.some(x=>x.status===200&&/story-open-fish-mirror\.mp3/.test(x.url)),'real Anti-Sune opener from Home');
 const markedFish=await evaluate(`(()=>{
  const s=document.querySelector('#vtSeek'),c=document.querySelector('#videoCanvas');
  s.value=0;s.dispatchEvent(new Event('input',{bubbles:true}));
  return {face:c.dataset.videoPatternFace,slots:c.dataset.videoPatternSlots,png:c.toDataURL('image/png').split(',')[1]};
 })()`);
 const marked=markedFish.slots.split(',');
 assert(markedFish.face==='D'&&marked.length===6&&marked.filter(k=>k.endsWith(':edge')).length===4&&marked.some(k=>k.endsWith(':corner')),'true fish outline on D face');
 if(process.env.RUNNER_TEMP)writeFileSync(resolve(process.env.RUNNER_TEMP,'rubic-v41-mesh-pattern-fish.png'),Buffer.from(markedFish.png,'base64'));
 await clickTrusted('[data-vt=back]');
 await until(()=>evaluate("location.hash==='#video-lessons'&&!!document.querySelector('.video-library-back')"));
 // Open a copied Anti-Sune link as a recipient, including a fresh navigation.
 const shared=new URL(target.href);shared.hash='video-lessons/fish-mirror';
 const incoming=new URL(shared.href);incoming.searchParams.set('lessonEntryTest','1');
 await send('Page.navigate',{url:incoming.href});
 await until(()=>evaluate("document.querySelector('#videoSharedTitle')?.textContent==='Cá vàng đối xứng · Anti-Sune'"));
 assert(await evaluate("!document.querySelector('#videoCanvas')&&document.querySelector('.video-library-link button').dataset.classicId==='fish-mirror'"),'shared lesson waits for a click before playing');
 await clickTrusted('.video-library-link button');
 await until(()=>evaluate("document.querySelector('#vtStatus')?.textContent.includes('Hải Đăng')"));
 assert(await evaluate("document.querySelector('#vtChapters').options[1].value==='fish-mirror'"),'shared route opens the exact sample');
 await evaluate("window.copiedLesson='';Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>window.copiedLesson=text}})");
 await clickTrusted('[data-vt=copy-lesson]');
 await until(()=>evaluate("window.copiedLesson==="+JSON.stringify(shared.href)));
 await evaluate("Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw new Error('denied')}}})");
 await clickTrusted('[data-vt=copy-lesson]');
 await until(()=>evaluate("document.querySelector('#vtShareField').hidden===false&&document.querySelector('#vtShareUrl').value==="+JSON.stringify(shared.href)));
 await clickTrusted('[data-vt=back]');
 await until(()=>evaluate("location.hash==='#video-lessons/fish-mirror'&&!!document.querySelector('#videoSharedTitle')"));
 await evaluate("location.hash='video-lessons/yellow-l-orient'");
 await until(()=>evaluate("document.querySelector('.video-library-link button')?.dataset.errorId==='yellow-l-orient'"));
 await evaluate("location.hash='video-lessons/not-a-real-lesson'");
 await until(()=>evaluate("document.querySelector('.video-library-link')?.textContent.includes('Không tìm thấy')&&document.querySelectorAll('[data-classic-id]').length===15"));
 await evaluate("location.hash='video-lessons'");
 await until(()=>evaluate("!document.querySelector('.video-library-link')&&document.querySelectorAll('[data-classic-id]').length===15"));
 console.log('Public lesson links: exact fresh entry, autoplay opt-in, clean copied URL, fallback, back, yellow L and unknown ID');
 // Real 3×3 white-cross practice at a phone-sized viewport.
 await clickTrusted('[data-classic-id=white-cross]');
 await until(()=>evaluate("document.querySelector('#vtStatus')?.textContent.includes('Hải Đăng')"));
 await clickTrusted('#vtPracticeToggle');
 const practicePhase=phase=>evaluate("document.querySelector('#vtPractice')?.dataset.phase==="+JSON.stringify(phase));
 await until(()=>practicePhase('wait'),20000);
 const beforePractice=await evaluate("(()=>({step:document.querySelector('#vtStep').textContent,phase:document.querySelector('#videoCanvas').dataset.videoPhase,layer:document.querySelector('#videoCanvas').dataset.videoLayer,time:document.querySelector('#vtSeek').value,label:document.querySelector('#vtPracticeLabel').textContent}))()");
 assert(mp3Responses.some(x=>x.status===200&&x.mimeType==='audio/mpeg'&&/teach-white-cross-done\.mp3/.test(x.url)),'live source downloads real new white-cross audio');
 assert(beforePractice.step.startsWith('Bước 0/')&&beforePractice.phase==='prepare'&&/^[URFDLB]$/.test(beforePractice.layer)&&beforePractice.label.startsWith('Nước 1/'),'practice stops before the real highlighted first move');
 assert(await evaluate("!document.querySelector('#vtCaptureStatus').textContent&&document.querySelector('.vt-screen').getBoundingClientRect().height>=245&&getComputedStyle(document.querySelector('#videoCanvas')).objectFit==='cover'"),'practice stops automatic recording and enlarges the cube on the phone');
 await clickTrusted('#vtPracticeMore');
 assert(await evaluate("document.querySelector('#vtExport').getBoundingClientRect().height>0&&document.querySelector('#vtExport').disabled===false"),'full video export remains available under video options');
 await clickTrusted('#vtPracticeMore');
 await sleep(500);
 assert(await evaluate("document.querySelector('#vtSeek').value")===beforePractice.time,'no movement while the learner turns a real cube');
 await clickTrusted('#vtPracticeAction');
 await until(()=>practicePhase('compare'),5000);
 const afterPractice=await evaluate("(()=>({step:document.querySelector('#vtStep').textContent,time:document.querySelector('#vtSeek').value,label:document.querySelector('#vtPracticeLabel').textContent}))()");
 assert(afterPractice.step.startsWith('Bước 1/')&&+afterPractice.time>+beforePractice.time&&afterPractice.label===beforePractice.label,'one turn completes and freezes on its result');
 const compareFrame=()=>evaluate(`(()=>{
  const c=document.querySelector('#videoCanvas');
  return {side:c.dataset.videoCompare,slots:c.dataset.videoCompareSlots,view:c.dataset.videoView,png:c.toDataURL(),step:document.querySelector('#vtStep').textContent,time:document.querySelector('#vtSeek').value};
 })()`);
 const practiceAfter=await compareFrame();
 assert(practiceAfter.side==='after'&&practiceAfter.slots.length>0&&await evaluate("document.querySelector('.vt-screen').getBoundingClientRect().height>190"),'after view shows true color changes at phone size');
 await clickTrusted('[data-compare-side=before]');
 const practiceBefore=await compareFrame();
 assert(practiceBefore.side==='before'&&practiceBefore.view===practiceAfter.view&&practiceBefore.slots===practiceAfter.slots&&practiceBefore.png!==practiceAfter.png,'switch changes sticker colors but holds the same camera and mark location');
 assert(practiceBefore.step===practiceAfter.step&&practiceBefore.time===practiceAfter.time,'comparison never rewinds the lesson clock or counts a turn');
 await clickTrusted('[data-compare-side=after]');
 assert((await compareFrame()).side==='after','after can be restored without playing');

 if(process.env.RUNNER_TEMP){
  const screenshot=await send('Page.captureScreenshot',{format:'png'});
  writeFileSync(resolve(process.env.RUNNER_TEMP,'rubic-v41-mesh-practice-compare.png'),Buffer.from(screenshot.data,'base64'));
 }
 await clickTrusted('#vtPracticeAgain');
 await until(()=>practicePhase('reveal'),4000);
 await until(()=>practicePhase('compare'),5000);
 assert(await evaluate("document.querySelector('#vtSeek').value")===afterPractice.time,'replay returns to the same post-turn frame');
 const practiceLoopState=(round,stage)=>evaluate("(()=>{const p=document.querySelector('#vtPractice').dataset;return p.loopRound==="+JSON.stringify(String(round))+"&&p.loopStage==="+JSON.stringify(stage)+"})()");
 const loopButton='#vtPracticeLoop';
 await clickTrusted(loopButton);
 for(let i=1;i<=3;i++){
  await until(()=>practiceLoopState(i,'turn'),5500);
  assert(await evaluate("document.querySelector('#vtPracticeLabel').textContent")==afterPractice.label,'loop never selects a different move');
  await until(()=>practiceLoopState(i,'settled'),5500);
  const held=await compareFrame();
  assert(held.side==='after'&&held.time===afterPractice.time&&held.view===practiceAfter.view&&held.slots===practiceAfter.slots,'each round lands on the same facelets and camera');
 }
 await until(()=>practicePhase('compare'),4000);
 assert(await evaluate("document.querySelector('#vtPracticeLoop').textContent.includes('3 lần')&&!document.querySelector('#vtCaptureStatus').textContent&&document.querySelector('#vtDownload').hidden"),'three repeats complete without creating a partial download');
 await clickTrusted(loopButton);
 await until(()=>practiceLoopState(1,'turn'),4500);
 await clickTrusted(loopButton);
 await until(()=>practicePhase('compare'),4500);
 assert((await compareFrame()).time===afterPractice.time,'stop safely holds the same after state');

 await clickTrusted('#vtPracticeAction');
 await until(()=>practicePhase('wait'),12000);
 assert(await evaluate("document.querySelector('#vtPracticeLabel').textContent.startsWith('Nước 2/')&&document.querySelector('#vtStep').textContent.startsWith('Bước 1/')"),'next waits before exactly the second move');
 await clickTrusted('#vtPracticeToggle');
 assert(await evaluate("document.querySelector('#vtPractice').hidden&&document.querySelector('#vtPracticeToggle').getAttribute('aria-pressed')==='false'"),'can return to normal playback');
 await clickTrusted('[data-vt=back]');
 await until(()=>evaluate("location.hash==='#video-lessons'"));
 await until(()=>evaluate("document.querySelectorAll('[data-error-id]').length===5"));
 await clickTrusted('[data-error-id=white-check-a]');
 await until(()=>evaluate("document.querySelector('#vtStatus')?.textContent.includes('Hải Đăng')"));
 const errorQuestion=await evaluate(`(()=>{
  const e=document.querySelector('#vtSeek'),c=document.querySelector('#videoCanvas');
  e.value=0;e.dispatchEvent(new Event('input',{bubbles:true}));
  return {phase:c.dataset.errorPhase,answer:c.dataset.videoQuizAnswer,choices:c.dataset.videoQuizChoices,side:c.dataset.errorMatches};
 })()`);
 assert(errorQuestion.phase==='question'&&errorQuestion.choices==='0/4|2/4|4/4'&&!errorQuestion.answer&&!errorQuestion.side,'side-match quiz withholds the count before the reveal');
 const errorAnswer=await evaluate(`(()=>{
  const p=document.querySelector('#vtChapters'),c=document.querySelector('#videoCanvas');
  p.value='white-cross';p.dispatchEvent(new Event('change',{bubbles:true}));
  return {phase:c.dataset.errorPhase,answer:c.dataset.videoQuizAnswer,count:c.dataset.errorMatches,noStoryButton:!document.querySelector('#vtStory')};
 })()`);
 assert(errorAnswer.phase==='check'&&errorAnswer.answer==='0/4'&&errorAnswer.count==='0'&&errorAnswer.noStoryButton,'same unsolved example reveals the zero real side matches');
 assert(await evaluate("document.querySelector('#vtErrorPairs').children.length===4&&document.querySelector('#vtErrorTitle').textContent.includes('0/4')&&document.querySelector('.vt-screen').getBoundingClientRect().height>=230"),'phone shows real side pairs and a large cube together');
 await clickTrusted('#vtErrorMore');
 assert(await evaluate("document.querySelector('#vtExport').getBoundingClientRect().height>0"),'optional export still available');
 await clickTrusted('#vtErrorMore');

 if(process.env.RUNNER_TEMP){
  const screenshot=await send('Page.captureScreenshot',{format:'png'});
  writeFileSync(resolve(process.env.RUNNER_TEMP,'rubic-v41-mesh-white-error.png'),Buffer.from(screenshot.data,'base64'));
 }
 const errorFixed=await evaluate(`(()=>{
  const e=document.querySelector('#vtSeek'),c=document.querySelector('#videoCanvas');
  e.value=Number(e.max)-.3;e.dispatchEvent(new Event('input',{bubbles:true}));
  return {phase:c.dataset.errorPhase,count:c.dataset.errorMatches,stage:c.dataset.videoStage,step:document.querySelector('#vtStep').textContent};
 })()`);
 assert(errorFixed.phase==='fixed'&&errorFixed.count==='4'&&errorFixed.stage==='white-cross-done'&&errorFixed.step==='Bước 1/1','the 4/4 frame names the completed white cross');
 const watchTrial=phase=>evaluate("document.querySelector('#vtErrorFeedback')?.dataset.result==="+JSON.stringify(phase));
 await clickTrusted('#vtTryFix');
 await until(()=>watchTrial('untried'));
 assert(await evaluate("document.querySelector('#vtStep').textContent==='Bước 0/1'&&document.querySelector('.vt-screen').getBoundingClientRect().height>=240"),'try fixes returns to the same unsolved cube and remains usable on a phone');
 const originalPairs=await evaluate("document.querySelector('#vtErrorPairs').innerHTML");
 await clickTrusted('[data-error-turn=U]');
 await until(()=>watchTrial('wrong'));
 assert(await evaluate("document.querySelector('#vtStep').textContent==='Bước 0/1'&&document.querySelector('#vtErrorApply').hidden"),'wrong quarter turn cannot advance');
 assert(await evaluate("document.querySelector('#vtErrorPairs').innerHTML")!==originalPairs,'wrong choice shows colors of the simulated turn, not a canned response');
 await clickTrusted('#vtErrorChoices [data-vt=error-end]');
 assert(await evaluate("document.querySelector('#vtErrorChoices').hidden&&document.querySelector('#vtStep').textContent==='Bước 0/1'"),'can exit and continue normal lesson from the original cube');
 await clickTrusted('#vtTryFix');
 await clickTrusted('[data-error-turn="U\'"]');
 await until(()=>watchTrial('correct'));
 if(process.env.RUNNER_TEMP){
  const screenshot=await send('Page.captureScreenshot',{format:'png'});
  writeFileSync(resolve(process.env.RUNNER_TEMP,'rubic-v41-mesh-choose-fix.png'),Buffer.from(screenshot.data,'base64'));
 }
 await clickTrusted('#vtErrorApply');
 await until(()=>evaluate("document.querySelector('#videoCanvas')?.dataset.errorPhase==='fixed'"),12000);
 assert(await evaluate("document.querySelector('#videoCanvas').dataset.errorMatches==='4'"),'choosing the verified quarter turn plays the matching real move');

 await clickTrusted('[data-vt=back]');
 await until(()=>evaluate("location.hash==='#video-lessons'"));
 await clickTrusted('[data-error-id=white-check-b]');
 await until(()=>evaluate("document.querySelector('#vtStatus')?.textContent.includes('Hải Đăng')"));
 await clickTrusted('#vtTryFix');
 await clickTrusted('[data-error-turn=U2]');
 await until(()=>watchTrial('correct'));
 await clickTrusted('[data-vt=back]');
 await until(()=>evaluate("location.hash==='#video-lessons'"));
 await clickTrusted('.video-library-back');
 await until(()=>evaluate("!!document.querySelector('.home-video')"));
 // Only the direct lesson below is used for story counts.
 mp3Responses.length=0;
 await clickTrusted('[data-action="training-free"]');
 for(const move of ["L","D2","L′","D′","L","D′","L′","F","D","L","D′","L′","F′"]){
  const locator=JSON.stringify('[data-move="'+move+'"]');
  await until(()=>evaluate('!!document.querySelector('+locator+')'));
  await evaluate('(()=>{window.previousRubikMove=document.querySelector('+locator+');window.previousRubikMove.click()})()');
  await until(()=>evaluate('!window.previousRubikMove.isConnected'));
 }
 await evaluate("document.querySelector('.free-game [data-action=solve]').click()");
 await until(()=>evaluate("document.querySelector('#solveCount')?.textContent==='0/0'"));
 assert(await evaluate("!!document.querySelector('[data-vt=teach]')&&!document.querySelector('[data-vt=open]')"),'direct lesson is available before fast solve');
 await evaluate("document.querySelector('[data-action=game-menu]').click()");
 await evaluate("document.querySelector('.game-menu [data-action=edit]').click()");
 await until(()=>evaluate("!!document.querySelector('[data-action=validate-teach]')"));
 const testCell=await evaluate("(()=>{const i=[...document.querySelectorAll('[data-cell]:not(:disabled)')].find(x=>!x.getAttribute('aria-label').endsWith('Trắng'));return {id:i.dataset.cell,face:[...document.querySelectorAll('[data-color]')].find(x=>i.getAttribute('aria-label').endsWith(x.getAttribute('aria-label'))).dataset.color}})()");
 await evaluate("document.querySelector('[data-color=U]').click()");
 await evaluate("document.querySelector('[data-cell=\""+testCell.id+"\"]').click()");
 await evaluate("document.querySelector('[data-action=validate-teach]').click()");
 assert(await evaluate("location.hash==='#edit'&&document.querySelector('#validation').classList.contains('error')"),'illegal sticker changes must not start a lesson');
 await evaluate("document.querySelector('[data-color="+testCell.face+"]').click()");
 await evaluate("document.querySelector('[data-cell=\""+testCell.id+"\"]').click()");
 await clickTrusted('[data-action=validate-teach]');
 await until(()=>evaluate("document.querySelector('#vtStatus')?.textContent.includes('Hải Đăng')"),45000);
 await evaluate("document.querySelector('#vtToggle').click()");
 const labels=await evaluate("[...document.querySelector('#vtChapters').options].slice(1).map(o=>o.value)");
 assert(labels.join(',')==='yellow-cross-line,fish','actual lecture chapters: '+labels);
 const ids=mp3Responses.filter(x=>/teach-(yellow-cross-line|yellow-cross-form|fish)-[ab]\.mp3/.test(x.url));
 assert(ids.length===3&&ids.every(x=>x.status===200&&x.mimeType==='audio/mpeg'),'three real shape and formula recordings');
 const setChapter=id=>evaluate("(()=>{const e=document.querySelector('#vtChapters');e.value="+JSON.stringify(id)+";e.dispatchEvent(new Event('change',{bubbles:true}));return document.querySelector('#vtStep').textContent})()");
 assert(await setChapter('yellow-cross-line')==='Bước 0/13','select initial shape');
 assert(await setChapter('fish')==='Bước 6/13','fish appears after completing cross');
 const diagnostics=await evaluate("(()=>{const c=document.querySelector('#videoCanvas'),a=c.getContext('2d').getImageData(54,232,84,84).data;let yellow=0;for(let i=0;i<a.length;i+=4)if(a[i]>215&&a[i+1]>145&&a[i+2]<115)yellow++;return {shape:c.dataset.videoPhase,renderer:c.dataset.cubeRenderer,yellow}})()");
 assert(diagnostics.renderer==='webgl'&&diagnostics.yellow>2600&&diagnostics.yellow<4000,'real highlighted fish face '+JSON.stringify(diagnostics));
 if(process.env.RUNNER_TEMP){
  const png=await evaluate("document.querySelector('#videoCanvas').toDataURL('image/png').split(',')[1]");
  writeFileSync(resolve(process.env.RUNNER_TEMP,'rubic-v41-mesh-fish.png'),Buffer.from(png,'base64'));
 }
 // Seek from the real fish chapter without waiting for its narration to play.
 const prep=await evaluate(`(()=>{
  const slider=document.querySelector('#vtSeek'),canvas=document.querySelector('#videoCanvas');
  const start=+slider.value;
  const set=t=>{slider.value=t;slider.dispatchEvent(new Event('input',{bubbles:true}));};
  let at=null,motion=false;
  for(let offset=0;offset<24;offset+=.12){
   set(start+offset);
   if(canvas.dataset.videoPhase==='prepare'){
    if(!at)at={time:+slider.value,layer:canvas.dataset.videoLayer,step:document.querySelector('#vtStep').textContent};
   }else if(at&&canvas.dataset.videoPhase==='turn'){motion=canvas.dataset.videoLayer==='';break;}
  }
  if(at)set(at.time+.12);
  return {at,motion};
 })()`);
 assert(prep.at?.layer==='L'&&prep.at?.step==='Bước 6/13'&&prep.motion,'correct face is cued before the first yellow-fish formula turn '+JSON.stringify(prep));
 if(process.env.RUNNER_TEMP){
  const still=await evaluate("document.querySelector('#videoCanvas').toDataURL('image/png').split(',')[1]");
  writeFileSync(resolve(process.env.RUNNER_TEMP,'rubic-v41-mesh-layer-prepare.png'),Buffer.from(still,'base64'));
 }
 assert(await setChapter('fish')==='Bước 6/13','ready cue never advances the solution');
 const storyName=()=>evaluate("document.querySelector('.vt-top small').textContent");
 async function captureHook(){
  if(!(await storyName()).includes('Khám phá hình'))return;
  const info=await evaluate(`(()=>{
   const slider=document.querySelector('#vtSeek'),canvas=document.querySelector('#videoCanvas');
   slider.value=0;slider.dispatchEvent(new Event('input',{bubbles:true}));
   return {key:canvas.dataset.videoOpening,view:canvas.dataset.videoView,step:document.querySelector('#vtStep').textContent};
  })()`);
  assert(info.key==='story-open-yellow-cross-line'&&info.view==='2'&&info.step==='Bước 0/13','first shot shows true yellow line at step 0 '+JSON.stringify(info));
  if(process.env.RUNNER_TEMP){
   const png=await evaluate("document.querySelector('#videoCanvas').toDataURL('image/png').split(',')[1]");
   writeFileSync(resolve(process.env.RUNNER_TEMP,'rubic-v41-mesh-state-hook.png'),Buffer.from(png,'base64'));
  }
 }
 async function captureQuiz(){
  if(!(await storyName()).includes('Thử thách 3 giây'))return;
  for(const [chapter,expectedStep] of [['yellow-cross-line','Bước 0/13'],['fish','Bước 6/13']]){
   assert(await setChapter(chapter)===expectedStep,'quiz opens at requested chapter');
   const beforeAfter=await evaluate(`(()=>{
    const picker=document.querySelector('#vtChapters'),e=document.querySelector('#vtSeek'),c=document.querySelector('#videoCanvas');
    picker.value=${JSON.stringify(chapter)};picker.dispatchEvent(new Event('change',{bubbles:true}));
    const t=+e.value;
    const at=x=>{e.value=x;e.dispatchEvent(new Event('input',{bubbles:true}));return {
     phase:c.dataset.videoQuiz,choices:c.dataset.videoQuizChoices.split('|'),answer:c.dataset.videoQuizAnswer,
     timer:c.dataset.videoCountdown,pattern:c.dataset.videoPatternSlots,step:document.querySelector('#vtStep').textContent};};
    return [at(t-.20),at(t+.16)];
   })()`);
   const [question,reveal]=beforeAfter;
   assert(question.phase==='question'&&question.answer===''&&!question.pattern&&question.timer==='1'&&question.step===expectedStep,'one second left and no reveal '+JSON.stringify(question));
   assert(reveal.phase==='reveal'&&question.choices.includes(reveal.answer)&&reveal.step===expectedStep,'visible reveal on same cube '+JSON.stringify(reveal));
   if(chapter==='fish'){
    assert(question.choices.join(',')==='A,B,C,D'&&/^[ABCD]$/.test(reveal.answer),'labelled true fish corner');
    if(process.env.RUNNER_TEMP){
     for(const [phase,delta] of [['question',-.36],['reveal',.16]]){
      const shot=await evaluate(`(()=>{
       const select=document.querySelector('#vtChapters'),slider=document.querySelector('#vtSeek'),canvas=document.querySelector('#videoCanvas');
       select.value='fish';select.dispatchEvent(new Event('change',{bubbles:true}));
       slider.value=+slider.value+(${delta});slider.dispatchEvent(new Event('input',{bubbles:true}));
       return {phase:canvas.dataset.videoQuiz,png:canvas.toDataURL('image/png').split(',')[1]};
      })()`);
      assert(shot.phase===phase,'screenshot should match the verified frame');
      writeFileSync(resolve(process.env.RUNNER_TEMP,'rubic-v41-mesh-quiz-'+phase+'.png'),Buffer.from(shot.png,'base64'));
     }
    }
   }else assert(reveal.answer==='2 cạnh'||reveal.answer==='Vạch','yellow line answer must match the spoken variant');
  }
 }
 const name1=await storyName();
 await captureHook();
 await captureQuiz();
 await clickTrusted('#vtStory');
 await until(async()=>await storyName()!==name1&&await evaluate("!document.querySelector('#vtStory').disabled"),45000);
 const name2=await storyName();
 await captureHook();
 await captureQuiz();
 await clickTrusted('#vtStory');
 await until(async()=>await storyName()!==name2&&await evaluate("!document.querySelector('#vtStory').disabled"),45000);
 await captureHook();
 await captureQuiz();
 assert(new Set([name1,name2,await storyName()]).size===3,'three different stories played on the same cube');
 const hooks=mp3Responses.filter(x=>/story-(open-yellow-cross-line|(coach|challenge)-open)\.mp3/.test(x.url));
 assert(hooks.length===3&&hooks.every(x=>x.status===200&&x.mimeType==='audio/mpeg'),'state-specific line hook and two separate story recordings');
 assert(!mp3Responses.some(x=>/story-observe-open\.mp3/.test(x.url)),'generic discovery intro not loaded for the yellow line');
 assert(mp3Responses.filter(x=>/story-quiz-(cross|fish)-[ab]\.mp3/.test(x.url)).length===2,'actual cross and fish challenge audio');
 await evaluate("document.querySelector('#vtToggle').click()");
 assert(await setChapter('fish')==='Bước 6/13','changing story preserves exact cube position and moves');
 await evaluate("document.querySelector('[data-vt=sync]').click()");
 await until(()=>evaluate("document.querySelector('#solveCount')?.textContent==='6/13'"));
 await evaluate("document.querySelector('[data-action=game-menu]').click()");
 await evaluate("document.querySelector('.game-menu [data-action=edit]').click()");
 await until(()=>evaluate("!!document.querySelector('[data-action=validate]')"));
 await clickTrusted('[data-action=validate]');
 await until(()=>evaluate("!!document.querySelector('[data-vt=open]')"),30000);
 assert(await evaluate("document.querySelector('#solveCount').textContent!=='0/0'"),'explicit fast solve remains available');
 await evaluate("location.hash='home'");
 await clickTrusted('[data-vt=library]');
 await clickTrusted('[data-error-id=yellow-l-orient]');
 await until(()=>evaluate("document.querySelector('#vtStatus')?.textContent.includes('Hải Đăng')"));
 const orientation=await evaluate(`(()=>{
  const e=document.querySelector('#vtSeek'),c=document.querySelector('#videoCanvas');
  e.value=0;e.dispatchEvent(new Event('input',{bubbles:true}));
  return {phase:c.dataset.orientPhase,side:c.dataset.orientSides,target:c.dataset.orientTarget,fit:getComputedStyle(c).objectFit,panels:document.querySelector('#vtOrientDiagrams').children.length};
 })()`);
 assert(await evaluate("document.querySelector('#videoCanvas').dataset.lessonCueCount==='0/1'&&document.querySelector('#vtOrientNotice').textContent.includes('không tính vào công thức')"),'separate one-turn setup is explained');
 assert(orientation.phase==='start'&&orientation.side==='3,7'&&orientation.target==='5,7'&&orientation.fit==='cover'&&orientation.panels===2,'phone shows the true L beside the different target');
 await clickTrusted('#vtOrientMore');
 assert(await evaluate("document.querySelector('#vtExport').getBoundingClientRect().height>0&&!document.querySelector('#vtStory')"),'can export the short orientation lesson');
 const aligned=await evaluate(`(()=>{
  const e=document.querySelector('#vtChapters'),c=document.querySelector('#videoCanvas');
  e.value='yellow-l-formula';e.dispatchEvent(new Event('change',{bubbles:true}));
  return {phase:c.dataset.orientPhase,side:c.dataset.orientSides,step:document.querySelector('#vtStep').textContent};
 })()`);
 assert(await evaluate("document.querySelector('#videoCanvas').dataset.lessonCue==='formula'&&document.querySelector('#videoCanvas').dataset.lessonCueCount==='0/6'"),'formula starts at zero of six, not one of seven');
 assert(aligned.phase==='aligned'&&aligned.side==='5,7'&&aligned.step==='Bước 1/7','only one adjustment before the six-turn formula');
 assert(await evaluate("document.querySelector('#vtChapterPause').getAttribute('aria-pressed')==='false'"),'original video remains continuous by default');
 await evaluate("(()=>{const play=document.querySelector('#vtToggle'), e=document.querySelector('#vtSeek');if(play.textContent.includes('Tạm dừng'))play.click();document.querySelector('#vtChapterPause').click();e.value=Math.max(0,Number(e.value)-1.25);e.dispatchEvent(new Event('input',{bubbles:true}));})()");
 assert(await evaluate("document.querySelector('#vtChapterPause').getAttribute('aria-pressed')==='true'&&document.querySelector('#vtToggle').textContent==='▶ Phát'"),'chapter pause armed with playback paused before the boundary');
 await clickTrusted('#vtToggle');
 try{await until(()=>evaluate("document.querySelector('#vtToggle')?.textContent.includes('Phát mốc tiếp theo')"),20000)}
 catch(e){throw Error('Chapter stop diagnostic: '+JSON.stringify(await evaluate("(()=>{const q=id=>document.querySelector(id);return {play:q('#vtToggle').textContent,position:q('#vtSeek').value,notice:q('#vtChapterNotice').textContent,voice:q('#vtStatus').textContent}})()"))+' '+errors.slice(-2))}
 assert(await evaluate("document.querySelector('#vtChapterNotice').textContent.includes('Đã đúng hướng')&&document.querySelector('#vtStep').textContent==='Bước 1/7'&&document.querySelector('#videoCanvas').dataset.orientPhase==='aligned'"),'stops at the exact 1/7 state before the cross formula lecture');
 const heldAt=await evaluate("document.querySelector('#vtSeek').value"); await sleep(160);
 assert(await evaluate("document.querySelector('#vtSeek').value==="+JSON.stringify(heldAt)),'does not advance while learner checks the real cube');

 const replayName=await evaluate("document.querySelector('#vtChapterReplay').textContent");
 assert(replayName.includes('Căn hai cạnh vàng')&&!replayName.includes('Đã đúng hướng'),'stopped boundary offers the chapter the learner just watched, not the upcoming one: '+replayName);
 await clickTrusted('#vtChapterReplay');
 await until(()=>evaluate("document.querySelector('#vtChapterReplayStatus').textContent.includes('Đang xem lại')&&document.querySelector('#vtToggle').textContent.includes('Tạm dừng')"));
 assert(await evaluate("document.querySelector('#vtStep').textContent==='Bước 0/7'&&!document.querySelector('#vtCaptureStatus').textContent"),'real 3D state rewinds to the chapter start without recording a truncated export');
 await evaluate("document.querySelector('#vtChapterPause').click()");
 assert(await evaluate("document.querySelector('#vtChapterPause').getAttribute('aria-pressed')==='false'"),'one-shot replay never forces auto-pause on');
 await until(()=>evaluate("document.querySelector('#vtChapterReplayStatus').textContent.includes('Đã xem lại xong')"),30000);
 assert(await evaluate("document.querySelector('#vtSeek').value==="+JSON.stringify(heldAt)+"&&document.querySelector('#vtStep').textContent==='Bước 1/7'"),'replay stops at the chapter boundary, with the same aligned cube');
 assert(await evaluate("document.querySelector('#vtChapterReplay').textContent==="+JSON.stringify(replayName)),'repeat keeps the previous chapter available');
 console.log('Chapter replay: real angled L state rewinds then stops at the exact next boundary; full-capture protection remains active');
 await evaluate("document.querySelector('#vtToggle').click()");
 await until(()=>evaluate("Number(document.querySelector('#vtSeek').value)>"+(Number(heldAt)+.04)));
 await evaluate("document.querySelector('#vtToggle').click()");
 assert(await evaluate("document.querySelector('#vtChapterNotice').hidden"),'resuming starts new chapter without re-pausing or leaving stale notice');
 assert(await evaluate("document.querySelector('#vtChapterReplayStatus').hidden"),'normal resume clears the replay message');
 console.log('Chapter pause: optional default off, exact 1/7 state, stable hold, deliberate resume');
 await clickTrusted('#vtOrientMore');
 if(process.env.RUNNER_TEMP){
  const screenshot=await send('Page.captureScreenshot',{format:'png'});
  writeFileSync(resolve(process.env.RUNNER_TEMP,'rubic-v41-mesh-yellow-l-align.png'),Buffer.from(screenshot.data,'base64'));
 }
 const finalL=await evaluate(`(()=>{
  const e=document.querySelector('#vtSeek'),c=document.querySelector('#videoCanvas');
  e.value=Number(e.max)-.25;e.dispatchEvent(new Event('input',{bubbles:true}));
  return {phase:c.dataset.orientPhase,side:c.dataset.orientSides,step:document.querySelector('#vtStep').textContent};
 })()`);
 assert(await evaluate("document.querySelector('#videoCanvas').dataset.lessonCueCount==='6/6'&&document.querySelector('#vtOrientNotice').textContent.includes('6/6')"),'six verified formula turns by final frame');
 assert(finalL.phase==='done'&&finalL.side==='1,3,5,7'&&finalL.step==='Bước 7/7','actual end has four arms after all seven turns');
 await clickTrusted('[data-vt=back]');
 await until(()=>evaluate("location.hash==='#video-lessons'"));
 await clickTrusted('[data-vt=recall-start]');
 await until(()=>evaluate("!!document.querySelector('#fishRecallCube')"));
 const firstFish=await evaluate("document.querySelector('#fishRecallCube').toDataURL()");
 assert(firstFish.length>5000&&await evaluate("!document.querySelector('#fishRecallFormula')&&!document.querySelector('[data-vt=recall-video]')"),'real fish shape shown without formula or video answer');
 await clickTrusted('[data-recall-answer=Anti-Sune]');
 assert(await evaluate("document.querySelector('.fish-recall-feedback').textContent.includes('Chưa đúng')&&!document.querySelector('#fishRecallFormula')"),'wrong name leaves formula concealed');
 assert(await evaluate("document.querySelector('#fishRecallCube').toDataURL()")===firstFish,'a wrong answer does not alter or rotate the cube');
 assert(await evaluate("!!document.querySelector('[data-vt=recall-hint]')&&!document.querySelector('#fishRecallHint')"),'a wrong answer offers optional, initially closed contrast');
 await clickTrusted('[data-vt=recall-hint]');
 const hint=await evaluate("(()=>{const e=document.querySelector('#fishRecallHint');return {corners:[...e.querySelectorAll('[data-corner]')].map(x=>x.dataset.corner),marked:e.querySelectorAll('.fish-hint-corner').length,formula:!!document.querySelector('#fishRecallFormula'),video:!!document.querySelector('[data-vt=recall-video]'),label:e.textContent}})()");
 assert(hint.corners.length===2&&hint.corners[0]!==hint.corners[1]&&hint.marked===2&&!hint.formula&&!hint.video&&hint.label.includes('Mẫu bạn chọn'),'two different real eyes without revealing the formula or changing cube');
 assert(await evaluate("document.querySelector('#fishRecallCube').toDataURL()")===firstFish,'contrast leaves the original cube untouched');
 if(process.env.RUNNER_TEMP){
  const screenshot=await send('Page.captureScreenshot',{format:'png'});
  writeFileSync(resolve(process.env.RUNNER_TEMP,'rubic-v41-mesh-fish-contrast.png'),Buffer.from(screenshot.data,'base64'));
 }
 await clickTrusted('[data-vt=recall-hint]');
 assert(await evaluate("!document.querySelector('#fishRecallHint')"),'contrast closes without starting another attempt');
 await clickTrusted('[data-recall-answer=Sune]');
 assert(await evaluate("document.querySelector('#fishRecallFormula').textContent===\"L D L′ D L D2 L′\"&&document.querySelector('.fish-recall-feedback').textContent.includes('gần cuối')"),'the verified Sune formula and mnemonic are revealed');
 await clickTrusted('[data-vt=recall-next]');
 assert(await evaluate("document.querySelector('.fish-recall-status').textContent.includes('2/2')&&!document.querySelector('#fishRecallFormula')"),'mirror sample begins without leaking the answer');
 assert(await evaluate("document.querySelector('#fishRecallCube').toDataURL()")!==firstFish,'mirror has a different actual cube');
 await clickTrusted('[data-recall-answer=Anti-Sune]');
 assert(await evaluate("document.querySelector('#fishRecallFormula').textContent===\"L D2 L′ D′ L D′ L′\"&&document.querySelector('.fish-recall-feedback').textContent.includes('ngay sau')"),'mirror reveals the real Anti-Sune formula and its early half turn');
 if(process.env.RUNNER_TEMP){
  const screenshot=await send('Page.captureScreenshot',{format:'png'});
  writeFileSync(resolve(process.env.RUNNER_TEMP,'rubic-v41-mesh-fish-recall.png'),Buffer.from(screenshot.data,'base64'));
 }
 await clickTrusted('[data-vt=recall-video]');
 await until(()=>evaluate("location.hash==='#video'&&document.querySelector('#vtStatus')?.textContent.includes('Hải Đăng')"));
 assert(await evaluate("document.querySelector('#vtChapters').options[1].value==='fish-mirror'"),'opens the correct narrated mirror lesson');

 // Camera fallback at a compact phone viewport. Seed only the interrupted scan for the mixed-input case.
 await evaluate("localStorage.removeItem('rubic-scan-review-v1');location.hash='scan'");
 await until(()=>evaluate("!!document.querySelector('[data-action=manual-scan]')"));
 await viewport(390,500);
 const bounds=await evaluate("(()=>{const b=document.querySelector('[data-action=manual-scan]').getBoundingClientRect();const n=document.querySelector('.scan-dock').getBoundingClientRect();return [b.top,b.bottom,b.height,n.top,n.bottom,innerHeight]})()");
 assert(bounds[2]>=44&&bounds[0]>=0&&bounds[1]<=bounds[3]&&bounds[4]<=bounds[5]+1,'manual fallback and scanner dock fit compact phone: '+bounds);
 await clickTrusted('[data-action=manual-scan]');
 await until(()=>evaluate("!!document.querySelector('.manual-grid')"));
 assert(await evaluate("document.querySelector('[data-manual-face=U]').getAttribute('aria-pressed')==='true'&&document.querySelector('[data-manual-cell=\"4\"]').disabled&&document.querySelector('[data-manual-command=save]').disabled"),'entry works without opening camera, fixed center and incomplete save guard');
 for(let i=0;i<9;i++)if(i!==4)await clickTrusted('[data-manual-cell="'+i+'"]');
 await clickTrusted('[data-manual-command=save]');
 const checkpoint=key=>"JSON.parse(localStorage.getItem('rubic-scan-review-v1'))?."+key;
 assert(await evaluate(checkpoint("manual")+'&&'+checkpoint("colors")+".slice(0,9)==='UUUUUUUUU'"),'single saved face persists locally even before 45 stickers');
 await send('Page.reload',{ignoreCache:true});
 await until(()=>evaluate("!!document.querySelector('[data-review-manual=U]')"));
 await clickTrusted('[data-action=resume-scan]');
 await until(()=>evaluate("document.querySelector('#scancount')?.textContent.includes('1/6 mặt · 9/54 ô')"));
 const realColors='UUUUUUBDDLBBLRRDRRDFFDFFRRRFFFDDBDDBFFRLLRLLULLLUBBUBB'; // solved + R U F2
 const incomplete=realColors.slice(0,26)+'?'+ '????D????'+realColors.slice(36);
 await evaluate("localStorage.setItem('rubic-scan-review-v1',JSON.stringify({v:1,at:Date.now(),colors:"+JSON.stringify(incomplete)+",low:[26],picks:[]}));location.hash='edit'");
 await send('Page.reload',{ignoreCache:true});
 await until(()=>evaluate("!!document.querySelector('[data-review-manual=F]')"));
 await clickTrusted('[data-review-manual=F]');
 assert(await evaluate("document.querySelector('[data-manual-cell=\"8\"]').textContent==='?'&&document.querySelector('[data-manual-face=F]').textContent.includes('8/9')"),'missing sticker is blank while eight scanned stickers remain');
 await clickTrusted('[data-manual-command=clear]');
 await clickTrusted('[data-manual-command=back]');
 await clickTrusted('[data-review-manual=F]');
 assert(await evaluate("document.querySelector('[data-manual-face=F]').textContent.includes('8/9')"),'discard does not delete scanned colors');
 await clickTrusted('[data-manual-color='+realColors[26]+']');
 await clickTrusted('[data-manual-cell="8"]');
 await clickTrusted('[data-manual-command=save]');
 await clickTrusted('[data-review-manual=D]');
 assert(await evaluate("document.querySelector('.manual-top').textContent.includes('Xanh lá')"),'correct adjacent center guide for the blank yellow face');
 for(let i=0;i<9;i++)if(i!==4){
  await clickTrusted('[data-manual-color='+realColors[27+i]+']');
  await clickTrusted('[data-manual-cell="'+i+'"]');
 }
 await clickTrusted('[data-manual-command=save]');
 assert(await evaluate(checkpoint("colors")+'==='+JSON.stringify(realColors)),'exactly reconstructs all 54 stickers without changing the scanned faces');
 await clickTrusted('[data-action=validate]');
 await until(()=>evaluate("location.hash==='#solve'||!!document.querySelector('#scanOrientation')"));
 for(let i=0;i<20&&await evaluate("location.hash!=='#solve'");i++){
  const q=await evaluate("document.querySelector('#scanOrientation')?.dataset.edge??null");
  if(q===null)await clickTrusted('#scanOrientation [data-action=validate]');
  else await clickTrusted('[data-orient-color='+realColors[+q]+']');
  await sleep(60);
 }
 await until(()=>evaluate("location.hash==='#solve'&&!!document.querySelector('#solveCount')"));
 await evaluate("localStorage.removeItem('rubic-scan-review-v1')");
 console.log('Manual scanner fallback: no camera, partial face, discard, reload, camera resume and mixed-input solve');

 // Paint a known nonuniform camera sample, then use the normal single-face shutter.
 const singleScramble='UUUUUULLDFBBFRRFRRFFRFFRDDRRRUDDBDDBFFDLLDLLBLLLUBBUBB';
 await evaluate("location.hash='scan'");
 await clickTrusted('[data-action=scan-menu]');
 await clickTrusted('[data-action=single-scan]');
 if(await evaluate("document.querySelector('[data-action=scan-auto]')?.getAttribute('aria-pressed')==='true'"))await clickTrusted('[data-action=scan-auto]');
 await evaluate(`(()=>{
  const control=document.createElement('canvas'), palette={U:'#f4f5fa',R:'#f34b58',F:'#25c77e',D:'#f9d34f',L:'#ff963c',B:'#427df5'};
  const draw=CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.drawImage=function(src,...args){
   if(src instanceof HTMLVideoElement&&src.videoWidth&&location.hash==='#scan'){
    control.width=src.videoWidth;control.height=src.videoHeight;
    const g=control.getContext('2d'),w=control.width,h=control.height,side=Math.min(w,h)*.58;
    g.fillStyle='#242431';g.fillRect(0,0,w,h);
    [...'UUUUUULLD'].forEach((color,i)=>{g.fillStyle=palette[color];g.fillRect((w-side)/2+(i%3)*side/3,(h-side)/2+Math.floor(i/3)*side/3,side/3+1,side/3+1)});
    return draw.call(this,control,...args);
   }
   return draw.call(this,src,...args);
  };
  window.restoreSingleDraw=()=>{CanvasRenderingContext2D.prototype.drawImage=draw};
 })()`);
 await clickTrusted('[data-action=scan-shutter]');
 await until(()=>evaluate("document.querySelector('#scanShutterLabel')?.textContent==='Chụp'&&document.querySelector('video')?.videoWidth>0"));
 await clickTrusted('[data-action=scan-shutter]');
 await until(()=>evaluate("document.querySelector('#scancount')?.textContent.includes('1/6 mặt · 9/54 ô')"));
 await clickTrusted('.scan-note [data-action=manual-scan]');
 await until(()=>evaluate("!!document.querySelector('.manual-grid')"));
 await evaluate("window.restoreSingleDraw()");
 const singleCells=()=>evaluate("Array.from(document.querySelectorAll('[data-manual-cell]')).map(b=>b.getAttribute('aria-label')).join(',')");
 const imported=await singleCells();
 assert(imported.split('chưa nhập').length===4&&imported.split('Trắng').length===7&&await evaluate(checkpoint("colors")+".slice(0,9)==='UUUUUU???'"),'single camera retained six whites, left exactly three colors for entry: '+imported);
 await send('Page.reload',{ignoreCache:true});
 await until(()=>evaluate("!!document.querySelector('[data-review-manual=U]')"));
 await clickTrusted('[data-review-manual=U]');
 assert(await singleCells()===imported,'partial-only checkpoint survives reload without new capture');
 for(const face of 'URFDLB'){
  const j='URFDLB'.indexOf(face)*9;
  if(face!=='U')await clickTrusted('[data-review-manual='+face+']');
  for(let k=face==='U'?6:0;k<9;k++)if(k!==4){
   await clickTrusted('[data-manual-color='+singleScramble[j+k]+']');
   await clickTrusted('[data-manual-cell="'+k+'"]');
  }
  await clickTrusted('[data-manual-command=save]');
 }
 assert(await evaluate(checkpoint("colors")+'==='+JSON.stringify(singleScramble)),'single-shot plus manual result reconstructs all 54 exact colors');
 await clickTrusted('[data-action=validate]');
 for(let i=0;i<20&&await evaluate("location.hash!=='#solve'");i++){
  await until(()=>evaluate("location.hash==='#solve'||!!document.querySelector('#scanOrientation')"));
  if(await evaluate("location.hash==='#solve'"))break;
  const q=await evaluate("document.querySelector('#scanOrientation')?.dataset.edge??null");
  if(q===null)await clickTrusted('#scanOrientation [data-action=validate]');
  else await clickTrusted('[data-orient-color='+singleScramble[+q]+']');
 }
 await until(()=>evaluate("location.hash==='#solve'&&!!document.querySelector('#solveCount')"));
 await evaluate("localStorage.removeItem('rubic-scan-review-v1')");
 console.log('Single camera mixed input: true shutter sampling, 6 white + 3 unknown, 54 exact colors and valid solve');

 // Each corner mode retains the same compatible measured subset from an actual shutter.
 const cornerColors='UUUUUULLDFBBFRRFRRFFRFFRDDRRRUDDBDDBFFDLLDLLB'+'LLLUBBUBB';
 const measured=[...cornerColors].map((c,i)=>i%9===4||('UFR'.includes('URFDLB'[Math.floor(i/9)])&&'UFR'.includes(c))?c:'?').join('');
 const points=[[[50,17.89],[60.57,23.89],[71.33,30],[39.43,23.89],[50,30],[60.76,36.22],[28.67,30],[39.24,36.22],[50,42.55]],[[23.33,39.5],[34,45.83],[44.67,52.17],[23.33,52.17],[34,58.5],[44.67,64.83],[23.33,64.83],[34,71.17],[44.67,77.5]],[[55.33,52.17],[66,45.83],[76.67,39.5],[55.33,64.83],[66,58.5],[76.67,52.17],[55.33,77.5],[66,71.17],[76.67,64.83]]];
 for(const [mode,title] of [['smart-scan','Khung 3 mặt'],['quick-scan','Quét 2 góc']]){
  await evaluate("location.hash='scan'");
  await clickTrusted('[data-action=scan-menu]');
  await clickTrusted('[data-action='+mode+']');
  if(await evaluate("document.querySelector('[data-action=scan-auto]')?.getAttribute('aria-pressed')==='true'"))await clickTrusted('[data-action=scan-auto]');
  await evaluate(`(()=>{
   const source=document.createElement('canvas'), colors=['UUUUUULLD','FFRFFRDDR','FBBFRRFRR'];
   const palette={U:'#f4f5fa',R:'#f34b58',F:'#25c77e',D:'#f9d34f',L:'#ff963c',B:'#427df5'},draw=CanvasRenderingContext2D.prototype.drawImage;
   CanvasRenderingContext2D.prototype.drawImage=function(src,...args){
    if(src instanceof HTMLVideoElement&&src.videoWidth&&location.hash==='#scan'){
     const w=source.width=src.videoWidth,h=source.height=src.videoHeight,sz=Math.min(w,h),g=source.getContext('2d');g.fillStyle='#242431';g.fillRect(0,0,w,h);
     ${JSON.stringify(points)}.forEach((face,j)=>face.forEach(([x,y],i)=>{g.fillStyle=palette[colors[j][i]];g.beginPath();g.arc((w-sz)/2+x*sz/100,(h-sz)/2+y*sz/100,sz*.039,0,Math.PI*2);g.fill()}));
     return draw.call(this,source,...args);
    }
    return draw.call(this,src,...args);
   };
   window.restoreCornerDraw=()=>{CanvasRenderingContext2D.prototype.drawImage=draw};
  })()`);
  await clickTrusted('[data-action=scan-shutter]');
  await until(()=>evaluate("document.querySelector('#scanShutterLabel')?.textContent==='Chụp'&&document.querySelector('video')?.videoWidth>0"));
  await clickTrusted('[data-action=scan-shutter]');
  await until(()=>evaluate("document.querySelector('#scancount').textContent.includes('3/6 mặt')"));
  await clickTrusted('.scan-note [data-action=manual-scan]');
  await until(()=>evaluate("!!document.querySelector('.manual-grid')"));
  await evaluate("window.restoreCornerDraw()");
  assert(await evaluate(checkpoint("colors")+'==='+JSON.stringify(measured)),title+' preserves exactly the measured subset and its orientations');
  await evaluate("localStorage.removeItem('rubic-scan-review-v1')");
 }
 console.log('Corner camera manual fallback: both modes capture a real sample, exact measured subset preserved');



 await evaluate("location.hash='video-lessons'");
 await clickTrusted('[data-error-id=white-check-a]');
 await until(()=>evaluate("document.querySelector('#vtStatus')?.textContent.includes('Hải Đăng')"));
 await clickTrusted('#vtErrorMore');
 assert(await evaluate("!document.querySelector('#vtExportLite').disabled&&document.querySelector('#vtExportLite').getBoundingClientRect().height>=44"),'compact export is available as an explicit optional control');
 const exportStart=Date.now();
 await clickTrusted('#vtExportLite');
 await until(()=>evaluate("!document.querySelector('#vtDownload')?.hidden&&document.querySelector('#vtDownload').download.includes('-gon-')"),120000);
 const data=await evaluate("(async()=>{const b=await fetch(document.querySelector('#vtDownload').href).then(r=>r.blob()),a=new Uint8Array(await b.arrayBuffer());let s='';for(let i=0;i<a.length;i+=32768)s+=String.fromCharCode(...a.subarray(i,i+32768));return {base64:btoa(s),type:b.type}})()");
 const sample=join(dir,'rubic-light.'+(data.type.includes('mp4')?'mp4':'webm')),bytes=Buffer.from(data.base64,'base64');
 writeFileSync(sample,bytes);
 const ff=spawnSync('ffprobe',['-v','error','-show_entries','stream=codec_type,width,height:format=duration','-of','json',sample],{encoding:'utf8'});
 assert(ff.status===0,'compact export must be playable: '+ff.stderr);
 const probe=JSON.parse(ff.stdout),stream=probe.streams.find(s=>s.codec_type==='video');
 assert(stream?.width===432&&stream?.height===768&&probe.streams.some(s=>s.codec_type==='audio')&&Number(probe.format.duration)>15,'actual compact export preserves the complete vertical video and audio: '+JSON.stringify(probe));
 if(process.env.RUNNER_TEMP)writeFileSync(resolve(process.env.RUNNER_TEMP,'rubic-v41-test-export-lite.'+(data.type.includes('mp4')?'mp4':'webm')),bytes);
 console.log('Compact export: '+bytes.length+' bytes, 432 × 768, '+probe.format.duration+' s, '+(Date.now()-exportStart)+' ms encoding+download, real audio track');

 await evaluate("location.hash='video-lessons';");
 // A real standalone sample closes on its four yellow edges, not a generic solved frame.
 await clickTrusted('[data-classic-id=yellow-cross-line]');
 await until(()=>evaluate("document.querySelector('#vtStatus')?.textContent.includes('Hải Đăng')"));
 await evaluate("(()=>{const e=document.querySelector('#vtSeek');e.value=Number(e.max)-.5;e.dispatchEvent(new Event('input',{bubbles:true}))})()");
 await until(()=>evaluate("document.querySelector('#videoCanvas')?.dataset.yellowCrossResult==='4/4'"));
 assert(await evaluate("document.querySelector('#vtPllStatus')?.textContent.includes('Không tính các góc')"),'four-edge checkpoint has accessible completion text');
 await clickTrusted('[data-vt=back]');
 await until(()=>evaluate("!!document.querySelector('[data-classic-id=white-cross]')"));
 // Last, to avoid priming the audio cache before network assertions above.
 for(const [lesson,half,name] of [['fish','6','Sune'],['fish-mirror','2','Anti-Sune']]){
  await evaluate("location.hash='video-lessons';");
  await clickTrusted('[data-classic-id='+lesson+']');
  await until(()=>evaluate("document.querySelector('#vtStatus')?.textContent.includes('Hải Đăng')"));
  await evaluate("(()=>{const e=document.querySelector('#vtSeek');e.value=Number(e.max)-.3;e.dispatchEvent(new Event('input',{bubbles:true}))})()");
  await until(()=>evaluate("document.querySelector('#videoCanvas')?.dataset.fishHalf==="+JSON.stringify(half)));
  assert(await evaluate("(()=>{const c=document.querySelector('#videoCanvas'),m=c.dataset.fishFormula.split(' '),s=document.querySelector('#vtPllStatus');return m.length===7&&m[Number(c.dataset.fishHalf)-1]==='D2'&&s.textContent.startsWith("+JSON.stringify(name)+")})()"),'exact seven moves and accessible half-turn checkpoint for '+lesson);
  await clickTrusted('[data-vt=back]');
  await until(()=>evaluate("!!document.querySelector('[data-classic-id=white-cross]')"));
 }

 await evaluate("location.hash='video-lessons/white-corners-wrong'");
 await clickTrusted('.video-library-link [data-error-id=white-corners-wrong]');
 await until(()=>evaluate("document.querySelector('#vtStatus')?.textContent.includes('Hải Đăng')"));
 const cornerErrorData=()=>evaluate("(()=>{const d=document.querySelector('#videoCanvas').dataset;return [d.videoQuiz,d.videoQuizAnswer,d.whiteCornerUp,d.whiteCornerMatches,d.videoView,d.whiteCornerQuizSides]})()");
 let cornerBefore=await cornerErrorData();
 assert(cornerBefore[0]==='question'&&!cornerBefore[1]&&!cornerBefore[3]&&cornerBefore[5]==='FFB,LRF,RBR,BLL','all four raw side clues shown but answer held back');
 await clickTrusted('[data-vt=next]');
 let cornerReveal=await cornerErrorData();
 assert(cornerReveal[0]==='reveal'&&cornerReveal[1]==='1/4'&&cornerReveal[2]==='4/4'&&cornerReveal[3]==='1/4'&&cornerReveal[4]===cornerBefore[4],'same view, four white-up but only one correct');
 await evaluate("(()=>{const e=document.querySelector('#vtSeek');e.value=Number(e.max)-.3;e.dispatchEvent(new Event('input',{bubbles:true}))})()");
 await until(()=>evaluate("document.querySelector('#videoCanvas')?.dataset.whiteCornerMatches==='4/4'"));
 await clickTrusted('[data-vt=back]');
 await until(()=>evaluate("location.hash==='#video-lessons/white-corners-wrong'"));

 await evaluate("location.hash='video-lessons/white-corners-twisted'");
 await clickTrusted('.video-library-link [data-error-id=white-corners-twisted]');
 await until(()=>evaluate("document.querySelector('#vtStatus')?.textContent.includes('Hải Đăng')"));
 const twistData=()=>evaluate("(()=>{const d=document.querySelector('#videoCanvas').dataset;return [d.videoQuiz,d.videoQuizAnswer,d.whiteCornerPlaced,d.whiteCornerUp,d.whiteTwistSideMarks,d.videoView]})()");
 const twistBefore=await twistData();
 assert(twistBefore[0]==='question'&&!twistBefore[1]&&!twistBefore[2]&&!twistBefore[4],'the two real errors are not labeled during the quiz');
 await clickTrusted('[data-vt=next]');
 const twistShow=await twistData();
 assert(twistShow.slice(0,5).join('|')==='reveal|Sai hướng|4/4|2/4|F2,F0'&&twistShow[5]===twistBefore[5],'same 3D view reveals 4 proper places with 2 whites facing up, outlines both real side whites');
 assert(mp3Responses.filter(x=>x.status===200&&x.url.includes('/teach-white-twist-')).length>=3,'all three new Hải Đăng clips returned as actual audio assets');
 assert(await evaluate("document.querySelector('#vtPllStatus').textContent.includes('4 trên 4 góc đúng khe')"),'screen reader receives the distinction');
 await evaluate("(()=>{const e=document.querySelector('#vtSeek');e.value=Number(e.max)-.3;e.dispatchEvent(new Event('input',{bubbles:true}))})()");
 await until(()=>evaluate("document.querySelector('#videoCanvas')?.dataset.whiteCornerUp==='4/4'"));
 assert(await evaluate("document.querySelector('#vtStep').textContent==='Bước 18/18'&&!document.querySelector('#videoCanvas').dataset.whiteTwistSideMarks"),'all exact turns complete and side marks clear only after the repair');
 await clickTrusted('[data-vt=back]');
 await until(()=>evaluate("location.hash==='#video-lessons/white-corners-twisted'"));
 console.log('White corner twist: tests true same-slot cases, both correct side stickers, 18 exact moves and all narrated clips.');
 await evaluate("location.hash='video-lessons/pll-h'");
 await clickTrusted('.video-library-link [data-classic-id=pll-h]');
 await until(()=>evaluate("document.querySelector('#vtStatus')?.textContent.includes('Hải Đăng')"));
 await clickTrusted('[data-vt=next]');
 await until(()=>evaluate("document.querySelector('#videoCanvas')?.dataset.pllHPairs==='FB,RL'"));
 assert(await evaluate("document.querySelector('#videoCanvas').dataset.pllMatches==='0/4'&&document.querySelector('#vtPllStatus').textContent.includes('Hoán vị H')"),'H lesson shows two genuine opposite pairs and says its name');
 assert(mp3Responses.some(x=>x.status===200&&x.url.includes('teach-pll-h-intro.mp3'))&&mp3Responses.some(x=>x.status===200&&x.url.includes('teach-pll-h-done.mp3')),'both brand-new spoken tracks loaded as real audio');
 await evaluate("(()=>{const e=document.querySelector('#vtSeek');e.value=Number(e.max)-.3;e.dispatchEvent(new Event('input',{bubbles:true}))})()");
 await until(()=>evaluate("document.querySelector('#videoCanvas')?.dataset.pllMatches==='4/4'"));
 assert(await evaluate("!document.querySelector('#videoCanvas').dataset.pllHPairs&&document.querySelector('#vtStep').textContent==='Bước 11/11'"),'all 11 turns checked; opposite pair markers clear after solving');
 await clickTrusted('[data-vt=back]');
 await until(()=>evaluate("location.hash==='#video-lessons/pll-h'"));

 for(const [id,cycle] of [['pll-ua','RFLR'],['pll-ub','LFRL']]){
  await evaluate("location.hash='video-lessons/"+id+"'");
  await clickTrusted('.video-library-link [data-classic-id='+id+']');
  await until(()=>evaluate("document.querySelector('#vtStatus')?.textContent.includes('Hải Đăng')"));
  assert(await evaluate("(()=>{const c=document.querySelector('#videoCanvas').dataset;return c.pllUFixed==='B'&&c.pllMatches==='1/4'&&c.videoCenters.includes('B:B')})()"),id+' keeps the one matched blue row exposed at the same back view');
  await clickTrusted('[data-vt=next]');
  const sliderEnd=await evaluate("Number(document.querySelector('#vtSeek').value)+2");
  await evaluate("(()=>{const e=document.querySelector('#vtSeek');e.value="+JSON.stringify(sliderEnd)+";e.dispatchEvent(new Event('input',{bubbles:true}))})()");
  await until(()=>evaluate("document.querySelector('#videoCanvas')?.dataset.pllUCycle==="+JSON.stringify(cycle)));
  assert(mp3Responses.some(x=>x.status===200&&x.url.includes('teach-'+id+'.mp3')),id+' named track loaded as audio');
  await evaluate("(()=>{const e=document.querySelector('#vtSeek');e.value=Number(e.max)-.3;e.dispatchEvent(new Event('input',{bubbles:true}))})()");
  await until(()=>evaluate("document.querySelector('#videoCanvas')?.dataset.pllMatches==='4/4'"));
  assert(await evaluate("!document.querySelector('#videoCanvas').dataset.pllUCycle&&document.querySelector('#vtStep').textContent==='Bước 11/11'"),id+' resolves all four rows and no stale arrows');
  await clickTrusted('[data-vt=back]');
  await until(()=>evaluate("location.hash==='#video-lessons/"+id+"'"));
 }
 await evaluate("location.hash='video-lessons/white-daisy'");
 await clickTrusted('.video-library-link [data-classic-id=white-daisy]');
 await until(()=>evaluate("document.querySelector('#vtStatus')?.textContent.includes('Hải Đăng')"));
 await until(()=>evaluate("document.querySelector('#videoCanvas')?.dataset.videoPatternFace==='D'"));
 assert(await evaluate("(()=>{const d=document.querySelector('#videoCanvas').dataset;return d.daisyPlaced==='0'&&!d.daisyMatches&&d.videoPatternSlots==='4:center,1:edge,3:edge,5:edge,7:edge'})()"),'four white markers around the yellow center, no false side match');
 await clickTrusted('[data-vt=next]');
 await clickTrusted('[data-vt=next]');
 await until(()=>evaluate("document.querySelector('#videoCanvas')?.dataset.daisyMatches==='FRBL'"));
 assert(['teach-daisy-open','teach-daisy-align'].every(k=>mp3Responses.some(r=>r.status===200&&r.url.includes(k+'.mp3'))),'real voice for the flower and how to line up the first edge');
 await evaluate("(()=>{const e=document.querySelector('#vtSeek');e.value=Number(e.max)-.3;e.dispatchEvent(new Event('input',{bubbles:true}))})()");
 await until(()=>evaluate("document.querySelector('#videoCanvas')?.dataset.videoStage==='white-cross-done'&&document.querySelector('#videoCanvas').dataset.daisyPlaced==='4'"));
 assert(await evaluate("document.querySelector('#vtStep').textContent==='Bước 5/5'"),'verify the last state without counting the corners');

 await evaluate("localStorage.removeItem('rubic-guide-camera');location.hash='video-lessons/fish-mirror'");
 await clickTrusted('.video-library-link [data-classic-id=fish-mirror]');
 await until(()=>evaluate("document.querySelector('#vtStatus')?.textContent.includes('Hải Đăng')"));
 if(await evaluate("document.querySelector('#vtToggle').textContent.includes('Tạm dừng')"))await clickTrusted('#vtToggle');
 assert(await evaluate("document.querySelector('#vtFixedToggle')?.getAttribute('aria-pressed')==='true'"),'clean entry uses a fixed camera');
 const seekCamera=()=>evaluate(`(()=>{
  const p=document.querySelector('#vtChapters'),e=document.querySelector('#vtSeek'),c=document.querySelector('#videoCanvas');
  p.value='fish-mirror';p.dispatchEvent(new Event('change',{bubbles:true}));const start=+e.value, seen={};
  for(let t=start;t<+e.max;t+=.22){
   e.value=t;e.dispatchEvent(new Event('input',{bubbles:true}));
   const d=c.dataset,move=d.fixedArrow;
   if(move&&!seen[move])seen[move]={face:d.fixedInset,view:d.videoView,phase:d.videoPhase,layer:d.videoLayer,time:t};
   if(seen.L&&seen.D2)break;
  }
  return seen;
 })()`);
 const fixedMoves=await seekCamera();
 assert(fixedMoves.L?.face==='L'&&fixedMoves.D2?.face===''&&fixedMoves.L.view===fixedMoves.D2.view&&Object.values(fixedMoves).every(d=>d.phase==='prepare'&&d.layer),'hidden L inset and visible D2 share one camera and mark the real layer '+JSON.stringify(fixedMoves));
 await evaluate("(()=>{const e=document.querySelector('#vtSeek');e.value="+JSON.stringify(fixedMoves.L.time)+";e.dispatchEvent(new Event('input',{bubbles:true}))})()");
 if(process.env.RUNNER_TEMP)writeFileSync(resolve(process.env.RUNNER_TEMP,'rubic-v41-mesh-fixed-hidden.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 const beforeToggle=await evaluate("document.querySelector('#vtStep').textContent");
 await clickTrusted('#vtFixedToggle');
 assert(await evaluate("document.querySelector('#vtFixedToggle').getAttribute('aria-pressed')==='false'&&localStorage.getItem('rubic-guide-camera')==='follow'&&document.querySelector('#vtStep').textContent==="+JSON.stringify(beforeToggle)),'the optional follow mode keeps the current move');
 await clickTrusted('#vtFixedToggle');
 assert(await evaluate("document.querySelector('#vtFixedToggle').getAttribute('aria-pressed')==='true'&&localStorage.getItem('rubic-guide-camera')==='fixed'"),'fixed mode setting persists');

 await clickTrusted('[data-vt=back]');
 await evaluate("location.hash='video-lessons/right-hand-four'");
 await clickTrusted('.video-library-link [data-classic-id=right-hand-four]');
 await until(()=>evaluate("document.querySelector('#vtStatus')?.textContent.includes('Hải Đăng')"));
 if(await evaluate("document.querySelector('#vtToggle').textContent.includes('Tạm dừng')"))await clickTrusted('#vtToggle');
 assert(await evaluate(`document.querySelector('#videoCanvas').dataset.rhythm==="R U R' U'"`),'the whole real rhythm stays on screen');
 assert(await evaluate("(()=>{const h=document.querySelector('#vtRhythmHUD'),r=h.getBoundingClientRect();return h.children.length===4&&r.height>=44&&r.right<=innerWidth&&r.bottom<=innerHeight})()"),'phone shows four caption cards without scrolling');
 const rhythmBeats=['Lên','Qua trái','Xuống','Về phải'];
 for(const [i,word] of rhythmBeats.entries()){
  await clickTrusted('[data-vt=next]');
  await until(()=>evaluate("document.querySelector('#videoCanvas').dataset.rhythmBeat==="+JSON.stringify(String(i+1))));
  assert(await evaluate("document.querySelector('#vtRhythmHUD [aria-current=step]')?.textContent.includes("+JSON.stringify(word)+")"),'phone display highlights the same beat');

  assert(await evaluate("(()=>{const d=document.querySelector('#videoCanvas').dataset;return d.rhythmCue==="+JSON.stringify(word)+"&&d.videoView==='0'&&d.videoPhase==='prepare'&&d.videoLayer==="+JSON.stringify(i%2?'U':'R')+"})()"),'active word, real layer and fixed camera agree at beat '+(i+1));
 }
 assert(mp3Responses.some(x=>x.status===200&&x.url.includes('group-right-up-a.mp3')),'actual named formula voice loaded');
 await clickTrusted('[data-vt=next]');
 assert(await evaluate("document.querySelector('#vtStep').textContent==='Bước 4/4'&&!document.querySelector('#videoCanvas').dataset.rhythmBeat"),'all four legal moves finish once without stale active word');

 await clickTrusted('[data-vt=back]');
 // Use a fresh document so earlier fake-camera streams and decoded 3D lessons cannot delay this camera startup.
 await evaluate("localStorage.removeItem('rubic-scan-review-v1')");
 const guidedUrl=new URL(target.href);guidedUrl.searchParams.set('guidedQA','fresh');guidedUrl.hash='scan';
 await send('Page.navigate',{url:guidedUrl.href});
 await until(()=>evaluate("location.hash==='#scan'&&!!document.querySelector('.scan-note [data-action=guided-scan]')"));
 await clickTrusted('.scan-note [data-action=guided-scan]');
 await until(()=>evaluate("!!document.querySelector('[data-manual-command=guided-open]')"));
 const guidedPose=()=>evaluate("document.querySelector('.guided-pose')?.textContent");
 assert(await guidedPose()==='Nhìn thẳng: Xanh láPhía trên: TrắngBên phải: Đỏ','front, top and right match the cube orientation');
 await viewport(390,600);
 assert(await evaluate("(()=>{const grid=document.querySelector('.manual-grid').getBoundingClientRect(),palette=document.querySelector('.palette').getBoundingClientRect(),picker=document.querySelector('.manual-choose').getBoundingClientRect(),nav=document.querySelector('nav').getBoundingClientRect();return grid.top>0&&grid.bottom<palette.top&&palette.bottom<innerHeight&&nav.height===0&&picker.top>palette.bottom})()"),'color grid and palette fit above navigation; secondary face picker is out of their way');

 const guidedColors='UUUUUUBDDLBBLRRDRRDFFDFFRRRFFFDDBDDBFFRLLRLLULLLUBBUBB';
 const guidedFirst=guidedColors.slice(18,27),guidedPalette={U:'#f4f5fa',R:'#f34b58',F:'#25c77e',D:'#f9d34f',L:'#ff963c',B:'#427df5'};
 await clickTrusted('[data-manual-color='+guidedFirst[0]+']');
 await clickTrusted('[data-manual-cell="0"]');
 await clickTrusted('[data-manual-command=cube-open]');
 await until(()=>evaluate("!!document.querySelector('#guidedCubeCanvas')?.dataset.centers"));
 const cubeVisible=()=>evaluate("document.querySelector('#guidedCubeCanvas')?.dataset.visible");
 assert((await cubeVisible()).includes('F')&&!(await cubeVisible()).includes('B'),'rear face initially hidden');
 for(let i=0;i<3&&!(await cubeVisible()).includes('B');i++){
  const c=await evaluate("(()=>{const r=document.querySelector('#guidedCubeCanvas').getBoundingClientRect();return {x:r.x+r.width*.82,y:r.y+r.height*.52,dx:r.width*.62}})()");
  await send('Input.dispatchMouseEvent',{type:'mousePressed',x:c.x,y:c.y,button:'left',clickCount:1});
  for(let j=1;j<=6;j++)await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:c.x-c.dx*j/6,y:c.y,button:'left',buttons:1});
  await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:c.x-c.dx,y:c.y,button:'left',clickCount:1});
 }
 await until(async()=>((await cubeVisible())||'').includes('B'));
 const rear=await evaluate("(()=>{const c=document.querySelector('#guidedCubeCanvas'),r=c.getBoundingClientRect(),[x,y]=JSON.parse(c.dataset.centers).B;return {x:r.left+x*r.width/c.width,y:r.top+y*r.height/c.height}})()");
 await send('Input.dispatchMouseEvent',{type:'mousePressed',...rear,button:'left',clickCount:1});
 await send('Input.dispatchMouseEvent',{type:'mouseReleased',...rear,button:'left',clickCount:1});
 await until(()=>evaluate("!document.querySelector('#guidedCubeCanvas')&&document.querySelector('#guidedCubeThumb')?.dataset.face==='B'"));
 assert((await guidedPose()).includes('Xanh dương'),'touching the rotated rear face changes the actual scan target');
 await clickTrusted('[data-manual-command=cube-open]');await clickTrusted('[data-cube-face=F]');
 await until(()=>evaluate("document.querySelector('#guidedCubeThumb')?.dataset.face==='F'"));
 assert(await evaluate("document.querySelector('#guidedCubeThumb').dataset.tiles[0]==="+JSON.stringify(guidedFirst[0])),'partial edit was retained across face selection');
 await clickTrusted('#guidedConfirm');

 await evaluate(`(()=>{
  const draw=CanvasRenderingContext2D.prototype.drawImage,im=document.createElement('canvas'),palette=${JSON.stringify(guidedPalette)};let wrong=true,frame=0;
  window.guidedCorrectCenter=()=>{wrong=false};window.restoreGuidedDraw=()=>{CanvasRenderingContext2D.prototype.drawImage=draw};
  CanvasRenderingContext2D.prototype.drawImage=function(src,...args){
   if(src instanceof HTMLVideoElement&&src.closest('#guidedScreen')&&src.videoWidth){
    im.width=src.videoWidth;im.height=src.videoHeight;const g=im.getContext('2d'),w=im.width,h=im.height,side=Math.min(w,h)*.58;
    g.fillStyle='#243341';g.fillRect(0,0,w,h);frame++;
    [...${JSON.stringify(guidedFirst)}].forEach((color,i)=>{
     if(wrong&&i===4)color='R';
     if(i===8)color=frame%2?'L':'U';
     g.fillStyle=palette[color];g.fillRect((w-side)/2+(i%3)*side/3,(h-side)/2+Math.floor(i/3)*side/3,side/3+1,side/3+1)
    });return draw.call(this,im,...args)
   }return draw.call(this,src,...args)
  };
 })()`);
 await clickTrusted('[data-manual-command=guided-open]');
 await until(()=>evaluate("!!document.querySelector('#guidedScreen video')"),6000).catch(async e=>{throw Error(e.message+' opening guided panel: '+await evaluate("document.querySelector('.manual-entry')?.innerText"))});
 await until(()=>evaluate("document.querySelector('#guidedScreen video')?.readyState>=2"),25000).catch(async e=>{throw Error(e.message+' starting camera: '+await evaluate("(()=>{const v=document.querySelector('#guidedScreen video');return JSON.stringify({message:document.querySelector('#guidedStatus')?.textContent,state:v?.readyState,stream:v?.srcObject?.active,width:v?.videoWidth})})()"))});
 await sleep(930);
 assert(await evaluate("document.querySelector('[data-manual-command=guided-take]').disabled"),'red center cannot be saved as the front green face');
 await evaluate("window.guidedCorrectCenter()");
 await until(()=>evaluate("!document.querySelector('[data-manual-command=guided-take]').disabled&&document.querySelector('#guidedStatus').textContent.includes('7/8')"),9500);
 await clickTrusted('[data-manual-command=guided-take]');
 await evaluate("window.restoreGuidedDraw()");
 await until(()=>evaluate(`document.querySelector('[data-manual-cell="8"]')?.textContent==='?'`));
 assert(await evaluate("!document.querySelector('#guidedScreen')"),'camera closes after taking the good cells');
 assert(await evaluate("document.querySelector('#guidedCubeThumb').dataset.face==='F'&&document.querySelector('#guidedCubeThumb').dataset.tiles==="+JSON.stringify(guidedFirst.slice(0,8)+'?')),'3D thumbnail updates the exact scanned face, only the doubtful sticker stays blank');

 assert(await evaluate("document.querySelector('.palette').getBoundingClientRect().bottom<innerHeight"),'capture feedback does not push the color palette out of view');

 await clickTrusted('[data-manual-color='+guidedFirst[8]+']');await clickTrusted('[data-manual-cell="8"]');
 await clickTrusted('[data-manual-command=save]');
 assert(await guidedPose()==='Nhìn thẳng: ĐỏPhía trên: TrắngBên phải: Xanh dương','save moves directly to the correct next face');
 for(const f of 'RBLUD'){
  const i='URFDLB'.indexOf(f)*9;
  for(let j=0;j<9;j++)if(j!==4){await clickTrusted('[data-manual-color='+guidedColors[i+j]+']');await clickTrusted('[data-manual-cell="'+j+'"]')}
  await clickTrusted('[data-manual-command=save]');
 }
 assert(await evaluate("(()=>{const v=JSON.parse(localStorage.getItem('rubic-scan-review-v1'));return v.colors==="+JSON.stringify(guidedColors)+"&&v.aligned==='FRBLUD'&&!document.querySelector('#scanOrientation')})()"),'six faces captured in canonical orientation with no lost or fabricated sticker');
 await clickTrusted('[data-action=validate]');
 await until(()=>evaluate("location.hash==='#solve'&&!!document.querySelector('#solveCount')"));
 console.log('Guided scan: actual camera draw, wrong center rejected, unstable cell blank, auto-next, exact 54 and no orientation guessing.');

 // A real R scramble leaves the red face solid. Enter it in one action and
 // ensure the 3D preview and saved states reflect the intended, real puzzle.
 await evaluate("localStorage.removeItem('rubic-scan-review-v1');location.hash='scan'");
 await clickTrusted('.scan-note [data-action=guided-scan]');
 await clickTrusted('[data-manual-command=cube-open]');
 await clickTrusted('[data-cube-face=R]');
 await until(()=>evaluate("document.querySelector('#guidedCubeThumb')?.dataset.face==='R'"));
 const solidBtn='[data-manual-command=solid-fill]';
 await until(()=>evaluate("document.querySelector('[data-manual-command=solid-fill]')?.textContent.includes('đỏ')"));
 await clickTrusted(solidBtn);
 assert(await evaluate("document.querySelector('#guidedCubeThumb').dataset.tiles==='RRRRRRRRR'&&!localStorage.getItem('rubic-scan-review-v1')"),'eight claimed stickers arrive only in the current draft before saving');
 await clickTrusted('[data-manual-command=solid-undo]');
 assert(await evaluate("document.querySelector('#guidedCubeThumb').dataset.tiles==='????R????'"),'undo reinstates exactly the original blank cells');
 await clickTrusted('[data-manual-color=F]');
 await clickTrusted('[data-manual-cell="0"]');
 assert(await evaluate("!document.querySelector('[data-manual-command=solid-fill]')"),'mixed existing color stops bulk entry');
 await clickTrusted('[data-manual-command=clear]');
 await clickTrusted(solidBtn);
 await clickTrusted('[data-manual-command=save]');
 await until(()=>evaluate("document.querySelector('#guidedCubeThumb')?.dataset.face==='B'"));
 assert(await evaluate("(()=>{const v=JSON.parse(localStorage.getItem('rubic-scan-review-v1'));return v.aligned==='R'&&v.colors.slice(9,18)==='RRRRRRRRR'&&v.colors.split('R').length===10})()"),'one solid red face persisted, automatic next remains correct with exactly nine red stickers');
 console.log('Solid-face entry: eight taps to one, undo works, mixed colors protected, saved red face goes straight to blue.');

 await evaluate("location.hash='video-lessons/right-hand-four'");
 await until(()=>evaluate(`!!document.querySelector('.video-library-link a[href="#rhythm-drill"]')`));
 await evaluate(`document.querySelector('.video-library-link a[href="#rhythm-drill"]').click()`);
 await until(()=>evaluate("document.querySelector('#rhythmRecall')?.dataset.step==='0'"));
 const readRecall=()=>evaluate(`(()=>{const p=document.querySelector('#rhythmRecall');return {at:p.dataset.step,colors:document.querySelector('#rhythmRecallCube').dataset.colors,text:document.querySelector('#rhythmRecallFeedback').textContent}})()`);
 const initialRecall=await readRecall();
 assert(await evaluate("(()=>{const nav=document.querySelector('nav').getBoundingClientRect(),choice=document.querySelector('.rhythm-drill-choices').getBoundingClientRect();return choice.height>=44&&choice.bottom<=nav.top})()"),'all four targets are visible above phone navigation');

 assert(initialRecall.text.includes('được ẩn')&&initialRecall.colors.length===54,'starts without the formula on the actual source cube');
 await clickTrusted('[data-rhythm-answer=U]');
 assert((await readRecall()).colors===initialRecall.colors&&(await readRecall()).at==='0'&&(await readRecall()).text.includes('vẫn giữ nguyên'),'wrong first pick never turns the cube');
 await clickTrusted('[data-rhythm-command=hint]');
 assert((await readRecall()).text.includes('tầng phải lên')&&(await readRecall()).colors===initialRecall.colors,'optional physical hint, not an automatic turn');
 for(const [i,move] of ['R','U',"R'","U'"].entries()){
  const before=await readRecall();
  await clickTrusted('[data-rhythm-answer='+JSON.stringify(move)+']');
  await until(async()=>(await readRecall()).at===String(i+1),5000);
  assert((await readRecall()).colors!==before.colors,'one correct step animates the actual cube');
 }
 assert((await readRecall()).colors==='UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB','whole real puzzle solved exactly after four answers');
 await clickTrusted('[data-rhythm-command=restart]');
 assert((await readRecall()).at==='0'&&(await readRecall()).colors===initialRecall.colors,'retry resets the exact same practice puzzle');
 console.log('Four-beat recall: wrong answer leaves cube unchanged, optional hint, exact four-turn solve, reset.');

 // Fresh camera document prevents unrelated earlier media sessions from
 // affecting the exact guided control we test here.
 await evaluate("localStorage.removeItem('rubic-scan-review-v1')");
 const whiteUrl=new URL(target.href);whiteUrl.searchParams.set('guidedWhiteQA','fresh');whiteUrl.hash='scan';
 await send('Page.navigate',{url:whiteUrl.href});
 await until(()=>evaluate("location.hash==='#scan'&&!!document.querySelector('.scan-note [data-action=guided-scan]')"));
 await clickTrusted('.scan-note [data-action=guided-scan]');
 await clickTrusted('[data-manual-face=U]');
 await until(()=>evaluate("document.querySelector('#guidedCubeThumb')?.dataset.face==='U'"));
 await evaluate(`(()=>{
  const raw=CanvasRenderingContext2D.prototype.drawImage,c=document.createElement('canvas');
  let stage=0;window.whiteGridStage=x=>{stage=x};
  window.restoreWhiteDraw=()=>{CanvasRenderingContext2D.prototype.drawImage=raw};
  CanvasRenderingContext2D.prototype.drawImage=function(v,...args){
   if(!(v instanceof HTMLVideoElement)||!v.closest('#guidedScreen')||!v.videoWidth)return raw.call(this,v,...args);
   c.width=v.videoWidth;c.height=v.videoHeight;const g=c.getContext('2d'),w=c.width,h=c.height,b=Math.min(w,h)*.58;
   g.fillStyle='#dde0e4';g.fillRect(0,0,w,h);
   const x=(w-b)/2,y=(h-b)/2;
   if(stage===1){
    g.fillStyle='#363942';for(const k of [1,2]){g.fillRect(x+k*b/3-b*.009,y,b*.018,b);g.fillRect(x,y+k*b/3-b*.009,b,b*.018);}
   }else if(stage===2){
    g.fillStyle='#f7ce27';for(const i of [3,5])g.fillRect(x+(i%3)*b/3,y+Math.floor(i/3)*b/3,b/3,b/3);
   }
   return raw.call(this,c,...args);
  };
 })()`);
 await clickTrusted('[data-manual-command=guided-open]');
 await until(()=>evaluate("document.querySelector('#guidedScreen video')?.readyState>=2"),25000);
 await until(()=>evaluate("document.querySelector('#guidedStatus')?.textContent.includes('Chưa thấy khe')"),9000);
 assert(await evaluate("document.querySelector('[data-manual-command=guided-take]').disabled&&document.querySelector('#guidedCubeThumb').dataset.tiles==='????U????'"),'pure white background never writes nine false whites to the 3D cube');
 await evaluate("whiteGridStage(1)");
 await until(()=>evaluate("!document.querySelector('[data-manual-command=guided-take]').disabled&&document.querySelector('#guidedCubeThumb').dataset.tiles==='UUUUUUUUU'"),12000);
 await evaluate("whiteGridStage(2)");
 await until(()=>evaluate("!document.querySelector('[data-manual-command=guided-take]').disabled&&document.querySelector('#guidedCubeThumb').dataset.tiles==='UUUDUDUUU'"),12000);
 await clickTrusted('[data-manual-command=guided-take]');
 await evaluate("restoreWhiteDraw()");
 assert(await evaluate("document.querySelector('#guidedCubeThumb').dataset.tiles==='UUUDUDUUU'"),'seven whites and two yellows still save exactly');
 console.log('Guided white face: flat start refused, real separators accept white, mixed face saves all nine exactly.');
 // Detect an impossible tenth sticker before advancing, not after six faces.
 await evaluate("localStorage.removeItem('rubic-scan-review-v1');location.hash='scan'");
 await clickTrusted('.scan-note [data-action=guided-scan]');
 await clickTrusted('[data-manual-face=R]');
 await clickTrusted('[data-manual-command=solid-fill]');
 await clickTrusted('[data-manual-command=save]');
 await until(()=>evaluate("document.querySelector('#guidedCubeThumb')?.dataset.face==='B'"));
 await clickTrusted('[data-manual-command=solid-fill]');
 await clickTrusted('[data-manual-color=R]');
 await clickTrusted('[data-manual-cell="0"]');
 assert(await evaluate("document.querySelector('#guidedAudit').textContent.includes('Đỏ: 10/9')&&document.querySelector('[data-manual-cell=\"0\"]').hasAttribute('data-color-review')&&document.querySelector('[data-manual-command=save]').disabled"),'completed face with ten red stickers is flagged and cannot advance');
 await clickTrusted('[data-audit-face=R]');
 assert(await evaluate("document.querySelector('#guidedCubeThumb').dataset.tiles==='RRRRRRRRR'&&document.querySelectorAll('.manual-grid [data-color-review]').length===8"),'other affected face is one tap away and never marks a fixed center');
 await clickTrusted('[data-audit-face=B]');
 assert(await evaluate("document.querySelector('#guidedCubeThumb').dataset.tiles==='RBBBBBBBB'"),'reviewing another face preserves every unsaved tile');
 await clickTrusted('[data-manual-color=B]');
 await clickTrusted('[data-manual-cell="0"]');
 assert(await evaluate("!document.querySelector('#guidedAudit')"),'correcting one sticker removes the count warning immediately');
 await clickTrusted('#guidedConfirm');
 assert(await evaluate("!document.querySelector('[data-manual-command=save]').disabled"),'the existing return-to-face orientation confirmation still unlocks save');
 await clickTrusted('[data-manual-command=save]');
 assert(await evaluate("(()=>{const v=JSON.parse(localStorage.getItem('rubic-scan-review-v1'));return v.colors.slice(9,18)==='RRRRRRRRR'&&v.colors.slice(45,54)==='BBBBBBBBB'&&v.aligned.includes('B')})()"),'both faces persisted exactly after correction');
 console.log('Guided color count: tenth red reported before save; compare both faces, correct one sticker without losing progress.');
 assert(!errors.length,'UI errors: '+errors.join('; '));
 console.log('3×3 direct from validated colors: invalid rejected, no quick solve required, line → yellow cross → fish, real narrated clips, chapter seek and correct solve cursor');
}finally{server?.close();ws?.close();proc?.kill();await sleep(200);try{rmSync(dir,{recursive:true,force:true})}catch{}}
