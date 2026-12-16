(function(QA){
'use strict';
const features=text=>QA.tokens(text).flatMap((word,i,words)=>i?[word,words[i-1]+' '+word]:[word]);
class IntentModel {
 constructor(records=[]){
  this.records=new Map();this.classes=new Map();this.vocabulary=new Set();
  for(const record of records)this.add(record);
 }
 add(record){
  if(typeof record?.text!=='string'||!record.text.trim()||record.text.length>1000||
   !/^[a-z_]{2,40}$/.test(record.intent)||record.status!=='approved')throw Error('Mẫu intent phải có câu hỏi, nhãn và trạng thái đã duyệt.');
  const key=QA.caseKey(record.text), previous=this.records.get(key);
  if(previous){
   if(previous.intent!==record.intent)throw Error('Câu hỏi đã có nhãn khác.');
   return false;
  }
  this.records.set(key,{text:record.text,intent:record.intent,status:'approved'});
  const bucket=this.classes.get(record.intent)??{count:0,total:0,terms:new Map()};
  bucket.count++;
  for(const term of features(record.text)){
   this.vocabulary.add(term);bucket.total++;bucket.terms.set(term,(bucket.terms.get(term)??0)+1);
  }
  this.classes.set(record.intent,bucket);return true;
 }
 predict(text,limit=3){
  const exact=this.records.get(QA.caseKey(text));
  if(exact)return [{intent:exact.intent,exact:true}];
  const terms=features(text).filter(term=>this.vocabulary.has(term));
  if(terms.length<2||this.classes.size<2)return [];
  return [...this.classes].map(([intent,bucket])=>({intent,logScore:
   Math.log(bucket.count/this.records.size)+terms.reduce((score,term)=>score+
    Math.log(((bucket.terms.get(term)??0)+1)/(bucket.total+this.vocabulary.size)),0),
  })).sort((a,b)=>b.logScore-a.logScore).slice(0,limit);
 }
}
function shortestPath(graph,from,to,maxDepth=3){
 const nodes=new Map(graph.nodes.map(n=>[n.id,n]));
 if(!nodes.has(from)||!nodes.has(to))return null;
 const outgoing=new Map();
 for(const edge of graph.edges){
  if(!outgoing.has(edge.from))outgoing.set(edge.from,[]);
  outgoing.get(edge.from).push(edge);
 }
 const queue=[{id:from,edges:[]}], visited=new Set([from]);
 for(let i=0;i<queue.length;i++){
  const current=queue[i];
  if(current.id===to)return {nodes:[nodes.get(from),...current.edges.map(edge=>nodes.get(edge.to))],edges:current.edges};
  if(current.edges.length>=Math.min(12,Math.max(0,maxDepth)))continue;
  for(const edge of outgoing.get(current.id)??[]){
   if(visited.has(edge.to)||!nodes.has(edge.to))continue;
   visited.add(edge.to);queue.push({id:edge.to,edges:[...current.edges,edge]});
  }
 }
 return null;
}
function infer(facts,rules,{goal,maxRounds=8}={}){
 if(!Array.isArray(rules)||rules.length>250||!facts||typeof facts!=='object')throw Error('Tập fact/rule không hợp lệ.');
 const values=new Map(Object.entries(facts)), derived=[], conflicts=[], applied=new Set();
 const scalar=value=>value===null||['string','number','boolean'].includes(typeof value);
 const key=name=>typeof name==='string'&&/^[a-z][a-z0-9_.-]{0,99}$/i.test(name)&&
  !name.split('.').some(part=>['constructor','prototype','__proto__'].includes(part));
 const operators={
  eq:(a,b)=>a===b,neq:(a,b)=>a!==b,
  gt:(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&a>b,
  gte:(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&a>=b,
  lt:(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&a<b,
  lte:(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&a<=b,
  in:(a,b)=>Array.isArray(b)&&b.includes(a),not_in:(a,b)=>Array.isArray(b)&&!b.includes(a),
  contains:(a,b)=>typeof a==='string'&&typeof b==='string'&&a.includes(b),
 };
 function decide(node,depth=0){
  if(!node||typeof node!=='object'||depth>12)return undefined;
  if(Array.isArray(node.all)||Array.isArray(node.any)){
   const all=Array.isArray(node.all), checks=(all?node.all:node.any).map(part=>decide(part,depth+1));
   return all?(checks.includes(false)?false:checks.every(x=>x===true)?true:undefined):
    (checks.includes(true)?true:checks.every(x=>x===false)?false:undefined);
  }
  if(node.not){const value=decide(node.not,depth+1);return typeof value==='boolean'?!value:undefined;}
  if(!key(node.path))return undefined;
  const exists=values.has(node.path);
  if(node.operator==='exists')return exists;
  if(node.operator==='not_exists')return !exists;
  return exists&&Object.hasOwn(operators,node.operator)?operators[node.operator](values.get(node.path),node.value):undefined;
 }
 const approved=rules.filter(rule=>rule?.status==='verified'&&typeof rule.id==='string'&&Array.isArray(rule.conclusions))
  .sort((a,b)=>(Number(b.priority)||0)-(Number(a.priority)||0));
 for(let round=0;round<Math.min(12,Math.max(1,maxRounds));round++){
  let changed=false;
  for(const rule of approved){
   if(applied.has(rule.id)||decide(rule.conditions)!==true)continue;
   applied.add(rule.id);
   for(const fact of rule.conclusions){
    if(!key(fact?.path)||!scalar(fact.value))continue;
    if(values.has(fact.path)){
     if(values.get(fact.path)!==fact.value)conflicts.push({path:fact.path,current:values.get(fact.path),proposed:fact.value,ruleId:rule.id});
     continue;
    }
    values.set(fact.path,fact.value);changed=true;
    derived.push({path:fact.path,value:fact.value,ruleId:rule.id,source:rule.source??null,evidenceStatus:'inferred'});
   }
  }
  if(!changed)break;
 }
 return {derived,conflicts,...(goal?{goal,value:values.get(goal),producers:approved.filter(r=>r.conclusions.some(c=>c.path===goal)).map(r=>r.id)}:{})};
}
QA.infer=infer;
QA.IntentModel=IntentModel;
QA.shortestPath=shortestPath;
})(globalThis.QA5);
