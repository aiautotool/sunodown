(function(root){
'use strict';
const QA=root.QA5;
const statuses=new Set(['reference','pending','approved','rejected','deprecated']);
const actions=new Set(['generate','append','review','analyze','payload','diagram','dependency','answer']);
const normalize=s=>QA.normalize(s).replace(/[.!?]+$/,'').replace(/\s+/g,' ').trim();
const validId=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.-]{0,100}$/.test(s);
function validate(pack){
 if(pack?.schemaVersion!==1||typeof pack.version!=='string'||!Array.isArray(pack.modules)||pack.modules.length>100)throw Error('Manifest dataset không hợp lệ.');
 const ids=new Set(),modules=new Set(),phrases=new Map(),records=[];
 for(const mod of pack.modules){
  if(!validId(mod.id)||modules.has(mod.id)||!Array.isArray(mod.records))throw Error('Module không hợp lệ hoặc trùng ID.');
  modules.add(mod.id);
  for(const r of mod.records){
   if(!validId(r.id)||ids.has(r.id)||r.schemaVersion!==1||!validId(r.domain)||!validId(r.intent)||!actions.has(r.action)||!validId(r.agent)||!statuses.has(r.reviewStatus)||!Number.isInteger(r.version)||r.version<1)throw Error('Record không hợp lệ: '+r.id);
   if(!Array.isArray(r.utterances)||!r.utterances.length||!Array.isArray(r.negativeUtterances)||!Array.isArray(r.preconditions)||r.preconditions.some(x=>x!=='active_spec_exists'))throw Error('Thiếu cấu trúc scenario: '+r.id);
   const local=new Set();
   for(const [kind,list] of [['positive',r.utterances],['negative',r.negativeUtterances]])for(const raw of list){
    if(typeof raw!=='string'||raw.length>500||!normalize(raw))throw Error('Utterance không hợp lệ.');
    const key=normalize(raw);
    if(local.has(key))throw Error('Utterance trùng hoặc phản chứng mâu thuẫn: '+raw);
    local.add(key);
    if(kind==='positive'&&['reference','approved'].includes(r.reviewStatus)){
     if(phrases.has(key))throw Error('Utterance active trùng: '+raw);
     phrases.set(key,r.action);
    }
   }
   ids.add(r.id);records.push(r);
   if(records.length>20000)throw Error('Dataset vượt giới hạn.');
  }
 }
 return {records:records.length,modules:modules.size,utterances:records.reduce((n,r)=>n+r.utterances.length,0),active:phrases.size};
}
class TrainingDataset{
 constructor(pack){this.replace(pack);}
 replace(pack){const stats=validate(pack);this.pack=QA.clone(pack);this.stats=stats;this.index=new Map();for(const m of this.pack.modules)for(const r of m.records)if(['reference','approved'].includes(r.reviewStatus))for(const q of r.utterances)this.index.set(normalize(q),r);return stats;}
 export(){return QA.clone(this.pack);}
 import(pack){validate(pack);const next=this.export();for(const m of pack.modules){let target=next.modules.find(x=>x.id===m.id);if(!target){target={id:m.id,records:[]};next.modules.push(target);}for(const r of m.records)target.records.push({...QA.clone(r),reviewStatus:'pending'});}return this.replace(next);}
 review(id,status){if(!['approved','rejected','deprecated','pending'].includes(status))throw Error('Trạng thái không hợp lệ.');const next=this.export(),r=next.modules.flatMap(m=>m.records).find(r=>r.id===id);if(!r)throw Error('Không tìm thấy record.');r.reviewStatus=status;return this.replace(next);}
 match(q){const r=this.index.get(normalize(q));return r?QA.clone(r):null;}
}
QA.TrainingDataset=TrainingDataset;QA.validateTrainingDataset=validate;
})(globalThis);
