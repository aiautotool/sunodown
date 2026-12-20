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
  Object.defineProperty(document,'hidden',{configurable:true,get(){return (visibility??read.call(document))==='hidden'}});
  window.rubicSetVisible=show=>{visibility=show?'visible':'hidden';document.dispatchEvent(new Event('visibilitychange'))};
  Object.defineProperty(navigator,'wakeLock',{configurable:true,value:{async request(kind){
   window.rubicWakeTrace.push(kind);const token=new EventTarget();
   token.released=false;token.release=async()=>{if(!token.released){token.released=true;window.rubicWakeTrace.push('release');token.dispatchEvent(new Event('release'))}};
   return token;
  }}});
 })()`});
 // Preserve independent coverage of the optional Follow Face mode before testing the new default.
 await send('Page.addScriptToEvaluateOnNewDocument',{source:"try{localStorage.setItem('rubic-guide-camera','follow')}catch{}"});

 await send('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{
  window.rubicHintAudio=[];
  const fill=CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText=function(value,x,y,...args){
   if(this.canvas.id==='videoCanvas'&&y===769&&window.rubicRecallInk)window.rubicRecallInk.push(String(value));
   return fill.call(this,value,x,y,...args);
  };
  const links=new WeakMap(),original=AudioNode.prototype.connect;
  AudioNode.prototype.connect=function(dest,...args){const list=links.get(this)||[];list.push(dest);links.set(this,list);return original.call(this,dest,...args)};
  const start=AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start=function(...args){const outputs=(links.get(this)||[]).flatMap(k=>(links.get(k)||[]).map(n=>n.constructor.name));window.rubicHintAudio.push({outputs,argc:args.length,loop:this.loop,seconds:this.buffer?.duration||0});return start.apply(this,args)};
 })()`});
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
 const hero='[data-vt=library]',start='[data-vt=beginner]';
 assert(await evaluate("(()=>{const s=document.querySelector('[data-vt=beginner]'),q=document.querySelector('.home-more'),r=s?.getBoundingClientRect();return !!r&&r.height>=54&&r.bottom<=600&&!q?.open})()"),'beginner lesson is the primary home action and tools start closed');
 if(process.env.RUNNER_TEMP){
  const screenshot=await send('Page.captureScreenshot',{format:'png'});
  writeFileSync(resolve(process.env.RUNNER_TEMP,'rubic-v41-mesh-video-home.png'),Buffer.from(screenshot.data,'base64'));
 }
 await clickTrusted(start);
 await until(()=>evaluate("document.querySelector('.video-player')?.dataset.simpleView==='on'"));
 assert(await evaluate("document.querySelector('.vt-top strong').textContent==='Dấu cộng trắng'&&document.querySelector('#vtToggle').getBoundingClientRect().height>=54&&!document.querySelector('#vtExport').getClientRects().length"),'big play control, export hidden initially');
 await clickTrusted('#vtSimpleToggle');
 assert(await evaluate("document.querySelector('.video-player')?.dataset.simpleView==='off'&&document.querySelector('#vtExport').getClientRects().length>0"),'advanced video controls remain reachable');
 await clickTrusted('[data-vt=back]');
 await until(()=>evaluate("!!document.querySelector('[data-vt=beginner]')"));
 await clickTrusted(hero);
 await until(()=>evaluate("location.hash==='#video-lessons'&&document.querySelectorAll('[data-classic-id]').length===16"));
 if(process.env.RUNNER_TEMP){
  const screenshot=await send('Page.captureScreenshot',{format:'png'});
  writeFileSync(resolve(process.env.RUNNER_TEMP,'rubic-v41-mesh-video-library.png'),Buffer.from(screenshot.data,'base64'));
 }
 assert(await evaluate("!!document.querySelector('.video-library-own [data-action=scan]')&&!!document.querySelector('.video-library-own [data-action=edit]')"),'original scan and manual color routes accessible from library');


 const lessonLengths=()=>evaluate("[...document.querySelectorAll('.video-lesson-tile')].map(e=>[e.dataset.classicId||e.dataset.errorId,Number(e.dataset.lessonMoves),e.querySelector('.video-lesson-length').textContent])");
 const allLengths=await lessonLengths();
 assert(allLengths.length===22&&allLengths.every(([id,n,label])=>n>=1&&label===n+' nước xoay'),'all twenty-two real lesson lengths are visible and valid');
 assert(allLengths.some(([id,n])=>id==='white-check-a'&&n===1)&&allLengths.some(([id,n])=>id==='yellow-l-orient'&&n===7),'exact unusual one- and seven-move lesson lengths');
 await clickTrusted('[data-show-short=true]');
 const shortLengths=await lessonLengths();
 assert(JSON.stringify(shortLengths)===JSON.stringify(allLengths.filter(([,n])=>n<=4)),'short mode preserves the correct groups and filters every lesson');
 assert(shortLengths.some(([id])=>id==='white-cross')&&shortLengths.some(([id])=>id==='white-layer')&&shortLengths.length<allLengths.length,'short mode includes first beginner foundations but not full library '+JSON.stringify(shortLengths));
 assert(await evaluate("document.activeElement.dataset.showShort==='true'&&document.activeElement.getAttribute('aria-pressed')==='true'&&document.querySelector('#videoLengthCount').textContent.includes('/ "+allLengths.length+" bài')"),'filter remains focused and announces result');
 await clickTrusted('[data-show-short=false]');
 assert(JSON.stringify(await lessonLengths())===JSON.stringify(allLengths),'all mode restores original curriculum order');
 console.log('Video library lengths: '+JSON.stringify(allLengths.map(x=>x.slice(0,2)))+'; exact short filter, accessible state and curriculum order verified');
 const searchIds=()=>evaluate("[...document.querySelectorAll('[data-video-search-item]:not([hidden])')].map(q=>q.dataset.classicId||q.dataset.errorId)");
 const searchFor=async text=>evaluate("(()=>{const el=document.querySelector('#videoLessonSearch');el.focus();el.value="+JSON.stringify(text)+";el.dispatchEvent(new Event('input',{bubbles:true}));})()");
 await searchFor("L D L′ D L D2 L′");
 assert(String(await searchIds())==='fish','exact seven-move Sune search follows the played solution, not its scramble');
 await searchFor("L D L D L D2 L′");
 assert((await searchIds()).length===0,'incorrect prime does not silently find the Sune lesson');
 await searchFor('dau cong vang');
 assert(JSON.stringify(await searchIds())===JSON.stringify(['yellow-cross-dot','yellow-cross-el','yellow-cross-line']),'accentless stage query finds all three exact cross lessons');
 await searchFor('Ua');
 assert(String(await searchIds())==='pll-ua','short notation Ua matches the actual lesson, not Ub');
 await clickTrusted('[data-show-short=true]');
 await until(()=>evaluate("document.querySelector('[data-video-search-empty]')&&!document.querySelector('[data-video-search-empty]').hidden"));
 assert((await searchIds()).length===0,'search and short filter intersect without losing query');
 await clickTrusted('[data-vt=library-clear]');
 assert(JSON.stringify(await searchIds())===JSON.stringify(shortLengths.map(row=>row[0]))&&await evaluate("document.activeElement.id==='videoLessonSearch'"),'clear restores short list and keyboard focus');
 await clickTrusted('[data-show-short=false]');
 await searchFor('Anti-Sun');
 assert(String(await searchIds())==='fish-mirror','hyphen and partial formula name navigate to the exact matching lesson');
 await clickTrusted('[data-classic-id=fish-mirror]');
 await until(()=>evaluate("location.hash==='#video'"));
 await clickTrusted('[data-vt=back]');
 await until(()=>evaluate("document.querySelector('#videoLessonSearch')?.value==='Anti-Sun'&&!document.querySelector('#videoSearchCount')?.hidden"));
 assert(String(await searchIds())==='fish-mirror','search remains on the exact results after returning');
 await clickTrusted('[data-vt=library-clear]');
 assert((await searchIds()).length===22,'clearing returns the full lesson catalog');
 console.log('Lesson search: accentless names, Ua, combine short, correct lesson and restored search on back.');
 const savedKey='rubic-saved-video-lessons-v1';
 await clickTrusted('[data-save-lesson=pll-ua]');
 await clickTrusted('[data-save-lesson=white-check-a]');
 assert(await evaluate("document.querySelector('[data-save-lesson=pll-ua]').getAttribute('aria-pressed')==='true'&&document.querySelector('#videoSavedFilter').textContent.endsWith('2')"),'separate save targets mark two exact lessons without opening them');
 await clickTrusted('#videoSavedFilter');
 assert(JSON.stringify(await searchIds())===JSON.stringify(['white-check-a','pll-ua']),'saved catalog contains only marked classic and error lesson');
 await searchFor('Ua');assert(String(await searchIds())==='pll-ua','search works within saved lessons');
 await clickTrusted('[data-vt=library-clear]');
 await send('Page.reload',{ignoreCache:true});
 await until(()=>evaluate("document.querySelector('#videoSavedFilter')?.textContent.endsWith('2')"));
 await clickTrusted('#videoSavedFilter');
 assert(JSON.stringify(await searchIds())===JSON.stringify(['white-check-a','pll-ua']),'saved state and exact identities survive reload');
 await clickTrusted('[data-save-lesson=pll-ua]');
 await clickTrusted('[data-save-lesson=white-check-a]');
 assert(await evaluate("!!document.querySelector('#videoSavedEmpty')&&document.querySelector('#videoSavedFilter').textContent.endsWith('0')&&!document.querySelector('[data-video-search-item]')"),'unstar both and show constructive empty state');
 assert(await evaluate("JSON.parse(localStorage.getItem("+JSON.stringify(savedKey)+")).length===0"),'stores no removed lesson');
 await clickTrusted('[data-show-short=false]');
 assert((await searchIds()).length===22,'standard catalog stays unchanged after saving or removing');
 console.log('Saved lesson library: exact stars, locally persisted across reload, search intersection and empty state.');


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
 await until(()=>evaluate("location.hash==='#video-lessons'&&document.querySelectorAll('[data-classic-id]').length===16"));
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
 assert(await evaluate("document.querySelector('#vtToggle').textContent==='▶ Phát'&&document.querySelector('#vtStep').textContent==='Bước 0/4'"),'changing narration at the beginning preserves the initial cube and waits for Play');
 await clickTrusted('#vtToggle');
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
 await until(()=>evaluate("document.querySelector('.video-library-link')?.textContent.includes('Không tìm thấy')&&document.querySelectorAll('[data-classic-id]').length===16"));
 await evaluate("location.hash='video-lessons'");
 await until(()=>evaluate("!document.querySelector('.video-library-link')&&document.querySelectorAll('[data-classic-id]').length===16"));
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
 assert(await evaluate("!document.querySelector('#vtFaceTip').hidden&&!document.querySelector('#vtFaceTip').open"),'face-on aid does not open on its own');
 await clickTrusted('#vtFaceTip summary');
 const faceAid=await evaluate("(()=>{const e=document.querySelector('#vtFaceTip');return {open:e.open,face:e.dataset.face,tiles:e.dataset.tiles,angle:e.dataset.angle,paths:e.querySelectorAll('path').length,text:e.querySelector('.vt-face-tip-body').textContent}})()");
 assert(faceAid.open&&faceAid.face===beforePractice.layer&&/^[URFDLB]{9}$/.test(faceAid.tiles)&&faceAid.paths===2&&faceAid.text.includes('Bên phải: tâm'),'face-on diagram and current move agree: '+JSON.stringify(faceAid));
 assert(await evaluate("document.querySelector('#vtSeek').value")===beforePractice.time,'opening the diagram never turns the cube');
 await clickTrusted('#vtFaceTip summary');
 await clickTrusted('#vtPracticeMore');
 assert(await evaluate("document.querySelector('#vtExport').getBoundingClientRect().height>0&&document.querySelector('#vtExport').disabled===false"),'full video export remains available under video options');
 await clickTrusted('#vtPracticeMore');
 await sleep(500);
 assert(await evaluate("document.querySelector('#vtSeek').value")===beforePractice.time,'no movement while the learner turns a real cube');
 await clickTrusted('#vtPracticeAction');
 await until(()=>practicePhase('compare'),5000);
 assert(await evaluate("document.querySelector('#vtFaceTip').hidden&&!document.querySelector('#vtFaceTip').open"),'diagram is hidden after showing the move');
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
 await until(()=>evaluate("document.querySelectorAll('[data-error-id]').length===6"));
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
 await clickTrusted('.home-more summary');
 await clickTrusted('[data-action="training-free"]');
 await until(()=>evaluate("document.querySelector('#freeCube3D')?.dataset.cubeStyle==='rubic-soft-gloss-v1'"));
 assert(await evaluate(`(()=>{const can=document.querySelector('#freeCube3D'),d=can.getContext('2d').getImageData(0,0,can.width,can.height).data;let n=0;for(let i=0;i<d.length;i+=4)if(d[i+3]>210&&Math.max(d[i],d[i+1],d[i+2])-Math.min(d[i],d[i+1],d[i+2])>70)n++;return n>12000&&can.dataset.facelets.length===54})()`),'free play paints the shaded 3D cube before accepting moves');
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
 const testCell=await evaluate("(()=>{const t=[...document.querySelectorAll('[data-paint-cell]:not(:disabled)')].find(x=>!x.getAttribute('aria-label').endsWith('Trắng'));const n=Number(t.dataset.paintCell);return {n,color:document.querySelector('#entryCube').dataset.tiles[n]}})()");
 await clickTrusted('[data-paint-cell="'+testCell.n+'"]');
 await clickTrusted('[data-paint-color=U]');
 assert(await evaluate("location.hash==='#edit'&&document.querySelector('.paint-warning').textContent.includes('10/9')&&document.querySelector('[data-action=validate-teach]').disabled"),'illegal color count must not start a lesson');
 await clickTrusted('[data-paint-cell="'+testCell.n+'"]');
 await clickTrusted('[data-paint-color='+testCell.color+']');
 await evaluate("location.hash='#scan'");
 await until(()=>evaluate("location.hash==='#scan'&&!!document.querySelector('#entryCube')&&!document.querySelector('[data-action=validate-teach]').disabled"));
 await clickTrusted('[data-action=validate-teach]');
 await until(()=>evaluate("document.querySelector('#vtStatus')?.textContent.includes('Hải Đăng')"),45000);
 await evaluate("document.querySelector('#vtToggle').click()");
 const labels=await evaluate("[...document.querySelectorAll('#vtChapters > option')].slice(1).map(o=>o.value)");
 assert(labels.join(',')==='yellow-cross-line,fish','actual lecture chapters: '+labels);
 const ids=mp3Responses.filter(x=>/teach-(yellow-cross-line|yellow-cross-form|fish)-[ab]\.mp3/.test(x.url));
 assert(ids.length===3&&ids.every(x=>x.status===200&&x.mimeType==='audio/mpeg'),'three real shape and formula recordings');
 const setChapter=id=>evaluate("(()=>{const e=document.querySelector('#vtChapters');e.value="+JSON.stringify(id)+";e.dispatchEvent(new Event('change',{bubbles:true}));return document.querySelector('#vtStep').textContent})()");
 assert(await setChapter('yellow-cross-line')==='Bước 0/13','select initial shape');
 assert(await setChapter('fish')==='Bước 6/13','fish appears after completing cross');
 const formulaCard=()=>evaluate(`(()=>{
  const box=document.querySelector('#vtFormulaLesson'),d=document.querySelector('#videoCanvas').dataset,e=document.querySelector('#vtSeek');
  return {hidden:box.hidden,code:d.studyPart,strip:d.studyMoves,title:document.querySelector('#vtFormulaTitle').textContent,reason:document.querySelector('#vtFormulaWhy').textContent,shown:[...document.querySelectorAll('#vtFormulaMoves span')].map(x=>x.textContent).join(' '),time:+e.value,step:document.querySelector('#vtStep').textContent};
 })()`);
 const jumps=await evaluate("[...document.querySelectorAll('#vtChapters optgroup option')].map(o=>[o.value,o.textContent])");
 assert(jumps.length===2&&jumps[0][1].includes('nước 1')&&jumps[1][1].includes('Sune')&&jumps[1][1].includes('nước 7'),'picker exposes true formulas in order, even without finishing: '+JSON.stringify(jumps));
 await setChapter(jumps[1][0]);
 const direct=await formulaCard();
 const voiceState=()=>evaluate("(()=>{const b=document.querySelector('#vtVoiceDetail'),c=document.querySelector('#videoCanvas');return {pressed:b.getAttribute('aria-pressed'),label:b.textContent,mode:c.dataset.videoVoiceDetail,scene:c.dataset.videoVoiceScene,width:b.getBoundingClientRect().height,step:document.querySelector('#vtStep').textContent}})()");
 assert((await voiceState()).mode==='full','full narration stays the default');
 await clickTrusted('#vtVoiceDetail');
 assert((await voiceState()).pressed==='true'&&(await voiceState()).scene==='narration'&&(await voiceState()).width>=44,'keeps the formula introduction spoken in the quiet mode');
 await clickTrusted('[data-vt=next]');
 const quietMove=await voiceState();
 assert(quietMove.mode==='milestones'&&quietMove.scene==='notation'&&quietMove.step==='Bước 6/13','first Sune turn uses visual notation without move speech: '+JSON.stringify(quietMove));
 await clickTrusted('#vtVoiceDetail');
 assert((await voiceState()).mode==='full'&&(await voiceState()).scene==='narration','can immediately restore the original voice without changing position');
 await setChapter(jumps[1][0]);

 const milestoneFooter=()=>evaluate("(()=>{const c=document.querySelector('#videoCanvas'),g=c.getContext('2d');return {name:c.dataset.videoMilestone,label:c.dataset.videoMilestoneLabel,pixels:[55,380].map(x=>Array.from(g.getImageData(x,1210,1,1).data).slice(0,3).join(','))}})()");
 const secondMilestone=await milestoneFooter();
 assert(secondMilestone.name==='fish'&&secondMilestone.label==='Mốc 2/2 · Cá vàng'&&secondMilestone.pixels[0]==='114,184,173'&&secondMilestone.pixels[1]!=='48,75,92','real footer at fish reads second stage and fills previous segment: '+JSON.stringify(secondMilestone));

 assert(direct.code==='sune'&&direct.step==='Bước 6/13'&&!direct.hidden,'jump goes exactly to Sune recognition, before any turn: '+JSON.stringify(direct));
 await new Promise(r=>setTimeout(r,350));
 assert((await formulaCard()).time===direct.time,'jump pauses to let the learner match the real cube');
 await setChapter(jumps[0][0]);
 const directCross=await formulaCard();
 const firstMilestone=await milestoneFooter();
 assert(firstMilestone.name==='yellow-cross-line'&&firstMilestone.label==='Mốc 1/2 · Dấu cộng vàng'&&firstMilestone.pixels[1]==='48,75,92','seeking backward restores the first stage and clears next segment');

 assert(directCross.code==='yellow-cross'&&directCross.step==='Bước 0/13','backward jump goes to the cross before any turn');
 const readStop=()=>evaluate("(()=>{const b=document.querySelector('#vtToggle'),n=document.querySelector('#vtFormulaHoldNotice');return {time:+document.querySelector('#vtSeek').value,step:document.querySelector('#vtStep').textContent,notice:n.hidden?'':n.textContent,play:b.textContent}})()");
 const preStop=t=>evaluate("(()=>{const s=document.querySelector('#vtSeek');s.value="+t+";s.dispatchEvent(new Event('input',{bubbles:true}))})()");
 assert(await evaluate("document.querySelector('#vtFormulaPause').getAttribute('aria-pressed')==='false'"),'automatic formula stops are opt-in');
 await clickTrusted('#vtChapterPause');
 await clickTrusted('#vtFormulaPause');
 assert(await evaluate("document.querySelector('#vtChapterPause').getAttribute('aria-pressed')==='false'&&document.querySelector('#vtFormulaPause').getAttribute('aria-pressed')==='true'"),'only one kind of auto-pause can run');
 for(const [caseInfo,name,n] of [[directCross,'dấu cộng vàng',1],[direct,'Sune',7]]){
  await preStop(caseInfo.time-.4);
  await clickTrusted('#vtToggle');
  await until(async()=>(await readStop()).notice.includes(name),4500);
  const stop=await readStop();
  assert(stop.step===caseInfo.step&&stop.time===caseInfo.time&&stop.notice.includes('nước '+n)&&stop.play.includes('Bắt đầu cụm'),'holds at the exact formula profile, not the start of a broad chapter: '+JSON.stringify(stop));
  await clickTrusted('#vtToggle');
  await until(async()=>{const x=await readStop();return !x.notice&&x.time>stop.time+.08},3000);
  await clickTrusted('#vtToggle');
 }
 await clickTrusted('#vtFormulaPause');
 await setChapter(jumps[0][0]);
 console.log('Automatic formula stop: exact real cross at 0/13 and Sune at 6/13, resumes without re-triggering.');
 // Watch only the cross, then stop on its result rather than playing the fish.
 const setClipSpeed=async()=>{for(let i=0;i<3;i++)await clickTrusted('#vtSpeed');};
 await setClipSpeed();
 await clickTrusted('#vtFormulaClip');
 assert(await evaluate("document.querySelector('#vtStatus').textContent.includes('Đang xem riêng')&&document.querySelector('#vtFormulaClip').textContent==='Dừng xem cụm'"),'bounded replay starts the named formula');
 await until(()=>evaluate("document.querySelector('#vtStatus').textContent.includes('Đã xem hết')"),45000);
 const clipEnd=await formulaCard();
 assert(clipEnd.code==='yellow-cross'&&clipEnd.step==='Bước 6/13'&&clipEnd.time<direct.time,'stops after all six exact turns, before Sune: '+JSON.stringify(clipEnd));
 assert(await evaluate("document.querySelector('#videoCanvas').dataset.formulaResultTiles.endsWith('RDDDDDFDL')"),'clip actually holds on the new cross in the same puzzle');
 await sleep(350);
 assert((await formulaCard()).time===clipEnd.time,'stays on the final turn result');
 await clickTrusted('#vtSpeed');
 await setChapter(jumps[0][0]);
 console.log('Formula replay: real six-turn cross settles and holds before Sune, with original video still available.');


 await clickTrusted('#vtPracticeToggle');
 await until(()=>practicePhase('wait'),30000);
 await clickTrusted('#vtFaceTip summary');
 const importedFaceAid=await evaluate("(()=>{const tip=document.querySelector('#vtFaceTip');return {size:document.querySelector('.vt-screen').getBoundingClientRect().height,tiles:tip.dataset.tiles,open:tip.open}})()");
 assert(importedFaceAid.open&&importedFaceAid.tiles==='FFFFFFLDD'&&importedFaceAid.size>=245,'the real cube remains visible beside the open aid: '+JSON.stringify(importedFaceAid));
 await clickTrusted('#vtPracticeToggle');

 async function findPart(id,code){
  await setChapter(id);
  for(let count=0;count<20;count++){const card=await formulaCard();if(card.code===code)return card;await clickTrusted('[data-vt=next]')}
  throw Error('missing learner card '+code);
 }
 const formulaEntry=()=>evaluate("(()=>{const c=document.querySelector('#videoCanvas'),d=c.dataset,ctx=c.getContext('2d');return {code:d.formulaEntry,pose:d.formulaEntryPose,tiles:d.formulaEntryTiles,marks:d.formulaEntrySlots,access:document.querySelector('#vtFormulaPose').textContent,colors:[[69,743],[162,782],[383,782]].map(([x,y])=>Array.from(ctx.getImageData(x,y,1,1).data).slice(0,3).join(','))}})()");
 const crossCard=await findPart('yellow-cross-line','yellow-cross');
 assert(!crossCard.hidden&&crossCard.strip.split(' ').length===6&&crossCard.reason.includes('đường thẳng')&&crossCard.title.includes('dấu cộng vàng'),'actual line is recognized and its exact six-turn chunk stays together');
 const crossGrip=await formulaEntry();
 assert(crossGrip.code==='yellow-cross'&&crossGrip.pose==='D:F:R'&&crossGrip.tiles==='DBBDDDLFD'&&crossGrip.marks==='4:center,3:edge,5:edge'&&crossGrip.colors.join('|')==='249,211,79|37,199,126|243,75,88','exact two edge markers, neighboring centers and cross pattern of the real imported cube: '+JSON.stringify(crossGrip));
 const fishCard=await findPart('fish','sune');
 assert(!fishCard.hidden&&fishCard.strip.split(' ')[5]==='D2'&&fishCard.reason.includes('mắt cá')&&fishCard.title.includes('Sune'),'on an imported puzzle the learner sees why this is Sune and the exact seven moves');
 const fishGrip=await formulaEntry();
 assert(fishGrip.code==='sune'&&fishGrip.pose==='D:F:R'&&fishGrip.tiles==='RDDDDDFDL'&&fishGrip.marks.includes('2:corner')&&fishGrip.access.includes('xanh lá')&&fishGrip.access.includes('đỏ')&&fishGrip.colors.join('|')==='243,75,88|37,199,126|243,75,88','real single fish eye and matching center orientation in the player: '+JSON.stringify(fishGrip));

 const resultSeek=t=>evaluate("(()=>{const s=document.querySelector('#vtSeek');s.value="+t+";s.dispatchEvent(new Event('input',{bubbles:true}))})()");
 const readResult=()=>evaluate("(()=>{const c=document.querySelector('#videoCanvas'),d=c.dataset,g=c.getContext('2d');return {marker:d.formulaResult,tiles:d.formulaResultTiles,note:document.querySelector('#vtFormulaGoal').textContent,marks:[[90,742],[397,742]].map(([x,y])=>Array.from(g.getImageData(x,y,1,1).data).slice(0,3).join(',')),step:document.querySelector('#vtStep').textContent}})()");

 if(await evaluate("document.querySelector('#vtToggle').textContent.includes('Tạm dừng')"))await clickTrusted('#vtToggle');
 await findPart('fish','sune');
 const readPhrases=()=>evaluate("(()=>{const d=document.querySelector('#videoCanvas').dataset,p=document.querySelector('#vtFormulaPhrase');return {code:d.formulaPhrase,groups:d.formulaPhraseGroups,at:d.formulaPhraseAt,rest:d.formulaPhraseRest,caption:p.hidden?'':p.textContent,cuts:document.querySelectorAll('#vtFormulaMoves [data-phrase-start]').length,active:document.querySelectorAll('#vtFormulaMoves [aria-current=step]').length,status:document.querySelector('#vtStep').textContent}})()");
 const fishPhrase=await readPhrases();
 assert(fishPhrase.code==='rubic-phrase-v1'&&fishPhrase.groups==='4+3'&&fishPhrase.at==='1'&&fishPhrase.caption.includes('D rồi D')&&fishPhrase.cuts===1,'Sune uses a correctly placed four-plus-three phrase split');
 await findPart('yellow-cross-line','yellow-cross');
 const crossPhrase=await readPhrases();
 assert(crossPhrase.groups==='1+4+1'&&crossPhrase.cuts===2&&crossPhrase.caption.includes('Mở'),'yellow cross is shown as open/four/close: '+JSON.stringify(crossPhrase));
 for(let i=0;i<6&&(await readPhrases()).status!=='Bước 1/13';i++)await clickTrusted('[data-vt=next]');
 const phraseStart=+(await evaluate("document.querySelector('#vtSeek').value"));
 let crossRest,pauseTime;
 for(let offset=.12;offset<=3.01;offset+=.12){
  pauseTime=phraseStart-offset;await resultSeek(pauseTime);
  crossRest=await readPhrases();if(crossRest.rest==='yes'&&crossRest.at==='1')break;
 }
 assert(crossRest.rest==='yes'&&crossRest.at==='1'&&crossRest.caption==='Nghỉ một nhịp'&&crossRest.active===0&&crossRest.status==='Bước 1/13','verified pause after first turn; no extra turn or shifted cube counter: '+JSON.stringify(crossRest));
 await resultSeek(crossCard.time);
 for(let i=0;i<9&&(await readResult()).step!=='Bước 5/13';i++)await clickTrusted('[data-vt=next]');
 assert((await readResult()).step==='Bước 5/13','seek the verified sixth cross turn');
 const sixthSceneStart=+(await evaluate("document.querySelector('#vtSeek').value"));
 await clickTrusted('[data-vt=next]');
 const nextSceneStart=+(await evaluate("document.querySelector('#vtSeek').value"));
 await resultSeek(nextSceneStart-.55);
 const crossAfter=await readResult();
 assert(crossAfter.marker==='rubic-formula-result-v1'&&crossAfter.tiles==='DBBDDDLFD:RDDDDDFDL'&&crossAfter.note.includes('Chưa cần xét góc')&&crossAfter.step==='Bước 6/13'&&crossAfter.marks.join('|')==='66,125,245|249,211,79','two real boards in the same orientation with the actual edge change: '+JSON.stringify(crossAfter));
 // Find where the visible move counter advances instead of assuming a fixed post-turn hold.
 let beforeTurnEnd=sixthSceneStart,afterTurnEnd=nextSceneStart-.55;
 for(let i=0;i<12;i++){
  const mid=(beforeTurnEnd+afterTurnEnd)/2;
  await resultSeek(mid);
  if((await readResult()).step==='Bước 5/13')beforeTurnEnd=mid;
  else afterTurnEnd=mid;
 }
 const followAlongHold=nextSceneStart-afterTurnEnd;
 assert(followAlongHold>=2.68&&followAlongHold<=2.83,'1.4s follow-along rest plus formula result hold: '+followAlongHold);
 // Preserve both exact comparison boards while the beginner follows F′.
 const compareWait=()=>evaluate(`(()=>{const c=document.querySelector('#videoCanvas'),g=c.getContext('2d'),d=c.dataset;return {rest:d.realTurnRestRemaining,result:d.formulaResultTiles,pixels:[500,620].map(x=>Array.from(g.getImageData(x,821,1,1).data).slice(0,3).join(',')),caption:document.querySelector('#vtCaptionLine').textContent,step:document.querySelector('#vtStep').textContent}})()`);
 const captionWasOpen=await evaluate("!document.querySelector('#vtCaptionPanel').hidden");
 if(!captionWasOpen)await clickTrusted('#vtCaptionToggle');
 await resultSeek(afterTurnEnd+.16);
 const earlyWait=await compareWait();
 await resultSeek(afterTurnEnd+.95);
 const lateWait=await compareWait();
 assert(+earlyWait.rest>.8&&+lateWait.rest>.2&&+lateWait.rest<.4&&earlyWait.result===crossAfter.tiles&&lateWait.result===crossAfter.tiles&&earlyWait.step===crossAfter.step&&lateWait.step===crossAfter.step,'final-turn countdown preserves exact before/after boards: '+JSON.stringify([earlyWait,lateWait]));
 assert(earlyWait.pixels[1]!==lateWait.pixels[1]&&earlyWait.caption.includes('Bạn xoay theo, rồi so hai hình'),'actual bar visibly shrinks while caption names the last turn: '+JSON.stringify(earlyWait));
 await resultSeek(afterTurnEnd+1.6);
 const checkPattern=await compareWait();
 assert(checkPattern.rest===''&&checkPattern.result===crossAfter.tiles&&checkPattern.caption.includes('Đủ 4 cạnh vàng'),'clear wait while retaining result comparison and its caption');
 await resultSeek(afterTurnEnd+.16);
 const oldRestTime=+(await evaluate("document.querySelector('#vtSeek').value"));
 await clickTrusted('#vtRealRest');
 const newRestTime=+(await evaluate("document.querySelector('#vtSeek').value"));
 assert(Math.abs(newRestTime-oldRestTime-8)<.05,'first five physical waits shift the sixth move by 8 seconds');
 await resultSeek(newRestTime+2.0);
 const longRest=await compareWait();
 assert(+longRest.rest>.2&&+longRest.rest<.4&&longRest.result===crossAfter.tiles&&longRest.step===crossAfter.step,'longer last-turn wait still has exact result boards');
 await resultSeek(newRestTime+3.2);
 assert((await compareWait()).rest===''&&(await compareWait()).result===crossAfter.tiles,'three-second wait ends before the extra comparison');
 await clickTrusted('#vtRealRest');
 if(!captionWasOpen)await clickTrusted('#vtCaptionToggle');
 console.log('Final formula turn: exact two comparison boards and visible 1.4/3s countdown coexist; caption switches to result after wait.');
 await resultSeek(beforeTurnEnd-.2);
 const crossMoving=await readResult();
 assert(!crossMoving.marker&&crossMoving.step==='Bước 5/13','no completed result while the sixth rotation is still moving');
 await resultSeek(fishCard.time);
 assert(mp3Responses.filter(r=>r.status===200&&/study-(yellow-cross|sune)\.mp3/.test(r.url)).length===2,'dedicated spoken formula names and usage supplied by real MP3s');

 if(await evaluate("document.querySelector('#vtToggle').textContent.includes('Tạm dừng')"))await clickTrusted('#vtToggle');
 await resultSeek(fishCard.time);
 {
 // Wide real-cube player uses a dedicated control column, leaving room for
 // the actual cube and formula card without changing the lesson position.
 const wideLayout=()=>evaluate(`(()=>{const rect=s=>document.querySelector(s).getBoundingClientRect(),v=rect('#videoCanvas'),s=rect('.vt-stage'),c=rect('.vt-controls'),p=rect('#vtToggle'),f=rect('#vtFormulaLesson');return {screen:[innerWidth,innerHeight],video:v.height,stageRight:s.right,controlsLeft:c.left,controlsRight:c.right,playHeight:p.height,playBottom:p.bottom,cardBottom:f.bottom,stageBottom:s.bottom,cardWidth:f.width,step:document.querySelector('#vtStep').textContent,time:+document.querySelector('#vtSeek').value}})()`);
 const wideBefore=await formulaCard();
 const wideCaptionsOriginally=await evaluate("!document.querySelector('#vtCaptionPanel').hidden");
 if(wideCaptionsOriginally)await clickTrusted('#vtCaptionToggle');
 for(const [w,h,min] of [[1363,936,500],[1024,768,300]]){
  await viewport(w,h);
  const a=await wideLayout();
  assert(a.screen.join()===w+','+h&&a.video>=min&&a.stageRight<=a.controlsLeft&&a.controlsRight<=w&&a.playHeight>=44&&a.playBottom<=h&&a.cardBottom<=a.stageBottom+1&&a.cardWidth<=720&&a.step===wideBefore.step&&a.time===wideBefore.time,'wide real cube and reachable controls beside formula: '+JSON.stringify(a));
 }
 await viewport(1363,936);
 await clickTrusted('#vtCaptionToggle');
 const wideCaption=await wideLayout();
 assert(wideCaption.video>=420&&wideCaption.stageRight<=wideCaption.controlsLeft&&wideCaption.cardBottom<=wideCaption.stageBottom+1&&wideCaption.step===wideBefore.step&&wideCaption.time===wideBefore.time,'wide captions preserve readable cube and exact cursor: '+JSON.stringify(wideCaption));
 await clickTrusted('#vtCaptionToggle');
 assert((await wideLayout()).video>=500,'wide canvas restores its space after captions are closed');
 if(wideCaptionsOriginally)await clickTrusted('#vtCaptionToggle');
 console.log('Wide real-cube video: 1363×936 and 1024×768, separate control column, formula and captions, exact cursor retained.');
 }
 await viewport(320,568);
 {
  // A tall formula used to shrink the actual cube view to a 104px strip.
  // Verify the enlarged picture and the deliberate scroll-return behavior,
  // while preserving all controls and the paused formula cursor.
  const phoneStudy=()=>evaluate(`(()=>{const s=document.querySelector('.vt-stage'),c=document.querySelector('.vt-controls'),can=document.querySelector('#videoCanvas'),p=document.querySelector('#vtToggle'),r=can.getBoundingClientRect(),sr=s.getBoundingClientRect(),cr=c.getBoundingClientRect(),pr=p.getBoundingClientRect();return {screen:[innerWidth,innerHeight],canvas:r.height,canvasTop:r.top,canvasBottom:r.bottom,stageTop:sr.top,stageBottom:sr.bottom,controlsTop:cr.top,playBottom:pr.bottom,playHeight:pr.height,scroll:s.scrollTop,scrollRange:s.scrollHeight-s.clientHeight,step:document.querySelector('#vtStep').textContent,time:+document.querySelector('#vtSeek').value}})()`);
  for(const [w,h] of [[390,600],[320,568]]){
   await viewport(w,h);
   await setChapter(jumps[1][0]);
   const f=await phoneStudy();
   assert(f.screen.join()===w+','+h&&f.canvas>=200&&f.canvasTop>=f.stageTop-1&&f.canvasBottom<=f.stageBottom+1&&f.stageBottom<=f.controlsTop&&f.playHeight>=44&&f.playBottom<=h&&f.scrollRange>0&&f.step===fishCard.step&&f.time===fishCard.time,'small real phone reserves an actual 200px+ picture and independent control area: '+JSON.stringify(f));
   await evaluate("document.querySelector('.vt-stage').scrollTop=document.querySelector('.vt-stage').scrollHeight");
   assert((await phoneStudy()).scroll>0,'formula details remain scrollable');
   await setChapter(jumps[1][0]);
   const recognition=await phoneStudy();
   assert(recognition.scroll===0&&recognition.step===f.step&&recognition.time===f.time,'explicit formula selection brings the picture back without seeking another move');
  }
  await evaluate("document.querySelector('.vt-stage').scrollTop=document.querySelector('.vt-stage').scrollHeight");
  await clickTrusted('#vtFormulaBack');
  assert((await phoneStudy()).scroll===0&&(await phoneStudy()).time===fishCard.time,'formula back returns to visible original recognition');
  await evaluate("document.querySelector('.vt-stage').scrollTop=document.querySelector('.vt-stage').scrollHeight");
  await clickTrusted('#vtToggle');
  await until(()=>evaluate("document.querySelector('#vtToggle').textContent.includes('Tạm dừng')&&document.querySelector('.vt-stage').scrollTop===0"),3000);
  assert((await phoneStudy()).step===fishCard.step,'play brings the current physical cube back without skipping a turn');
  await clickTrusted('#vtToggle');
  await setChapter(jumps[1][0]);
  console.log('Short real-cube portrait: 390×600 and 320×568 reserve '+(await phoneStudy()).canvas.toFixed(1)+'px at the narrowest; formula scroll, Play, picker and replay retain the correct cursor.');
 }
 {
  // Real video can wait longer without slowing its narration or layer turns.
  // Switching at a formula boundary must keep the exact input pose.
  const pace=()=>evaluate(`(()=>{const b=document.querySelector('#vtRealRest'),a=document.querySelector('#vtSeek'),d=document.querySelector('#videoCanvas').dataset;return {label:b.textContent,long:b.getAttribute('aria-pressed'),total:+a.max,pos:+a.value,step:document.querySelector('#vtStep').textContent,entry:d.formulaEntryTiles,height:b.getBoundingClientRect().height,voice:document.querySelector('#vtVoiceDetail').getAttribute('aria-pressed'),speed:document.querySelector('#vtSpeed').textContent}})()`);
  const normal=await pace();
  assert(normal.long==='false'&&normal.label.includes('1,4')&&normal.height>=44&&normal.step===fishCard.step,'real video defaults to the existing 1.4-second rest');
  await clickTrusted('#vtRealRest');
  const slower=await pace();
  assert(slower.long==='true'&&slower.label.includes('3 giây')&&Math.abs(slower.total-normal.total-13*1.6)<.03&&slower.step===normal.step&&slower.entry===normal.entry&&slower.voice===normal.voice&&slower.speed===normal.speed&&await evaluate("localStorage.getItem('rubic-real-video-rest-v1')==='3000'"),'longer rest extends only waiting, preserving exact fish pose and speaking mode: '+JSON.stringify(slower));
  await clickTrusted('#vtRealRest');
  const restored=await pace();
  assert(restored.long==='false'&&Math.abs(restored.total-normal.total)<.02&&Math.abs(restored.pos-normal.pos)<.03&&restored.step===normal.step&&restored.entry===normal.entry&&await evaluate("localStorage.getItem('rubic-real-video-rest-v1')==='1400'"),'switching back restores exact paused formula and saved preference');
  console.log('Real-cube pace: 1.4→3→1.4 seconds on 320px phone; exact 13-turn duration delta, pose/voice/speed held.');
 }
 const hintState=()=>evaluate("(()=>{const b=document.querySelector('#vtFormulaHint'),t=document.querySelector('#vtFormulaHintText');return {on:b.getAttribute('aria-pressed')==='true',show:!t.hidden,words:t.textContent,step:document.querySelector('#vtStep').textContent,pos:+document.querySelector('#vtSeek').value,h:b.getBoundingClientRect().height,audio:window.rubicHintAudio.at(-1)}})()");
 const preHint=await hintState();
 assert(await evaluate("(()=>{const s=document.querySelector('.vt-stage'),c=document.querySelector('.vt-controls'),card=document.querySelector('#vtFormulaLesson');return s.getBoundingClientRect().bottom<=c.getBoundingClientRect().top&&getComputedStyle(s).overflowY==='auto'&&s.contains(card)&&s.scrollHeight>s.clientHeight})()"),'short player keeps the tall formula card in a separate scroll area, clear of controls');
 await evaluate("window.rubicHintAudio.length=0");
 await clickTrusted('#vtFormulaHint');
 await until(async()=>(await hintState()).audio?.argc===0);
 let hintAudioCheck=await hintState();
 assert(hintAudioCheck.on&&hintAudioCheck.show&&hintAudioCheck.words.includes('Đê, Đê, Đê hai')&&hintAudioCheck.step===preHint.step&&hintAudioCheck.pos===preHint.pos&&hintAudioCheck.h>=44,'play exact Sune mnemonic without moving the cube or video cursor: '+JSON.stringify(hintAudioCheck));
 assert(hintAudioCheck.audio.seconds>4&&hintAudioCheck.audio.outputs.join(',')==='GainNode','real decoded voice goes to local monitor only, not a MediaStream recorder: '+JSON.stringify(hintAudioCheck.audio));
 await clickTrusted('#vtFormulaHint');
 assert(!(await hintState()).on&&(await hintState()).pos===preHint.pos,'stop leaves exact cursor untouched');
 await clickTrusted('#vtFormulaHint');
 await until(async()=>(await hintState()).on);
 await clickTrusted('[data-vt=next]');
 assert(!(await hintState()).on&&!((await hintState()).show),'changing the scene cancels the extra voice');
 await resultSeek(fishCard.time);

 const formulaQuizState=()=>evaluate("(()=>{const p=document.querySelector('#vtFormulaQuiz'),d=document.querySelector('#videoCanvas').dataset,b=document.querySelector('#vtFormulaQuizBoard');return {show:!p.hidden,at:+p.dataset.index,label:document.querySelector('#vtFormulaQuizCount').textContent,msg:document.querySelector('#vtFormulaQuizFeedback').textContent,picks:[...document.querySelectorAll('#vtFormulaQuizChoices button')].map(b=>b.dataset.pick),h:document.querySelector('#vtFormulaQuizChoices button').getBoundingClientRect().height,pattern:b.dataset.tiles,cube:d.formulaQuizBoard,step:document.querySelector('#vtStep').textContent,time:+document.querySelector('#vtSeek').value,strip:d.studyMoves,visibleChoices:!document.querySelector('#vtFormulaQuizChoices').hidden,answerPanel:document.querySelector('#vtFormulaMoves').textContent}})()");
 await clickTrusted('#vtFormulaQuizToggle');
 const quizStart=await formulaQuizState(),answers=fishCard.strip.split(' ');
 assert(quizStart.show&&quizStart.at===0&&quizStart.pattern==='RDDDDDFDL'&&quizStart.cube.slice(27,36)===quizStart.pattern&&quizStart.h>=44&&!quizStart.strip&&!quizStart.answerPanel,'frozen opening cube, genuine fish pattern and no visible answer strip: '+JSON.stringify(quizStart));
 const chooseQuiz=move=>clickTrusted('#vtFormulaQuizChoices button[data-pick='+JSON.stringify(move)+']');
 await chooseQuiz(quizStart.picks.find(m=>m!==answers[0]));
 let wrongFormulaQuiz=await formulaQuizState();
 assert(wrongFormulaQuiz.at===0&&wrongFormulaQuiz.cube===quizStart.cube&&wrongFormulaQuiz.msg.includes('Thử lại')&&wrongFormulaQuiz.time===quizStart.time&&wrongFormulaQuiz.picks.join(' ')===quizStart.picks.join(' '),'wrong turn never advances, seeks, or reshuffles the visible choices: '+JSON.stringify(wrongFormulaQuiz));
 for(const [i,move] of answers.entries()){
  await chooseQuiz(move);
  assert((await formulaQuizState()).at===i+1,'exactly one correct turn advances a single nhịp '+(i+1));
 }
 const achievedFormulaQuiz=await formulaQuizState();
 assert(achievedFormulaQuiz.label==='Đúng 7/7 nhịp'&&!achievedFormulaQuiz.visibleChoices&&achievedFormulaQuiz.time===quizStart.time&&achievedFormulaQuiz.step===quizStart.step,'seven-turn recall is validated without touching the video cursor');
 await clickTrusted('#vtFormulaQuizToggle');
 assert(!(await formulaQuizState()).show&&(await formulaCard()).shown===fishCard.shown,'closing restores the original formula at the same playback point');
 await viewport(390,600);
 const recallCaptions=await evaluate("!document.querySelector('#vtCaptionPanel').hidden");
 if(!recallCaptions)await clickTrusted('#vtCaptionToggle');
 const recallAudio=()=>evaluate("window.rubicHintAudio.filter(node=>node.argc===2&&!node.loop).length");
 const recallUI=()=>evaluate(`(()=>{const q=s=>document.querySelector(s);return {caption:q('#vtCaptionLine').textContent,hint:q('#vtFormulaHint').hidden,voice:q('#videoCanvas').dataset.videoVoiceScene}})()`);
 await clickTrusted('#vtFormulaRecall');
 let hiddenFormula=await formulaCard();
 assert(!hiddenFormula.shown&&!hiddenFormula.strip&&hiddenFormula.step===fishCard.step&&hiddenFormula.reason===fishCard.reason,'recall hides both written sequences and keeps the real clue and position');
 const hiddenUI=await recallUI();
 assert(hiddenUI.hint&&hiddenUI.voice==='notation'&&hiddenUI.caption.startsWith('Nhẩm các nước'),'recall hides answer caption, on-demand mnemonic and narration');
 await evaluate("window.rubicHintAudio.length=0");
 await clickTrusted('#vtToggle');
 await until(async()=>(await formulaCard()).time>hiddenFormula.time+.65);
 await clickTrusted('#vtToggle');
 assert(await recallAudio()===0&&(await recallUI()).caption===hiddenUI.caption,'playing the hidden guide does not speak or print its answer');
 await resultSeek(fishCard.time);
 await clickTrusted('[data-vt=next]');
 await clickTrusted('[data-vt=next]');
 const secondSune=await formulaCard();
 await evaluate("window.rubicRecallInk=[]");
 // The independent Follow Face mode can spend 1.25s on a camera-only transition.
 await resultSeek(secondSune.time+1.3);
 const hiddenInk=await evaluate("window.rubicRecallInk.splice(0)");
 assert(hiddenInk.includes('Tự nhẩm nước này')&&!hiddenInk.some(x=>/^[URFDLB][2′]?$|90°|180°/.test(x)),'moving canvas hides the printed notation and direction: '+JSON.stringify(hiddenInk));
 const inkCursor=await formulaCard();
 await clickTrusted('#vtFormulaRecall');
 const shownInk=await evaluate("window.rubicRecallInk.splice(0)");
 assert(shownInk.includes('D')&&shownInk.includes('90° · Theo chiều')&&(await formulaCard()).time===inkCursor.time,'explicit reveal restores the actual second Sune move on the same frame: '+JSON.stringify(shownInk));
 await evaluate("window.rubicRecallInk=null");
 await clickTrusted('#vtFormulaRecall');
 await resultSeek(fishCard.time);
 await clickTrusted('#vtFormulaRecall');
 assert((await formulaCard()).shown===fishCard.shown&&!(await recallUI()).hint&&(await recallUI()).caption!==hiddenUI.caption,'reveal gives back the same sequence, mnemonic and caption');
 await clickTrusted('#vtToggle');
 await until(async()=>await recallAudio()>0,4000);
 await clickTrusted('#vtToggle');
 await resultSeek(fishCard.time);
 if(!recallCaptions)await clickTrusted('#vtCaptionToggle');
 await clickTrusted('[data-vt=next]');
 await clickTrusted('#vtFormulaBack');
 assert((await formulaCard()).time===fishCard.time,'replay returns to this named chunk, not the whole solve');
 assert(await evaluate("document.querySelector('#vtStudyReview').hidden"),'end recap is hidden during regular practice');
 await evaluate("(()=>{const s=document.querySelector('#vtSeek');s.value=+s.max-.18;s.dispatchEvent(new Event('input',{bubbles:true}))})()");
 await clickTrusted('#vtToggle');
 await until(()=>evaluate("!document.querySelector('#vtStudyReview').hidden"),8000);
 assert(await evaluate("document.querySelector('#vtReviewCount').textContent.startsWith('2 cụm')&&document.querySelectorAll('#vtReviewList details:not([open])').length===2"),'only encountered formulas appear; answers start folded');
 const relatedLinks=await evaluate("Array.from(document.querySelectorAll('[data-review-related]'),a=>[a.dataset.reviewRelated,new URL(a.href).hash,a.target,a.getBoundingClientRect().height])");
 assert(relatedLinks.length===2&&relatedLinks[0][0]==='yellow-cross-line'&&relatedLinks[1][0]==='fish'&&relatedLinks.every(r=>r[1]==='#video-lessons/'+r[0]&&r[2]==='_blank'&&r[3]>=44),'related examples match actual line and Sune, clear of answer and large enough to tap: '+JSON.stringify(relatedLinks));
 const oldTargets=new Set((await send('Target.getTargets')).targetInfos.map(t=>t.targetId));
 await clickTrusted('[data-review-related=fish]');
 const opened=await until(async()=>(await send('Target.getTargets')).targetInfos.find(t=>!oldTargets.has(t.targetId)&&t.url.endsWith('/#video-lessons/fish')),10000);
 assert(opened.type==='page','practice opens a separate public lesson page');
 await send('Target.closeTarget',{targetId:opened.targetId});
 await send('Page.bringToFront');
 assert(await evaluate("location.hash==='#video'&&document.querySelector('#vtStep').textContent==='Bước 13/13'&&!document.querySelector('#vtStudyReview').hidden"),'opening the model leaves the completed personal lesson unchanged');
 console.log('Related practice opened the matching sample in a separate tab, original video untouched.');

 const sheet=await evaluate("(async()=>{const a=document.querySelector('#vtReviewSave'),r=a.getBoundingClientRect();return {filename:a.download,width:r.width,height:r.height,text:await fetch(a.href).then(r=>r.text())}})()");
 const [selfTest,answerKey]=sheet.text.split('PHẦN 2 · ĐÁP ÁN');
 assert(sheet.filename==='rubic-the-on-cong-thuc.txt'&&sheet.width>=220&&sheet.height>=44,'offline download is directly tappable at phone width');
 assert(selfTest.includes('đường thẳng')&&selfTest.includes('mắt cá')&&selfTest.includes('phía trên lưới: Xanh lá')&&!selfTest.includes(fishCard.shown),'worksheet gives the two actual cues and orientation without spoiling the sequence');
 assert(answerKey.includes('Cá vàng (Sune)')&&answerKey.includes(fishCard.shown)&&answerKey.includes(crossCard.shown)&&!answerKey.includes('Căn tầng vàng'),'answer key contains only the named formulas and exact fixture moves');
 const colorSheet=await evaluate("(async()=>{const a=document.querySelector('#vtReviewSaveColor'),r=a.getBoundingClientRect(),html=await fetch(a.href).then(r=>r.text()),d=new DOMParser().parseFromString(html,'text/html');return {file:a.download,w:r.width,h:r.height,marks:[...d.querySelectorAll('article')].map(p=>[...p.querySelectorAll('svg[data-face=D] [data-mark]')].map(x=>x.dataset.slot)),answers:[...d.querySelectorAll('details:not([open]) code')].map(x=>x.textContent),faces:[...d.querySelectorAll('article')].map(p=>[...p.querySelectorAll('svg')].map(x=>x.dataset.face).join('')),layout:[...d.querySelectorAll('article svg[data-face=D]')].map(f=>[...f.querySelectorAll('rect')].map(r=>r.getAttribute('fill')).join(',')),links:d.querySelectorAll('script,link,iframe,img').length}})()");
 assert(colorSheet.file==='rubic-the-on-mau.html'&&colorSheet.w>=220&&colorSheet.h>=44&&colorSheet.links===0,'color worksheet is tappable and self-contained');
 assert(colorSheet.marks.map(a=>a.join(',')).join('|')==='3,5|2'&&colorSheet.faces.join('|')==='D|DFRBL','shows the actual line and eye with four fish side views: '+JSON.stringify(colorSheet));
 assert(colorSheet.answers.includes(fishCard.shown)&&colorSheet.answers.includes(crossCard.shown)&&colorSheet.layout.every(g=>g.split(',').length===9),'original actual move sequences only appear in folded answer sections');
 console.log('Offline download: actual colored cross and fish, marked true stickers, two folded answers.');

 const suneReview="#vtReviewList article[data-review-part='6']";
 await clickTrusted(suneReview+' summary');
 const recap=await evaluate("(()=>{const d=document.querySelector("+JSON.stringify(suneReview)+");return {why:d.querySelector('[data-review-cue]').textContent,moves:d.querySelector('[data-review-seq]').textContent}})()");
 assert(recap.why===fishCard.reason&&recap.moves===fishCard.shown,'review displays the exact fish cue and turns on the entered cube');
 await clickTrusted(suneReview+' [data-vt=review-jump]');
 const recalled=await formulaCard();
 assert(recalled.time===fishCard.time&&recalled.step===fishCard.step&&recalled.reason===fishCard.reason&&!recalled.strip,'review returns to the actual starting pose without showing answers');
 await clickTrusted('#vtReviewReturn');
 assert(await evaluate("!document.querySelector('#vtStudyReview').hidden&&document.querySelector('#vtStep').textContent==='Bước 13/13'"),'return to completed lesson without rerunning the cube');
 await setChapter('fish');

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
 await clickTrusted('[data-error-id=yellow-line-orient]');
 await until(()=>evaluate("document.querySelector('#vtStatus')?.textContent.includes('Hải Đăng')"));
 const lineState=()=>evaluate("(()=>{const {dataset:d}=document.querySelector('#videoCanvas');return [d.orientPhase,d.orientSides,d.orientTarget,d.lessonCueCount,document.querySelector('#vtOrientNotice').textContent];})()");
 const vertical=await lineState();
 assert(vertical.slice(0,4).join('|')==='start|1,7|3,5|0/1'&&vertical[4].includes('D2 vẫn để vạch dọc'),'vertical pair compares to horizontal; half-turn explicitly ruled out');
 await clickTrusted('#vtLineTry');
 assert(await evaluate("document.querySelector('#vtToggle').textContent==='▶ Phát'&&!document.querySelector('#vtLineChoices').hidden&&!document.querySelector('#vtOrientNotice').textContent.includes('D′')"),'optional drill pauses at the unsolved pose and withholds the clue');
 const lineResult=()=>evaluate("(()=>{const q=s=>document.querySelector(s);return [q('#vtLineResult').dataset.result,q('#vtLineResultGrid').dataset.tiles,q('#vtStep').textContent,q('#videoCanvas').dataset.orientSides];})()");
 for(const [move,result,tiles] of [['D2','retry','LDLLDFDDD'],['D','match','LFDDDDLLD'],["D'",'match','DLLDDDDFL']]){
  await clickTrusted('[data-line-turn='+JSON.stringify(move)+']');
  assert((await lineResult()).join('|')===[result,tiles,'Bước 0/7','1,7'].join('|'),'selected move previews exact sticker colors without changing the video: '+move);
 }
 await clickTrusted('#vtLineTry');
 assert(await evaluate("document.querySelector('#vtLineChoices').hidden&&document.querySelector('#vtOrientNotice').textContent.includes('D′')"),'closing restores the original video hints');
 await clickTrusted('#vtOrientMore');
 await evaluate("(()=>{const e=document.querySelector('#vtChapters');e.value='yellow-l-formula';e.dispatchEvent(new Event('change',{bubbles:true}));})()");
 await clickTrusted('#vtOrientMore');
 const horizontal=await lineState();
 assert(horizontal.slice(0,4).join('|')==='aligned|3,5|3,5|0/6'&&horizontal[4].includes('F L D L′ D′ F′'),'actual aligned state and exact six-move formula');
 await evaluate("(()=>{const e=document.querySelector('#vtSeek');e.value=Number(e.max)-.25;e.dispatchEvent(new Event('input',{bubbles:true}));})()");
 const crossLine=await lineState();
 assert(crossLine.slice(0,4).join('|')==='done|1,3,5,7|3,5|6/6','real cross after six formula turns');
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
 await evaluate("location.hash='video-lessons/pll-t'");
 await clickTrusted('.video-library-link [data-classic-id=pll-t]');
 await until(()=>evaluate("document.querySelector('#vtStatus')?.textContent.includes('Hải Đăng')"));
 await clickTrusted('[data-vt=next]');
 await until(()=>evaluate("document.querySelector('#videoCanvas')?.dataset.pllTPairs==='0,2|1,7'"));
 assert(await evaluate("document.querySelector('#videoCanvas').dataset.pllRows==='RBL,FRR,BFB,LLF'&&!document.querySelector('#vtPllTCue').hidden&&document.querySelector('#vtPllStatus').textContent.includes('hai góc kề mặt trước')"),'T guide highlights one pair of actual corners and one pair of actual edges');
 assert(mp3Responses.some(x=>x.status===200&&x.url.includes('study-pll-t.mp3')),'actual spoken T guide loads');
 if(await evaluate("matchMedia('(max-width:759px) and (orientation:portrait)').matches&&CSS.supports('width','1cqw')")){
  if(await evaluate("!document.querySelector('#vtCaptionPanel').hidden"))await clickTrusted('#vtCaptionToggle');
  if(await evaluate("document.querySelector('#vtToggle').textContent.includes('Tạm dừng')"))await clickTrusted('#vtToggle');
  const zoomState=()=>evaluate("(()=>{const q=s=>document.querySelector(s),c=q('#videoCanvas');return {style:getComputedStyle(c).position,width:c.getBoundingClientRect().width,source:[c.width,c.height].join('x'),time:q('#vtSeek').value,step:q('#vtStep').textContent,cc:!q('#vtCaptionPanel').hidden,leg:!q('#vtPllTCue').hidden,capture:q('#vtCaptureStatus').textContent};})()");
  const small=await zoomState();
  await clickTrusted('#vtCloseUp');
  const large=await zoomState();
  assert(large.style==='absolute'&&large.width>small.width*1.45&&large.source==='720x1280'&&large.time===small.time&&large.step===small.step&&large.capture===small.capture&&large.cc&&large.leg,'mobile close-up enlarges exactly the same frame and shows readable captions, without changing capture');
  await clickTrusted('#vtCaptionToggle');
  assert(!(await zoomState()).cc,'captions are independently optional in close-up');
  await clickTrusted('#vtCloseUp');
  const back=await zoomState();
  assert(back.style===small.style&&back.time===small.time&&!back.cc&&back.leg,'full view returns to the same lesson time and original caption setting');
 }
 await evaluate("(()=>{const e=document.querySelector('#vtSeek');e.value=Number(e.max)-.3;e.dispatchEvent(new Event('input',{bubbles:true}))})()");
 await until(()=>evaluate("document.querySelector('#videoCanvas')?.dataset.pllMatches==='4/4'"));
 assert(await evaluate("!document.querySelector('#videoCanvas').dataset.pllTPairs&&document.querySelector('#vtPllTCue').hidden&&document.querySelector('#vtStep').textContent==='Bước 14/14'"),'the last exact move clears both pairs and marks all four sides correct');
 await clickTrusted('[data-vt=back]');
 await until(()=>evaluate("location.hash==='#video-lessons/pll-t'"));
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
 // Open a clean page: earlier lessons may have populated the decoded audio cache
 // before this suite cleared its network-event list for the isolated form check.
 const freshRhythm=new URL(target.href);freshRhythm.searchParams.set('rhythmQA','fresh');freshRhythm.hash='video-lessons/right-hand-four';
 await send('Page.navigate',{url:freshRhythm.href});
 await until(()=>evaluate("!!document.querySelector('.video-library-link [data-classic-id=right-hand-four]')"));
 await evaluate("localStorage.setItem('rubic-guide-camera','fixed')");
 await clickTrusted('.video-library-link [data-classic-id=right-hand-four]');
 await until(()=>evaluate("document.querySelector('#vtStatus')?.textContent.includes('Hải Đăng')"));
 if(await evaluate("document.querySelector('#vtToggle').textContent.includes('Tạm dừng')"))await clickTrusted('#vtToggle');
 assert(await evaluate(`document.querySelector('#videoCanvas').dataset.rhythm==="R U R' U'"`),'the whole real rhythm stays on screen');
 assert(await evaluate("(()=>{const h=document.querySelector('#vtRhythmHUD'),r=h.getBoundingClientRect();return h.children.length===4&&r.height>=44&&r.right<=innerWidth&&r.bottom<=innerHeight})()"),'phone shows four caption cards without scrolling');
 const captionsWereOn=!(await evaluate("document.querySelector('#vtCaptionPanel').hidden"));
 if(!captionsWereOn)await clickTrusted('#vtCaptionToggle');
 const symbolBeats=['R','U','R′','U′'];
 const rhythmBeats=['Lên','Qua trái','Xuống','Về phải'];
 for(const [i,word] of rhythmBeats.entries()){
  await clickTrusted('[data-vt=next]');
  await until(()=>evaluate("document.querySelector('#videoCanvas').dataset.rhythmBeat==="+JSON.stringify(String(i+1))));
  assert(await evaluate("document.querySelector('#vtRhythmHUD [aria-current=step]')?.textContent.includes("+JSON.stringify(word)+")"),'phone display highlights the same beat');

  const narration=await evaluate("document.querySelector('#vtCaptionLine').textContent");
  assert(i===0?narration.includes('mặt bên phải'):narration===symbolBeats[i],'the opening explains the physical turn; later captions show the exact spoken notation '+narration);
  assert(await evaluate("(()=>{const d=document.querySelector('#videoCanvas').dataset;return d.rhythmCue==="+JSON.stringify(word)+"&&d.videoView==='0'&&d.videoPhase==='prepare'&&d.videoLayer==="+JSON.stringify(i%2?'U':'R')+"})()"),'active word, real layer and fixed camera agree at beat '+(i+1));
 }
 assert(mp3Responses.some(x=>x.status===200&&x.url.includes('group-right-up-a.mp3')),'actual named formula voice loaded');
 for(const key of ['move-R-first','move-U-beat','move-R-prime-beat','move-U-prime-beat']){
  assert(mp3Responses.some(x=>x.status===200&&x.url.includes('/'+key+'.mp3')),'one opening explanation and three exact spoken rhythm cues: '+key);
 }

 if(!captionsWereOn)await clickTrusted('#vtCaptionToggle');
 await clickTrusted('[data-vt=next]');
 assert(await evaluate("document.querySelector('#vtStep').textContent==='Bước 4/4'&&!document.querySelector('#videoCanvas').dataset.rhythmBeat"),'all four legal moves finish once without stale active word');

 await clickTrusted('[data-vt=back]');
 // Physical cube entry has no camera route and paints only after choosing a cell.
 const paintUrl=new URL(target.href);paintUrl.searchParams.set('manualCubeQA','fresh');paintUrl.hash='scan';
 await send('Page.addScriptToEvaluateOnNewDocument',{source:"window.rubicCameraAttempts=0;Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:()=>{window.rubicCameraAttempts++;return Promise.reject(Error('camera must not be used'))}})"});
 await evaluate("localStorage.removeItem('rubic-manual-colors-v1-3');localStorage.removeItem('rubic-scan-review-v1')");
 await send('Page.navigate',{url:paintUrl.href});
 await until(()=>evaluate("!!document.querySelector('#entryCube')"));
 assert(await evaluate("!document.querySelector('video')&&document.querySelectorAll('[data-paint-color]:disabled').length===6&&document.querySelector('[data-paint-cell=\"4\"]').disabled"),'blank palette is unavailable before selecting a tile; center stays fixed');
 await viewport(320,568);
 assert(await evaluate("(()=>{const g=document.querySelector('.paint-faces'),v=visualViewport.width,r=g.getBoundingClientRect(),l=document.querySelector('#paintFaceCountLabel').getBoundingClientRect();return v===320&&document.documentElement.scrollWidth<=v+1&&l.left>=0&&l.right<=v&&r.right<=v&&[...g.querySelectorAll('button')].length===6&&[...g.querySelectorAll('button')].every(b=>b.getBoundingClientRect().height>=44)})()"),'narrow 320px entry keeps the title and six touchable face controls inside the visual viewport');
 await viewport(390,600);
 const visiblePaint=()=>evaluate("document.querySelector('#entryCube').dataset.visible");
 for(let i=0;i<4&&!(await visiblePaint()).includes('B');i++){
  const v=await evaluate("(()=>{const r=document.querySelector('#entryCube').getBoundingClientRect();return {x:r.x+r.width*.83,y:r.y+r.height*.5,dx:r.width*.65}})()");
  const touch=(type,x,y)=>send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y}]});
  await touch('touchStart',v.x,v.y);
  for(let j=1;j<=5;j++)await touch('touchMove',v.x-v.dx*j/5,v.y);
  await touch('touchEnd');
 }
 assert((await visiblePaint()).includes('B'),'drag the same 3D object around to the rear');
 const rearPaint=await evaluate("(()=>{const c=document.querySelector('#entryCube'),r=c.getBoundingClientRect(),[x,y]=JSON.parse(c.dataset.centers).B;return {x:r.left+x*r.width/c.width,y:r.top+y*r.height/c.height}})()");
 await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[rearPaint]});
 await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 await until(()=>evaluate("document.querySelector('#entryCube').dataset.face==='B'"));
 const tileOnCube=await evaluate("(()=>{const c=document.querySelector('#entryCube'),r=c.getBoundingClientRect(),[x,y]=JSON.parse(c.dataset.tileCenters)[0];return {x:r.left+x*r.width/c.width,y:r.top+y*r.height/c.height}})()");
 await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[tileOnCube]});
 await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 assert(await evaluate("document.querySelector('[data-paint-cell=\"0\"]').getAttribute('aria-pressed')==='true'&&document.querySelector('#paintPaletteLabel').textContent.includes('ô 1')&&!document.querySelector('[data-paint-color=R]').disabled&&document.querySelector('.paint-palette').getBoundingClientRect().bottom<innerHeight"),'phone shows the selected tile plus usable palette');
 await clickTrusted('[data-paint-color=R]');
 assert(await evaluate("document.querySelector('#entryCube').dataset.tiles==='R???B????'&&document.querySelectorAll('[data-paint-color]:disabled').length===6"),'tap tile then color repaints the chosen face immediately and clears selection');
 await clickTrusted('[data-paint-face=F]');
 await clickTrusted('[data-paint-face=B]');
 await send('Page.reload');
 await until(()=>evaluate("document.querySelector('#entryCube')?.dataset.tiles==='R???B????'"));
 assert(await evaluate("window.rubicCameraAttempts===0&&!document.querySelector('video')"),'photos, camera, and permission prompts are not needed to resume');
 const realCubeColors='UUUUUUBDDLBBLRRDRRDFFDFFRRRFFFDDBDDBFFRLLRLLULLLUBBUBB';
 for(const f of 'FRBLUD'){
  await clickTrusted('[data-paint-face='+f+']');
  const i='URFDLB'.indexOf(f)*9;
  for(let j=0;j<9;j++)if(j!==4){
   await clickTrusted('[data-paint-cell="'+j+'"]');
   await clickTrusted('[data-paint-color='+realCubeColors[i+j]+']');
  }
 }
 assert(await evaluate("JSON.parse(localStorage.getItem('rubic-manual-colors-v1-3')).colors==="+JSON.stringify(realCubeColors)+"&&!document.querySelector('[data-action=validate]').disabled"),'full legal scrambled puzzle is saved in the exact six orientations');
 assert(await evaluate("!document.querySelector('[data-paint=find-missing]')&&document.querySelectorAll('[data-paint-face][data-complete=true]').length===6"),'complete faces and absence of remaining blank action agree');
 await clickTrusted('[data-paint-face=B]');
 await clickTrusted('[data-paint-cell="0"]');await clickTrusted('[data-paint=blank]');
 await clickTrusted('[data-paint-face=F]');
 assert(await evaluate("document.querySelector('[data-paint-face=B]').textContent.includes('8/9')&&document.querySelector('[data-paint-face=F]').textContent.includes('9/9')&&document.querySelector('[data-paint=find-missing]').textContent.endsWith('1')"),'shows the one incomplete face at phone width');
 const beforeFind=await evaluate("JSON.parse(localStorage.getItem('rubic-manual-colors-v1-3')).colors");
 await clickTrusted('[data-paint=find-missing]');
 assert(await evaluate("document.querySelector('#entryCube').dataset.face==='B'&&document.querySelector('[data-paint-cell=\"0\"]').getAttribute('aria-pressed')==='true'&&document.querySelector('#paintPaletteLabel').textContent.includes('ô 1')&&JSON.parse(localStorage.getItem('rubic-manual-colors-v1-3')).colors==="+JSON.stringify(beforeFind)),'moves to the correct blank on B, does not guess or paint a color');
 await clickTrusted('[data-paint-color='+realCubeColors[45]+']');
 assert(await evaluate("document.querySelector('[data-paint-face=B]').dataset.complete==='true'&&!document.querySelector('[data-paint=find-missing]')&&JSON.parse(localStorage.getItem('rubic-manual-colors-v1-3')).colors==="+JSON.stringify(realCubeColors)),'repair keeps every other sticker exactly as entered');
 await clickTrusted('[data-paint-face=D]');
 console.log('3D color finder: real 53/54 state singles out B, selects actual blank and preserves all other colors.');

 await clickTrusted('[data-paint-cell="0"]');await clickTrusted('[data-paint-color=R]');
 assert(await evaluate("document.querySelector('.paint-warning')?.textContent.includes('10/9')&&document.querySelector('[data-action=validate]').disabled"),'a tenth sticker is flagged before solve');
 assert(await evaluate(`(()=>{const status=document.querySelector('#validation'),grid=document.querySelector('#paintFaceCountLabel'),palette=document.querySelector('#paintTotalCountLabel');return grid.textContent.includes('từng mặt')&&palette.textContent.includes('mỗi màu cần 9 ô')&&status.textContent.startsWith('Chưa thể giải: thừa 1 ô')&&status.textContent.includes('thiếu 1 ô')&&document.querySelector('[data-action=validate]').getAttribute('aria-describedby')==='validation'})()`),'full faces and global color counts are different; the adjacent status gives the precise blocking reason');
 const wrongColors=await evaluate("JSON.parse(localStorage.getItem('rubic-manual-colors-v1-3')).colors");
 assert(await evaluate("document.querySelector('.paint-warning').textContent.includes('Thiếu: Xanh lá 8/9')&&document.querySelector('.paint-warning').textContent.includes('Không phải ô viền vàng nào cũng sai')"),'filled-but-wrong draft reports the exact missing color without guessing a tile');
 await clickTrusted('[data-paint-review-face=R]');
 assert(await evaluate("document.querySelector('#entryCube').dataset.face==='R'&&document.querySelectorAll('[data-paint-cell][data-paint-excess]:not(:disabled)').length>0&&document.activeElement===document.querySelector('.paint-grid')&&JSON.parse(localStorage.getItem('rubic-manual-colors-v1-3')).colors==="+JSON.stringify(wrongColors)),'review jumps to the real candidate face, leaves selection and colors alone');
 await clickTrusted('[data-paint-review-face=D]');
 assert(await evaluate("document.querySelector('#entryCube').dataset.face==='D'&&document.querySelector('[data-paint-cell=\"0\"]').hasAttribute('data-paint-excess')"),'return to the real wrongly colored face');
 await clickTrusted('[data-paint=undo]');
 await clickTrusted('[data-action=validate]');
 await until(()=>evaluate("location.hash==='#solve'&&document.querySelector('#solveCount')?.textContent!=='0/0'"),30000);
 console.log('Manual physical input: real touch rear selection, cell then color, autosave/reload, color guard, exact 54 and real solve. No camera.');
 const invalidPair=[...'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB'];
 [invalidPair[5],invalidPair[16]]=[invalidPair[16],invalidPair[5]];
 const badPair=invalidPair.join('');
 await evaluate("localStorage.setItem('rubic-manual-colors-v1-3',JSON.stringify({colors:"+JSON.stringify(badPair)+",face:'F'}))");
 const pieceUrl=new URL(target.href);pieceUrl.searchParams.set('manualPieceQA','fresh');pieceUrl.hash='scan';
 await send('Page.navigate',{url:pieceUrl.href});await until(()=>evaluate("!!document.querySelector('#entryCube')"));
 await clickTrusted('[data-action=validate-teach]');
 assert(await evaluate("location.hash==='#scan'&&document.querySelector('.paint-piece-review')?.textContent.includes('Hai màu của viên cạnh')&&[...document.querySelectorAll('[data-paint-piece-face]')].map(b=>b.dataset.paintPieceFace).sort().join('')==='RU'&&JSON.parse(localStorage.getItem('rubic-manual-colors-v1-3')).colors==="+JSON.stringify(badPair)),'54 balanced but impossible colors: marks only the actual two faces without changing input');
 await clickTrusted('[data-paint-piece-face=U]');
 assert(await evaluate("document.querySelector('#entryCube')?.dataset.face==='U'&&document.querySelectorAll('[data-paint-piece]').length===1&&document.querySelector('[data-paint-cell=\"5\"]').hasAttribute('data-paint-piece')"),'U on the cube plus exact white-face grid sticker highlighted');
 await clickTrusted('[data-paint-piece-face=R]');
 assert(await evaluate("document.querySelector('#entryCube')?.dataset.face==='R'&&document.querySelectorAll('[data-paint-piece]').length===1&&document.querySelector('[data-paint-cell=\"1\"]').hasAttribute('data-paint-piece')"),'second sticker appears on exact red face');
 await clickTrusted('[data-paint-cell=\"7\"]');await clickTrusted('[data-paint-color=R]');
 assert(await evaluate("!document.querySelector('.paint-piece-review')"),'editing invalidates an old piece diagnosis');
 await clickTrusted('[data-paint-face=U]');await clickTrusted('[data-paint-cell=\"5\"]');await clickTrusted('[data-paint-color=U]');
 await clickTrusted('[data-action=validate]');
 await until(()=>evaluate("location.hash==='#solve'"));
 console.log('Balanced invalid cube: exact U/R pair marked with no edit until supplied; corrected cube accepted.');
 const tilted='UUUUUULLDFBBFRRFRRDFFDFFRRRRRUDDBDDBFFDLLDLLBLLLUBBUBB';
 const alignedGrid='UUUUUULLDFBBFRRFRRFFRFFRDDRRRUDDBDDBFFDLLDLLBLLLUBBUBB';
 await evaluate("localStorage.setItem('rubic-manual-colors-v1-3',JSON.stringify({colors:"+JSON.stringify(tilted)+",face:'B'}))");
 const tiltUrl=new URL(target.href);tiltUrl.searchParams.set('orientGridQA','fresh');tiltUrl.hash='scan';
 await send('Page.navigate',{url:tiltUrl.href});await until(()=>evaluate("!!document.querySelector('#entryCube')"));
 await clickTrusted('[data-action=validate]');
 assert(await evaluate("document.querySelector('.paint-orient-review')?.dataset.paintOrientFace==='F'&&[...document.querySelectorAll('[data-paint-orient-grid]')].map(e=>e.dataset.paintOrientGrid).join(',')==='DFFDFFRRR,FFRFFRDDR'&&document.querySelector('.paint-orient-review').textContent.includes('tâm trên trắng, tâm bên phải đỏ')&&document.querySelector('.paint-orient-review').textContent.includes('không xoay tầng Rubik')"),'shows correct green-face before/after with fixed physical grip and no layer-turn instruction');
 assert(await evaluate("document.querySelector('#entryCube')?.dataset.face==='B'&&JSON.parse(localStorage.getItem('rubic-manual-colors-v1-3')).colors==="+JSON.stringify(tilted)),'suggestion alone never changes colors or current face');
 await clickTrusted('[data-paint=skip-orientation]');
 assert(await evaluate("!document.querySelector('.paint-orient-review')&&JSON.parse(localStorage.getItem('rubic-manual-colors-v1-3')).colors==="+JSON.stringify(tilted)),'dismiss keeps original input');
 await clickTrusted('[data-action=validate]');
 await clickTrusted('[data-paint=apply-orientation]');
 assert(await evaluate("document.querySelector('#entryCube').dataset.face==='F'&&document.querySelector('#entryCube').dataset.tiles==='FFRFFRDDR'&&JSON.parse(localStorage.getItem('rubic-manual-colors-v1-3')).colors==="+JSON.stringify(alignedGrid)),'apply alters only the green grid and shows it in 3D');
 await clickTrusted('[data-paint=undo]');
 assert(await evaluate("document.querySelector('#entryCube').dataset.face==='B'&&JSON.parse(localStorage.getItem('rubic-manual-colors-v1-3')).colors==="+JSON.stringify(tilted)),'undo restores the exact original colors and face');
 await clickTrusted('[data-action=validate]');await clickTrusted('[data-paint=apply-orientation]');await clickTrusted('[data-action=validate]');
 await until(()=>evaluate("location.hash==='#solve'&&document.querySelector('#solveCount')?.textContent==='0/3'"),30000);
 assert(await evaluate("document.querySelector('#quickCube')?.dataset.facelets==="+JSON.stringify(alignedGrid)),'colored model uses the validated physical cube without changing the solver');
 const quickState=()=>evaluate("document.querySelector('#quickCube')?.dataset.facelets");
 await clickTrusted('.game-dock [data-action=next]');
 await until(()=>evaluate("document.querySelector('#solveCount')?.textContent==='1/3'"));
 assert(await quickState()!==alignedGrid,'actual colors advance after one rendered turn');
 await clickTrusted('.game-dock [data-action=prev]');
 await until(()=>evaluate("document.querySelector('#solveCount')?.textContent==='0/3'"));
 assert(await quickState()===alignedGrid,'previous returns to the exact original cube');
 console.log('Rotated entry grid: exact green before/after and grip, dismiss, apply only one face, undo, real three-move solve.');
 const solveRest='[data-real-solve-rest]',solvePlay='.game-dock [data-action=play]';
 const readSolveRest=()=>evaluate(`(()=>{const b=document.querySelector('${solveRest}');return {label:b?.textContent,active:b?.getAttribute('aria-pressed'),disabled:b?.disabled,count:document.querySelector('#solveCount')?.textContent,width:b?.getBoundingClientRect().width,parent:b?.parentElement.getBoundingClientRect().width,colors:document.querySelector('#quickCube')?.dataset.facelets}})()`);
 assert((await readSolveRest()).label==='Chờ xoay: 1,4 giây','physical step solver starts with existing short wait');
 await clickTrusted(solveRest);
 assert((await readSolveRest()).active==='true'&&(await readSolveRest()).colors===alignedGrid&&await evaluate("localStorage.getItem('rubic-real-video-rest-v1')==='3000'"),'change wait without rotating or recoloring');
 await clickTrusted(solvePlay);
 await until(()=>evaluate("document.querySelector('#solveCount')?.textContent==='1/3'"),10000);
 const firstFinished=Date.now();
 const readPhysicalCue=()=>evaluate(`(()=>{const i=document.querySelector('.game-instruction');return {hold:i.dataset.realSolveHold??'',move:i.querySelector('.game-move').textContent,title:i.querySelector('strong').textContent,desc:i.querySelector('p').textContent,active:document.querySelector('.game-strip .current')?.textContent,step:document.querySelector('#solveCount,.game-counter').textContent}})()`);
 const firstCue=await readPhysicalCue();
 const readWaitBar=()=>evaluate(`(()=>{const b=document.querySelector('.real-solve-wait-fill');if(!b)return null;return {value:new DOMMatrix(getComputedStyle(b).transform).m11,duration:b.style.getPropertyValue('--wait-ms'),from:+b.style.getPropertyValue('--wait-from'),height:b.parentElement.getBoundingClientRect().height,body:document.querySelector('.game-instruction').getBoundingClientRect().height,counting:b.hasAttribute('data-counting')}})()`);
 const firstBar=await readWaitBar();
 assert(firstBar&&firstBar.counting&&firstBar.value>.80&&firstBar.height===4&&firstBar.duration==='3000ms','visible countdown begins at the same long dwell: '+JSON.stringify(firstBar));

 assert(firstCue.hold===firstCue.move&&firstCue.move===firstCue.active&&firstCue.title.includes('Đến lượt bạn · tâm')&&firstCue.step==='1/3'&&firstCue.desc.includes('Tiếp theo:'),'the exact just-finished physical move and matching formula chip stay visible during wait: '+JSON.stringify(firstCue));
 assert((await readSolveRest()).disabled,'wait cannot change during autoplay');
 await sleep(1100);
 const middleBar=await readWaitBar();
 assert(middleBar.value<.75&&middleBar.value>.3&&middleBar.body===firstBar.body,'bar shrinks without moving cube/instruction layout');
 // A redraw while waiting must use the remaining deadline, not restart at 3 seconds.
 await clickTrusted('[data-action=game-menu]');
 const afterMenuBar=await readWaitBar();
 assert(afterMenuBar.from<=middleBar.value+.06&&afterMenuBar.value<=middleBar.value+.06&&parseFloat(afterMenuBar.duration)<2100,'menu redraw preserves absolute elapsed wait: '+JSON.stringify([middleBar,afterMenuBar]));
 await clickTrusted('.game-menu [data-action=game-menu]');
 const afterCloseBar=await readWaitBar();
 assert(afterCloseBar.from<=afterMenuBar.from+.01&&afterCloseBar.value<=middleBar.value+.06,'closing menu never restarts countdown');
 const elapsedAfterMenu=Date.now()-firstFinished;
 await sleep(Math.max(0,2600-elapsedAfterMenu));
 const lateBar=await readWaitBar();
 assert(lateBar&&lateBar.value<.25,'long wait reached visible final quarter');
 assert((await readSolveRest()).count==='1/3','three-second pause prevents a premature next turn');
 assert(JSON.stringify(await readPhysicalCue())===JSON.stringify(firstCue),'just-finished cue does not change during the three-second wait');
 await until(()=>evaluate("document.querySelector('#solveCount')?.textContent==='2/3'"),7000);
 assert(Date.now()-firstFinished>=3750,'actual long interval includes animation and three-second wait');
 await clickTrusted(solvePlay);
 const stoppedCue=await readPhysicalCue();
 assert(await readWaitBar()===null,'stopping removes countdown immediately');
 assert(!stoppedCue.hold&&stoppedCue.move===stoppedCue.active&&stoppedCue.step==='2/3'&&!stoppedCue.title.includes('Đến lượt bạn'),'pause clears waiting cue immediately and shows the next formula move');
 await clickTrusted('.game-dock [data-action=prev]');
 await until(()=>evaluate("document.querySelector('#solveCount')?.textContent==='1/3'"));
 await clickTrusted('[data-vt=open]');
 await until(()=>evaluate("document.querySelector('#vtStatus')?.textContent.includes('Hải Đăng')"),30000);
 assert(await evaluate("document.querySelector('#vtRealRest').getAttribute('aria-pressed')==='true'"),'long wait survives handoff to narrated video');
 await clickTrusted('#vtRealRest');
 await clickTrusted('[data-vt=back]');
 await until(()=>evaluate("!!document.querySelector('[data-real-solve-rest]')"));
 assert((await readSolveRest()).active==='false'&&(await readSolveRest()).count==='1/3','video choice transfers back with exact cursor');
 await clickTrusted('.game-dock [data-action=prev]');
 await until(()=>evaluate("document.querySelector('#solveCount')?.textContent==='0/3'"));
 assert(await quickState()===alignedGrid&&await evaluate("JSON.parse(localStorage.getItem('rubic-manual-colors-v1-3')).colors==="+JSON.stringify(alignedGrid)),'original face colors remain intact');
 await clickTrusted(solvePlay);
 await until(()=>evaluate("document.querySelector('#solveCount')?.textContent==='1/3'"),10000);
 const shortFinished=Date.now();
 const shortBar=await readWaitBar();
 assert(shortBar&&shortBar.duration==='1400ms'&&shortBar.value>.7,'short wait uses same 1.4-second visual timer');
 await until(()=>evaluate("document.querySelector('#solveCount')?.textContent==='2/3'"),7000);
 assert(Date.now()-shortFinished>=2100&&Date.now()-shortFinished<3700,'actual short wait remains shorter');
 await clickTrusted(solvePlay);
 console.log('Shared physical wait: measured 3s versus 1.4s solver pause, both directions of video handoff, exact original colors.');
 // The last physical turn is held for the learner just like every other turn.
 await clickTrusted(solveRest);
 const lastMove=(await readPhysicalCue()).move;
 await clickTrusted(solvePlay);
 await until(()=>evaluate("document.querySelector('#solveCount')?.textContent==='3/3'"),10000);
 const finalStart=Date.now(),finalCue=await readPhysicalCue(),finalBar=await readWaitBar(),solvedColors='UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB';
 assert(finalCue.hold===lastMove&&finalCue.move===lastMove&&finalCue.active===lastMove&&finalCue.desc.includes('Nước cuối!')&&finalBar?.duration==='3000ms'&&await quickState()===solvedColors,'final turn, countdown and solved cube agree: '+JSON.stringify(finalCue));
 assert(await evaluate("!document.querySelector('.game-dock [data-action=play]').disabled&&document.querySelector('.game-dock [data-action=next]').disabled"),'can stop final countdown; cannot perform a phantom next turn');
 await sleep(2550);
 assert((await readPhysicalCue()).hold===lastMove&&(await readWaitBar()).value<.3,'last turn still visible in its closing second');
 await until(()=>evaluate("!document.querySelector('[data-real-solve-hold]')&&document.querySelector('.game-move').textContent==='✓'"),6000);
 assert(Date.now()-finalStart>=2730&&await readWaitBar()===null&&(await readPhysicalCue()).step==='3/3'&&await quickState()===solvedColors,'shows victory only after real dwell; exact same solved cube');
 await clickTrusted('.game-dock [data-action=prev]');
 await until(()=>evaluate("document.querySelector('#solveCount')?.textContent==='2/3'"));
 await clickTrusted('.game-dock [data-action=next]');
 await until(()=>evaluate("document.querySelector('#solveCount')?.textContent==='3/3'"));
 assert(!(await readPhysicalCue()).hold&&await readWaitBar()===null&&await quickState()===solvedColors,'manual final move remains instant completion');
 await evaluate("localStorage.setItem('rubic-real-video-rest-v1','1400')");
 console.log('Final real 3×3 turn: exact last move and solved colors held for three seconds; no phantom turn; manual final remains immediate.');


 await evaluate("location.hash='home'");
 for(const n of [2,4,5]){
  if(await evaluate("!!document.querySelector('.home-more:not([open])')"))await clickTrusted('.home-more summary');
  await clickTrusted('[data-puzzle-size='+JSON.stringify(String(n))+']');
  await clickTrusted('nav [data-action=scan]');
  await until(()=>evaluate("document.querySelectorAll('[data-paint-cell]').length==="+n*n));
  assert(await evaluate("JSON.parse(document.querySelector('#entryCube').dataset.tileCenters).length==="+n*n+"&&document.querySelectorAll('[data-paint-cell]:disabled').length==="+n%2+"&&window.rubicCameraAttempts===0"),'correct size and fixed-center behavior '+n);
  await clickTrusted('[data-paint-cell="0"]');await clickTrusted('[data-paint-color=B]');
  assert(await evaluate("document.querySelector('#entryCube').dataset.tiles[0]==='B'"),'3D updates per-size cell '+n);
  await clickTrusted('nav [data-action=home]');
 }
 console.log('2×2, 4×4 and 5×5 color entry: correct grid and no camera.');
 const multiRestFixtures={2:'UUFFUBRRRRFDDBDBFDLLLLUB',4:'UUUUUUUUDDDDDDDDFFBBRRRRRRRRRRRRRRRRFFBBFFBBFFBBDDUUDDUUDDUUDDUUFFBBLLLLLLLLLLLLLLLLFFBBFFBBFFBB',5:'UUUUUUUUUUUUUUUDDDDDDDDDDFFBBBRRRRRRRRRRRRRRRRRRRRRRRRRFFFBBFFFBBFFFBBFFFBBDDDUUDDDUUDDDUUDDDUUDDDUUFFFBBLLLLLLLLLLLLLLLLLLLLLLLLLFFBBBFFBBBFFBBBFFBBB'};
 await evaluate("localStorage.setItem('rubic-real-video-rest-v1','3000')");
 for(const n of [2,4,5]){
  const colors=multiRestFixtures[n],key='rubic-manual-colors-v1-'+n,fixtureUrl=new URL(target.href);
  await evaluate("localStorage.setItem('rubic-puzzle-size',"+JSON.stringify(String(n))+");localStorage.setItem("+JSON.stringify(key)+",JSON.stringify({colors:"+JSON.stringify(colors)+",face:'F'}))");
  fixtureUrl.searchParams.set('realRestNx',String(n));fixtureUrl.hash='scan';
  await send('Page.navigate',{url:fixtureUrl.href});await until(()=>evaluate("document.querySelectorAll('[data-paint-cell]').length==="+n*n));
  await clickTrusted('[data-action=validate]');
  await until(()=>evaluate("document.querySelector('.game-counter')?.textContent==='0/2'"),30000);
  assert(await evaluate("document.querySelector('[data-real-solve-rest]').getAttribute('aria-pressed')==='true'"),'shared persisted wait on '+n);
  await clickTrusted('[data-real-solve-rest]');
  assert(await evaluate("document.querySelector('[data-real-solve-rest]').getAttribute('aria-pressed')==='false'"),'short wait selectable on '+n);
  await clickTrusted('[data-real-solve-rest]');
  if(n===2){
   await clickTrusted('[data-nx-action=play]');
   await until(()=>evaluate("document.querySelector('.game-counter')?.textContent==='1/2'"),10000);
   const nxFirstAt=Date.now(),nxCue=await readPhysicalCue();
   assert((await readWaitBar()).duration==='3000ms','2x2 shares actual countdown duration');
   assert(nxCue.hold==="U′"&&nxCue.active==="U′"&&nxCue.move==="U′"&&nxCue.title==='Đến lượt bạn'&&nxCue.desc.includes('R′'),'2x2 follow along identifies the completed turn without claiming a fixed center: '+JSON.stringify(nxCue));
   await sleep(2750);
   assert(JSON.stringify(await readPhysicalCue())===JSON.stringify(nxCue),'2x2 cue stays on the completed move through wait');
   assert((await readWaitBar()).value<.2,'2x2 countdown tracks the end of its real wait');
   assert(await evaluate("document.querySelector('.game-counter').textContent==='1/2'"),'2x2 auto solver honors three-second wait');
   await until(()=>evaluate("document.querySelector('.game-counter')?.textContent==='2/2'"),7000);
   assert(Date.now()-nxFirstAt>=3750,'2x2 long wait includes actual turn');
   const nxFinalAt=Date.now(),nxFinal=await readPhysicalCue();
   assert(nxFinal.hold==="R′"&&nxFinal.move==="R′"&&nxFinal.active==="R′"&&nxFinal.desc.includes('Nước cuối!')&&(await readWaitBar()).duration==='3000ms','2x2 final turn and countdown use the actual last move');
   assert(await evaluate("!document.querySelector('[data-nx-action=play]').disabled&&document.querySelector('[data-nx-action=step]').disabled"),'final dwell can be stopped but no extra rotation');
   await sleep(2550);
   assert((await readPhysicalCue()).hold==="R′"&&(await readWaitBar()).value<.3,'2x2 final hold remains visible until its own deadline');
   await until(()=>evaluate("!document.querySelector('[data-real-solve-hold]')&&document.querySelector('.game-move').textContent==='✓'"),6000);
   assert(Date.now()-nxFinalAt>=2730,'2x2 waits after final move before completion');

  }else{
   await clickTrusted('[data-nx-action=step]');
   await until(()=>evaluate("document.querySelector('.game-counter')?.textContent==='1/2'"));
   assert(!(await readPhysicalCue()).hold,'manual 4x4/5x5 never introduces autoplay wait cue');
   await clickTrusted('[data-nx-action=step]');
   await until(()=>evaluate("document.querySelector('.game-counter')?.textContent==='2/2'"));
  }
  assert(await evaluate("!document.querySelector('[data-real-solve-rest]')&&JSON.parse(localStorage.getItem("+JSON.stringify(key)+")).colors==="+JSON.stringify(colors)),'completed cube hides control and preserves entered colors '+n);
  assert(!(await readPhysicalCue()).hold,'completion has no residual follow-along cue '+n);
  assert(await readWaitBar()===null,'completion has no residual countdown '+n);
  await clickTrusted('.game-top [data-action=home]');
  await until(()=>evaluate("location.hash==='#home'&&!!document.querySelector('[data-puzzle-size=\"3\"]')"));
 }
 await evaluate("localStorage.setItem('rubic-real-video-rest-v1','1400')");
 console.log('Shared wait across real 2×2, 4×4, 5×5: persisted long preference, real 2×2 auto timing, manual 4×4/5×5 turns and unchanged drafts.');

 await clickTrusted('[data-puzzle-size="3"]');
 await until(()=>evaluate("location.hash==='#home'"));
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

 // Verify the same finish reaches DOM 3D, the input canvas, and the video mesh.
 const styleName='rubic-soft-gloss-v1';
 await clickTrusted('nav [data-action=practice]');
 await clickTrusted('[data-training-case=cross-one]');
 await until(()=>evaluate("document.querySelector('#trainingCube3D')?.dataset.cubeStyle==='rubic-soft-gloss-v1'"));
 assert(await evaluate(`(()=>{const can=document.querySelector('#trainingCube3D'),ctx=can.getContext('2d'),labels=JSON.parse(can.dataset.centerLabels),painted=(face,filter)=>{const [x,y]=labels[face],d=ctx.getImageData(x-12,y-12,25,25).data;let hits=0;for(let i=0;i<d.length;i+=4)if(d[i+3]>210&&filter(d[i],d[i+1],d[i+2]))hits++;return hits>225};return Object.keys(labels).sort().join('')==='FRU'&&painted('U',(r,g,b)=>r>b+40&&g>b+40)&&painted('F',(r,g,b)=>b>r+40)&&painted('R',(r,g,b)=>r>g+40)})()`),'visible center labels and yellow U / blue F / red R hold the training orientation');
 await evaluate("location.hash='solve'");
 await until(()=>evaluate("document.querySelector('#quickCube')?.dataset.cubeStyle==='rubic-soft-gloss-v1'"));
 assert(await evaluate(`(()=>{const can=document.querySelector('#quickCube'),d=can.getContext('2d').getImageData(0,0,can.width,can.height).data;let count=0;for(let i=0;i<d.length;i+=4)if(d[i+3]>210&&Math.max(d[i],d[i+1],d[i+2])-Math.min(d[i],d[i+1],d[i+2])>75)count++;return count>12000&&can.dataset.facelets.length===54})()`),'quick solve shows colored 3D caps rather than only the black body');
 const styleCheck=()=>evaluate(`(()=>{
  const can=document.querySelector('#entryCube'),ctx=can.getContext('2d'),p=JSON.parse(can.dataset.tileCenters)[4],a=ctx.getImageData(Math.round(p[0]-4),Math.round(p[1]-3),1,1).data,b=ctx.getImageData(Math.round(p[0]+4),Math.round(p[1]+3),1,1).data;
  return [can.dataset.cubeStyle,a[1],b[1],a[0],b[0]];
 })()`);
 await evaluate("localStorage.removeItem('rubic-manual-colors-v1-3');localStorage.removeItem('rubic-scan-review-v1')");
 const lensUrl=new URL(target.href);lensUrl.searchParams.set('cubeFinishQA','fresh');lensUrl.hash='scan';
 await send('Page.navigate',{url:lensUrl.href});
 await until(()=>evaluate("document.querySelector('#entryCube')?.dataset.cubeStyle==='rubic-soft-gloss-v1'"));
 await clickTrusted('[data-paint-face=F]');
 const shade=await styleCheck();
 assert(shade[0]===styleName&&shade[1]>shade[3]+40&&shade[2]>shade[4]+40&&Math.abs(shade[1]-shade[2])>3,'the actual green cap remains green and varies across the glossy highlight: '+shade);
 await evaluate("location.hash='video-lessons/white-check-a'");
 await clickTrusted('.video-library-link [data-error-id=white-check-a]');
 await until(()=>evaluate("document.querySelector('#vtStatus')?.textContent.includes('Hải Đăng')&&document.querySelector('#videoCanvas')?.dataset.cubeStyle==='rubic-soft-gloss-v1'"));
 assert(await evaluate("document.querySelector('#videoCanvas').dataset.cubeRenderer==='webgl'"),'same finish reaches actual WebGL video, not a thumbnail');
 console.log('Glossy 3D material: actual CSS practice/solver, manual capture-free canvas and WebGL lesson share the profile; cap highlights preserve hue.');

 for(const [side,word,pair,other,colors] of [
  ['left','trái','FL','255,150,60','UUUUUUUUURRRRRRRFBFFFDFFFFDDLBRDDFDDLLLLLBDDLBBBBBBLLR'],
  ['right','phải','FR','243,75,88','UUUUUUUUURRRBRRRDDFFFFFDDFFBRDDDLDDFLLLLLLBFLBBBBBBLRR']
 ]){
  const edgeUrl=new URL(target.href);edgeUrl.searchParams.set('edgeEntryQA',side);edgeUrl.hash='scan';
  await evaluate("localStorage.setItem('rubic-manual-colors-v1-3',"+JSON.stringify(JSON.stringify({colors,face:'F'}))+")");
  await send('Page.navigate',{url:edgeUrl.href});
  await until(()=>evaluate("document.querySelector('[data-action=validate-teach]')?.disabled===false"));
  await clickTrusted('[data-action=validate-teach]');
  await until(()=>evaluate("!document.querySelector('#vtExportLite')?.disabled&&document.querySelector('#vtStatus')?.textContent.includes('Hải Đăng')"),30000);
  const card=await findPart('middle','middle-'+side);
  const cue=await evaluate("(()=>{const c=document.querySelector('#videoCanvas'),d=c.dataset,g=c.getContext('2d');return {marker:d.middleEntry,pair:d.middleTarget,direction:d.middleDirection,anchor:d.middleAnchor,hint:document.querySelector('#vtFormulaPose').textContent,swatches:[77,115].map(x=>Array.from(g.getImageData(x,779,1,1).data).slice(0,3).join(','))}})()");
  assert(card.title.includes(word)&&cue.marker==='rubic-middle-entry-v1'&&cue.pair===pair&&cue.direction===side&&cue.anchor==='F'&&cue.hint.includes('Giữ trắng ở trên')&&cue.hint.includes('xanh lá')&&cue.hint.includes(word),'correct left/right from physical fixture: '+JSON.stringify(cue));
  assert(cue.swatches.includes('37,199,126')&&cue.swatches.includes(other),'actual sticker colors rendered at formula entry: '+JSON.stringify(cue));
 }
 console.log('Imported middle edge: verified left and right title, exact target, and physical grip; color swatches agree in the video canvas.');

 for(const [side,expected,secondColor,colors] of [
  ['a','FL,LR,RF','255,150,60','UUUUUUUUURRRRRRRFRFFFFFFFLFDDDDDDDDDLLLLLLLRLBBBBBBBBB'],
  ['b','FR,RL,LF','243,75,88','UUUUUUUUURRRRRRRLRFFFFFFFRFDDDDDDDDDLLLLLLLFLBBBBBBBBB']
 ]){
  const url=new URL(target.href);url.searchParams.set('pllStudyQA',side);url.hash='scan';
  await evaluate("localStorage.setItem('rubic-manual-colors-v1-3',"+JSON.stringify(JSON.stringify({colors,face:'F'}))+")");
  await send('Page.navigate',{url:url.href});
  await until(()=>evaluate("document.querySelector('[data-action=validate-teach]')?.disabled===false"));
  await clickTrusted('[data-action=validate-teach]');
  await until(()=>evaluate("!document.querySelector('#vtExportLite')?.disabled&&document.querySelector('#vtStatus')?.textContent.includes('Hải Đăng')"),30000);
  const card=await findPart('last-permutation','pll-u');
  const cue=await evaluate("(()=>{const c=document.querySelector('#videoCanvas'),d=c.dataset,g=c.getContext('2d');return {marker:d.pllStudy,cycle:d.pllStudyCycle,fixed:d.pllStudyFixed,text:document.querySelector('#vtFormulaPose').textContent,swatches:[74,168,526].map(x=>Array.from(g.getImageData(x,775,1,1).data).slice(0,3).join(','))}})()");
  assert(card.title.includes('ba cạnh')&&cue.marker==='rubic-pll-motion-v1'&&cue.cycle===expected&&cue.fixed==='B'&&cue.text.includes('xanh dương đứng yên'),'actual imported PLL arrows in both directions: '+JSON.stringify(cue));
  assert(cue.swatches.join('|')==='37,199,126|'+secondColor+'|66,125,245','matching center swatches drawn in the video: '+JSON.stringify(cue));
 }
 console.log('Imported PLL: both opposite cycles reflect exact physical slots and the same stationary edge.');

 // A personal study marker never changes another cube, never autoplays on reload.
 const savedColors='UUUUUUUUURRRRRRRLFFFFFFFLDDDBBDDDLFDLLLLLLDRBBBBBBBRDF';
 const otherColors='UUUUUUUUURRRRRRRFRFFFFFFFLFDDDDDDDDDLLLLLLLRLBBBBBBBBB';
 const markKey='rubic-own-video-study-v1',draftKey='rubic-manual-colors-v1-3';
 const studyUrl=new URL(target.href);studyUrl.hash='scan';let studyVisit=0;
 const editDraft=async colors=>{
  await evaluate("localStorage.setItem("+JSON.stringify(draftKey)+",JSON.stringify({colors:"+JSON.stringify(colors)+",face:'F'}))");
  studyUrl.searchParams.set('ownStudyQA',String(++studyVisit));
  await send('Page.navigate',{url:studyUrl.href});
  await until(()=>evaluate("!!document.querySelector('[data-paint=teach]:not(:disabled)')"));
 };
 const ownMark=()=>evaluate("JSON.parse(localStorage.getItem("+JSON.stringify(markKey)+"))");
 await evaluate("localStorage.removeItem("+JSON.stringify(markKey)+")");
 await editDraft(savedColors);
 await clickTrusted('[data-paint=teach]');
 await until(()=>evaluate("document.querySelector('#vtStatus')?.textContent.includes('Hải Đăng')"),30000);
 await setChapter('formula:6');await clickTrusted('#vtToggle');
 await until(async()=>(await ownMark())?.step===6);
 const checkpoint=await ownMark();
 assert(checkpoint.start===savedColors&&checkpoint.layout!==savedColors&&checkpoint.clip.startsWith('move-L-'),'stores real six-turn boundary and original input separately: '+JSON.stringify(checkpoint));
 await editDraft(otherColors);
 assert(await evaluate("!document.querySelector('[data-paint=resume-study]')"),'another valid physical cube never offers the old checkpoint');
 await editDraft(savedColors);
 assert(await evaluate("document.querySelector('[data-paint=resume-study]').textContent.includes('nước 7')"),'same physical cube offers exact next move after reloading');
 await clickTrusted('[data-paint=resume-study]');
 await until(()=>evaluate("document.querySelector('#vtStatus')?.textContent.includes('Đối chiếu khối rồi bấm phát')"),30000);
 const restored=await formulaCard();
 assert(restored.step==='Bước 6/13'&&restored.code==='sune','restored real cube at the first Sune move');
 await sleep(500);
 assert((await formulaCard()).time===restored.time,'does not turn until the learner can match the physical cube');
 await editDraft(savedColors);
 await clickTrusted('[data-paint=forget-study]');
 assert(!(await ownMark())&&await evaluate("!document.querySelector('[data-paint=resume-study]')"),'clearing the checkpoint leaves the original colors and removes only progress');
 console.log('Personal cube resume: same imported colors, exact paused move, other cube ignored, explicit clear verified.');
 // Fail just one voice-bank request on a real lesson, then allow actual reviewed MP3s.
 const retryUrl=new URL(target.href);retryUrl.searchParams.set('voiceRetryQA','once');retryUrl.hash='video-lessons';
 await send('Page.navigate',{url:retryUrl.href});
 await until(()=>evaluate("!!document.querySelector('[data-classic-id=white-cross]')"));
 await evaluate(`(()=>{const real=window.fetch;let fail=true;window.rubicVoiceFaults=0;window.fetch=function(url,...args){if(fail&&String(url).includes('/manifest.json?')){fail=false;window.rubicVoiceFaults++;return Promise.reject(new TypeError('simulated offline audio'))}return real.call(this,url,...args)}})()`);
 mp3Responses.length=0;
 await clickTrusted('[data-classic-id=white-cross]');
 await until(()=>evaluate("!document.querySelector('#vtVoiceRetry')?.hidden&&document.querySelector('#vtStatus')?.textContent.includes('Chưa tải được')"));
 assert(await evaluate("window.rubicVoiceFaults===1&&document.querySelector('#vtExport').disabled"),'silent fallback never exports an incomplete voice');
 if(await evaluate("document.querySelector('#vtToggle').textContent.includes('Tạm dừng')"))await clickTrusted('#vtToggle');
 const silentMove=await evaluate("(()=>{const s=document.querySelector('#vtSeek');s.step='any';s.value=s.max;s.dispatchEvent(new Event('input',{bubbles:true}));return document.querySelector('#vtStep').textContent})()");
 const [turn,moveCount]=silentMove.slice(5).split('/').map(Number);
 assert(turn===moveCount&&moveCount>0,'silent viewing still reaches the final cube');
 await clickTrusted('#vtVoiceRetry');
 await until(()=>evaluate("document.querySelector('#vtStatus')?.textContent.includes('Đã tải lại')"),30000);
 assert(await evaluate("document.querySelector('#vtVoiceRetry').hidden&&!document.querySelector('#vtExport').disabled&&Math.abs(+document.querySelector('#vtSeek').value-+document.querySelector('#vtSeek').max)<.000001&&document.querySelector('#vtStep').textContent==="+JSON.stringify(silentMove)+"&&document.querySelector('#vtToggle').textContent.includes('Phát')"),'retry restores audible export and remains paused on the same final cube');
 assert(mp3Responses.some(r=>r.status===200&&r.mimeType==='audio/mpeg'),'retry downloaded real voice, not a mock');
 console.log('Voice retry: real MP3 recovered after a simulated network failure, same paused end frame and audio export enabled.');
 // Simulate one main-thread hitch during a settled introduction. Unlike a
 // dropped turn, this must leave a complete, directly downloadable recording.
 const watchUrl=new URL(target.href);watchUrl.searchParams.set('watchGapQA','yes');watchUrl.hash='video-lessons';
 await send('Page.navigate',{url:watchUrl.href});
 await until(()=>evaluate("!!document.querySelector('[data-classic-id=right-hand-four]')"));
 await evaluate(`(()=>{
  const raf=window.requestAnimationFrame;
  window.rubicWatchGap=0;
  window.requestAnimationFrame=function(cb){
   const time=+document.querySelector('#vtSeek')?.value;
   const status=document.querySelector('#vtCaptureStatus')?.textContent||'';
   if(cb.name==='vtTick'&&!window.rubicWatchGap&&time>.35&&time<1.05&&status.includes('Đang ghi')){
    window.rubicWatchGap++;
    const leave=performance.now()+640;while(performance.now()<leave){}
   }
   return raf.call(this,cb);
  };
 })()`);
 await clickTrusted('[data-classic-id=right-hand-four]');
 await until(()=>evaluate("window.rubicWatchGap===1"),20000);
 await until(()=>evaluate("!document.querySelector('#vtDownloadBar')?.hidden&&document.querySelector('#vtDownload')?.href.startsWith('blob:')"),40000);
 assert(await evaluate("document.querySelector('#vtStep').textContent==='Bước 4/4'&&document.querySelector('#vtDownloadBar').textContent.includes('Đã ghi khi xem')"),'one static hitch keeps full captured playback without rendering again');
 console.log('Watch-to-download: a 640ms still-frame hitch retains all four turns and the direct download.');
 // A tab change can occur without any requestAnimationFrame while hidden.
 // The visibility event must pause the learner on the same frame and
 // invalidate only the interrupted watch capture, never the whole lesson.
 const tabPauseUrl=new URL(target.href);tabPauseUrl.searchParams.set('captureTabPauseQA','yes');tabPauseUrl.hash='video-lessons';
 await send('Page.navigate',{url:tabPauseUrl.href});
 await until(()=>evaluate("!!document.querySelector('[data-classic-id=right-hand-four]')"));
 await clickTrusted('[data-classic-id=right-hand-four]');
 await until(()=>evaluate("document.querySelector('#vtCaptureStatus')?.textContent.includes('Đang ghi')&&+document.querySelector('#vtSeek').value>.35"),20000);
 const tabStop=await evaluate("(()=>{const t=+document.querySelector('#vtSeek').value;rubicSetVisible(false);return t})()");
 await sleep(640);
 await evaluate("rubicSetVisible(true)");
 assert(await evaluate("+document.querySelector('#vtSeek').value==="+tabStop+"&&document.querySelector('#vtToggle').textContent.includes('Phát')&&document.querySelector('#vtStatus').textContent.includes('rời tab')&&document.querySelector('#vtDownloadBar').hidden"),'tab change preserves the exact playhead and does not offer a partial capture');
 await clickTrusted('#vtToggle');
 await until(()=>evaluate("+document.querySelector('#vtSeek').value>"+(tabStop+.35)));
 assert(await evaluate("!document.querySelector('#vtCaptureStatus').textContent.includes('Đang ghi')"),'resuming the lesson does not restart capture midstream');
 await evaluate("(()=>{const s=document.querySelector('#vtSeek');s.value=+s.max;s.dispatchEvent(new Event('input',{bubbles:true}))})()");
 await until(()=>evaluate("!document.querySelector('#vtDownloadFallback').hidden&&!document.querySelector('#vtDownloadFallbackButton').disabled"));
 assert(await evaluate("document.querySelector('#vtDownloadBar').hidden"),'the completed lesson offers whole-video export, not the interrupted capture');
 console.log('Leaving the tab pauses on the exact video frame, drops an interrupted capture, and keeps full export available.');
 // Holding the first voice request lets the tab leave and return before
 // audio is ready. Keep the opening frame instead of starting behind them.
 const loadPauseUrl=new URL(target.href);loadPauseUrl.searchParams.set('voiceLoadTabQA','yes');loadPauseUrl.hash='video-lessons';
 await send('Page.navigate',{url:loadPauseUrl.href});
 await until(()=>evaluate("!!document.querySelector('[data-classic-id=right-hand-four]')"));
 await evaluate(`(()=>{
  const fetchOriginal=window.fetch;let gated=false;
  window.fetch=function(url,...args){
   if(!gated&&String(url).includes('/manifest.json?')){
    gated=true;
    return new Promise(resolve=>{window.rubicReleaseVoiceLoad=()=>resolve(fetchOriginal.call(this,url,...args));});
   }
   return fetchOriginal.call(this,url,...args);
  };
 })()`);
 await clickTrusted('[data-classic-id=right-hand-four]');
 await until(()=>evaluate("typeof window.rubicReleaseVoiceLoad==='function'"));
 await evaluate("(()=>{rubicSetVisible(false);rubicSetVisible(true);rubicReleaseVoiceLoad();})()");
 try{
  await until(()=>evaluate("document.querySelector('#vtStatus')?.textContent.includes('Bấm Phát để bắt đầu')"),30000);
 }catch(e){
  const state=await evaluate(`(()=>{const q=s=>document.querySelector(s);return {status:q('#vtStatus')?.textContent,step:q('#vtStep')?.textContent,time:q('#vtSeek')?.value,button:q('#vtToggle')?.textContent,hidden:document.hidden,ready:document.readyState,route:location.hash,voiceFailure:!q('#vtVoiceRetry')?.hidden}})()`).catch(()=>({unavailable:true}));
  console.error('Voice-load tab check state:',JSON.stringify(state));
  throw e;
 }
 assert(await evaluate("+document.querySelector('#vtSeek').value===0&&document.querySelector('#vtToggle').textContent.includes('Phát')&&document.querySelector('#vtStep').textContent==='Bước 0/4'&&!document.querySelector('#vtCaptureStatus').textContent.includes('Đang ghi')"),'returning before audio completes leaves the lesson at the first frame with no premature capture');
 await clickTrusted('#vtToggle');
 await until(()=>evaluate("+document.querySelector('#vtSeek').value>.25&&document.querySelector('#vtCaptureStatus').textContent.includes('Đang ghi')"));
 console.log('Leaving while audio loads holds the first frame; Play starts real narration and capture on return.');
 const fallbackUrl=new URL(target.href);fallbackUrl.searchParams.set('captureUnavailableQA','yes');fallbackUrl.hash='video-lessons';
 await send('Page.navigate',{url:fallbackUrl.href});
 await until(()=>evaluate("!!document.querySelector('[data-error-id=white-check-a]')"));
 await evaluate("void Object.defineProperty(window,'MediaRecorder',{value:undefined,configurable:true})");
 await clickTrusted('[data-error-id=white-check-a]');
 await until(()=>evaluate("document.querySelector('#vtStatus')?.textContent.includes('Hải Đăng')"),30000);
 assert(await evaluate("document.querySelector('#vtDownloadFallback').hidden"),'no redundant fallback while a learner is still playing');
 await evaluate("(()=>{const s=document.querySelector('#vtSeek');s.value=+s.max-.12;s.dispatchEvent(new Event('input',{bubbles:true}))})()");
 await until(()=>evaluate("!document.querySelector('#vtDownloadFallback').hidden"));
 assert(await evaluate("!document.querySelector('#vtDownloadFallbackButton').hidden&&document.querySelector('#vtDownloadFallbackHint').textContent.includes('xuất lại video có tiếng')&&document.querySelector('#vtDownloadBar').hidden"),'when no MediaRecorder exists, completion offers export rather than promising a nonexistent download');
 await clickTrusted('#vtDownloadFallbackButton');
 await until(()=>evaluate("document.querySelector('#vtDownload')?.href.startsWith('blob:')&&!document.querySelector('#vtDownload').hidden"),120000);
 assert(await evaluate("document.querySelector('#vtDownloadFallback').hidden&&document.querySelector('#vtDownload').download.includes('-gon-')"),'real WebCodecs output replaces the fallback with the ordinary download');
 console.log('No-recording fallback: end card exported a real compact video without MediaRecorder.');
 assert(!errors.length,'UI errors: '+errors.join('; '));
 console.log('3×3 direct from validated colors: invalid rejected, no quick solve required, line → yellow cross → fish, real narrated clips, chapter seek and correct solve cursor');
}finally{server?.close();ws?.close();proc?.kill();await sleep(200);try{rmSync(dir,{recursive:true,force:true})}catch{}}
