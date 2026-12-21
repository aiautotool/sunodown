import {readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
const cfg=JSON.parse(readFileSync(new URL('./wrangler.jsonc',import.meta.url),'utf8'));
const token=process.env.CLOUDFLARE_API_TOKEN;
if(!token)throw Error('Missing repository secret CLOUDFLARE_API_TOKEN');
const root='https://api.cloudflare.com/client/v4/accounts/'+cfg.account_id+'/d1/database';
async function api(url,method='GET',body){
  const r=await fetch(url,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  const j=await r.json();if(!r.ok||!j.success)throw Error('D1 API failed (HTTP '+r.status+')');
  return j.result;
}
let d1;
try{
  const all=await api(root+'?name=emusic-learning-db&per_page=100');
  d1=all.find(x=>x.name==='emusic-learning-db')||await api(root,'POST',{name:'emusic-learning-db'});
  const id=d1.uuid;
  if(!id)throw Error('No D1 UUID');
  cfg.d1_databases=[{binding:'DB',database_name:'emusic-learning-db',database_id:id}];
  writeFileSync(new URL('./wrangler.generated.json',import.meta.url),JSON.stringify(cfg,null,2));
  execFileSync('npx',['--yes','wrangler@4','d1','execute','emusic-learning-db','--remote','--config','wrangler.generated.json','--file','schema.sql'],{cwd:new URL('.',import.meta.url),stdio:'inherit'});
  console.log('D1 quota table ready');
}catch(e){
  console.warn('::warning::D1 quota provisioning failed; AI disabled safely until D1 permissions/schema are ready.');
  delete cfg.d1_databases;
  writeFileSync(new URL('./wrangler.generated.json',import.meta.url),JSON.stringify(cfg,null,2));
}
const withoutRoute={...cfg};delete withoutRoute.routes;
writeFileSync(new URL('./wrangler.preview.json',import.meta.url),JSON.stringify(withoutRoute,null,2));
