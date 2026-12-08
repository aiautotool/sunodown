import { readFileSync } from 'node:fs';
const html=readFileSync(new URL('./public/index.html',import.meta.url),'utf8');
const start=html.indexOf('const VIDEO_VOICE_BANK_VERSION='),end=html.indexOf('function videoSnapshot(',start);
if(start<0||end<0)throw Error('Voice matrix not found');
const data=new Function(html.slice(start,end)+';return {version:VIDEO_VOICE_BANK_VERSION,clips:videoVoiceBank()}')();
process.stdout.write(JSON.stringify(data,null,2)+'\n');
