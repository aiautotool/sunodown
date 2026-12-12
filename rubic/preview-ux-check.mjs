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
 await send('Page.navigate',{url:target.href});
 if(process.env.RUBIC_EXPECTED_RELEASE)await until(()=>evaluate("document.querySelector('meta[name=rubic-release]')?.content==="+JSON.stringify(process.env.RUBIC_EXPECTED_RELEASE)),25000);
 async function clickTrusted(selector){const p=await evaluate("(()=>{let r=document.querySelector("+JSON.stringify(selector)+");r.scrollIntoView({block:'center'});r=r.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");await send('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',clickCount:1});await send('Input.dispatchMouseEvent',{type:'mouseReleased',...p,button:'left',clickCount:1})}
 await until(()=>evaluate("!!document.querySelector('[data-vt=beginner]')"));
 await viewport(320,568);
 await clickTrusted('[data-vt=beginner]');
 await until(()=>evaluate("location.hash==='#video/beginner'&&document.querySelector('.video-player')?.dataset.closeUp==='on'"));
 await send('Page.reload');
 await until(()=>evaluate("location.hash==='#home'&&!!document.querySelector('[data-vt=beginner]')&&!document.querySelector('.video-player')"),25000);
 await clickTrusted('[data-vt=beginner]');
 await until(()=>evaluate("document.querySelector('.video-player')?.dataset.closeUp==='on'"));
 await viewport(568,320);
 await until(()=>evaluate("document.querySelector('.video-player')?.dataset.closeUp==='on'&&document.querySelector('#videoCanvas').getBoundingClientRect().width>=190"));
 assert(await evaluate(`(()=>{const p=document.querySelector('#vtToggle').getBoundingClientRect(),s=document.querySelector('.vt-screen').getBoundingClientRect();return p.left>=s.right&&p.top>=0&&p.bottom<=innerHeight&&p.height>=54&&!document.querySelector('#vtCaptionPanel').hidden&&!document.querySelector('#vtSeek').getClientRects().length&&document.documentElement.scrollWidth<=innerWidth})()`),'beginner landscape makes the Rubik and captions readable with large controls alongside');
 await viewport(320,568);
 assert(await evaluate("document.querySelector('.video-player').dataset.simpleView==='on'&&document.querySelector('.video-player').dataset.closeUp==='on'"),'returning to portrait keeps beginner mode');
 await clickTrusted('[data-vt=back]');
 await viewport(390,600);
 await until(()=>evaluate("!!document.querySelector('nav [data-action=practice]')"));
 await clickTrusted('nav [data-action=practice]');
 await until(()=>evaluate("!!document.querySelector('.pll-link')"));
 await clickTrusted('.pll-link');
 await until(()=>evaluate("!!document.querySelector('.pll-library')"));
 const diagrams=await evaluate(`[...document.querySelectorAll('.pll-card')].map(b=>({id:b.dataset.trainingCase,arrows:[...b.querySelectorAll('[data-pll-to]')].map(x=>+x.dataset.pllTo),fixed:b.querySelector('[data-pll-fixed]').dataset.pllFixed,contained:b.getBoundingClientRect().right<=window.innerWidth}))`);
 assert(JSON.stringify(diagrams)===JSON.stringify([
  {id:'edge-cycle',arrows:[2,0,1],fixed:'3',contained:true},
  {id:'edge-cycle-inverse',arrows:[1,2,0],fixed:'3',contained:true}
 ]),'PLL diagrams show opposite verified edges and fit mobile: '+JSON.stringify(diagrams));
 if(process.env.RUBIC_PLL_EVIDENCE)writeFileSync(process.env.RUBIC_PLL_EVIDENCE+'/catalog.png',Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 for(const {id} of diagrams){
  await clickTrusted('[data-training-case="'+id+'"]');
  await until(()=>evaluate("!!document.querySelector('.training-game .pll-help')"));
  assert(await evaluate(`(()=>{const e=document.querySelector('#trainingCube3D'),d=e.getContext('2d').getImageData(0,0,e.width,e.height).data;let pixels=0;for(let i=0;i<d.length;i+=4)if(d[i+3]>210&&Math.max(d[i],d[i+1],d[i+2])-Math.min(d[i],d[i+1],d[i+2])>70)pixels++;return pixels>12000&&e.dataset.facelets.length===54&&Object.keys(JSON.parse(e.dataset.centerLabels)).sort().join('')==='FRU'})()`),'real shaded 3D practice cube with visible face labels');
  await clickTrusted('.pll-help summary');
  assert(await evaluate("document.querySelector('.pll-help').open"),'open start pattern on demand');
  await clickTrusted('.pll-help summary');
  if(process.env.RUBIC_PLL_EVIDENCE&&id==='edge-cycle')writeFileSync(process.env.RUBIC_PLL_EVIDENCE+'/drill.png',Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  for(let i=1;i<=11;i++){
   await clickTrusted('.training-game [data-training-move].formula-next');
   await until(()=>evaluate("document.querySelector('.formula-head .muted').textContent==="+JSON.stringify(i+'/11')));
  }
  assert(await evaluate("document.querySelector('.training-target').textContent.includes('✓ Hoàn thành!')"),'finish '+id);
  await clickTrusted('[data-action=training-list]');
  await until(()=>evaluate("location.hash==='#pll'&&!!document.querySelector('.pll-library')"));
 }
 await clickTrusted('[data-training-case=edge-cycle]');
 await until(()=>evaluate("!!document.querySelector('.training-game')"));
 await clickTrusted('[data-action=training-formula-toggle]');
 assert(await evaluate("!document.querySelector('.formula-strip')&&!document.querySelector('.formula-next')"),'hide hints for memory practice');
 await clickTrusted('[data-action=training-back]');
 await until(()=>evaluate("!!document.querySelector('.pll-library')"));
 await clickTrusted('.pll-library a');
 await until(()=>evaluate("location.hash==='#practice'&&!!document.querySelector('.pll-link')"));
 console.log('PLL Ua/Ub: reached from Practice, visual diagrams, 22 real turns, hidden formula and navigation passed');
 await evaluate("location.hash='guide'");
 await clickTrusted('[data-lesson="0"]');
 const guideState=()=>evaluate("document.querySelector('#guideCube3D')?.dataset.facelets");
 await until(guideState);
 const guideStart=await guideState();
 assert(await evaluate(`(()=>{const can=document.querySelector('#guideCube3D'),d=can.getContext('2d').getImageData(0,0,can.width,can.height).data;let n=0;for(let i=0;i<d.length;i+=4)if(d[i+3]>210&&Math.max(d[i],d[i+1],d[i+2])-Math.min(d[i],d[i+1],d[i+2])>70)n++;return n>12000&&Object.keys(JSON.parse(can.dataset.centerLabels)).sort().join('')==='FRU'})()`),'Guide shows real color caps and keeps the cap labels');
 await clickTrusted('[data-action=lesson-next]');
 await until(()=>evaluate("document.querySelector('.guide-game .game-counter').textContent==='1/4'"));
 assert(await guideState()!==guideStart,'Guide shows the new cube after applying the move');
 await clickTrusted('[data-action=lesson-prev]');
 await until(()=>evaluate("document.querySelector('.guide-game .game-counter').textContent==='0/4'"));
 assert(await guideState()===guideStart,'Guide previous restores the actual opening cube');
 await evaluate("location.hash='home'");

 await until(()=>evaluate("!!document.querySelector('[data-puzzle-size=\"2\"]')"));
 await clickTrusted('.home-more summary');
 await clickTrusted('[data-puzzle-size="2"]');
 await until(()=>evaluate("!!document.querySelector('[data-nx-action=free]')"));
 const twoKey='rubic-manual-colors-v1-2';
 const oldTwoDraft=await evaluate("localStorage.getItem('"+twoKey+"')");
 const sampleTwo='UFUFRRRRFDFDDBDBLLLLUBUB';
 await evaluate("localStorage.setItem('"+twoKey+"',JSON.stringify({colors:"+JSON.stringify(sampleTwo)+",face:'F'}));location.hash='scan';");
 await until(()=>evaluate("!!document.querySelector('[data-paint=solve]')"));
 // This browser already opened other paint screens; explicitly select the fixture from a fresh route.
 await send('Page.reload');
 await until(()=>evaluate("!!document.querySelector('[data-paint=solve]:enabled')"));
 await clickTrusted('[data-paint=solve]');
 await until(()=>evaluate("document.querySelector('.nx-solver .game-counter')?.textContent==='0/1'"));
 await clickTrusted('[data-nx-action=step]');
 await until(()=>evaluate("document.querySelector('.nx-solver .game-counter')?.textContent==='1/1'"));
 await clickTrusted('.nx-solver [data-action=edit]');
 await until(()=>evaluate("!!document.querySelector('[data-paint-face=F]')"));
 await clickTrusted('[data-paint-face=F]');
 assert(await evaluate("JSON.parse(localStorage.getItem('"+twoKey+"')).colors==="+JSON.stringify(sampleTwo)),'viewing a different face of the solved 2×2 must not replace the draft');
 await evaluate("location.hash='scan'");
 await until(()=>evaluate("location.hash==='#scan'&&!!document.querySelector('[data-paint=solve]')"));
 assert(await evaluate("Array.from(document.querySelectorAll('[data-paint-cell]')).filter(x=>/vàng$/i.test(x.getAttribute('aria-label'))).length===2"),'returning to scan shows the original unsolved face');
 await evaluate(oldTwoDraft===null?"localStorage.removeItem('"+twoKey+"');location.hash='practice'":"localStorage.setItem('"+twoKey+"',"+JSON.stringify(oldTwoDraft)+");location.hash='practice'");
 await until(()=>evaluate("!!document.querySelector('[data-nx-action=free]')"));
 await evaluate("document.querySelector('[data-nx-action=free]').click()");
 await until(()=>evaluate("!!document.querySelector('.nx-game [data-nx-move=B]')"));
 await evaluate("window.vtOld=document.querySelector('.nx-stage .cube');document.querySelector('[data-nx-move=B]').click()");
 await until(()=>evaluate("!window.vtOld.isConnected"));
 await evaluate("document.querySelector('.nx-game [data-action=solve]').click()");
 await until(()=>evaluate("!!document.querySelector('[data-nx-action=calculate]')"));
 await evaluate("document.querySelector('[data-nx-action=calculate]').click()");
 await until(()=>evaluate("!!document.querySelector('[data-vt=open]')"),30000);
 await clickTrusted('[data-vt=open]');
 await until(()=>evaluate("!!document.querySelector('#vtExport')&&!document.querySelector('#vtExport').disabled&&document.querySelector('#vtToggle').textContent.includes('Tạm dừng')"),30000);
 assert(await evaluate("document.querySelector('#vtStatus').textContent.includes('Hải Đăng')"),'real preview narrator');
 assert(mp3Responses.length>=3&&mp3Responses.every(r=>r.status===200&&r.mimeType==='audio/mpeg'),'MP3 playback from deployed HTTPS');
 console.log('Fetched '+mp3Responses.length+' real narration clips: HTTP 200 audio/mpeg');

 const renderer=await evaluate("document.querySelector('#videoCanvas').dataset.cubeRenderer");
 const diagnostic=await evaluate("(()=>{const el=document.querySelector('#videoCanvas'),c=document.createElement('canvas'),gl=c.getContext('webgl',{failIfMajorPerformanceCaveat:false});return {renderer:el.dataset.cubeRenderer,error:el.dataset.cubeRendererError,version:el.dataset.cubeRendererVersion,webgl:!!gl}})()");
 console.log('Renderer diagnostics: '+JSON.stringify(diagnostic));
 assert(diagnostic.version==='rubic-mesh-continuous-v1','Updated renderer version');
 assert(renderer==='webgl','Real mesh renderer expected, got '+JSON.stringify(diagnostic)+'; browser: '+browserLog);
 const pixels=await evaluate("(()=>{const c=document.querySelector('#videoCanvas'),d=c.getContext('2d').getImageData(145,242,430,410).data;let saturated=0,unique=new Set();for(let i=0;i<d.length;i+=4){const r=d[i],g=d[i+1],b=d[i+2];if(Math.max(r,g,b)-Math.min(r,g,b)>68&&Math.max(r,g,b)>125){saturated++;unique.add(((r>>3)<<10)|((g>>3)<<5)|(b>>3))}}return {saturated,shades:unique.size}})()");
 assert(pixels.saturated>12000&&pixels.shades>40,'visible shaded colored cube '+JSON.stringify(pixels));
 const saveFrame=async name=>{const data=await evaluate("document.querySelector('#videoCanvas').toDataURL('image/png').split(',')[1]");writeFileSync(resolve(process.env.RUNNER_TEMP||dir,'rubic-v41-'+name+'.png'),Buffer.from(data,'base64'))};
 await saveFrame('mesh-intro');
 console.log('Visual mesh: real WebGL, '+pixels.saturated+' colored pixels, '+pixels.shades+' quantized shades');

 await evaluate("document.querySelector('#vtToggle').click()");
 await evaluate("document.querySelector('[data-vt=next]').click()");
 assert(await evaluate("document.querySelector('#vtStep').textContent==='Bước 0/1'&&document.querySelector('#videoCanvas').width===720"),'video step and canvas');
 assert(await evaluate("document.querySelector('#videoCanvas').dataset.videoPhase==='orient'&&document.querySelector('#videoCanvas').dataset.videoView==='1'"),'hidden back face orients on the same 3D cube');
 await evaluate("(()=>{let el=document.querySelector('#vtSeek');el.value=+el.value+.5;el.dispatchEvent(new Event('input',{bubbles:true}))})()");
 assert(await evaluate("document.querySelector('#videoCanvas').dataset.videoPhase==='orient'&&document.querySelector('#vtStep').textContent==='Bước 0/1'"),'whole-cube orientation does not count as a solve turn');
 await evaluate("(()=>{let el=document.querySelector('#vtSeek');el.value=el.max;el.dispatchEvent(new Event('input',{bubbles:true}))})()");
 assert(await evaluate("document.querySelector('#vtStep').textContent==='Bước 1/1'"),'deterministic seek to solved');
 await saveFrame('mesh-solved');
 // Measure the PCM allocation inside the real browser export (not process RSS).
 const moduleSource=readFileSync(new URL('./public/index.html',import.meta.url),'utf-8');
 const mixerStart=moduleSource.indexOf('function vtAudioClips('),mixerEnd=moduleSource.indexOf('// Render and timestamp each frame',mixerStart);
 assert(mixerStart>=0&&mixerEnd>mixerStart,'bounded mixer functions are present');
 const mixCode=moduleSource.slice(mixerStart,mixerEnd);
 const continuityTest=async code=>{
  const [clipPlan,windowMix]=new Function(code+';return [vtAudioClips,vtAudioWindow]')();
  const C=OfflineAudioContext,rate=48000,length=125781;
  const baseline=new C(1,length,rate);
  const create=(sr,n,cycles,amp,fade)=>{
   const b=baseline.createBuffer(1,n,sr),p=b.getChannelData(0);
   for(let i=0;i<n;i++)p[i]=Math.sin(2*Math.PI*cycles*i/n)*amp*(fade?Math.min(1,i/240,(n-1-i)/240):1);
   return b;
  };
  const b=new Map([['a',create(48000,84000,147,.15,true)],['b',create(44100,64000,169,.12,true)]]);
  const music=create(22050,16307,63,.05,false);
  const clips=clipPlan([{start:.02,voiceAt:.17,key:'a'},{start:1.24,voiceAt:.015,key:'b'}],b,rate);
  const gain=baseline.createGain();gain.gain.value=.85;gain.connect(baseline.destination);
  for(const clip of clips){const n=baseline.createBufferSource();n.buffer=clip.buffer;n.connect(gain);n.start(clip.start/rate)}
  const song=baseline.createBufferSource();song.buffer=music;song.loop=true;song.connect(gain);song.start(0);
  const expected=(await baseline.startRendering()).getChannelData(0);
  let sum=0,peak=0,count=0;
  for(let first=0;first<length;first+=rate){
   const last=Math.min(first+rate,length),actual=(await windowMix(C,clips,music,rate,first,last)).getChannelData(0);
   if(actual.length!==last-first)throw Error('window length drift');
   for(let i=0;i<actual.length;i++){
    const d=actual[i]-expected[first+i];sum+=d*d;peak=Math.max(peak,Math.abs(d));count++;
   }
  }
  return {rms:Math.sqrt(sum/count),peak,samples:count};
 };
 const comparison=await evaluate('('+continuityTest.toString()+')('+JSON.stringify(mixCode)+')');
 assert(comparison.samples===125781&&comparison.rms<.003&&comparison.peak<.04,'mixed speech/music retains timing across windows: '+JSON.stringify(comparison));
 console.log('Mixed voice and loop continuity @ 22.05/44.1/48 kHz: '+JSON.stringify(comparison));
 // Pick every theme in the actual player and preserve the same lesson position.
 if(await evaluate("document.querySelector('#vtToggle').textContent.includes('Tạm dừng')"))await clickTrusted('#vtToggle');
 await clickTrusted('#vtThemePanel summary');
 const palette=await evaluate(`(()=>{
  const buttons=[...document.querySelectorAll('[data-video-theme-id]')],slider=document.querySelector('#vtSeek');
  const time=slider.value,step=document.querySelector('#vtStep').textContent,canvas=document.querySelector('#videoCanvas');
  const rgb=()=>Array.from(canvas.getContext('2d').getImageData(20,194,1,1).data).slice(0,3).join(',');
  const records=buttons.map(b=>{b.click();return {id:canvas.dataset.videoTheme,rgb:rgb(),chosen:b.getAttribute('aria-pressed')}});
  return {records,position:slider.value===time&&document.querySelector('#vtStep').textContent===step};
 })()`);
 assert(palette.position&&palette.records.length===8&&palette.records.every(x=>x.chosen==='true')&&new Set(palette.records.map(x=>x.rgb)).size===8,'backgrounds visibly vary without moving lesson '+JSON.stringify(palette));
 await clickTrusted('[data-video-theme-id=sunset]');
 const soft=await evaluate("Array.from(document.querySelector('#videoCanvas').getContext('2d').getImageData(20,194,1,1).data).slice(0,3)");
 assert(await evaluate("document.querySelector('#vtThemeName').textContent==='Hoàng hôn'&&localStorage.getItem('rubic-video-background')==='sunset'"),'new theme is remembered');
 await clickTrusted('#vtThemePanel summary');
 function matchesTheme(file){
  const crop=spawnSync('ffmpeg',['-v','error','-ss','1','-i',file,'-vf','crop=2:2:20:194','-frames:v','1','-threads','1','-f','rawvideo','-pix_fmt','rgb24','-'],{maxBuffer:100000});
  return crop.status===0&&crop.stdout.length>=3&&soft.every((v,i)=>Math.abs(v-crop.stdout[i])<19);
 }
 await evaluate("(()=>{const C=window.OfflineAudioContext;window.rubicMixSizes=[];window.OfflineAudioContext=new Proxy(C,{construct(t,args){rubicMixSizes.push(args[1]);return Reflect.construct(t,args,t)}});})()");
 await clickTrusted('#vtExport');
 await until(()=>evaluate("document.querySelector('#vtCancel').hidden"),120000);
 const mixSizes=await evaluate("window.rubicMixSizes");
 assert(mixSizes.length>5&&mixSizes.every(n=>n<=48256),'export uses bounded audio windows: '+mixSizes);
 console.log('Export allocation: '+mixSizes.length+' audio windows, max '+Math.max(...mixSizes)+' PCM frames ('+(Math.max(...mixSizes)*4/1024).toFixed(0)+' KiB per render)');
 assert(await evaluate("!document.querySelector('#vtDownload').hidden"),'Export failed: '+await evaluate("document.querySelector('#vtStatus').textContent"));
 const saveBarFit=()=>evaluate(`(()=>{
 const bar=document.querySelector('#vtDownloadBar'),a=document.querySelector('#vtDownload'),r=a.getBoundingClientRect(),v=document.querySelector('.vt-screen').getBoundingClientRect();
 return {bar:bar.parentElement.className,visible:!bar.hidden,clickable:a.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)),
  bounds:[r.left,r.top,r.right,r.bottom,r.height],screen:[innerWidth,innerHeight],atStage:v.bottom<=r.top+1,title:bar.querySelector('strong').textContent,href:a.getAttribute('href')};
 })()`);
 const fit=async label=>{
  const x=await saveBarFit();
  assert(x.bar==='vt-stage'&&x.visible&&x.clickable&&x.bounds[0]>=0&&x.bounds[1]>=0&&x.bounds[2]<=x.screen[0]&&x.bounds[3]<=x.screen[1]&&x.bounds[4]>=44&&x.atStage&&x.title===label&&x.href.startsWith('blob:'),'save bar is clickable in the video stage without scrolling: '+JSON.stringify(x));
 };
 await fit('Video đã sẵn sàng');
 const result=await evaluate("(async()=>{let r=await fetch(document.querySelector('#vtDownload').href),b=await r.blob(),a=new Uint8Array(await b.arrayBuffer());let s='';for(let i=0;i<a.length;i+=32768)s+=String.fromCharCode(...a.subarray(i,i+32768));return {base64:btoa(s),type:b.type}})()");
 const file=resolve(process.env.RUNNER_TEMP||dir,result.type.includes('mp4')?'rubic-v41-test-export.mp4':'rubic-v41-test-export.webm');writeFileSync(file,Buffer.from(result.base64,'base64'));
 assert(matchesTheme(file),'manual export uses the selected sunset background');
 const probe=spawnSync('ffprobe',['-v','error','-show_entries','stream=codec_type,width,height','-show_entries','format=duration','-of','json',file],{encoding:'utf8'});assert(probe.status===0,'export ffprobe '+probe.stderr);
 const meta=JSON.parse(probe.stdout);assert(meta.streams.some(s=>s.codec_type==='video'&&s.width===720&&s.height===1280)&&meta.streams.some(s=>s.codec_type==='audio') ,'real export video+audio '+JSON.stringify(meta));
 function mediaEnd(select,mediaFile=file){
  const out=spawnSync('ffprobe',['-v','error','-select_streams',select,'-show_entries','packet=pts_time,duration_time','-of','json',mediaFile],{encoding:'utf8'});
  assert(out.status===0,'packet probe '+select);
  return Math.max(0,...JSON.parse(out.stdout).packets.map(x=>Number(x.pts_time)+(Number(x.duration_time)||0)).filter(Number.isFinite));
 }
 const videoEnd=mediaEnd('v:0'),audioEnd=mediaEnd('a:0');
 assert(videoEnd>5&&audioEnd>5&&Math.abs(videoEnd-audioEnd)<1.0,'video/audio must finish together: '+videoEnd.toFixed(2)+' / '+audioEnd.toFixed(2));
 console.log('Video/audio endpoints: '+videoEnd.toFixed(2)+' / '+audioEnd.toFixed(2)+' seconds');
 const vol=spawnSync('ffmpeg',['-hide_banner','-i',file,'-vn','-af','volumedetect','-f','null','-'],{encoding:'utf8'});const peak=vol.stderr.match(/max_volume:\s*(-?[\d.]+)\s*dB/);assert(peak&&+peak[1]>-40,'recording must contain audible narration');
 console.log('Smart Video export: real '+result.type+'; '+meta.format.duration+' s; 720x1280; both tracks; peak '+peak[1]+' dB');
 await evaluate("document.querySelector('[data-vt=sync]').click()");
 await until(()=>evaluate("!!document.querySelector('.nx-solver')&&document.querySelector('.nx-solver .game-counter').textContent==='1/1'"));
 console.log('Smart Video: actual solver snapshot, autoplay, seek, audio, export and sync back passed');
 // Let a fresh, real lesson finish without using the Export action.
 await clickTrusted('[data-vt=open]');
 await until(()=>evaluate("document.querySelector('#vtCaptureStatus')?.textContent.includes('Đang ghi')"),15000);
 const beforeAuto=await evaluate("window.rubicMixSizes.length");
 assert(await evaluate("document.querySelector('#vtDownloadBar').hidden&&!document.querySelector('#vtDownload').hasAttribute('href')"),'no partial or stale download during playback');

 const duration=await evaluate("+document.querySelector('#vtSeek').max");
 await clickTrusted('#vtMute');
 await clickTrusted('#vtToggle');
 await until(()=>evaluate("document.querySelector('#vtToggle').textContent.includes('Phát')"));
 await sleep(650);
 await clickTrusted('#vtToggle');
 await until(()=>evaluate("!document.querySelector('#vtDownload')?.hidden&&document.querySelector('#vtExport')?.hidden"),45000);
 assert(await evaluate("window.rubicMixSizes.length")===beforeAuto,'not one offline mix allocation after natural completion');
 await evaluate("document.querySelector('.vt-controls').scrollTop=0");
 await fit('Đã ghi khi xem');
 await viewport(360,600);await fit('Đã ghi khi xem');
 await viewport(844,390);await fit('Đã ghi khi xem');
 await viewport(390,600);await fit('Đã ghi khi xem');
 await send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:dir});
 const filename=await evaluate("document.querySelector('#vtDownload').download");
 await clickTrusted('#vtDownload');
 const saved=await until(()=>{const f=join(dir,filename);try{const bytes=readFileSync(f);return bytes.length>1024?bytes:null}catch{return null}},10000);
 assert(saved.length>1024&&await evaluate("window.rubicMixSizes.length")===beforeAuto,'actual download without rendering');
 if(process.env.RUNNER_TEMP)writeFileSync(resolve(process.env.RUNNER_TEMP,'rubic-v41-test-export-save-button.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));

 const auto=await evaluate("(async()=>{const b=await fetch(document.querySelector('#vtDownload').href).then(r=>r.blob()),a=new Uint8Array(await b.arrayBuffer());let s='';for(let i=0;i<a.length;i+=32768)s+=String.fromCharCode(...a.subarray(i,i+32768));return {base64:btoa(s),type:b.type}})()");
 const autoFile=resolve(process.env.RUNNER_TEMP||dir,'rubic-v41-playback-capture.'+(auto.type.includes('mp4')?'mp4':'webm'));
 assert(saved.equals(Buffer.from(auto.base64,'base64')),'user download is the exact already recorded file');
 writeFileSync(autoFile,Buffer.from(auto.base64,'base64'));
 assert(matchesTheme(autoFile),'save after playback keeps the same selected sunset background');
 if(auto.type.includes('webm')){
  const d=spawnSync('ffprobe',['-v','error','-show_entries','format=duration','-of','default=nokey=1:noprint_wrappers=1',autoFile],{encoding:'utf8'});
  assert(d.status===0&&Number.isFinite(+d.stdout)&&Math.abs(+d.stdout-duration)<.45,'downloaded WebM contains a real duration and index '+d.stdout);
  const fastSeek=spawnSync('ffprobe',['-v','error','-select_streams','v:0','-read_intervals','12%+1','-show_entries','packet=pts_time','-of','csv=p=0',autoFile],{encoding:'utf8'});
  const seekStart=parseFloat(fastSeek.stdout.trim().split('\n')[0]);
  assert(fastSeek.status===0&&Number.isFinite(seekStart)&&seekStart>1.2,'media can seek to a later cluster, not only begin from zero: '+fastSeek.stdout.slice(0,100));
  console.log('Indexed WebM duration '+d.stdout.trim()+' s; FFprobe seek reached '+seekStart+' s');
 }
 const av=mediaEnd('v:0',autoFile),aa=mediaEnd('a:0',autoFile);
 assert(Math.min(aa,av)>duration-.45&&Math.max(aa,av)<duration+.45&&Math.abs(av-aa)<.40,'whole real-time lesson '+JSON.stringify({duration,av,aa}));
 const stills=spawnSync('ffmpeg',['-v','error','-i',autoFile,'-an','-vf','crop=400:430:160:229,fps=1/2,scale=80:86','-f','framemd5','-'],{encoding:'utf8'});
 const hashes=stills.stdout.split('\n').filter(line=>/^0,/.test(line)).map(line=>line.split(',').at(-1).trim());
 assert(stills.status===0&&hashes.length>5&&new Set(hashes).size>=2,'the recorded cube actually moves, not just the progress bar');
 const noise=spawnSync('ffmpeg',['-hide_banner','-i',autoFile,'-vn','-af','volumedetect','-f','null','-'],{encoding:'utf8'}).stderr.match(/max_volume:\s*(-?[\d.]+)\s*dB/);
 assert(noise&&+noise[1]>-35,'muting speaker preserves narration in the file');
 console.log('Ready to save after play, no second render: '+av.toFixed(3)+' / '+aa.toFixed(3)+' s; narration peak '+noise[1]+' dB');


 if(!await evaluate("document.querySelector('#vtThemePanel').open"))await clickTrusted('#vtThemePanel summary');
 await clickTrusted('[data-video-theme-id=ocean]');
 assert(await evaluate("document.querySelector('#vtDownloadBar').hidden&&!document.querySelector('#vtDownload').hasAttribute('href')"),'changing theme clears the old cached download and link');
 assert(!errors.length,'browser JS errors: '+errors.join('; '));
 console.log('Preview UX: one-turn cube solved, video autoplay, scene seek, accessible download and return to solved step passed');
}finally{server?.close();ws?.close();proc?.kill();await sleep(200);try{rmSync(dir,{recursive:true,force:true})}catch{}}
