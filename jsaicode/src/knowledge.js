(function (QA) {
'use strict';
const labels = new Set(['positive','negative','validation','boundary','conditional','workflow','permission','security','integration','performance','compatibility']);
const synonyms = [
 [/\b(khong duoc trung|khong cho phep lap lai|duy nhat|duplicates? (?:is |are )?not allowed|unique)\b/g,' uniqueness '],
 [/\b(het han|expired|expiration)\b/g,' expiry '],
 [/\b(so du|available balance)\b/g,' balance '],
 [/\b(khong bat buoc|not required|optional)\b/g,' optional '],
 [/\b(bat buoc|mandatory|required)\b/g,' required '],
 [/\b(chuyen trang thai|state transition|transitions? to)\b/g,' transition '],
 [/\b(phan quyen|authorization|role based access)\b/g,' permission '],
 [/\b(gui lai|thu lai|retries)\b/g,' retry '],
 [/\b(gia tri bien|boundary value)\b/g,' boundary '],
];
const stop = new Set('a the is are to of and be was from data test testcase kiem tra cho la va cua cac thi voi phai duoc trong'.split(' '));
QA.tokens = text => {
 let value=QA.normalize(String(text??'').replace(/([a-z])([A-Z])/g,'$1 $2'));
 for(const [pattern,replacement] of synonyms)value=value.replace(pattern,replacement);
 return (value.match(/[a-z][\w-]*/g)??[]).filter(token=>!stop.has(token));
};
function features(text) {
 const words=QA.tokens(text);
 const grams=words.flatMap(word=>word.length<4?[]:Array.from({length:word.length-2},(_,i)=>'~'+word.slice(i,i+3)));
 return new Set([...words,...words.slice(1).map((word,i)=>words[i]+'_'+word),...grams]);
}
QA.caseKey = text => String(text??'').normalize('NFC').trim().replace(/[.!?]+$/,'').replace(/\s+/g,' ').toLowerCase();
QA.evaluate = function evaluate(expr, context, depth=0) {
 if(depth>16)throw Error('Biểu thức quá sâu.');
 if(typeof expr==='number'||typeof expr==='boolean')return expr;
 if(typeof expr==='string'&&Object.hasOwn(context,expr))return context[expr];
 if(!expr||!Array.isArray(expr.operands))throw Error('Biểu thức hoặc biến chưa được hỗ trợ.');
 const args=expr.operands.map(item=>evaluate(item,context,depth+1));
 if(args.length!==2)throw Error('Toán tử yêu cầu hai toán hạng.');
 const [a,b]=args;
 switch(expr.operator){
  case 'eq':return a===b;
  case 'and':return Boolean(a&&b);
  case 'or':return Boolean(a||b);
  case 'add':case 'subtract':case 'multiply':case 'divide':
  case 'lt':case 'lte':case 'gt':case 'gte':break;
  default:throw Error('Toán tử ngoài danh sách cho phép.');
 }
 if(!Number.isFinite(a)||!Number.isFinite(b))throw Error('Toán hạng phải là số hữu hạn.');
 let result;
 switch(expr.operator){
  case 'add':result=a+b;break;
  case 'subtract':result=a-b;break;
  case 'multiply':result=a*b;break;
  case 'divide':result=a/b;break;
  case 'lt':return a<b;
  case 'lte':return a<=b;
  case 'gt':return a>b;
  case 'gte':return a>=b;
 }
 if(!Number.isFinite(result))throw Error('Kết quả không hữu hạn.');
 return Number(result.toPrecision(15));
};
const clone = data=>JSON.parse(JSON.stringify(data));
QA.clone = clone;
const supportedConcepts=new Set(['uniqueness']);
class KnowledgeStore {
 constructor(seed=[]){
  this.version=0;this.entries=new Map();this.feedback=[];this.exact=new Map();
  this.postings=new Map();this.featurePostings=new Map();this.documents=new Map();this.labels=new Map();this.totalWords=0;
  this.merge(seed,{trustedSeed:true});
 }
 merge(data,{trustedSeed=false}={}){
  const input=Array.isArray(data)?data:data?.entries??data?.examples;
  if(!Array.isArray(input)||input.length>20000)throw Error('Dataset cần mảng entries hoặc examples, tối đa 20.000 mục.');
  const entries=input.map((item,i)=>{
   if(!item||typeof item!=='object')throw Error('Mục JSON không hợp lệ: '+(i+1));
   const documentFact=item.kind==='spec-import'&&Boolean(item.sourceRef?.document)&&
    ['field','rule','error','role'].includes(item.content?.category);
   const strategy=typeof item.concept==='string'&&Array.isArray(item.testcaseTemplates);
   if(strategy){
    if(!supportedConcepts.has(item.concept)||!item.id||!item.testcaseTemplates.length||item.testcaseTemplates.some(t=>
      typeof t.id!=='string'||typeof t.description!=='string'||typeof t.expected!=='string'))throw Error('Strategy không hợp lệ: '+item.id);
   }else if(typeof item.spec!=='string'||!item.spec.trim()||item.spec.length>20000||!Array.isArray(item.testcases)||
      (!item.testcases.length&&!documentFact)||item.testcases.length>200||item.testcases.some(c=>!c||typeof c.title!=='string'||typeof c.expected!=='string')){
    throw Error('Mẫu thiếu spec hoặc testcase hợp lệ: '+(i+1));
   }
   const signature=JSON.stringify(strategy?[item.concept,item.applicability,item.testcaseTemplates]:[QA.caseKey(item.spec),item.testcases.map(c=>[c.title,c.steps,c.expected,c.type]),
    ...(documentFact?[item.sourceRef.document,item.sourceRef.revision,item.sourceRef.requirementId]:[])]);
   let hash=2166136261;
   for(const char of signature)hash=Math.imul(hash^char.charCodeAt(0),16777619);
   const id=String(item.id??'CASE-'+(hash>>>0).toString(16));
   const reviewStatus=trustedSeed?(item.reviewStatus??'reference'):'pending';
   return {...clone(item),id,signature,reviewStatus,version:item.version??1,schemaVersion:1,source:item.source??'legacy-json'};
  });
  const existing=new Map([...this.entries].map(([id,e])=>[id,e.signature]));
  for(const e of entries) {
   if(existing.has(e.id)&&existing.get(e.id)!==e.signature)throw Error('Trùng ID với nội dung khác: '+e.id);
   existing.set(e.id,e.signature);
  }
  const signatures=new Set([...this.entries.values()].map(e=>e.signature));
  let added=0;
  for(const e of entries){
   if(this.entries.has(e.id)||signatures.has(e.signature))continue;
   this.entries.set(e.id,e);signatures.add(e.signature);added++;
   if(e.reviewStatus==='approved'||e.reviewStatus==='reference')this.index(e);
  }
  if(added)this.version++;
  return {added,total:this.entries.size,version:this.version};
 }
 index(entry){
  const words=QA.tokens([entry.spec,entry.concept,...entry.keywords??[],...entry.trainingExamples??[]].filter(Boolean).join(' '));
  const counts=new Map();
  for(const word of words)counts.set(word,(counts.get(word)??0)+1);
  const vector=features(words.join(' '));
  for(const feature of vector){
   if(!this.featurePostings.has(feature))this.featurePostings.set(feature,new Set());
   this.featurePostings.get(feature).add(entry.id);
  }
  this.documents.set(entry.id,{words,vector});this.totalWords+=words.length;
  for(const [token,count] of counts){
   if(!this.postings.has(token))this.postings.set(token,new Map());
   this.postings.get(token).set(entry.id,count);
  }
  if(entry.spec?.trim()){
   const key=QA.caseKey(entry.spec);
   if(!this.exact.has(key))this.exact.set(key,[]);
   this.exact.get(key).push(entry.id);
  }
  for(const label of new Set(entry.testcases?.map(c=>c.type)??[])){
   if(!labels.has(label))continue;
   const bucket=this.labels.get(label)??{docs:0,total:0,counts:new Map()};
   bucket.docs++;
   for(const feature of vector)bucket.counts.set(feature,(bucket.counts.get(feature)??0)+1);
   bucket.total+=vector.size;this.labels.set(label,bucket);
  }
 }
 rebuild(){
  this.exact.clear();this.postings.clear();this.featurePostings.clear();this.documents.clear();this.labels.clear();this.totalWords=0;
  for(const e of this.entries.values())if(e.reviewStatus==='approved'||e.reviewStatus==='reference')this.index(e);
 }
 review(id, decision){
  if(!['approved','rejected','deprecated','pending'].includes(decision))throw Error('Trạng thái review không hợp lệ.');
  const entry=this.entries.get(id);
  if(!entry)throw Error('Không tìm thấy '+id);
  if(entry.reviewStatus===decision)return entry;
  const wasIndexed=this.documents.has(id);
  entry.reviewStatus=decision;
  if(entry.kind==='testcase-feedback'){
   entry.status=decision;
   entry.reviewer=decision==='approved'?'local-qc':null;
  }
  if(wasIndexed)this.rebuild();
  else if(decision==='approved')this.index(entry);
  this.version++;
  return entry;
 }
 classify(text) {
  const input=features(text), n=[...this.labels.values()].reduce((sum,bucket)=>sum+bucket.docs,0);
  const vocab=new Set([...this.labels.values()].flatMap(bucket=>[...bucket.counts.keys()])).size||1;
  const result=[...this.labels].map(([type,bucket])=>{
   let value=Math.log((bucket.docs+1)/(n+this.labels.size));
   for(const token of input)value+=Math.log((1+(bucket.counts.get(token)??0))/(vocab+bucket.total));
   return {type,logScore:value};
  }).sort((a,b)=>b.logScore-a.logScore);
  const peak=result[0]?.logScore??0, divisor=result.reduce((sum,r)=>sum+Math.exp(r.logScore-peak),0)||1;
  return result.map(r=>({...r,score:Math.exp(r.logScore-peak)/divisor}));
 }
 retrieve(query,k=5){
  const tokens=new Set(QA.tokens(query)), vector=features(query), bm=new Map();
  const n=this.documents.size, avg=this.totalWords/Math.max(1,n)||1;
  for(const word of tokens){
   const docs=this.postings.get(word);
   if(!docs)continue;
   const idf=Math.log(1+(n-docs.size+.5)/(docs.size+.5));
   for(const [id,count] of docs) {
    const length=this.documents.get(id).words.length;
    const tf=count*2.2/(count+1.2*(.25+.75*length/avg));
    bm.set(id,(bm.get(id)??0)+tf*idf);
   }
  }
  const exact=new Set(this.exact.get(QA.caseKey(query))??[]);
  const overlaps=new Map();
  for(const feature of vector)for(const id of this.featurePostings.get(feature)??[])overlaps.set(id,(overlaps.get(id)??0)+1);
  return [...new Set([...bm.keys(),...overlaps.keys(),...exact])].map(id=>{
   const doc=this.documents.get(id), overlap=overlaps.get(id)??0;
   const cosine=overlap/Math.sqrt(vector.size*doc.vector.size||1);
   const bm25=bm.get(id)??0;
   const similarity=exact.has(id)?1:.72*bm25/(bm25+4)+.28*cosine;
   return {entry:this.entries.get(id),similarity,bm25,cosine,exact:exact.has(id)};
  }).filter(hit=>hit.similarity>=.15).sort((a,b)=>b.similarity-a.similarity).slice(0,Math.min(100,k));
 }
 approvedCases(text,{revision,operation}={}){
  return (this.exact.get(QA.caseKey(text))??[]).map(id=>this.entries.get(id)).filter(e=>e.reviewStatus==='approved'&&
   (e.kind!=='spec-import'||Boolean(revision&&operation&&e.sourceRef.revision===revision&&e.sourceRef.operation===operation)));
 }
 strategies(concept){
  return [...this.entries.values()].filter(e=>e.concept===concept&&e.reviewStatus==='approved');
 }
 checkpoint(){
  const counts=Object.fromEntries([...this.labels].map(([name,bucket])=>[name,{
   docs:bucket.docs,total:bucket.total,counts:Object.fromEntries(bucket.counts),
  }]));
  return clone({schemaVersion:1,version:this.version,entries:[...this.entries.values()].map(({signature,...e})=>e),
   feedback:this.feedback, model:{algorithm:'multinomial-naive-bayes',version:1,counts}});
 }
}
QA.KnowledgeStore=KnowledgeStore;
})(globalThis.QA5);
