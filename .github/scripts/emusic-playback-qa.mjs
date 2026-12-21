import { chromium } from 'playwright';
const url='https://emusic.aiautotool.com/?demo=spring-dawn&v=021';
const browser=await chromium.launch({headless:true});
try {
  const page=await browser.newPage({viewport:{width:1280,height:900}});
  page.on('pageerror',err=>console.log('PAGE ERROR',String(err)));
  await page.goto(url,{waitUntil:'domcontentloaded',timeout:60000});
  const frame=page.locator('iframe[id^="emusic-youtube-"]').first();
  await frame.waitFor({state:'visible',timeout:60000});
  const id=await frame.getAttribute('id');
  const snap=()=>page.evaluate(key=>JSON.parse(window.eMusicVideo.snapshot(key)),id);
  const waitFor=async(predicate,ms)=>{
    const end=Date.now()+ms;
    let result;
    while(Date.now()<end){
      result=await snap();
      if(predicate(result))return result;
      if(result.error&&!result.buffering&&!result.playing)throw Error(result.error);
      await new Promise(r=>setTimeout(r,750));
    }
    throw Error('Timed out: '+JSON.stringify(result));
  };
  console.log('DIRECT_IFRAME',id);
  await waitFor(s=>s.ready,30000);
  // Play using the actual visible YouTube control, not a forged media request.
  const playButton=page.frameLocator('iframe[id^="emusic-youtube-"]').first().locator('button.ytp-large-play-button');
  await playButton.click({timeout:20000});
  const started=await waitFor(s=>s.playing&&s.timeMs>=1000,45000);
  console.log('PLAYBACK_STARTED',JSON.stringify(started));
  const bounds=await frame.boundingBox();
  // Scroll the learning pane, leaving the player visible on the left.
  await page.mouse.move(Math.min(1190,bounds.x+bounds.width+120),450);
  await page.mouse.wheel(0,650);
  const continued=await waitFor(s=>s.playing&&s.timeMs>=started.timeMs+1200,20000);
  if(await frame.getAttribute('id')!==id)throw Error('iframe was remounted');
  console.log('PLAYBACK_CONTINUED_WHILE_STUDY_SCROLL',JSON.stringify(continued));
} catch(e) {
  console.error('REAL_YOUTUBE_PLAYBACK_NOT_VERIFIED',e);
  process.exitCode=1;
} finally {await browser.close();}
