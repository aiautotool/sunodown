import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
const source=fs.readFileSync(new URL('../web/emusic-youtube.js',import.meta.url),'utf8');
test('official player is a direct visible iframe and reports actual state',async()=>{
  let options, stopped=false,removed=false,t=0,state=-1;
  class Player{
    constructor(frame,o){options=o;queueMicrotask(()=>o.events.onReady({target:this}));}
    playVideo(){state=1;options.events.onStateChange({data:1});}
    pauseVideo(){state=2;}
    seekTo(n){t=n;}
    getCurrentTime(){return t;}
    getDuration(){return 14;}
    getPlayerState(){return state;}
    stopVideo(){stopped=true;}
    destroy(){removed=true;}
  }
  const window={YT:{Player},location:{origin:'https://emusic.aiautotool.com'}};
  vm.runInNewContext(source,{window,URLSearchParams,Map,JSON,Number,Math,Promise,setTimeout,clearTimeout});
  const attrs={};const iframe={style:{},isConnected:true,setAttribute:(k,v)=>attrs[k]=v};
  const bridge=window.eMusicVideo;
  bridge.mount(iframe,'key','PNUYlC6MuxI');
  await new Promise(r=>setImmediate(r));
  assert.match(iframe.src,/^https:\/\/www\.youtube\.com\/embed\/PNUYlC6MuxI\?/);
  assert.equal(new URL(iframe.src).searchParams.get('origin'),window.location.origin);
  assert.equal(new URL(iframe.src).searchParams.get('playsinline'),'1');
  assert.equal(attrs.referrerpolicy,'strict-origin-when-cross-origin');
  assert.ok(JSON.parse(bridge.snapshot('key')).ready);
  assert.equal(bridge.command('key','play',0),true);
  assert.equal(bridge.command('key','seek',3250),true);
  assert.deepEqual(JSON.parse(bridge.snapshot('key')),{ready:true,playing:true,buffering:false,timeMs:3250,durationMs:14000,error:null});
  options.events.onError({data:153});
  assert.match(JSON.parse(bridge.snapshot('key')).error,/YouTube/);
  bridge.close('key');
  assert.ok(stopped&&removed);
});
