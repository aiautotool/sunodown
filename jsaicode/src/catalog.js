(function(root){
'use strict';
const QA=root.QA5;
const key=text=>QA.normalize(String(text??'').replace(/([a-z0-9])([A-Z])/g,'$1 $2')).replace(/[^a-z0-9]+/g,' ').trim();
const stop=new Set('la thi cua va the mot voi co duoc phai and with for when can how this that does'.split(' '));
const terms=text=>key(text).split(' ').filter(t=>t&&!stop.has(t));
const inText=(text,phrase)=>(' '+text+' ').includes(' '+key(phrase)+' ');
const clone=QA.clone;
const requiredSections=['chat','metadata','semantic','testDesign','apiKnowledge','businessDomains','reasoning','coverage','learning','agents','examples'];
const knownSections=new Set([...requiredSections,'schemaVersion','entries','examples','fieldAliases','version']);
const techniqueRules={
 boundary:'boundary_value',conditional:'decision_table',workflow:'state_transition',negative:'equivalence_partitioning',
 positive:'scenario_based',permission:'scenario_based',integration:'scenario_based',validation:'equivalence_partitioning',
};
function oneEdit(a,b){
 if(Math.abs(a.length-b.length)>1)return false;
 let i=0,j=0,differences=0;
 while(i<a.length&&j<b.length){
  if(a[i]===b[j]){i++;j++;continue;}
  if(++differences>1)return false;
  if(a.length>=b.length)i++;
  if(b.length>=a.length)j++;
 }
 return differences+a.length-i+b.length-j===1;
}
class Catalog {
 constructor(pack=root.QA5_DEFAULT?.primaryPack, overlays=[]){
  this.pack=pack?clone(pack):null;
  this.overlays=clone(overlays);
  this.documents=new Map();this.totalLength=0;this.prefixes=new Map();this.postings=new Map();this.exact=new Map();this.usage=new Map();
  this.conflicts=[];this.duplicates=[];this.aliases=new Map();this.phrases=new Map();
  if(this.pack){
   this.validate(this.pack);
   this.indexPack();
  }
  for(const record of this.overlays)this.indexRecord(record);
 }
 validate(pack){
  if(![1,2].includes(pack?.schemaVersion))throw Error('Schema knowledge pack không được hỗ trợ.');
  for(const section of requiredSections)if(pack[section]==null)throw Error('Thiếu section '+section);
  if(Object.keys(pack).some(k=>!knownSections.has(k)))throw Error('Pack chứa section chưa hỗ trợ.');
  if(!Array.isArray(pack.testDesign.rules)||!Array.isArray(pack.testDesign.techniques)||
    !Array.isArray(pack.reasoning.rules)||!Array.isArray(pack.agents.pipeline)||!Array.isArray(pack.examples))throw Error('Cấu trúc section không hợp lệ.');
  for(const r of pack.testDesign.rules){
   if(!r.id||!r.name||!Array.isArray(r.triggers)||(typeof r.scenario!=='string'&&!r.generator)||typeof r.expectedPolicy!=='string')throw Error('Test design rule không hợp lệ.');
  }
 }
 indexPack(){
  const p=this.pack;
  for(const [canonical,variants] of Object.entries(p.semantic.aliases)){
   for(const alias of [canonical,...variants])this.aliases.set(key(alias),key(canonical));
  }
  for(const [operator,variants] of Object.entries(p.semantic.operators))for(const alias of variants)this.phrases.set(alias,operator);
  this.indexRecord({id:'metadata:pack',section:'metadata',name:p.metadata.name,text:JSON.stringify(p.metadata)});
  for(const [id,phrases] of Object.entries(p.chat.intents))this.indexRecord({id:'chat:'+id,section:'chat',name:id,text:phrases.join(' ')});
  for(const [id,phrases] of Object.entries(p.chat.locations))this.indexRecord({id:'location:'+id,section:'chat',name:id,text:phrases.join(' ')});
  for(const [id,c] of Object.entries(p.chat.concepts))this.indexRecord({id:'concept:'+id,section:'chat',name:id,text:[...c.questions,...c.evidence].join(' ')});
  for(const [id,phrases] of Object.entries(p.semantic.aliases))this.indexRecord({id:'alias:'+id,section:'semantic',name:id,text:phrases.join(' ')});
  for(const [id,phrases] of Object.entries(p.semantic.operators))this.indexRecord({id:'operator:'+id,section:'semantic',name:id,text:phrases.join(' ')});
  this.indexRecord({id:'semantic:policy',section:'semantic',name:'Normalization and routing',text:JSON.stringify(p.semantic)});
  for(const rule of p.testDesign.rules){
   const evidence=key([rule.name,...rule.triggers].join(' '));
   const domains=Object.entries(p.businessDomains).filter(([,d])=>[...d.signals,...d.focus].some(term=>key(term).length>=4&&inText(evidence,term))).map(([id])=>id);
   this.indexRecord({...rule,domains,domain:domains[0],section:'testDesign.rules',text:[rule.name,rule.scenario,rule.expectedPolicy,...rule.triggers].join(' ')});
  }
  for(const t of p.testDesign.techniques)this.indexRecord({...t,section:'testDesign.techniques',name:t.id,text:t.algorithm});
  this.indexRecord({id:'testDesign:schema',section:'testDesign',name:'Testcase schema',text:JSON.stringify(p.testDesign.testcaseSchema)});
  for(const [id,text] of Object.entries(p.apiKnowledge.methods))this.indexRecord({id:'method:'+id,section:'apiKnowledge',name:id,text:String(text)});
  for(const [id,text] of Object.entries(p.apiKnowledge.httpStatuses))this.indexRecord({id:'http:'+id,section:'apiKnowledge',name:id,text:String(text)});
  this.indexRecord({id:'api:statusPolicy',section:'apiKnowledge',name:'HTTP status policy',text:p.apiKnowledge.statusPolicy});
  for(const [id,value] of Object.entries(p.businessDomains))this.indexRecord({id:'domain:'+id,section:'businessDomains',domain:id,name:id,text:[...value.signals,...value.focus,value.policy].join(' ')});
  for(const rule of p.reasoning.rules)this.indexRecord({id:'reasoning:'+rule.id,section:'reasoning',name:rule.id,text:rule.instruction});
  this.indexRecord({id:'reasoning:schema',section:'reasoning',name:'Requirement schema',text:JSON.stringify(p.reasoning.requirementSchema)});
  this.indexRecord({id:'coverage:policy',section:'coverage',name:'Coverage policy',text:JSON.stringify(p.coverage)});
  this.indexRecord({id:'learning:policy',section:'learning',name:'Learning policy',text:JSON.stringify(p.learning)});
  for(const agent of p.agents.pipeline)this.indexRecord({id:'agent:'+agent.id,section:'agents',name:agent.id,text:agent.task});
  this.indexRecord({id:'agents:policy',section:'agents',name:'Agent policy',text:JSON.stringify(p.agents)});
  for(const example of p.examples)this.indexRecord({...example,section:'examples',name:example.id,text:example.spec});
 }
 indexRecord(record){
  if(!record?.id||typeof record.text!=='string'||!record.text.trim())throw Error('Knowledge record cần ID và nội dung.');
  const existing=this.documents.get(record.id)?.record;
  if(existing){
   const type=key(existing.text)===key(record.text)?'duplicates':'conflicts';
   this[type].push({id:record.id,previous:existing.text,current:record.text});
   return;
  }
  const exact=key(record.text);
  if(this.exact.has(exact))this.duplicates.push({id:record.id,other:this.exact.get(exact)});
  else this.exact.set(exact,record.id);
  const tokens=this.expand(record.name+' '+record.text+' '+(record.domain??''));
  const count=new Map();
  for(const token of tokens)count.set(token,(count.get(token)??0)+1);
  this.documents.set(record.id,{record,length:tokens.length,count});
  this.totalLength+=tokens.length;
  for(const [token,n] of count){
   if(!this.postings.has(token)){
    this.postings.set(token,new Map());
    if(/^[a-z]{5,}$/.test(token)){
     const prefix=token.slice(0,2);
     if(!this.prefixes.has(prefix))this.prefixes.set(prefix,new Set());
     this.prefixes.get(prefix).add(token);
    }
   }
   this.postings.get(token).set(record.id,n);
  }
 }
 expand(text){
  const canonical=key(text);
  const aliases=[];
  for(const [phrase,replacement] of this.aliases)if(inText(canonical,phrase))aliases.push(...terms(replacement));
  return [...terms(canonical),...aliases];
 }
 retrieve(query,{limit=12,domain,section,includePending=false,hybrid=true,projectId,includeProjects=false}={}){
  const visible=record=>(includeProjects||!record.projectId||record.projectId===projectId)&&
   (includePending||!['pending','rejected','deprecated'].includes(record.reviewStatus))&&(!section||record.section===section);
  const words=new Set(this.expand(query)), scores=new Map();
  const n=this.documents.size||1, average=this.totalLength/n||1;
  if(hybrid)for(const term of [...words]){
   if(!/^[a-z]{5,}$/.test(term)||this.postings.has(term))continue;
   const variants=[...this.prefixes.get(term.slice(0,2))??[]].slice(0,64).filter(candidate=>oneEdit(term,candidate));
   if(variants.length===1)words.add(variants[0]);
  }
  const weight=term=>Math.log(1+n/(this.postings.get(term)?.size??1));
  for(const word of words){
   const posting=this.postings.get(word);
   if(!posting)continue;
   const idf=Math.log(1+(n-posting.size+.5)/(posting.size+.5));
   for(const [id,count] of posting){
    const doc=this.documents.get(id);
    if(!visible(doc.record))continue;
    const tf=count*2.2/(count+1.2*(.25+.75*doc.length/average));
    scores.set(id,(scores.get(id)??0)+tf*idf);
   }
  }
  const exact=this.exact.get(key(query));
  const exactRecord=this.documents.get(exact)?.record;
  if(exactRecord&&visible(exactRecord))scores.set(exact,1000);
  const hits=[...scores].map(([id,bm25])=>{
   const doc=this.documents.get(id), record=doc.record;
   const preferred=domain&&(record.domain===domain||record.domains?.includes(domain));
   return {record,bm25:bm25*(preferred?1.3:1),exact:id===exact};
  }).sort((a,b)=>b.bm25-a.bm25);
  if(!hybrid)return hits.slice(0,limit).map(hit=>({...hit,score:hit.bm25}));
  const queryNorm=Math.hypot(...[...words].filter(term=>this.postings.has(term)).map(weight))||1;
  const shortlist=hits.slice(0,Math.max(100,limit));
  for(const [index,hit] of shortlist.entries()){
   const {count}=this.documents.get(hit.record.id);
   let dot=0,norm=0;
   for(const [term,frequency] of count){
    const idf=weight(term), vector=(1+Math.log(frequency))*idf;
    norm+=vector*vector;
    if(words.has(term))dot+=vector*idf;
   }
   hit.cosine=dot/(queryNorm*Math.sqrt(norm)||1);
   hit.score=1/(61+index);
  }
  shortlist.sort((a,b)=>b.cosine-a.cosine).forEach((hit,index)=>{hit.score+=1/(61+index);});
  return shortlist.sort((a,b)=>Number(b.exact)-Number(a.exact)||b.score-a.score).slice(0,limit);
 }
 classify(model){
  const sources=[
   ...model.fields.map(f=>({text:f.name+' '+f.description,source:f.source})),
   ...model.businessRules.map(r=>({text:r.text,source:r.source})),{text:[model.api.name,model.api.endpoint].filter(Boolean).join(' ')},
  ];
  return Object.entries(this.pack?.businessDomains??{}).map(([domain,info])=>{
   const hits=info.signals.flatMap(signal=>{
    const entry=sources.find(s=>inText(key(s.text),signal));
    return entry?[{signal,source:entry.source}]:[];
   });
   return {domain,score:hits.length,evidence:hits,focus:info.focus,policy:info.policy};
  }).filter(d=>d.score>=2).sort((a,b)=>b.score-a.score);
 }
 candidates(req){
  if(req.rule?.conflict)return [];
  const f=req.field;
  const flags=f?[f.type,f.name,f.location,f.required?'required':'optional','type',
   ...Object.keys(f).filter(k=>f[k]!==undefined&&f[k]!==false)].join(' '):req.text;
  const evidence=key(flags+' '+req.text);
  const aliases=new Set(this.expand(evidence));
  const hasTrigger=trigger=>{
   const phrase=key(trigger), synonym=this.aliases.get(phrase);
   return inText(evidence,phrase)||(synonym&&aliases.has(synonym));
  };
  const hits=this.retrieve(evidence,{limit:this.pack?.testDesign.rules.length??107,section:'testDesign.rules',hybrid:false});
  return hits.map(h=>h.record).filter(rule=>rule.triggers.length&&rule.triggers.every(hasTrigger));
 }
 apply(requirements,cases,model){
  const result=[];
  const byId=new Map(requirements.map(req=>[req.id,{req,hits:this.candidates(req),cases:[]}]));
  for(const testcase of cases)byId.get(testcase.requirementId)?.cases.push(testcase);
  for(const {req,hits,cases:group} of byId.values()){
   const f=req.field;
   if(f){for(const rule of hits.filter(r=>r.generator)){
    const {anchor,delta,step}=rule.generator;
    if(step!=='1_item'||!f.location.startsWith('request')||!Number.isFinite(f[anchor]))continue;
    const count=f[anchor]+delta;
    if(!Number.isInteger(count)||count<0||group.some(c=>c.testData?.itemCount===count)||(count===0&&group.some(c=>c.title==='Mảng rỗng')))continue;
    const valid=count>=(f.minItems??0)&&count<=(f.maxItems??Infinity);
    group.push({requirementId:req.id,title:'Số phần tử '+count,steps:['Chuẩn bị request hợp lệ.','Tạo '+f.name+' có '+count+' phần tử đúng schema rồi gửi request.'],
     expected:valid?'Đạt giới hạn số phần tử.':'Vi phạm giới hạn số phần tử.',type:'boundary',testData:{itemCount:count},source:'spec'});
   }}

   const applied=new Set();
   for(const test of group){
    const title=key(test.title);
    const f=req.field;
    const applicable=hits.filter(rule=>{
     const type=rule.category;
     if(type==='boundary'){
      if(test.type!=='boundary')return false;
      const offset=rule.generator?.delta;
      const boundary=rule.generator?.anchor;
      const bound=boundary==='exclusiveMinimum'||boundary==='exclusiveMaximum'?
       f?.[boundary]===true?f[boundary==='exclusiveMinimum'?'minimum':'maximum']:undefined:f?.[boundary];
      if(bound==null||offset==null)return false;
      const step=f.type==='integer'||/length|items/i.test(boundary)?1:f.step;
      const value=/length/i.test(boundary)?test.data?.length:/items/i.test(boundary)?test.testData?.itemCount??(test.title==='Mảng rỗng'?0:undefined):test.data;
      return Number.isFinite(step)&&Number.isFinite(value)&&Math.abs(value-(bound+Number(offset)*step))<1e-8;
     }
     if(type==='validation'){
      const signatures={'QA-0001':'thieu','QA-0002':'null','QA-0003':'rong','QA-0004':'khoang trang','QA-0005':'sai kieu','QA-0009':'ngoai danh sach','QA-0011':'sai dinh dang','QA-0013':'mang rong','QA-0023':'nhanh bat buoc'};
      return signatures[rule.id]&&inText(title,signatures[rule.id]);
     }
     if(type==='api')return test.type==='integration'||f?.location.startsWith('response');
     if(type==='security')return ['security','permission'].includes(test.type);
     return !f&&['workflow','integration','conditional','boundary','negative'].includes(test.type);
    });
    const techniqueId=test.techniqueId??techniqueRules[test.type]??'scenario_based';
    for(const rule of applicable){this.mark(rule.id);applied.add(rule.id);}
    this.mark(techniqueId);
    result.push({...test,techniqueId,knowledgeRuleIds:applicable.map(rule=>rule.id),
     requirementRefs:test.requirementRefs??[req.id],preconditions:test.preconditions??[],testData:test.testData??test.data??null,
     expectedResults:[test.expected],priority:test.priority??'normal',
     status:test.needsReview?'needs_clarification':test.source==='reviewed-case'?'approved':'candidate',
     evidenceStatus:test.needsReview?'proposal':test.reasoning||test.derivation?'inferred':'explicit'});
   }
   const generic=new Set(['required','mandatory','nullable','string','type','object','array','request','response','endpoint','header','method','path','status','state','query']);
   const unsupported=hits.find(rule=>rule.id!=='QA-0078'&&rule.scenario&&rule.requiresEvidence&&!applied.has(rule.id)&&
    rule.triggers.some(t=>!generic.has(key(t))&&key(t).length>=5)&&(!group.length||
     (req.field&&['validation','api'].includes(rule.category)&&rule.triggers.some(trigger=>
      ['unique items','read only','write only','additional properties','default','pattern','sort','filter','cursor'].includes(key(trigger))))));
   if(unsupported&&req.source&&!req.rule?.conflict){
    this.mark(unsupported.id);this.mark('error_guessing');
    result.push({requirementId:req.id,requirementRefs:[req.id],title:unsupported.name,
     steps:['Đối chiếu điều kiện trong yêu cầu '+req.id+'.',unsupported.scenario],expected:this.tbd(),
     expectedResults:[this.tbd()],preconditions:[],testData:null,priority:'normal',status:'needs_clarification',
     needsReview:true,source:'catalog-proposal',evidenceStatus:'proposal',knowledgeRuleIds:[unsupported.id],techniqueId:'error_guessing',type:'negative'});
   }
  }
  const combinations=model.testDesign?.pairwise;
  if(combinations&&Array.isArray(combinations.parameters))result.push(...pairwiseCases(model,requirements,combinations,this));
  const risks=model.testDesign?.risks??{};
  for(const c of result){
   const risk=risks[c.requirementId];
   if(!Number.isFinite(risk?.impact)||!Number.isFinite(risk?.likelihood))continue;
   c.riskScore=risk.impact*risk.likelihood;c.techniqueId='risk_based';this.mark('risk_based');
  }
  return result;
 }
 mark(id){if(this.documents.has(id))this.usage.set(id,(this.usage.get(id)??0)+1);}
 tbd(){return this.pack?.testDesign.testcaseSchema.unknownExpectedResult??'TBD — cần xác nhận đặc tả';}
}
function pairwiseCases(model,requirements,config,catalog){
 const parameters=config.parameters;
 if(parameters.length<2||parameters.length>5||parameters.some(p=>!Array.isArray(p.values)||!p.values.length||p.values.length>5||
  !model.fields.some(f=>f.name===p.name&&f.required===true&&Array.isArray(f.enum)&&p.values.every(value=>f.enum.includes(value)))))return [];
 const req=requirements.find(r=>r.field?.name===parameters[0].name);
 if(!req)return [];
 const combinations=parameters.reduce((rows,p)=>rows.flatMap(row=>p.values.map(value=>({...row,[p.name]:value}))),[{}])
  .filter(row=>!(config.exclude??[]).some(exclusion=>Object.entries(exclusion).every(([field,value])=>row[field]===value)));
 const keys=row=>parameters.flatMap((p,i)=>parameters.slice(i+1).map(other=>JSON.stringify([p.name,row[p.name],other.name,row[other.name]])));
 const remaining=new Set(combinations.flatMap(keys)), cases=[];
 while(remaining.size&&cases.length<100){
  const row=combinations.reduce((best,current)=>keys(current).filter(k=>remaining.has(k)).length>keys(best).filter(k=>remaining.has(k)).length?current:best);
  keys(row).forEach(pair=>remaining.delete(pair));catalog.mark('pairwise');
  cases.push({requirementId:req.id,requirementRefs:parameters.map(p=>requirements.find(r=>r.field?.name===p.name)?.id).filter(Boolean),
   title:'Tổ hợp cặp '+JSON.stringify(row),steps:['Thiết lập các field theo dữ liệu: '+JSON.stringify(row),'Gửi request hợp lệ cho thao tác trong spec.'],
   expected:catalog.tbd(),expectedResults:[catalog.tbd()],preconditions:[],testData:row,priority:'normal',status:'needs_clarification',
   type:'conditional',needsReview:true,source:'catalog-proposal',evidenceStatus:'proposal',knowledgeRuleIds:[],techniqueId:'pairwise'});
 }
 return cases;
}
QA.Catalog=Catalog;
QA.catalogKey=key;
})(globalThis);
