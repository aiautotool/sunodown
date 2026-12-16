(function (root) {
'use strict';
const QA=root.QA5;
const canonical=text=>QA.normalize(String(text??'').replace(/([a-z0-9])([A-Z])/g,'$1 $2'))
 .replace(/[^a-z0-9]+/g,' ').trim();
const includes=(text,phrase)=>(' '+text+' ').includes(' '+canonical(phrase)+' ');
const has=(text,phrases=[])=>phrases.some(phrase=>includes(text,phrase));
const ignored=new Set('spec api tai lieu nhu nao the xem gi dau khong trong duoc la co cho toi hoi lay hay vay what how does this tell me'.split(' '));
const contentWords=text=>new Set(canonical(text).split(' ').filter(word=>word.length>1&&!ignored.has(word)));
const label=source=>source?.line?'Dòng '+source.line:source?.pointer??'Spec hiện tại';
function fieldText(f){
 const limits=[f.minimum==null?'':(f.exclusiveMinimum?'> ':'≥ ')+f.minimum,f.maximum==null?'':(f.exclusiveMaximum?'< ':'≤ ')+f.maximum].filter(Boolean);
 return f.name+' ('+f.location+'; '+[f.type,f.required===true?'bắt buộc':f.required===false?'không bắt buộc':'chưa rõ Required'].filter(Boolean).join(', ')+')'+
  (f.description?' · '+f.description:'')+(limits.length?' · Giới hạn '+limits.join(', '):'')+
  (f.format?' · Định dạng '+f.format:'')+(f.enum?.length?' · Giá trị '+f.enum.join(', '):'')+(f.operation?' · '+f.operation:'');
}
function errorText(e){return ['HTTP '+e.status,e.code,e.condition].filter(Boolean).join(' · ');}
function search(query, candidates, words, concept){
 return candidates.map(candidate=>{
  const text=canonical(candidate.text);
  const content=contentWords(text);
  const common=[...words].filter(word=>content.has(word));
  const direct=concept?.evidence.filter(phrase=>includes(text,phrase))??[];
  const score=common.length*2+direct.length;
  return {...candidate,score,common:common.length,direct:direct.length};
 }).filter(candidate=>candidate.common>=2||candidate.direct>0)
 .sort((a,b)=>b.score-a.score);
}
QA.conversationReply=function conversationReply(question,conversation,history){
 const text=canonical(question);
 if(!text||!conversation)return null;
 const type=['greeting','thanks','acknowledge','capabilities','brief','source'].find(name=>
  (conversation[name]?.phrases??[]).some(phrase=>canonical(phrase)===text));
 if(!type)return null;
 const entry=conversation[type];
 const last=[...history].reverse().find(item=>item.kind!=='conversation'&&!item.questionOnly);
 if(type==='source'){
  return {answer:last?.sources?.length?entry.intro+'\n'+last.sources.map(source=>'• '+source).join('\n'):entry.missing,
   sources:last?.sources??[],kind:'conversation'};
 }
 if(type==='brief'){
  const lines=last?.answer.split('\n').map(line=>line.trim()).filter(Boolean)??[];
  // Keep whole points and their values, qualifiers and negative conditions.
  const answer=lines.length?[...lines.slice(0,3),...(lines.length>3?[entry.overflow]:[])].join('\n'):entry.missing;
  return {answer,sources:last?.sources??[],kind:'conversation'};
 }
 const replies=entry.replies??[];
 if(!replies.length)return null;
 return {answer:replies[history.length%replies.length],sources:[],kind:'conversation'};
};
QA.answerSpec=function answerSpec(question, model, rawSpec, previous, config=root.QA5_DEFAULT?.chat??{}){
 const q=canonical(question), intents=config.intents??{};
 const intent=id=>has(q,intents[id]);
 const sourceList=[];
 const emit=(lines, evidence=[], focus)=>({
  answer:lines.join('\n'),sources:[...new Set(evidence.filter(Boolean).map(label))].slice(0,20),focus,
 });
 const location=Object.entries(config.locations??{}).find(([,phrases])=>has(q,phrases))?.[0];
 const inLocation=f=>!location||f.location===location||f.location.startsWith(location+'.');
 const fields=model.fields.filter(inLocation);
 const matchedFields=fields.filter(f=>includes(q,f.name));
 const explicitRule=q.match(/\bbr\s*(\d+)\b/);
 const namedRule=explicitRule&&model.businessRules.find(r=>new RegExp('^\\s*(?:[-*]\\s*)?BR0*'+Number(explicitRule[1])+'[.):\\s]','i').test(r.source?.text??''));
 if(namedRule)return emit([namedRule.text],[namedRule.source],{kind:'rule',id:namedRule.id});
 const status=q.match(/\b(?:http\s+)?([245]\d{2})\b/)?.[1];
 if(intent('dependency')&&model.relationships.length){
  const rel=model.relationships.filter(r=>!matchedFields.length||matchedFields.some(f=>r.output===f.name||r.operands.includes(f.name)));
  if(rel.length)return emit(rel.slice(0,8).map(r=>r.operands.join(', ')+' → '+r.output+' · '+r.concept),rel.map(r=>r.source));
 }
 if(intent('state')&&model.stateTransitions.length&&!matchedFields.length)return emit(
  model.stateTransitions.map(t=>t.entity+': '+t.from+' → '+t.to),model.stateTransitions.map(t=>t.source));
 const codeErrors=model.errorMappings.filter(e=>(status&&String(e.status)===status)||(e.code&&includes(q,e.code)));
 if(codeErrors.length)return emit(codeErrors.map(errorText),codeErrors.map(e=>e.source));
 if(intent('route')){
  const routes=[...new Set([[model.api.method,model.api.endpoint].filter(Boolean).join(' '),...(model.operations??[]).map(op=>op.id),...model.fields.map(f=>f.operation)].filter(Boolean))];
  if(routes.length){
   const lines=typeof rawSpec==='string'?rawSpec.split(/\r?\n/):[];
   const sources=lines.flatMap((text,i)=>/\b(?:method|endpoint)\s*:|\b(?:GET|POST|PUT|PATCH|DELETE)\s+\//i.test(text)?[{line:i+1}]:[]);
   return emit(routes.map(route=>'Gọi '+route+'.'),sources.length?sources:(model.operations??[]).map(op=>op.source));
  }
 }
 if(intent('success')){
  const statuses=[...new Set([model.api.successStatus,...model.fields.map(f=>f.status),...(model.operations??[]).flatMap(op=>op.statuses??[])].filter(status=>status>=200&&status<300))];
  if(statuses.length)return emit(['Mã thành công trong spec: '+statuses.map(x=>'HTTP '+x).join(', ')+'.'],
   typeof rawSpec==='string'?rawSpec.split(/\r?\n/).flatMap((text,i)=>/HTTP Status\s*:\s*2\d\d/i.test(text)?[{line:i+1}]:[]):
   (model.operations??[]).filter(op=>op.statuses.some(status=>status>=200&&status<300)).map(op=>op.source));
 }
 const followUp=/^(?:con|the con|vay con|and what about)\b/.test(q);
 if(followUp&&previous?.kind==='rule'&&/quy tac do|dieu kien do|that rule/.test(q)){
  const prior=model.businessRules.find(rule=>rule.id===previous.id);
  if(prior)return emit([prior.text],[prior.source],previous);
 }
 const concepts=Object.entries(config.concepts??{}).filter(([,c])=>has(q,c.questions))
  .sort((a,b)=>Math.max(...b[1].questions.filter(p=>includes(q,p)).map(p=>canonical(p).length))-
   Math.max(...a[1].questions.filter(p=>includes(q,p)).map(p=>canonical(p).length)));
 const concept=concepts[0]?.[1];
 const namedFields=matchedFields.length?matchedFields:followUp&&previous?.kind==='field'?
  fields.filter(f=>previous.ids.includes(f.id)):[];
 const topic=concepts[0]?.[0];
 const behavioral=['retry','expiry','persistence','comparison','authorization'].includes(topic);
 if(namedFields.length&&(!behavioral||followUp||intent('required')||intent('optional'))){
  const lines=namedFields.map(fieldText);
  const conditional=(intent('required')||intent('optional'))?model.businessRules.filter(rule=>
   rule.concept==='conditional-required'&&namedFields.some(f=>f.name===rule.entity)):[];
  lines.push(...conditional.map(rule=>rule.text));
  if(concepts[0]?.[0]==='fee'){
   const rules=model.businessRules.filter(rule=>namedFields.some(f=>f.name===rule.decision?.output||f.name===rule.output));
   return emit([...lines,...rules.map(r=>r.text)],[...namedFields.map(f=>f.source),...rules.map(r=>r.source)],{kind:'field',ids:namedFields.map(f=>f.id)});
  }
  return emit(lines,[...namedFields.map(f=>f.source),...conditional.map(r=>r.source)],{kind:'field',ids:namedFields.map(f=>f.id)});
 }
 if(intent('count')||intent('fields')||(!concept&&(intent('optional')||intent('required')))){
  const flag=intent('optional')?false:intent('required')?true:null;
  const selected=fields.filter(f=>flag===null||f.required===flag);
  if(selected.length||model.fields.length)return emit([
   selected.length+' field'+(flag===true?' bắt buộc':flag===false?' không bắt buộc':'')+(location?' trong '+location:'')+'.',
   ...selected.slice(0,20).map(fieldText),...(selected.length>20?['Hiển thị 20 field đầu.']:[]),
  ],selected.map(f=>f.source));
 }
 if(intent('overview')){
  const route=[model.api.method,model.api.endpoint].filter(Boolean).join(' ');
  const metadata=typeof rawSpec==='string'?rawSpec.split(/\r?\n/).find(text=>/^#\s+/.test(text))?.replace(/^#\s+/,''):model.api.name;
  const lines=[metadata,route,model.fields.length?model.fields.length+' field, trong đó '+model.fields.filter(f=>f.required===true).length+' bắt buộc.':null,
   ...model.businessRules.slice(0,4).map(r=>r.text)].filter(Boolean);
  if(lines.length)return emit(lines,[...model.fields.slice(0,2).map(f=>f.source),...model.businessRules.slice(0,4).map(r=>r.source)]);
 }
 if(intent('rules')&&!concept&&model.businessRules.length)return emit(model.businessRules.slice(0,12).map(r=>r.text),model.businessRules.slice(0,12).map(r=>r.source));
 const candidates=[
  ...model.businessRules.map(r=>({text:r.text,source:r.source,kind:'rule',id:r.id})),
  ...fields.map(f=>({text:f.name+' '+f.description,answer:fieldText(f),source:f.source,kind:'field',id:f.id})),
  ...model.errorMappings.map(e=>({text:errorText(e),source:e.source,kind:'error'})),
 ];
 if(intent('errors')&&!concept&&model.errorMappings.length)return emit(model.errorMappings.map(errorText),model.errorMappings.map(e=>e.source));
 const words=contentWords(q);
 for(const [alias,variants] of Object.entries(config.aliases??{}))if(has(q,[alias,...variants]))for(const token of contentWords(alias))words.add(token);
 let hits=search(q,candidates,words,concept);
 if(concept&&hits.some(hit=>hit.direct))hits=hits.filter(hit=>hit.direct);
 if(topic==='fee'){
  const rules=hits.filter(hit=>hit.kind==='rule'&&/\b(?:phi|fee)\b/.test(canonical(hit.text)));
  const feeRules=rules.filter(hit=>model.businessRules.some(rule=>rule.id===hit.id&&
   ['threshold','conditional-value','formula'].includes(rule.concept)));
  if(feeRules.length)hits=feeRules;
 }
 if(topic==='retry'&&matchedFields.length){
  const related=hits.filter(hit=>hit.kind!=='field'&&matchedFields.some(field=>includes(canonical(hit.text),field.name)));
  if(related.length)hits=related;
 }
 if(hits.length){
  const selected=(topic==='fee'||topic==='retry'?hits:hits.filter(hit=>hit.score>=Math.max(1,hits[0].score-4))).slice(0,5);
  return emit([...new Set(selected.map(hit=>hit.answer??hit.text))],selected.map(hit=>hit.source),
   selected[0].kind==='field'?{kind:'field',ids:[selected[0].id]}:{kind:selected[0].kind,id:selected[0].id});
 }
 if(typeof rawSpec==='string'){
  const lines=rawSpec.split(/\r?\n/).map((text,i)=>({text:text.trim(),source:{line:i+1}}))
   .filter(row=>row.text.length>=12&&!/^\s*\|?[-:|\s]+$/.test(row.text));
  const fallback=search(q,lines,words,concept).slice(0,3);
  if(fallback.length)return emit(fallback.map(row=>row.text),fallback.map(row=>row.source));
 }
 return null;
};
})(globalThis);
