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
 await until(()=>evaluate("!!document.querySelector('[data-puzzle-size=\"2\"]')"));
 await evaluate("document.querySelector('[data-puzzle-size=\"2\"]').click()");
 await until(()=>evaluate("!!document.querySelector('[data-nx-action=free]')"));
 await evaluate("document.querySelector('[data-nx-action=free]').click()");
 await until(()=>evaluate("!!document.querySelector('.nx-game [data-nx-move=B]')"));
 await evaluate("window.vtOld=document.querySelector('.nx-stage .cube');document.querySelector('[data-nx-move=B]').click()");
 await until(()=>evaluate("!window.vtOld.isConnected"));
 await evaluate("document.querySelector('.nx-game [data-action=solve]').click()");
 await until(()=>evaluate("!!document.querySelector('[data-nx-action=calculate]')"));
 await evaluate("document.querySelector('[data-nx-action=calculate]').click()");
 await until(()=>evaluate("!!document.querySelector('[data-vt=open]')"),30000);
 async function clickTrusted(selector){const p=await evaluate("(()=>{let r=document.querySelector("+JSON.stringify(selector)+");r.scrollIntoView({block:'center'});r=r.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");await send('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',clickCount:1});await send('Input.dispatchMouseEvent',{type:'mouseReleased',...p,button:'left',clickCount:1})}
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
 await clickTrusted('#vtExport');
 await until(()=>evaluate("document.querySelector('#vtCancel').hidden"),120000);
 assert(await evaluate("!document.querySelector('#vtDownload').hidden"),'Export failed: '+await evaluate("document.querySelector('#vtStatus').textContent"));
 const result=await evaluate("(async()=>{let r=await fetch(document.querySelector('#vtDownload').href),b=await r.blob(),a=new Uint8Array(await b.arrayBuffer());let s='';for(let i=0;i<a.length;i+=32768)s+=String.fromCharCode(...a.subarray(i,i+32768));return {base64:btoa(s),type:b.type}})()");
 const file=resolve(process.env.RUNNER_TEMP||dir,result.type.includes('mp4')?'rubic-v41-test-export.mp4':'rubic-v41-test-export.webm');writeFileSync(file,Buffer.from(result.base64,'base64'));
 const probe=spawnSync('ffprobe',['-v','error','-show_entries','stream=codec_type,width,height','-show_entries','format=duration','-of','json',file],{encoding:'utf8'});assert(probe.status===0,'export ffprobe '+probe.stderr);
 const meta=JSON.parse(probe.stdout);assert(meta.streams.some(s=>s.codec_type==='video'&&s.width===720&&s.height===1280)&&meta.streams.some(s=>s.codec_type==='audio') ,'real export video+audio '+JSON.stringify(meta));
 function mediaEnd(select){
  const out=spawnSync('ffprobe',['-v','error','-select_streams',select,'-show_entries','packet=pts_time,duration_time','-of','json',file],{encoding:'utf8'});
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

 assert(!errors.length,'browser JS errors: '+errors.join('; '));
 console.log('Preview UX: one-turn cube solved, video autoplay, scene seek, accessible download and return to solved step passed');
}finally{server?.close();ws?.close();proc?.kill();await sleep(200);try{rmSync(dir,{recursive:true,force:true})}catch{}}
