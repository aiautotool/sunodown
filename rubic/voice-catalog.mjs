import { readFileSync } from 'node:fs';
const html=readFileSync(new URL('./public/index.html',import.meta.url),'utf8');
function part(start,end){
 const a=html.indexOf(start),b=html.indexOf(end,a);
 if(a<0||b<0)throw Error('Voice catalog source not found: '+start);
 return html.slice(a,b);
}
const source=[
 part('const VIDEO_VOICE_BANK_VERSION=','\n'),
 part('const VIDEO_TEACH_TEXT=','const VIDEO_STORIES='),
 part('const VIDEO_STORY_AUDIO=','const videoStory='),
 part('function videoVoiceBank(){','function videoVoicePlan('),
].join('\n');
const data=new Function(source+';return {version:VIDEO_VOICE_BANK_VERSION,clips:videoVoiceBank()}')();
process.stdout.write(JSON.stringify(data,null,2)+'\n');
