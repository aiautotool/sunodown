(function(root){
'use strict';
const QA=root.QA5;
class LocalAgent {
 constructor(id,role,execute){
  this.id=id;this.role=role;this.execute=execute;this.capabilities=[id];
  this.inputSchema={type:'object'};this.outputSchema={type:'object'};
  this.budget={iterations:1};this.knowledgeScope='local';this.enabled=true;
 }
}
class Orchestrator {
 constructor(){this.agents=new Map();this.history=[];this.sequence=0;}
 register(agent){
  if(!agent?.id||typeof agent.execute!=='function')throw Error('Agent cần ID và phương thức execute.');
  this.agents.set(agent.id,agent);
 }
 call(id, action, context){
  const agent=this.agents.get(id);
  if(!agent?.enabled)throw Error('Agent không khả dụng: '+id);
  const task={taskId:'TASK-'+(++this.sequence),from:'orchestrator',to:id,action,
   constraints:{maxIterations:1,allowExternalCalls:false}};
  const start=performance.now();
  try{
   const output=agent.execute(task,context);
   if(output&&typeof output.then==='function')throw Error('Pipeline local cần Agent đồng bộ.');
   const record={...task,agent:id,status:'completed',durationMs:performance.now()-start,
    evidence:(output?.evidence??[...(output?.fields??[]),...(output?.requirements??[]),
     ...(output?.businessRules??[]),...(output?.warnings??[])].map(item=>item.source).filter(Boolean)).slice(0,100),
    warnings:output?.warnings?.length??0};
   this.record(record);
   return {...record,result:output};
  }catch(error){
   this.record({...task,agent:id,status:'failed',durationMs:performance.now()-start,error:error.message});
   throw error;
  }
 }
 record(record){this.history.push(record);if(this.history.length>200)this.history.shift();}
}
function caseRequirementIds(testcase){
 return new Set([testcase.requirementId,...testcase.requirementRefs??[]]);
}
function coverage(requirements,cases){
 const byId=new Map(requirements.map(r=>[r.id,[]]));
 for(const c of cases)for(const id of caseRequirementIds(c))byId.get(id)?.push(c.id);
 const matrix=requirements.map(r=>({requirementId:r.id,source:r.source,text:r.text,testcaseIds:byId.get(r.id)}));
 return {total:matrix.length,covered:matrix.filter(r=>r.testcaseIds.length).length,
  missing:matrix.filter(r=>!r.testcaseIds.length),matrix};
}
function verify(model,requirements,cases){
 const req=new Map(requirements.map(r=>[r.id,r])), seen=new Set(), accepted=[], warnings=[];
 const documented=new Set([model.api.successStatus,...model.errorMappings.map(e=>e.status),
  ...model.fields.map(f=>f.status)].filter(Boolean).map(String));
 for(const rule of model.businessRules){
  for(const match of (rule.text+' '+(rule.expected??'')).matchAll(/\bHTTP\s+(\d{3})/gi))documented.add(match[1]);
 }
 for(const c of cases){
  const requirement=req.get(c.requirementId);
  const operation=requirement?.field?.operation??(requirement?.id.startsWith('U-OP-')?requirement.id.slice(5):undefined);
  const localStatus=operation?new Set([...model.fields.filter(f=>f.operation===operation).map(f=>f.status),
   ...model.errorMappings.filter(e=>e.operation===operation).map(e=>e.status),
   ...(model.operations?.find(op=>op.id===operation)?.statuses??[])].filter(Boolean).map(String)):documented;
  let issue;
  if(!requirement||(requirement.field?.required===false&&!requirement.id.startsWith('U-')))issue='Testcase thiếu yêu cầu hoặc thuộc field optional.';
  else if(!c.steps?.length||!c.expected||c.steps.some(step=>!String(step).trim()))issue='Thiếu bước hoặc kết quả.';
  else if([...c.expected.matchAll(/\bHTTP\s+(\d{3})/gi)].some(match=>!localStatus.has(match[1])))issue='Mã HTTP thiếu căn cứ.';
  else if([...c.expected.matchAll(/\bcode\s*=\s*([A-Z][A-Z0-9_]*)/g)].some(match=>
   !model.errorMappings.some(e=>e.code===match[1]&&(!operation||e.operation===operation))&&!requirement.text.includes(match[1])))issue='Error code thiếu căn cứ.';
  const target=requirement?.field;
  if(!issue&&target?.location.startsWith('response')&&c.steps.some(step=>
   /^(dat|bo|thay|xoa) response\.|khoi request/.test(QA.normalize(step)))){
   issue='Testcase chỉnh field response trong request.';
  }
  if(!issue&&target?.location.startsWith('request')&&target.type==='string'&&c.type==='positive'&&typeof c.data==='string'&&
   ((target.minLength!=null&&c.data.length<target.minLength)||(target.maxLength!=null&&c.data.length>target.maxLength)||
   (target.digits&&!/^[0-9]+$/.test(c.data)))){
   issue='Dữ liệu positive vi phạm ràng buộc chuỗi của field.';
  }
  if(!issue&&c.derivation?.kind==='boundary'&&requirement.field){
   const values=QA.boundaryValues(requirement.field).values;
   const accepted=QA.meetsNumeric(requirement.field,c.data);
   if(!values.includes(c.data)||accepted!==c.derivation.accepted||
    (accepted&&!c.expected.startsWith('Đạt ràng buộc số'))||(!accepted&&!c.expected.includes('Từ chối')))issue='Giá trị biên hoặc kỳ vọng không khớp ràng buộc.';
  }
  const decision=requirement?.rule?.decision;
  if(!issue&&decision?.output&&c.reasoning?.bindings){
   try{
    const composed=QA.composeAt(model,decision,c.data);
    const keys=[decision.output,...composed.relations.map(rel=>rel.output)];
    const assertions=c.expected.replace(/\.$/,'').split(/;\s*/);
    if(keys.some(key=>!assertions.includes(key+' = '+composed.context[key])))issue='Kết quả tính toán không khớp dữ liệu spec.';
   }catch(error){issue=error.message;}
  }
  const signature=JSON.stringify([c.requirementId,c.steps,c.expected]);
  if(seen.has(signature))continue;
  seen.add(signature);
  if(issue)warnings.push({requirementId:c.requirementId,source:requirement?.source,message:issue});
  else accepted.push({...c,evidence:requirement.source,agent:requirement.field?'api-contract':'business-reasoning'});
 }
 return {cases:accepted,warnings};
}
function includeCase(testcase,options){
 return (options.includeSuggestions!==false||!testcase.needsReview)&&
  (!options.onlyExplicitExpected||Boolean(testcase.explicitExpected)&&!testcase.needsReview);
}
function select(requirements,cases,options){
 const max=Math.max(1,Math.min(500,Math.floor(Number(options.maxCases)||500)));
 const groups=new Map(requirements.map(r=>[r.id,[]]));
 for(const c of cases)if(includeCase(c,options))groups.get(c.requirementId).push(c);
 for(const list of groups.values())list.sort((a,b)=>Number(a.needsReview)-Number(b.needsReview)||Number(Boolean(b.explicitExpected))-Number(Boolean(a.explicitExpected))||(b.riskScore??0)-(a.riskScore??0));
 const buckets=[...groups.values()], selected=[];
 for(let round=0;selected.length<max&&buckets.some(bucket=>bucket[round]);round++){
  for(const bucket of buckets){
   if(bucket[round])selected.push(bucket[round]);
   if(selected.length>=max)break;
  }
 }
 return selected.map((c,i)=>({...c,...(options.onlyExplicitExpected?
  {expected:c.explicitExpected,expectedResults:[c.explicitExpected]}:{}),
  id:'TC-'+String(i+1).padStart(3,'0'),yesNo:''}));
}

/* Universal API scenario planner — independent of API names and business domains. */
QA.universalCases=function(model){
 const requirements=[],cases=[],warnings=[];
 const fmt=v=>JSON.stringify(v);
 const ops=model.operations?.length?model.operations:[{id:[model.api.method,model.api.endpoint].filter(Boolean).join(' '),statuses:model.api.successStatus?[model.api.successStatus]:[]}];
 const add=(req,title,steps,expected,type='negative',meta={})=>cases.push({requirementId:req.id,title,steps,expected,type,source:'spec',...meta});
 const register=(id,text,source,field)=>{const req={id,text,source,field,features:['universal',field?.type??'operation']};requirements.push(req);return req;};
 for(const f of model.fields){
  const request=f.location.startsWith('request'),route=f.operation||ops[0]?.id||'API trong spec';
  const req=register('U-'+f.id,'Kiểm thử mở rộng · '+f.location+' · '+f.name,f.source,f);
  const send=v=>['Chuẩn bị request thỏa các điều kiện còn lại của '+route+'.','Đặt '+f.location+' '+f.name+' = '+fmt(v)+'; gửi request và kiểm tra phản hồi.'];
  const observe=what=>['Gửi request hợp lệ tới '+route+'.','Nếu '+f.name+' xuất hiện trong '+f.location+', kiểm tra '+what+'.'];
  const check=(title,v,expected,type='negative')=>add(req,title,send(v),expected,type,{data:v,testData:{field:f.name,value:v},reasoning:{kind:'schema-constraint'}});
  if(request&&f.required===false){
   add(req,'Bỏ field không bắt buộc '+f.name,['Chuẩn bị request hợp lệ tới '+route+'.','Bỏ key '+f.name+' khỏi '+f.location+' và gửi request.'],'Không vi phạm khai báo Required của '+f.name+'; kiểm tra điều kiện nghiệp vụ khác nếu có.','positive',{reasoning:{kind:'optional-omission'}});
   if(f.nullable===false)check('Optional nhưng không nullable',null,'Giá trị null vi phạm nullable của '+f.name+'.');
   if(f.nullable===true)check('Optional cho phép null',null,'Không vi phạm nullable của '+f.name+'.','positive');
   if(f.type)check('Sai kiểu khi field optional được gửi',f.type==='string'?123:'__INVALID_TYPE__','Dữ liệu vi phạm kiểu '+f.type+' của '+f.name+'.');
   if(f.enum?.length){for(const value of f.enum.slice(0,8))check('Optional với giá trị '+fmt(value),value,'Giá trị thuộc tập enum của '+f.name+'.','positive');}
   if(['number','integer'].includes(f.type))for(const v of QA.boundaryValues(f).values)check('Biên optional '+v,v,QA.meetsNumeric(f,v)?'Đạt giới hạn số của '+f.name+'.':'Vi phạm giới hạn số của '+f.name+'.','boundary');
  }
  if(request&&f.type==='integer')check('Số thập phân thay cho integer',1.5,'Giá trị 1.5 vi phạm kiểu integer của '+f.name+'.');
  if(request&&f.type==='boolean'){
   for(const v of [true,false])if(!f.enum||f.enum.includes(v))check('Boolean '+v,v,'Giá trị đúng kiểu boolean của '+f.name+'.','positive');
   check('Boolean dạng chuỗi','true','Giá trị chuỗi không đúng kiểu boolean của '+f.name+'.');
  }
  if(request&&f.type==='string'){
   if(f.minLength>0)check('Chuỗi rỗng vi phạm độ dài','', 'Độ dài 0 nhỏ hơn minLength '+f.minLength+' của '+f.name+'.');
   if(f.required===false&&(f.minLength!=null||f.maxLength!=null))for(const n of QA.boundaryValues({type:'integer',minimum:f.minLength,maximum:f.maxLength}).values.filter(n=>n>=0&&n<=1000)){
    check('Biên độ dài optional '+n,'x'.repeat(n),n>=(f.minLength??0)&&n<=(f.maxLength??Infinity)?'Đạt giới hạn độ dài của '+f.name+'.':'Vi phạm giới hạn độ dài của '+f.name+'.','boundary');
   }
   if(f.pattern)add(req,'Kiểm tra mẫu regex '+f.name,['Chuẩn bị hai chuỗi đã đối chiếu với pattern '+f.pattern+'; một khớp, một không khớp.','Gửi từng request tới '+route+'.'],'Chuỗi khớp pattern đạt ràng buộc pattern; chuỗi không khớp vi phạm.','validation',{reasoning:{kind:'pattern'}});
  }
  if(request&&f.type==='array'){
   for(const n of QA.boundaryValues({type:'integer',minimum:f.minItems,maximum:f.maxItems}).values.filter(n=>n>=0&&n<=10000))add(req,'Số phần tử '+n,['Tạo '+f.name+' gồm '+n+' phần tử đúng schema con.','Gửi request tới '+route+'.'],n>=(f.minItems??0)&&n<=(f.maxItems??Infinity)?'Đạt giới hạn số phần tử.':'Vi phạm giới hạn số phần tử.','boundary',{testData:{itemCount:n}});
   if(f.uniqueItems===true)add(req,'Mảng chứa phần tử trùng',['Chuẩn bị hai phần tử giống nhau, các điều kiện khác hợp lệ.','Gửi '+f.name+' tới '+route+'.'],'Vi phạm uniqueItems của '+f.name+'.','negative');
  }
  if(request&&f.type==='object'&&f.additionalProperties===false)add(req,'Thuộc tính ngoài schema',['Thêm một key chưa khai báo vào '+f.name+'.','Gửi request tới '+route+'.'],'Vi phạm additionalProperties=false của '+f.name+'.','negative');
  if(!request&&f.required===false&&f.type)add(req,'Kiểm tra field response optional khi xuất hiện',observe('kiểu '+f.type),'Nếu xuất hiện, '+f.name+' phải có kiểu '+f.type+'; việc vắng mặt không vi phạm Required.','positive');
  if(!request&&f.type==='array'&&(f.minItems!=null||f.maxItems!=null))add(req,'Giới hạn kích thước mảng phản hồi',observe('số phần tử'),'Số phần tử của '+f.name+' nằm trong ['+(f.minItems??0)+', '+(f.maxItems??'không giới hạn khai báo')+'].','boundary');
  if(!cases.some(c=>c.requirementId===req.id))requirements.pop();
 }
 for(const op of ops.filter(x=>x.id)){
  const req=register('U-OP-'+op.id,'Contract thao tác · '+op.id,op.source??model.fields.find(f=>f.operation===op.id)?.source);
  const statuses=op.statuses??[];
  for(const status of statuses.filter(n=>n>=200&&n<300))add(req,'Luồng phản hồi thành công '+status,['Chuẩn bị fixture thỏa tất cả điều kiện cho phản hồi '+status+' theo spec.','Thực hiện '+op.id+' và ghi nhận phản hồi.'],'HTTP '+status+' khi điều kiện thành công tương ứng được đáp ứng.','positive',{explicitExpected:'HTTP '+status,needsReview:statuses.filter(n=>n>=200&&n<300).length>1});
  for(const error of model.errorMappings.filter(e=>!e.operation||e.operation===op.id)){
   if(!error.condition)continue;
   add(req,'Kịch bản lỗi '+error.status+(error.code?' '+error.code:''),['Thiết lập điều kiện lỗi được ghi trong spec: '+error.condition+'.','Thực hiện '+op.id+'; ghi nhận status và nội dung lỗi.'],'HTTP '+error.status+(error.code?', code = '+error.code:'')+' khi đúng điều kiện đã nêu.','negative',{needsReview:true,testData:{condition:error.condition},reasoning:{kind:'documented-error'}});
  }
  const groups=[
   ['Xác thực và phân quyền','Thử tài khoản không có quyền hoặc thiếu thông tin xác thực trên môi trường QA.','permission'],
   ['Timeout và retry','Mô phỏng mất phản hồi hoặc timeout rồi thử lại theo chính sách được duyệt.','integration'],
   ['Tính nhất quán dữ liệu','Đối chiếu dữ liệu trước và sau thao tác và sau khi lỗi.','integration'],
   ['Định dạng request','Gửi request sai định dạng hoặc Content-Type không được hỗ trợ.','validation'],
   ['Hiệu năng','Đo thời gian phản hồi và tỷ lệ lỗi với tải đã được QA thống nhất.','performance']
  ];
  for(const [title,step,type] of groups)add(req,title,['Chuẩn bị môi trường kiểm thử và fixture cho '+op.id+'.',step],'TBD — cần xác nhận chính sách và kết quả mong muốn của thao tác; không tự gán mã HTTP.',type,{needsReview:true,source:'universal-proposal'});
  if(!['GET','HEAD','OPTIONS'].includes(op.method))add(req,'Gửi đồng thời và chống tác dụng phụ trùng',['Chuẩn bị hai request tương đương trên môi trường QA.','Gửi đồng thời tới '+op.id+'; đối chiếu số lần cập nhật dữ liệu.'],'TBD — xác nhận yêu cầu idempotency và concurrency trước khi đánh giá.', 'integration',{needsReview:true,source:'universal-proposal'});
 }
 return {requirements,cases,warnings};
};


/* Deterministic bounded pairwise covering array, with explicit exclusions. */
QA.autoPairwise=function(model,limit=120){
 const requirements=[],cases=[],warnings=[],plans=[];
 const missing={omit:true};
 const valueKey=v=>JSON.stringify(v);
 const primitive=v=>v===null||['string','number','boolean'].includes(typeof v);
 const domains=f=>{
  let values=[];
  if(f.enum?.length)values=f.enum.filter(primitive);
  else if(f.type==='boolean')values=[false,true];
  else if(['integer','number'].includes(f.type)){
   values=QA.boundaryValues(f).values.filter(v=>Number.isFinite(v)&&QA.meetsNumeric(f,v)&&(f.type!=='integer'||Number.isInteger(v)));
   for(const v of [f.defaultValue,0,1])if(Number.isFinite(v)&&QA.meetsNumeric(f,v)&&(f.type!=='integer'||Number.isInteger(v)))values.push(v);
  }else if(f.type==='string'&&!f.pattern&&!f.format&&!f.digits){
   const min=f.minLength??0,max=f.maxLength??Math.max(8,min);
   for(const n of [Math.max(1,min),Math.max(2,min),max])if(n>=min&&n<=max&&n<=64)values.push('x'.repeat(n));
  }
  if(f.nullable===true)values.push(null);
  if(f.required===false)values.push(missing);
  return [...new Map(values.map(v=>[valueKey(v),v])).values()].slice(0,8);
 };
 const groups=new Map();
 for(const f of model.fields.filter(f=>f.location.startsWith('request')&&f.required!=null&&!f.name.includes('.')&&!f.name.includes('[]'))){
  const operation=f.operation||[model.api.method,model.api.endpoint].filter(Boolean).join(' ')||'API trong spec';
  if(!groups.has(operation))groups.set(operation,[]);
  const values=domains(f);if(values.length>=2)groups.get(operation).push({f,values});
 }
 for(const [operation,all] of groups){
  if(all.length<2)continue;
  const params=all.slice(0,12),source=params[0].f.source;
  const names=new Map();for(const {f} of params)names.set(f.name,(names.get(f.name)??0)+1);
  const index=name=>names.get(name)===1?params.findIndex(p=>p.f.name===name):-1;
  const excluded=(model.testDesign?.pairwise?.exclude??[]).filter(x=>x&&typeof x==='object'&&Object.keys(x).length&&Object.keys(x).every(k=>index(k)>=0));
  const omitted=v=>v===missing;
  function valid(row){
   for(const ex of excluded)if(Object.entries(ex).every(([k,v])=>{const i=index(k);return row[i]!==undefined&&!omitted(row[i])&&valueKey(row[i])===valueKey(v)}))return false;
   for(const rule of model.businessRules??[]){
    if(rule.concept!=='conditional-required'||!rule.guard)continue;
    const a=index(rule.guard.field),b=index(rule.entity);
    if(a>=0&&b>=0&&row[a]!==undefined&&row[b]!==undefined&&String(row[a])===String(rule.guard.value)&&omitted(row[b]))return false;
   }
   return true;
  }
  const key=(i,a,j,b)=>[i,a,j,b].join(':');
  const pairs=new Map();
  for(let i=0;i<params.length;i++)for(let j=i+1;j<params.length;j++)
   for(let a=0;a<params[i].values.length;a++)for(let b=0;b<params[j].values.length;b++){
    const row=Array(params.length);row[i]=params[i].values[a];row[j]=params[j].values[b];
    if(valid(row))pairs.set(key(i,a,j,b),[i,a,j,b]);
   }
  const remaining=new Set(pairs.keys()), rows=[], blocked=new Set();
  const keys=row=>params.flatMap((p,i)=>params.slice(i+1).map((q,k)=>key(i,p.values.indexOf(row[i]),i+k+1,q.values.indexOf(row[i+k+1]))));
  function complete(seed){
   const row=Array(params.length);const [i,a,j,b]=seed;row[i]=params[i].values[a];row[j]=params[j].values[b];
   let budget=2000;
   function fill(){
    if(--budget<0)return false;
    const pos=params.findIndex((_,k)=>row[k]===undefined);if(pos<0)return valid(row);
    const ranked=params[pos].values.map((v,vi)=>({v,vi,score:params.reduce((sum,p,k)=>{
     if(row[k]===undefined||k===pos)return sum;
     const other=p.values.indexOf(row[k]);return sum+Number(remaining.has(k<pos?key(k,other,pos,vi):key(pos,vi,k,other)));
    },0)})).sort((a,b)=>b.score-a.score||a.vi-b.vi);
    for(const {v} of ranked){row[pos]=v;if(valid(row)&&fill())return true;row[pos]=undefined;}
    return false;
   }
   return fill()?row:null;
  }
  while(remaining.size&&rows.length<limit){
   const first=remaining.values().next().value;const row=complete(pairs.get(first));
   if(!row){blocked.add(first);remaining.delete(first);continue;}
   const covered=keys(row).filter(k=>pairs.has(k));covered.forEach(k=>remaining.delete(k));
   rows.push({row,covered});
  }
  const id='U-MATRIX-'+operation;
  const req={id,text:'Ma trận tổ hợp Pairwise · '+operation,source,features:['pairwise','universal']};
  requirements.push(req);
  for(const {row,covered} of rows){
   const assignments=params.map(({f},i)=>({field:f.name,location:f.location,...(omitted(row[i])?{omit:true}:{value:row[i]})}));
   const description=assignments.map(a=>a.location+' '+a.field+' = '+(a.omit?'[không gửi]':JSON.stringify(a.value))).join('; ');
   cases.push({requirementId:id,title:'Tổ hợp '+(cases.filter(c=>c.requirementId===id).length+1),steps:['Chuẩn bị fixture cho '+operation+'; bổ sung các field bắt buộc ngoài ma trận.','Thiết lập '+description+'.','Gửi request và kiểm tra phản hồi theo nghiệp vụ.'],expected:'TBD — tổ hợp không vi phạm các điều kiện loại trừ đã xử lý; cần xác nhận kết quả nghiệp vụ và mã HTTP.',type:'conditional',needsReview:true,source:'universal-pairwise',techniqueId:'pairwise',testData:{assignments},pairwise:{planId:id,keys:covered},requirementRefs:[id]});
  }
  plans.push({id,operation,fields:params.map(({f,values})=>({name:f.name,location:f.location,levels:values.length})),totalPairs:pairs.size,generatedPairs:new Set(rows.flatMap(r=>r.covered)).size,unresolvedPairs:blocked.size,rows:rows.length,truncatedFields:Math.max(0,all.length-params.length)});
  if(remaining.size||blocked.size||all.length>params.length)warnings.push({source,message:'Pairwise '+operation+': còn '+(remaining.size+blocked.size)+' cặp chưa phủ/xác định; '+Math.max(0,all.length-params.length)+' field vượt giới hạn.'});
 }
 return {requirements,cases,warnings,plans};
};
QA.pairwiseReport=function(plans,cases){
 return (plans??[]).map(plan=>{
  const selected=cases.filter(c=>c.pairwise?.planId===plan.id);
  const covered=new Set(selected.flatMap(c=>c.pairwise.keys)).size;
  return {...plan,selectedRows:selected.length,coveredPairs:covered,coverage:plan.totalPairs?covered/plan.totalPairs:0};
 });
};


/* Advanced API planning: bounded, local, three-valued evidence checks. */
QA.advancedPlan=function(spec,model,knowledge){
 const requirements=[],cases=[],warnings=[],payloads=[],links=[],reviews=[],learning=[];
 const own=(o,k)=>Object.hasOwn(o??{},k);
 const safe=k=>!['__proto__','prototype','constructor'].includes(k);
 const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const doc=typeof spec==='object'?spec:(/^\s*\{/.test(spec)?JSON.parse(spec):null);
 const resolve=(s,depth=0)=>{if(!s?.$ref)return s??{};if(depth>10||!s.$ref.startsWith('#/'))throw Error('Reference không hỗ trợ: '+s.$ref);const v=s.$ref.slice(2).split('/').reduce((o,k)=>o?.[k.replace(/~1/g,'/').replace(/~0/g,'~')],doc);if(!v)throw Error('Reference không tồn tại');return resolve(v,depth+1);};
 const warn=(source,message)=>warnings.push({source,message});
 const issue=(path,message)=>path+': '+message;
 // null means unsupported or unknown, never counts as proven valid.
 function validate(raw,v,path=String.fromCharCode(36),depth=0){
  if(depth>12)return {errors:[],unknown:[issue(path,'schema quá sâu')]};
  let s;try{s=resolve(raw)}catch(e){return {errors:[],unknown:[issue(path,e.message)]};}
  const errors=[],unknown=[],merge=r=>{errors.push(...r.errors);unknown.push(...r.unknown);};
  if(s===false)return {errors:[issue(path,'schema false')],unknown};
  if(s===true)return {errors,unknown};
  if(v===null&&(s.nullable===true||s['x-nullable']===true))return {errors,unknown};
  const types=Array.isArray(s.type)?s.type:[s.type].filter(Boolean);
  const type=t=>t==='null'?v===null:t==='array'?Array.isArray(v):t==='object'?v!==null&&typeof v==='object'&&!Array.isArray(v):t==='integer'?Number.isInteger(v):t==='number'?typeof v==='number'&&Number.isFinite(v):typeof v===t;
  if(types.length&&!types.some(type))errors.push(issue(path,'sai kiểu '+types.join('/')));
  if(own(s,'const')&&!eq(v,s.const))errors.push(issue(path,'không khớp const'));
  if(Array.isArray(s.enum)&&!s.enum.some(x=>eq(x,v)))errors.push(issue(path,'ngoài enum'));
  if(typeof v==='number'){
   const lo=typeof s.exclusiveMinimum==='number'?s.exclusiveMinimum:s.minimum,hi=typeof s.exclusiveMaximum==='number'?s.exclusiveMaximum:s.maximum;
   if(lo!=null&&(v<lo||(v===lo&&(typeof s.exclusiveMinimum==='number'||s.exclusiveMinimum===true))))errors.push(issue(path,'vi phạm minimum'));
   if(hi!=null&&(v>hi||(v===hi&&(typeof s.exclusiveMaximum==='number'||s.exclusiveMaximum===true))))errors.push(issue(path,'vi phạm maximum'));
   if(s.multipleOf>0&&Math.abs(v/s.multipleOf-Math.round(v/s.multipleOf))>1e-8)errors.push(issue(path,'vi phạm multipleOf'));
  }
  if(typeof v==='string'){
   const n=[...v].length;if(n<(s.minLength??0)||n>(s.maxLength??Infinity))errors.push(issue(path,'vi phạm độ dài'));
   if(s.pattern)unknown.push(issue(path,'pattern cần xác minh an toàn'));
   if(s.format)unknown.push(issue(path,'format '+s.format+' cần xác minh'));
  }
  if(Array.isArray(v)){
   if(v.length<(s.minItems??0)||v.length>(s.maxItems??Infinity))errors.push(issue(path,'vi phạm số phần tử'));
   if(s.uniqueItems&&new Set(v.map(x=>JSON.stringify(x))).size!==v.length)errors.push(issue(path,'vi phạm uniqueItems'));
   if(s.items)for(let i=0;i<Math.min(v.length,100);i++)merge(validate(s.items,v[i],path+'['+i+']',depth+1));
   if(v.length>100)unknown.push(issue(path,'chưa kiểm hết phần tử'));
  }
  if(v&&typeof v==='object'&&!Array.isArray(v)){
   for(const k of s.required??[])if(!own(v,k))errors.push(issue(path,'thiếu '+k));
   for(const [k,x] of Object.entries(v)){
    if(own(s.properties,k))merge(validate(s.properties[k],x,path+'.'+k,depth+1));
    else if(s.additionalProperties===false)errors.push(issue(path,'thuộc tính ngoài schema '+k));
    else if(s.additionalProperties&&typeof s.additionalProperties==='object')merge(validate(s.additionalProperties,x,path+'.'+k,depth+1));
   }
  }
  for(const kind of ['allOf','oneOf','anyOf'])if(Array.isArray(s[kind])){
   const branches=s[kind].map(b=>validate(b,v,path,depth+1));
   if(kind==='allOf')branches.forEach(merge);
   else {const yes=branches.filter(b=>!b.errors.length&&!b.unknown.length).length,maybe=branches.filter(b=>!b.errors.length&&b.unknown.length).length;
    if(kind==='oneOf'&&(yes>1||yes+maybe===0)||kind==='anyOf'&&yes+maybe===0)errors.push(issue(path,'không thỏa '+kind));
    else if(kind==='oneOf'&&(yes!==1||maybe>0)||kind==='anyOf'&&yes===0)unknown.push(issue(path,'chưa xác định '+kind));
   }
  }
  for(const k of ['not','if','then','else','dependentSchemas','dependentRequired','contains','prefixItems','patternProperties','unevaluatedProperties','minProperties','maxProperties'])if(own(s,k))unknown.push(issue(path,'chưa xử lý '+k));
  return {errors,unknown};
 }
 function sample(raw,depth=0){
  if(depth>10)return undefined;
  const s=resolve(raw);
  if(s===false)return undefined;
  for(const k of ['example','default','const'])if(own(s,k))return s[k];
  if(s.enum?.length)return s.enum[0];
  if(s.allOf||s.oneOf||s.anyOf){
   const base={...s};delete base.allOf;delete base.oneOf;delete base.anyOf;
   const initial=sample(base,depth+1);
   const combine=(a,b)=>a&&b&&typeof a==='object'&&typeof b==='object'&&!Array.isArray(a)&&!Array.isArray(b)?{...a,...b}:b===undefined?a:b;
   let candidate=initial;
   for(const b of s.allOf??[])candidate=combine(candidate,sample(b,depth+1));
   for(const kind of ['oneOf','anyOf'])if(s[kind]?.length){const options=s[kind].map(b=>combine(candidate,sample(b,depth+1)));candidate=options.find(v=>v!==undefined&&!validate(s,v).errors.length)??options[0];}
   return candidate;
  }
  const t=Array.isArray(s.type)?s.type.find(x=>x!=='null'):s.type;
  if(t==='object'||s.properties){const o={};for(const k of s.required??[]){if(!safe(k))continue;const child=resolve(s.properties?.[k]);if(child.readOnly===true)continue;const v=sample(child,depth+1);if(v!==undefined)o[k]=v;}return o;}
  if(t==='array'){const n=Math.max(0,s.minItems??0);if(n>20)return undefined;const v=sample(s.items,depth+1);return n&&v===undefined?undefined:Array.from({length:n},()=>v);}
  if(t==='boolean')return true;
  if(t==='integer'||t==='number'){
   const lo=typeof s.exclusiveMinimum==='number'?s.exclusiveMinimum:s.minimum,hi=typeof s.exclusiveMaximum==='number'?s.exclusiveMaximum:s.maximum;
   const step=s.multipleOf??(t==='integer'?1:0.01);
   let v=lo??(hi!=null?Math.min(0,hi):0);if(lo!=null&&(s.exclusiveMinimum===true||typeof s.exclusiveMinimum==='number'))v+=step;
   if(t==='integer')v=Math.ceil(v);if(s.multipleOf>0)v=Math.ceil(v/s.multipleOf)*s.multipleOf;
   return Number.isFinite(v)?v:undefined;
  }
  if(t==='string'){const n=Math.max(1,s.minLength??0);if(n>256)return undefined;return 'x'.repeat(Math.min(n,s.maxLength??n));}
  if(t==='null'||s.nullable===true)return null;
  return undefined;
 }
 function variants(raw){
  const s=resolve(raw),result=[{label:'baseline',value:sample(s)}];
  for(const kind of ['oneOf','anyOf','allOf'])if(s[kind]?.length){
   if(kind==='allOf'){result.push({label:'allOf combined',value:sample(s)});continue;}
   const base={...s};delete base[kind];const seed=sample(base);
   for(const [i,b] of s[kind].slice(0,12).entries()){
    const v=sample(b),value=seed&&v&&typeof seed==='object'&&typeof v==='object'&&!Array.isArray(seed)&&!Array.isArray(v)?{...seed,...v}:v;
    result.push({label:kind+' branch '+(i+1),value});
   }
  }
  return result;
 }
 const add=(id,text,source,rows)=>{if(!rows.length)return;requirements.push({id,text,source,features:['advanced']});for(const row of rows)cases.push({requirementId:id,source:'advanced-plan',type:'conditional',needsReview:true,...row});};
 const opMap=new Map();
 for(const [path,item] of Object.entries(doc?.paths??{}))for(const [method,op] of Object.entries(item)){
  if(!/^(get|post|put|patch|delete|head|options|trace)$/.test(method))continue;
  const id=method.toUpperCase()+' '+path,source={pointer:'/paths/'+path.replaceAll('~','~0').replaceAll('/','~1')+'/'+method};
  opMap.set(id,{op,item,source});
  const body=resolve(op.requestBody),schema=body.content?.['application/json']?.schema??[...(item.parameters??[]),...(op.parameters??[])].map(x=>resolve(x)).find(x=>x.in==='body')?.schema;
  const params={},unresolved=[];
  for(const p of [...(item.parameters??[]),...(op.parameters??[])].map(x=>resolve(x))){
   if(!['path','query','header','cookie'].includes(p.in)||!(p.required||p.in==='path')||!safe(p.name))continue;
   const schema=p.schema??p,v=sample(schema);if(v===undefined){unresolved.push(p.in+' '+p.name);continue;}
   (params[p.in]??={})[p.name]=v;const r=validate(schema,v,p.name);unresolved.push(...r.errors,...r.unknown);
  }
  const rows=[];
  for(const candidate of schema?variants(schema):[{label:'parameters only',value:undefined}]){
   const verdict=schema?validate(schema,candidate.value):{errors:[],unknown:[]};
   const request={method:method.toUpperCase(),path,parameters:params,...(candidate.value!==undefined?{body:candidate.value}:{})};
   const issues=[...unresolved,...verdict.errors,...verdict.unknown];if(schema&&candidate.value===undefined)issues.push('Không sinh được body');
   const entry={operation:id,variant:candidate.label,request,schemaStatus:verdict.errors.length?'invalid':issues.length?'unknown':'checked',issues};
   payloads.push(entry);
   rows.push({title:'Payload '+candidate.label,steps:['Chuẩn bị fixture và thông tin xác thực thực tế theo spec.','Kiểm tra request mẫu: '+JSON.stringify(request)+'.','Thực hiện '+id+' trên môi trường QA sau khi xác nhận dữ liệu.'],expected:issues.length?'TBD — request mẫu cần sửa hoặc xác minh: '+issues.slice(0,5).join('; '):'Đạt các ràng buộc schema đã kiểm tra; kết quả nghiệp vụ và HTTP cần xác nhận.',testData:request,advancedKind:'payload'});
  }
  add('U-PAYLOAD-'+id,'Request payload · '+id,source,rows);
 }
 // Explicit OpenAPI Link Objects only; same-name field candidates are separate hypotheses.
 for(const [from,{op,source}] of opMap)for(const [status,raw] of Object.entries(op.responses??{})){
  const response=resolve(raw);
  for(const [name,linkRaw] of Object.entries(response.links??{})){
   const link=resolve(linkRaw);const targets=[...opMap].filter(([id,t])=>link.operationId&&t.op.operationId===link.operationId||link.operationRef&&('#'+t.source.pointer)===link.operationRef);
   if(targets.length!==1){warn(source,'Link '+name+' chưa xác định được đích duy nhất.');continue;}
   const to=targets[0][0];links.push({from,to,status,name,bindings:link.parameters??{},requestBody:link.requestBody,evidence:'explicit',source});
  }
 }
 for(const a of model.fields.filter(x=>x.location.startsWith('response')&&x.operation))for(const b of model.fields.filter(x=>x.location.startsWith('request')&&x.operation&&x.operation!==a.operation)){
  if(links.length>=100)break;
  if(a.name!==b.name||!a.type||a.type!==b.type||!/(id|token|key|code)$/i.test(a.name)||links.some(x=>x.from===a.operation&&x.to===b.operation))continue;
  links.push({from:a.operation,to:b.operation,bindings:{[b.name]:a.name},evidence:'hypothesis',source:a.source});
 }
 const walk=(chain,edges)=>{
  if(edges.length>=3)return;
  for(const edge of links.filter(x=>x.evidence==='explicit'&&x.from===chain.at(-1)&&!chain.includes(x.to))){
   const next=[...chain,edge.to],path=[...edges,edge];
   if(reviews.length>=60)return;
   reviews.push({chain:next,edges:path});walk(next,path);
  }
 };
 for(const id of opMap.keys())walk([id],[]);
 for(const [i,flow] of reviews.entries())add('U-FLOW-'+i,'Chuỗi API · '+flow.chain.join(' → '),flow.edges[0].source,[{title:'Kiểm thử chuỗi API',steps:flow.edges.map(x=>'Gọi '+x.from+'; lấy dữ liệu theo Link '+x.name+' ('+JSON.stringify(x.bindings)+'); truyền vào '+x.to+'.'),expected:'TBD — đối chiếu kết quả từng bước với contract và trạng thái nghiệp vụ; chưa thực thi API.',testData:flow,advancedKind:'dependency'}]);
 // Evaluate parsed Boolean conditions against generated concrete request bodies, preserving unknowns.
 const businessChecks=[];
 for(const payload of payloads.filter(p=>p.request.body&&typeof p.request.body==='object'&&!Array.isArray(p.request.body))){
  for(const rule of model.businessRules.filter(r=>r.logic&&!r.conflict)){
   if(rule.operation&&rule.operation!==payload.operation)continue;
   const data=payload.request.body,truth=QA.evaluateCondition?.(rule.logic.condition,data),exception=rule.logic.unless?QA.evaluateCondition?.(rule.logic.unless,data):false;
   const branch=truth===undefined||exception===undefined?'unknown':exception?'exception':truth?'then':'else';
   const action=branch==='then'?rule.logic.then:branch==='else'?rule.logic.else:null;
   const outcome=action?.kind==='required'?(own(data,action.field)?'present':'missing'):null;
   businessChecks.push({operation:payload.operation,variant:payload.variant,ruleId:rule.id,branch,outcome,source:rule.source});
  }
 }
 // Reuse only approved real QA examples with exact requirement and revision/operation scope.
 for(const req of [...model.fields.map(x=>({id:x.id,text:x.location+' · '+x.name,operation:x.operation,source:x.source})),...model.businessRules.map(x=>({id:x.id,text:x.text,operation:x.operation,source:x.source}))]){
  for(const entry of knowledge?.approvedCases(req.text,{revision:model.revision,operation:req.operation})??[]){
   if(entry.kind!=='testcase-feedback'||entry.sourceRef?.revision!==model.revision||entry.sourceRef?.operation!==(req.operation??null))continue;
   const rows=(entry.testcases??[]).slice(0,10).filter(x=>x.steps?.length&&x.expected).map(x=>({...x,needsReview:true,source:'advanced-learned',title:'QA đã duyệt · '+x.title,advancedKind:'learning',supportingEvidence:[entry.sourceRef]}));
   if(rows.length){add('U-LEARN-'+req.id+'-'+entry.id,'Tái sử dụng QA · '+req.text,req.source,rows);learning.push({requirement:req.id,entryId:entry.id,count:rows.length});}
  }
 }
 return {requirements,cases,warnings,advanced:{payloads,links,chains:reviews,businessChecks,learning}};
};
QA.advancedAudit=function(requirements,candidates,verified,selected){
 const signatures=new Map(),duplicates=[];
 for(const c of candidates){const key=JSON.stringify([c.requirementId,c.steps?.map(s=>QA.normalize(s)),QA.normalize(c.expected)]);if(signatures.has(key))duplicates.push({requirementId:c.requirementId,title:c.title});else signatures.set(key,c.title);}
 const covered=new Set(selected.flatMap(c=>[c.requirementId,...c.requirementRefs??[]]));
 return {duplicates,criticWarnings:verified.warnings,missing:requirements.filter(r=>!covered.has(r.id)).map(r=>({id:r.id,text:r.text})),reviewRequired:selected.filter(c=>c.needsReview).length};
};


QA.routeChatAction=function(question,agent='general'){
 const q=QA.normalize(question).replace(/\btest\s*cas(?:e|t)s?\b/g,'testcase').replace(/\btest\s*case\b/g,'testcase');
 const has=re=>re.test(q);
 if(has(/\b(?:ve|tao|sinh|hien thi|show|draw)\b/)&&has(/\b(?:so do|luong|flowchart|diagram|flow)\b/))return 'diagram';
 if(has(/\b(?:khong|dung|chua)\s+(?:can\s+)?(?:sinh|tao|generate|viet)\b/))return 'answer';
 if(has(/\b(?:sinh|tao|viet|generate|create|build|gen|lap|thiet ke|cho toi|cho minh|lam)\s+(?:\S+\s+){0,5}(?:testcase|ca kiem thu|kich ban kiem thu|bo test)\b/)&&!has(/\b(?:bao nhieu|tai sao|vi sao|cach|how many|da sinh|la gi)\b/))return 'generate';
 if(has(/\b(?:sinh lai|tao lai|regenerate)\b/))return 'generate';
 if(has(/\b(?:payload|request mau|request body mau)\b/)&&has(/\b(?:tao|sinh|xem|cho|generate|show)\b/))return 'payload';
 if(has(/\b(?:chuoi api|api phu thuoc|dependency|dependencies)\b/))return 'dependency';
 if(has(/\b(?:review|danh gia|kiem tra|phan tich)\b/)&&has(/\b(?:coverage|testcase|do bao phu|chat luong|trung lap)\b/))return 'review';
 if(has(/\b(?:phan tich|doc|tom tat|analyze|summarize)\s+(?:\S+\s+){0,2}(?:spec|dac ta|tai lieu)\b/))return 'analyze';
 if(agent==='qa'&&has(/^(?:bat dau|thuc hien|lam di|tiep tuc|ok|start)$/))return 'generate';
 if(agent==='critic'&&has(/^(?:bat dau|thuc hien|lam di|review|kiem tra)$/))return 'review';
 return 'answer';
};


/* Evidence-based visual diagrams. Each business rule is independent unless sequence is explicit. */
QA.logicDiagrams=function(model,advanced){
 const diagrams=[];
 const source=s=>s?.line?'Dòng '+s.line:s?.pointer??'';
 const fmt=(n,depth=0)=>{
  if(!n||depth>12)return '?';
  if(Object.hasOwn(n,'field'))return n.field;
  if(Object.hasOwn(n,'value'))return JSON.stringify(n.value);
  const args=n.args??[],op={and:'AND',or:'OR',eq:'=',neq:'≠',gt:'>',gte:'≥',lt:'<',lte:'≤'}[n.op]??n.op;
  return n.op==='not'?'NOT ('+fmt(args[0],depth+1)+')':'('+args.map(a=>fmt(a,depth+1)).join(' '+op+' ')+')';
 };
 const make=(id,title,kind,ref)=>({id,title,kind,source:source(ref),nodes:[],edges:[]});
 const node=(d,id,label,type='process',col=1,row=0,ref)=>{d.nodes.push({id,label:String(label),type,col,row,source:source(ref)});return id;};
 const edge=(d,from,to,label='',style='solid')=>d.edges.push({from,to,label,style});
 const ops=model.operations?.length?model.operations:[{id:[model.api?.method,model.api?.endpoint].filter(Boolean).join(' ')||'API trong đặc tả',source:null,statuses:model.api?.successStatus?[model.api.successStatus]:[]}];
 for(const op of ops){
  const d=make('op-'+diagrams.length,op.id,'api',op.source);
  const fields=model.fields.filter(f=>!f.operation||f.operation===op.id),req=fields.filter(f=>f.location.startsWith('request')),res=fields.filter(f=>f.location.startsWith('response'));
  const errors=model.errorMappings.filter(e=>!e.operation||e.operation===op.id);
  node(d,'start','Bắt đầu','terminal',1,0);node(d,'request',op.id+'\n'+(req.length?req.slice(0,8).map(f=>f.name+(f.required?' *':'')).join(', '):'Request theo spec'),'process',1,1,op.source);
  edge(d,'start','request');
  node(d,'check','Kiểm tra contract / điều kiện nghiệp vụ','decision',1,2);
  edge(d,'request','check');
  node(d,'success',(op.statuses??[]).filter(s=>s>=200&&s<300).map(s=>'HTTP '+s).join(', ')||'Phản hồi theo contract','process',0,3);
  edge(d,'check','success','Đạt điều kiện');
  node(d,'response',res.length?'Response: '+res.slice(0,8).map(f=>f.name).join(', '):'Đối chiếu kết quả với spec','process',0,4);edge(d,'success','response');
  node(d,'error',errors.length?errors.slice(0,6).map(e=>'HTTP '+e.status+(e.code?' · '+e.code:'')+(e.condition?'\n'+e.condition:'')).join('\n'):'Chưa khai báo kết quả lỗi','unknown',2,3);
  edge(d,'check','error','Vi phạm / lỗi','dashed');
  node(d,'end','Kết thúc kiểm thử','terminal',1,5);edge(d,'response','end');edge(d,'error','end');
  diagrams.push(d);
 }
 for(const r of model.businessRules??[]){
  if(!r.logic&&!r.decision&&!r.from&&!r.to)continue;
  const d=make('rule-'+r.id,r.id+' · '+r.text,'rule',r.source);
  if(r.conflict){node(d,'conflict','Điều kiện mâu thuẫn — cần QA xác nhận','unknown',1,0,r.source);diagrams.push(d);continue;}
  if(r.logic||r.decision){
   const l=r.logic,x=r.decision;
   const condition=l?fmt(l.condition):[x.variable??x.field,x.operator,x.threshold].join(' ');
   node(d,'start','Dữ liệu đầu vào','terminal',1,0);
   node(d,'if',condition,'decision',1,1,r.source);edge(d,'start','if');
   const then=l?.cross?'Đạt quy tắc: '+r.text:l?.then?.text??(x?.output?x.output+' = '+JSON.stringify(x.thenValue):r.expected??'Chưa xác định kết quả');
   const otherwise=l?.cross?'Vi phạm quy tắc'+(l.error?' · HTTP '+l.error.status:''):l?.else?.text??(x?.elseValue!==undefined?x.output+' = '+JSON.stringify(x.elseValue):'Chưa khai báo nhánh ELSE');
   let trueFrom='if',row=2;
   if(l?.unless){node(d,'exception',fmt(l.unless),'decision',0,2,r.source);edge(d,'if','exception','Đúng');node(d,'excluded','Ngoại lệ — xác nhận kết quả','unknown',2,3,r.source);edge(d,'exception','excluded','Đúng');trueFrom='exception';row=4;}
   node(d,'then',then,'process',0,row,r.source);edge(d,trueFrom,'then',l?.unless?'Sai':'Đúng');
   node(d,'else',otherwise,otherwise.startsWith('Chưa')?'unknown':'process',2,row,r.source);edge(d,'if','else','Sai');
   node(d,'end','Đối chiếu kỳ vọng','terminal',1,row+1);edge(d,'then','end');edge(d,'else','end');if(l?.unless)edge(d,'excluded','end');
  }else{node(d,'from',r.from??'Trạng thái chưa rõ','terminal',0,0,r.source);node(d,'to',r.to??'Trạng thái chưa rõ','terminal',2,0,r.source);edge(d,'from','to','Chuyển trạng thái');}
  diagrams.push(d);
 }
 for(const [i,rel] of (model.relationships??[]).entries()){
  if(!rel.operands?.length)continue;
  const d=make('rel-'+i,'Quan hệ · '+rel.output,'relationship',rel.source);
  const input=rel.operands.join('\n');
  node(d,'in',input,'process',1,0,rel.source);node(d,'rule',rel.concept+(rel.operator?' · '+rel.operator:''),'process',1,1,rel.source);node(d,'out',rel.output,'process',1,2,rel.source);edge(d,'in','rule');edge(d,'rule','out');diagrams.push(d);
 }
 for(const [i,flow] of (advanced?.chains??[]).entries()){
  const d=make('chain-'+i,'Chuỗi API · '+flow.chain.join(' → '),'dependency',flow.edges[0]?.source);
  flow.chain.forEach((name,j)=>{node(d,'api'+j,name,'process',1,j,flow.edges[j-1]?.source);if(j)edge(d,'api'+(j-1),'api'+j,flow.edges[j-1]?.name??'Link');});diagrams.push(d);
 }
 return diagrams;
};


/* Notebook source retrieval — local and extractive, with stable source/line citations. */
QA.notebookRetrieve=function(sources,question,limit=6){
 const norm=QA.normalize,stop=new Set('cho toi minh hay ve cua la co cac nhung va hoac trong nay do gi nao the nhu mot duoc khong voi tu tren duoi de can bao nhieu how what which the a an of is are to for in'.split(' '));
 const tokens=s=>[...new Set((norm(s).match(/[\p{L}\p{N}_]+/gu)??[]).filter(t=>t.length>1&&!stop.has(t)))];
 const query=tokens(QA.notebookExpand?QA.notebookExpand(question):question),chunks=[];
 for(const source of sources.filter(s=>s.enabled!==false&&typeof s.text==='string')){
  const lines=source.text.split(/\r?\n/);
  for(let i=0;i<lines.length;){
   if(!lines[i].trim()){i++;continue;}
   const start=i;let text=lines[i++];while(i<lines.length&&i-start<5&&lines[i].trim()&&text.length+lines[i].length<1600&&!/^#{1,6}\s/.test(lines[i]))text+='\n'+lines[i++];
   const terms=tokens(text),title=tokens(source.title);
   chunks.push({sourceId:source.id,title:source.title,start:start+1,end:i,text:text.slice(0,2400),terms,titleTerms:title});
  }
 }
 const df=new Map();for(const t of query)df.set(t,chunks.filter(c=>c.terms.includes(t)).length);
 return chunks.map(c=>{const hits=query.filter(t=>c.terms.includes(t));const score=hits.reduce((sum,t)=>sum+Math.log(1+(chunks.length+1)/(1+(df.get(t)??0))),0)+query.filter(t=>c.titleTerms.includes(t)).length*.25;return {...c,score,hits:hits.length};}).filter(c=>c.hits>0).sort((a,b)=>b.score-a.score||a.start-b.start).slice(0,limit).map(({terms,titleTerms,...c})=>c);
};
QA.notebookAnswer=function(sources,question){
 const selected=sources.filter(s=>s.enabled!==false),q=QA.normalize(question),summary=/^(?:tom tat|summarize|overview|tong quan)(?:\s|$)/.test(q);
 if(!selected.length)return {answer:'Chưa chọn nguồn tài liệu. Hãy thêm hoặc chọn ít nhất một nguồn.',citations:[]};
 if(summary){
  const citations=[],parts=[];
  for(const s of selected.slice(0,20)){
   const lines=s.text.split(/\r?\n/),nonempty=lines.map((text,i)=>({text:text.trim(),i})).filter(x=>x.text);
   const snippets=nonempty.filter(x=>/^#{1,6}\s|method\s*:|endpoint\s*:|business rules|request body|response body/i.test(x.text)).slice(0,5);
   const chosen=snippets.length?snippets:nonempty.slice(0,4);
   if(!chosen.length)continue;
   const refs=chosen.map(x=>{citations.push({sourceId:s.id,title:s.title,start:x.i+1,end:x.i+1,text:x.text.slice(0,1000)});return '• '+x.text.slice(0,240)+' ['+citations.length+']';});
   parts.push(s.title+'\n'+refs.join('\n'));
  }
  return {answer:'Tổng quan trích xuất từ nguồn đã chọn (không thêm thông tin ngoài tài liệu):\n\n'+parts.join('\n\n'),citations};
 }
 const citations=QA.notebookRetrieve(selected,question);
 if(!citations.length)return {answer:'Không tìm thấy đoạn tài liệu đủ liên quan trong các nguồn đã chọn. Hãy nêu tên field, API hoặc quy tắc cụ thể hơn.',citations:[]};
 return {answer:'Các đoạn liên quan trong nguồn đã chọn:\n\n'+citations.map((c,i)=>'['+(i+1)+'] '+c.title+' · dòng '+c.start+'–'+c.end+'\n'+c.text).join('\n\n')+'\n\nĐây là trích dẫn nguồn, chưa khẳng định kết luận ngoài các đoạn trên.',citations};
};


/* Notebook research memory: scope by selected source content, never by title alone. */
QA.notebookScope=sources=>JSON.stringify(sources.filter(s=>s.enabled!==false).map(s=>[s.id,QA.specRevision(s.text)]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
QA.notebookResearch=function(notebook,question,ai){
 const sources=notebook.sources.filter(s=>s.enabled!==false),scope=QA.notebookScope(sources),q=QA.normalize(question);
 const memory=notebook.memory??={version:1,contexts:{},turnCount:0};
 const ctx=memory.contexts[scope]??{turns:[],focus:null,artifacts:[]};
 const follow=/^(?:tai sao|vi sao|con |vay |the |noi ro|giai thich|cho vi du|tiep tuc|so sanh chung|chi tiet|nhu the nao|co bat buoc khong|co duoc null khong)/.test(q);
 const prior=ctx.turns.at(-1);
 const query=follow&&prior?question+' '+(ctx.focus??prior.question):question;
 const citations=[],parts=[];
 const cite=(s,ref)=>{
  if(!ref)return '';
  const lines=s.text.split(/\r?\n/);
  const start=Number.isInteger(ref.line)&&ref.line>=1&&ref.line<=lines.length?ref.line:null;
  const pointer=typeof ref.pointer==='string'?ref.pointer:null;
  if(!start&&!pointer)return '';
  const key=JSON.stringify([s.id,start,pointer]);
  let i=citations.findIndex(c=>c.key===key);
  if(i<0){i=citations.length;citations.push({key,sourceId:s.id,title:s.title,revision:QA.specRevision(s.text),start,end:start,pointer,text:start?lines[start-1]:pointer});}
  return ' ['+(i+1)+']';
 };
 const models=[];
 for(const s of sources){try{models.push({s,m:ai.analyzeSpec(s.text)});}catch(error){models.push({s,error:error.message});}}
 const norm=QA.normalize;
 const mentioned=[];
 for(const {m} of models.filter(x=>x.m))for(const f of m.fields){
  const name=norm(f.name);if(name&&norm(query).split(/[^\p{L}\p{N}_.]+/u).includes(name))mentioned.push(name);
 }
 const names=new Set(mentioned);
 const intent=/so sanh|doi chieu|mau thuan|khac nhau|conflict|compare/.test(q)?'compare':/rui ro|thieu|lam ro|risk|gap/.test(q)?'risk':/testcase|ca kiem thu|test case|kiem thu gi/.test(q)?'testcases':/tom tat|tong quan|overview|summarize/.test(q)?'summary':/field|truong|request|response|bat buoc|nullable|tham so|gia tri bien/.test(q)?'fields':/nghiep vu|business rule|dieu kien|quy tac|logic/.test(q)?'rules':names.size?'fields':null;
 const fieldFact=f=>[f.type??'chưa rõ kiểu',f.required===true?'Required':f.required===false?'Optional':'Required chưa rõ',f.nullable===true?'nullable':f.nullable===false?'không nullable':null,f.minimum!=null?'min '+f.minimum:null,f.maximum!=null?'max '+f.maximum:null,f.enum?.length?'enum '+JSON.stringify(f.enum):null,f.description||null].filter(Boolean).join(' · ');
 const entry=(s,m,f)=>f.location+' · '+f.name+': '+fieldFact(f)+cite(s,f.source);
 if(intent==='compare'){
  const groups=new Map();
  for(const {s,m} of models.filter(x=>x.m))for(const f of m.fields){
   if(names.size&&!names.has(norm(f.name)))continue;
   const key=[f.operation||m.api?.endpoint||'endpoint chưa rõ',f.location,norm(f.name)].join('|');
   if(!groups.has(key))groups.set(key,[]);groups.get(key).push({s,f,m});
  }
  for(const list of groups.values()){
   if(new Set(list.map(x=>x.s.id)).size<2)continue;
   const differing=['type','required','nullable','minimum','maximum','enum'].filter(k=>new Set(list.filter(x=>x.f[k]!=null).map(x=>JSON.stringify(x.f[k]))).size>1);
   parts.push(list[0].f.name+' — '+(differing.length?'Khác biệt khai báo: '+differing.join(', '):'Chưa phát hiện khác biệt ở thuộc tính đã khai báo')+'\n'+list.map(({s,m,f})=>'• '+s.title+': '+entry(s,m,f)).join('\n'));
   if(parts.length>=20)break;
  }
  if(!parts.length)parts.push('Chưa tìm thấy field có cùng endpoint, vị trí và tên ở ít nhất hai nguồn. Không tự coi các API khác nhau là cùng một contract.');
 }else if(intent==='summary'||intent==='fields'||intent==='rules'||intent==='risk'||intent==='testcases'){
  for(const {s,m,error} of models){
   if(!m){parts.push(s.title+': không phân tích được cấu trúc ('+error+').');continue;}
   const lines=[];
   let fields=m.fields.filter(f=>!names.size||names.has(norm(f.name)));
   if(/\brequest\b|dau vao/.test(q)&&!/\bresponse\b/.test(q))fields=fields.filter(f=>f.location.startsWith('request'));
   if(/\bresponse\b|dau ra/.test(q)&&!/\brequest\b/.test(q))fields=fields.filter(f=>f.location.startsWith('response'));
   if(/field nao bat buoc|truong nao bat buoc|cac truong bat buoc/.test(q))fields=fields.filter(f=>f.required===true);
   if(intent==='summary'){
    lines.push('Endpoint: '+(m.operations.map(o=>o.id).join(', ')||[m.api.method,m.api.endpoint].filter(Boolean).join(' ')||'chưa xác định'));
    lines.push(m.fields.length+' field; '+m.businessRules.length+' quy tắc; '+m.errorMappings.length+' ánh xạ lỗi.');
    for(const r of m.businessRules.slice(0,5))lines.push('• '+r.text+cite(s,r.source));
    for(const f of fields.slice(0,6))lines.push('• '+entry(s,m,f));
   }else if(intent==='fields'){
    for(const f of fields.slice(0,35))lines.push('• '+entry(s,m,f));
    if(fields.length>35)lines.push('Còn '+(fields.length-35)+' field; thu hẹp câu hỏi để xem tiếp.');
   }else if(intent==='rules'){
    for(const r of m.businessRules.filter(r=>!names.size||[...names].some(n=>norm(r.text).includes(n))).slice(0,25))lines.push('• '+r.text+cite(s,r.source));
   }else if(intent==='risk'){
    for(const r of m.unresolvedRequirements.slice(0,20))lines.push('• '+r.message+cite(s,r.source));
    for(const f of fields.filter(f=>f.required==null).slice(0,15))lines.push('• Cần làm rõ Required: '+f.name+cite(s,f.source));
    if(!m.errorMappings.length)lines.push('• Chưa trích xuất được error mapping; cần xác nhận với BA.');
   }else{
    for(const f of fields.filter(f=>f.location.startsWith('request')).slice(0,15)){
     lines.push('• '+f.name+': kiểm tra kiểu dữ liệu'+(f.required===true?', thiếu field':f.required===false?', có/không gửi':'')+(f.minimum!=null||f.maximum!=null?', giá trị biên':'')+(f.enum?.length?', tập enum':'')+cite(s,f.source));
    }
    for(const r of m.businessRules.slice(0,12))lines.push('• Kiểm tra quy tắc: '+r.text+cite(s,r.source));
    if(lines.length)lines.push('Đây là kế hoạch kiểm thử; dùng Studio để sinh bảng testcase đầy đủ.');
   }
   if(lines.length)parts.push(s.title+'\n'+lines.join('\n'));
  }
 }
 let reply;
 if(parts.length&&(!['summary','fields','rules'].includes(intent)||citations.length))reply={answer:parts.join('\n\n'),citations,intent};
 else{reply=QA.notebookAnswer(sources,query);reply.intent='retrieval';reply.citations=reply.citations.map(c=>({...c,revision:QA.specRevision(sources.find(s=>s.id===c.sourceId)?.text)}));}
 if(follow&&prior)reply.answer='Tiếp nối chủ đề: '+(ctx.focus??prior.question).slice(0,160)+'\n\n'+reply.answer;
 const focus=names.size?[...names].join(' '):follow&&prior?ctx.focus??prior.question:question;
 ctx.focus=focus.slice(0,500);ctx.turns.push({question:question.slice(0,2000),intent:reply.intent,focus:ctx.focus,sourceIds:[...new Set(reply.citations.map(c=>c.sourceId))],time:Date.now()});ctx.turns=ctx.turns.slice(-50);
 ctx.updatedAt=Date.now();memory.contexts[scope]=ctx;memory.turnCount++;
 const keys=Object.keys(memory.contexts).sort((a,b)=>memory.contexts[b].updatedAt-memory.contexts[a].updatedAt);
 for(const key of keys.slice(12))delete memory.contexts[key];
 reply.scope=scope;reply.followUp=!!(follow&&prior);return reply;
};


/* Offline notebook research v2: concept expansion, evidence graph and reviewed memory. */
const nbConcepts=[
 ['amount','so tien','gia tri giao dich','transaction amount','payment amount'],['fee','phi','chi phi','charge','commission'],['required','bat buoc','mandatory','must provide'],['nullable','null','rong','empty'],['balance','so du','available balance','so du kha dung'],['customer','khach hang','cif','customerid'],['account','tai khoan','accountid','account number'],['authentication','xac thuc','otp','token','authorization'],['error','loi','that bai','failure','invalid'],['limit','gioi han','nguong','threshold','boundary','gia tri bien'],['request','dau vao','input','payload'],['response','dau ra','output','ket qua'],['status','trang thai','state'],['business rule','quy tac','nghiep vu','dieu kien'],['currency','tien te','loai tien'],['pagination','phan trang','pagesize','page size'],['transaction','giao dich','transfer','chuyen tien']
];
QA.notebookExpand=function(q){
 const n=QA.normalize(q),terms=new Set([n]);
 for(const group of nbConcepts)if(group.some(t=>(' '+n+' ').includes(' '+t+' ')||n===t))for(const t of group)terms.add(t);
 return [...terms].join(' ');
};
const nbEvidence=(s,ref)=>({sourceId:s.id,title:s.title,revision:QA.specRevision(s.text),start:ref?.line??null,end:ref?.line??null,pointer:ref?.pointer??null});
QA.notebookGraph=function(sources,ai){
 const nodes=[],edges=[],issues=[],fields=[],seen=new Set(),models=[];
 const add=(id,label,type,evidence)=>{if(!seen.has(id)){seen.add(id);nodes.push({id,label,type,evidence});}return id;};
 const link=(from,to,relation,evidence)=>edges.push({from,to,relation,evidence});
 for(const s of sources.filter(s=>s.enabled!==false)){
  const sid=add('source:'+s.id,s.title,'source',nbEvidence(s));let m;
  try{m=ai.analyzeSpec(s.text);models.push({s,m});}catch(error){issues.push({kind:'parse',question:'Kiểm tra cấu trúc nguồn '+s.title,evidence:[nbEvidence(s)]});continue;}
  const fallback=[m.api?.method,m.api?.endpoint].filter(Boolean).join(' ');
  for(const f of m.fields){
   const operation=f.operation||fallback,op=add('op:'+s.id+':'+(operation||'?'),operation||'API chưa xác định','api',nbEvidence(s,f.source));
   if(!edges.some(e=>e.from===sid&&e.to===op))link(sid,op,'defines',nbEvidence(s));
   const id=add('field:'+s.id+':'+f.id,f.name,'field',nbEvidence(s,f.source));link(op,id,f.location,nbEvidence(s,f.source));
   fields.push({id,s,f,operation});
   if(f.required==null)issues.push({kind:'missing',question:'Field '+f.name+' có bắt buộc không?',evidence:[nbEvidence(s,f.source)]});
  }
  for(const r of m.businessRules){
   const id=add('rule:'+s.id+':'+r.id,r.text,'rule',nbEvidence(s,r.source));link(sid,id,'rule',nbEvidence(s,r.source));
   for(const x of fields.filter(x=>x.s.id===s.id&&QA.normalize(r.text).includes(QA.normalize(x.f.name))))link(id,x.id,'mentions',nbEvidence(s,r.source));
  }
 }
 const groups=new Map();
 for(const x of fields){if(!x.operation)continue;const key=[x.operation,x.f.location,QA.normalize(x.f.name)].join('|');if(!groups.has(key))groups.set(key,[]);groups.get(key).push(x);}
 for(const group of groups.values()){
  for(let i=0;i<group.length;i++)for(let j=i+1;j<group.length;j++){
   const a=group[i],b=group[j];if(a.s.id===b.s.id)continue;
   const evidence=[nbEvidence(a.s,a.f.source),nbEvidence(b.s,b.f.source)];
   link(a.id,b.id,'same contract field',evidence);
   for(const prop of ['type','required','nullable','minimum','maximum','enum']){
    if(a.f[prop]==null||b.f[prop]==null)continue;
    const canonical=v=>JSON.stringify(Array.isArray(v)?v.slice().sort():v);
    if(canonical(a.f[prop])!==canonical(b.f[prop]))issues.push({kind:'conflict',question:a.operation+' · '+a.f.name+' · '+prop+': BA xác nhận '+canonical(a.f[prop])+' hay '+canonical(b.f[prop])+'?',evidence});
   }
  }
 }
 const outputs=fields.filter(x=>x.f.location.startsWith('response')),inputs=fields.filter(x=>x.f.location.startsWith('request'));
 for(const a of outputs)for(const b of inputs){
  if(a.s.id===b.s.id||!a.operation||!b.operation||a.operation===b.operation||QA.normalize(a.f.name)!==QA.normalize(b.f.name)||!/(?:id|token|key|code)$/i.test(a.f.name)||!a.f.type||a.f.type!==b.f.type)continue;
  const evidence=[nbEvidence(a.s,a.f.source),nbEvidence(b.s,b.f.source)];
  link(a.id,b.id,'possible dependency',evidence);
  issues.push({kind:'hypothesis',question:'Có truyền '+a.f.name+' từ '+a.operation+' sang '+b.operation+' không? Cần BA xác nhận.',evidence});
  if(issues.length>=200)break;
 }
 return {nodes,edges,issues:issues.slice(0,200),scope:QA.notebookScope(sources)};
};
QA.notebookMemoryReview=function(n,message,approved){
 const memory=n.memory??={version:2,contexts:{},turnCount:0};
 const scope=QA.notebookScope(n.sources);
 if(message.scope!==scope||!message.citations?.length)return false;
 const selected=n.sources.filter(s=>s.enabled!==false);
 if(!message.citations.every(c=>selected.some(s=>s.id===c.sourceId&&QA.specRevision(s.text)===c.revision)))return false;
 memory.reviewed??=[];
 const key=scope+'|'+QA.normalize(message.question);
 memory.reviewed=memory.reviewed.filter(x=>x.key!==key);
 if(approved)memory.reviewed.push({key,scope,question:message.question,answer:message.answer,citations:message.citations,time:Date.now()});
 memory.reviewed=memory.reviewed.slice(-100);return true;
};
QA.notebookMemoryFacts=function(n){
 const selected=n.sources.filter(s=>s.enabled!==false),scope=QA.notebookScope(selected);
 return (n.memory?.reviewed??[]).filter(x=>x.scope===scope&&x.citations.every(c=>selected.some(s=>s.id===c.sourceId&&QA.specRevision(s.text)===c.revision)));
};
QA.notebookResearchAgent=function(n,question,ai){
 const q=QA.normalize(question),scope=QA.notebookScope(n.sources);
 const remembered=QA.notebookMemoryFacts(n).find(x=>QA.normalize(x.question)===q);
 if(remembered)return {answer:'Kết quả đã được bạn duyệt trước đây:\n\n'+remembered.answer,citations:remembered.citations,scope,intent:'reviewed-memory',plan:['Khôi phục kiến thức đã duyệt','Kiểm tra phiên bản nguồn']};
 const graphRequested=/mind map|ban do kien thuc|knowledge graph|do thi kien thuc/.test(q);
 const decisions=/mau thuan|cau hoi.*ba|phu thuoc|dependency|decision engine/.test(q);
 if(graphRequested||decisions){
  const g=QA.notebookGraph(n.sources,ai),citations=[];
  const ref=e=>{let i=citations.findIndex(c=>JSON.stringify(c)===JSON.stringify(e));if(i<0){i=citations.length;citations.push(e);}return '['+(i+1)+']';};
  const answer=graphRequested?'Bản đồ gồm '+g.nodes.length+' node và '+g.edges.length+' quan hệ. Quan hệ phụ thuộc suy đoán được đánh dấu riêng.':g.issues.length?g.issues.map(x=>'• '+x.question+' '+x.evidence.map(ref).join(' ')).join('\n'):'Chưa phát hiện mâu thuẫn khai báo hoặc phụ thuộc ứng viên theo các quy tắc hiện tại; không có nghĩa spec đã đầy đủ.';
  return {answer,citations,scope,intent:graphRequested?'graph':'decision',graph:g,plan:['Phân tích từng nguồn','Liên kết field cùng contract','Đối chiếu ràng buộc','Tách giả thuyết cần BA xác nhận']};
 }
 const subtasks=String(question).split(/;\s*|\n+|(?<=\?)\s+|\s+và\s+(?=so sánh|phân tích|tóm tắt|liệt kê|kiểm tra)/iu).map(x=>x.trim()).filter(Boolean).slice(0,5);
 const replies=(subtasks.length?subtasks:[question]).map(s=>QA.notebookResearch(n,s,ai));
 const citations=[],answers=[];
 for(const r of replies){
  const map=r.citations.map(c=>{let i=citations.findIndex(x=>x.sourceId===c.sourceId&&x.start===c.start&&x.end===c.end&&x.pointer===c.pointer&&x.revision===c.revision);if(i<0){i=citations.length;citations.push(c);}return i+1;});
  answers.push(r.answer.replace(/\[(\d+)\]/g,(whole,i)=>map[Number(i)-1]?'['+map[Number(i)-1]+']':whole));
 }
 return {...replies.at(-1),answer:answers.join('\n\n'),citations,scope,plan:['Nhận diện '+replies.length+' nhiệm vụ','Truy xuất theo khái niệm và ngữ cảnh','Tổng hợp theo nguồn','Kiểm tra trích dẫn']};
};

class TestcaseAI {
 constructor(data=root.QA5_DEFAULT??[]){
  this.knowledge=new QA.KnowledgeStore(Array.isArray(data)?data:data.entries??data.examples??[]);
  this.catalog=QA.Catalog?new QA.Catalog():null;
  this.intentModel=QA.IntentModel?new QA.IntentModel():null;
  this.orchestrator=new Orchestrator();
  this.checkpoints=new Map();this.providers=new Map();this.chat=[];this.agentMemory=new Map();this.remember();
  const register=(id,role,run)=>this.registerAgent(new LocalAgent(id,role,run));
  register('document-analyst','Phân tích tài liệu và gắn nguồn',(_,c)=>QA.parseDocument(c.spec));
  register('requirement-analyst','Trích xuất ràng buộc và truy xuất tri thức',(_,c)=>QA.structure(c.model,this.knowledge));
  register('knowledge-research','BM25 và cosine subword',(_,c)=>({hits:this.knowledge.retrieve(c.query,c.limit)}));
  register('boundary-agent','Tính giá trị biên',(_,c)=>QA.boundaryValues(c.field));
  register('api-contract','Sinh testcase contract có kiểu và vị trí field',(_,c)=>QA.contractCases(c.model));
  register('business-reasoning','Suy luận điều kiện, quan hệ và mẫu đã duyệt',(_,c)=>QA.businessCases(c.model,this.knowledge));
  register('verification','Đối chiếu nguồn, mã lỗi và đề xuất',(_,c)=>verify(c.model,c.requirements,c.cases));
  register('coverage','Lập ma trận truy vết',(_,c)=>coverage(c.requirements,c.cases));
  register('learning','Lưu phản hồi testcase chờ QA duyệt',(_,c)=>this.captureFeedback(c.feedback));

  register('chat-spec-analyst','Phân tích đặc tả theo lệnh chat',(_,c)=>this.analyzeSpec(c.spec));
  register('chat-qa-designer','Sinh bảng testcase đầy đủ theo lệnh chat',(_,c)=>this.generateTestcases(c.spec,c.options));
  register('chat-quality-reviewer','Đánh giá bảng testcase hiện tại',(_,c)=>({coverage:this.coverageReport(c.result.requirements,c.result.testcases),audit:QA.advancedAudit(c.result.requirements,c.result.testcases,verify(c.result.model,c.result.requirements,c.result.testcases),c.result.testcases)}));
  register('chat-payload-planner','Sinh payload và chuỗi API theo lệnh chat',(_,c)=>QA.advancedPlan(c.spec,this.analyzeSpec(c.spec),this.knowledge).advanced);
  if(this.catalog?.pack)this.installPipeline(register);

 }
 installPipeline(register=(id,role,run)=>this.registerAgent(new LocalAgent(id,role,run))){
  const handlers={
   spec_parser:(_,c)=>QA.parseDocument(c.spec),
   domain_classifier:(_,c)=>({domains:this.catalog.classify(c.model)}),
   rule_analyzer:(_,c)=>QA.enrichLogic(QA.structure(c.model,this.knowledge),this.catalog),
   test_designer:(_,c)=>{
    const contract=QA.contractCases(c.model);
    const business=QA.businessCases(c.model,this.knowledge);
    const logic=QA.logicCases(c.model,this.catalog.tbd());
    const ids=new Set(logic.map(c=>c.requirementId));
    return {requirements:[...contract.requirements,...business.requirements],
     cases:[...contract.cases,...business.cases.filter(c=>!ids.has(c.requirementId)),...logic],
     warnings:[...contract.warnings,...business.warnings.filter(w=>!ids.has(w.requirementId))]};
   },
   critic:(_,c)=>verify(c.model,c.requirements,c.cases),
   coverage_reviewer:(_,c)=>this.coverageReport(c.requirements,c.cases,c.candidates),
   knowledge_curator:(_,c)=>({proposals:c.report.gaps.map(g=>({...g,status:'needs_clarification'}))}),
  };
  for(const {id,task} of this.catalog.pack.agents.pipeline)if(handlers[id])register(id,task,handlers[id]);
 }
 coverageReport(requirements,cases,candidates=cases){
  const base=coverage(requirements,cases);
  const confirmed=cases.filter(c=>!c.needsReview&&!String(c.expected).startsWith('TBD'));
  const grounded=coverage(requirements,confirmed);
  const gaps=[];
  const byReq=new Map();
  for(const c of confirmed)for(const id of caseRequirementIds(c)){
   if(!byReq.has(id))byReq.set(id,[]);
   byReq.get(id).push(c);
  }
  const policy=this.catalog?.pack?.coverage;
  for(const r of requirements){
   const group=byReq.get(r.id)??[];
   const add=(kind,message)=>gaps.push({requirementId:r.id,kind,message,source:r.source});
   if(!group.length)add('uncovered','Chưa có testcase có căn cứ.');
   if(!r.id.startsWith('U-')&&r.field?.location.startsWith('request')&&(r.field.minimum!=null||r.field.maximum!=null)){
    const expected=QA.boundaryValues(r.field).values;
    const missing=expected.filter(value=>!group.some(c=>c.type==='boundary'&&c.data===value));
    if(missing.length)add('boundary','Thiếu giá trị biên: '+missing.join(', '));
   }
   if(r.field?.required===true&&r.field?.location.startsWith('request')&&!group.some(c=>c.type==='negative'))add('negative','Thiếu testcase âm cho field bắt buộc.');
   if(r.rule&&!group.length)add('business',policy?.gapQuestions?.missing_side_effect??'Cần kết quả nghiệp vụ cụ thể.');
   if(r.rule?.concept==='state'&&!group.some(c=>c.type==='workflow'))add('transition',policy?.gapQuestions?.missing_state??'Thiếu kiểm thử chuyển trạng thái.');
  }
  const signatures=new Set(),duplicates=[];
  for(const c of candidates){
   const signature=JSON.stringify([c.requirementId,c.steps,c.expected]);
   if(signatures.has(signature))duplicates.push({requirementId:c.requirementId,title:c.title});
   signatures.add(signature);
  }
  const conflictIds=requirements.filter(r=>r.rule?.conflict).map(r=>r.id);
  return {...base,covered:grounded.covered,missing:grounded.missing,matrix:grounded.matrix,gaps,duplicates,
   dimensions:policy?.dimensions??[],formula:policy?.formula,
   dimensionCoverage:Object.fromEntries((policy?.dimensions??[]).map(dimension=>{
    const matching=requirements.filter(r=>({
     requirements:true,fields:Boolean(r.field),constraints:Boolean(r.field?.minimum!=null||r.field?.maximum!=null||r.field?.format||r.field?.enum),
     branches:Boolean(r.rule?.decision||r.rule?.logic),states:/state|expiry/.test(r.rule?.concept??''),
     transitions:r.rule?.concept==='state'||Boolean(r.rule?.state&&r.rule?.concept==='expiry'),
     roles:['permission','owner'].includes(r.rule?.concept),errors:(byReq.get(r.id)??[]).some(c=>/\bHTTP [45]\d{2}\b/.test(c.expected)),
     sideEffects:/atomicity|save-before-success|unchanged-balance/.test(r.rule?.concept??''),
     integrations:/idempotency|atomicity/.test(r.rule?.concept??''),
    })[dimension]);
    return [dimension,{total:matching.length,covered:matching.filter(req=>(byReq.get(req.id)??[]).length).length}];
   })),
   confirmedCoverage:requirements.length?grounded.covered/requirements.length:null,
   coveredIds:grounded.matrix.filter(r=>r.testcaseIds.length).map(r=>r.requirementId),
   uncoveredIds:grounded.missing.map(r=>r.requirementId),
   unknownIds:requirements.filter(r=>r.rule?.concept==='unresolved'&&!r.rule.logic).map(r=>r.id),
   conflictIds,candidateTests:cases.filter(c=>c.status!=='approved').length,approvedTests:cases.filter(c=>c.status==='approved').length};
 }
 initialize(){return this;}
 registerAgent(agent){this.orchestrator.register(agent);return agent.id;}
 registerAgentProvider(provider){
  if(!provider?.id||typeof provider.execute!=='function')throw Error('Provider cần id và execute(task, context).');
  this.providers.set(provider.id,provider);
  return provider.id;
 }
 async callProvider(id,task,{data,allowExternalCalls=false}={}){
  if(!allowExternalCalls)throw Error('Cần chấp thuận dữ liệu gửi cho lần gọi này.');
  const provider=this.providers.get(id);
  if(!provider)throw Error('Provider không khả dụng.');
  const result=await provider.execute(task,QA.clone(data??{}),{allowExternalCalls:true});
  if(provider.validateResponse&&!await provider.validateResponse(result))throw Error('Provider trả về dữ liệu không hợp lệ.');
  return {reviewStatus:'pending',result};
 }
 callAgent(id,task,context={}){return this.orchestrator.call(id,typeof task==='string'?task:task?.action??id,context);}
 analyzeSpec(spec){
  if(this.catalog?.pack){
   const model=this.callAgent('spec_parser','parse',{spec}).result;
   model.domains=this.callAgent('domain_classifier','classify',{model}).result.domains;
   const structured=this.callAgent('rule_analyzer','structure',{model}).result;
   structured.requirementSchema=this.catalog.pack.reasoning.requirementSchema;
   structured.requirementRecords=this.requirements(structured).map(req=>({
    id:req.id,sourceRef:req.source,verbatim:req.source?.text??req.text,operation:req.field?.operation??structured.api.endpoint,
    subject:req.field?.name??req.rule?.entity??req.text,predicate:req.field?'field':req.rule?.concept,
    value:req.field?.required??req.rule?.decision?.threshold??null,unit:req.rule?.unit??null,
    conditions:req.rule?.conditions??null,exceptions:req.rule?.exceptions??[],
    confidence:req.rule?.concept==='unresolved'&&!req.rule?.logic?'unknown':'grounded',
    status:req.rule?.conflict?'conflict':req.rule?.concept==='unresolved'&&!req.rule?.logic?'unknown':'explicit',
   }));
   return structured;
  }
  const model=this.callAgent('document-analyst','parse',{spec}).result;
  return this.callAgent('requirement-analyst','structure',{model}).result;
 }
 extractRequirements(spec){const model=this.analyzeSpec(spec);return this.requirements(model);}
 requirements(model){
  return [
   ...model.fields.filter(f=>f.required===true).map(f=>({id:f.id,text:f.location+' · '+f.name,source:f.source,field:f,features:['required',f.type??'unknown']})),
   ...model.businessRules.map(rule=>({id:rule.id,text:rule.text,source:rule.source,rule,features:[rule.concept]})),
  ];
 }
 buildKnowledgeGraph(spec){return QA.graphFrom(this.analyzeSpec(spec));}
 retrieveKnowledge(query,limit=5){return this.callAgent('knowledge-research','retrieve',{query,limit}).result.hits;}
 reason(task,context){if(task?.action==='infer')return QA.infer(context.facts,context.rules,task);return this.callAgent(task?.agent??'business-reasoning',task,context).result;}
 generateTestcases(spec,options={}){
  const start=performance.now();
  const model=this.analyzeSpec(spec), stages=[];
  if(this.catalog?.pack)stages.push(this.callAgent('test_designer','generate',{model}).result);
  else if(model.fields.some(f=>f.required===true)&&this.orchestrator.agents.get('api-contract')?.enabled)stages.push(this.callAgent('api-contract','generate',{model}).result);
  if(!this.catalog?.pack&&model.businessRules.length&&this.orchestrator.agents.get('business-reasoning')?.enabled)stages.push(this.callAgent('business-reasoning','generate',{model}).result);
  if(options.universal===true)stages.push(QA.universalCases(model));
  if(options.autoPairwise===true)stages.push(QA.autoPairwise(model));
  if(options.advanced===true)stages.push(QA.advancedPlan(spec,model,this.knowledge));
  const generatedRequirements=new Map(stages.flatMap(stage=>stage.requirements).map(r=>[r.id,r]));
  const baseRequirements=this.requirements(model);
  const baseIds=new Set(baseRequirements.map(r=>r.id));
  const requirements=[...baseRequirements.map(r=>generatedRequirements.get(r.id)??r),
   ...[...generatedRequirements.values()].filter(r=>!baseIds.has(r.id))];
  const rawCandidates=stages.flatMap(stage=>stage.cases);
  const candidates=this.catalog?.pack?this.catalog.apply(requirements,rawCandidates,model):rawCandidates;
  if(this.catalog?.pack)this.callAgent('coverage_reviewer','inspect-candidates',{requirements,cases:candidates,candidates});
  const verified=this.callAgent(this.catalog?.pack?'critic':'verification','verify',{model,requirements,cases:candidates}).result;
  const testcases=select(requirements,verified.cases,options);
  const report=this.catalog?.pack?this.coverageReport(requirements,testcases,candidates):
   this.callAgent('coverage','measure',{requirements,cases:testcases}).result;
  if(this.catalog?.pack)this.callAgent('knowledge_curator','propose',{report});
  const diagnostics=[...model.unresolvedRequirements,...stages.flatMap(stage=>stage.warnings),...verified.warnings];
  const result={requirements,testcases,model,advanced:stages.find(s=>s.advanced)?.advanced,qualityAudit:options.advanced===true?QA.advancedAudit(requirements,candidates,verified,testcases):null,pairwisePlans:stages.flatMap(s=>s.plans??[]),pairwise:QA.pairwiseReport(stages.flatMap(s=>s.plans??[]),testcases),graph:QA.graphFrom(model),diagnostics,coverage:report,
   questions:[...new Set(diagnostics.map(w=>w.message))],stats:{generated:testcases.length,covered:report.covered,
    totalCandidates:candidates.length,truncated:verified.cases.filter(c=>includeCase(c,options)).length>testcases.length,
    trainingExamples:this.knowledge.documents.size,inferenceMs:performance.now()-start}};
  this.lastResult=result;
  this.lastSpec=spec;
  return result;
 }


 memoryKey(spec,session='default'){return JSON.stringify([String(session),spec?QA.specRevision(spec):null]);}
 getAgentMemory(spec,session='default'){return this.agentMemory.get(this.memoryKey(spec,session))??{turns:[],lastAction:null,focus:null};}
 clearAgentMemory(spec,session='default'){this.agentMemory.delete(this.memoryKey(spec,session));this.chat=[];this.chatFocus=null;this.chatModel=null;this.chatSpec=null;}
 resolveChatAction(question,{spec,agent='general',session='default'}={}){
  const q=QA.normalize(question).replace(/[.!?]+$/,'').trim(),m=this.getAgentMemory(spec,session);
  if(/^(?:sinh tiep|tao them|sinh them|bo sung|tiep tuc sinh|continue generating)(?:\s+testcase)?$/.test(q))return 'append';
  if(/^(?:danh gia|review|kiem tra)(?:\s+(?:bang|ket qua|testcase))?(?:\s+(?:vua sinh|do|vua roi|nay))?$/.test(q)&&m.lastAction==='generate')return 'review';
  if(/^(?:tiep tuc|lam tiep|continue)$/.test(q)&&['generate','append'].includes(m.lastAction))return 'append';
  if(/^(?:tiep tuc|lam tiep|continue)$/.test(q)&&['review','payload','dependency','analyze'].includes(m.lastAction))return m.lastAction;
  const trained=QA.trainingRoute?.(this.trainingDataset,question);
  if(trained)return trained.action;
  return QA.routeChatAction(question,agent);
 }
 dispatchChat(question,context={}){
  const {spec,session='default'}=context,key=this.memoryKey(spec,session),m=this.getAgentMemory(spec,session);
  if(this.activeAgentMemory!==key){
   this.chat=QA.clone(m.turns.filter(t=>t.action==='answer').map(t=>({question:t.question,answer:t.answer,sources:t.sources,scope:spec?QA.specRevision(spec):null})));
   this.chatSpec=spec;this.chatModel=spec?this.analyzeSpec(spec):null;this.chatFocus=m.focus??null;this.activeAgentMemory=key;
  }
  const action=this.resolveChatAction(question,context);
  let response;
  if(action==='append'){
   const old=context.currentResult;
   if(!old||old.model.revision!==QA.specRevision(spec))response={action,agent:'chat-qa-designer',answer:'Chưa có bảng testcase cùng spec để bổ sung. Hãy sinh testcase trước.',sources:[]};
   else{
    const fresh=this.callAgent('chat-qa-designer','append',{spec,options:{universal:true,autoPairwise:true,advanced:true,...context.options,maxCases:500}}).result;
    const signature=c=>JSON.stringify([c.requirementId,c.steps,c.expected]);
    const seen=new Set(old.testcases.map(signature)),added=[];
    for(const c of fresh.testcases){const k=signature(c);if(seen.has(k))continue;seen.add(k);added.push({...c,id:'APP-'+(old.testcases.length+added.length+1)+'-'+Date.now()});}
    const reqs=new Map(old.requirements.map(r=>[r.id,r]));for(const r of fresh.requirements)if(!reqs.has(r.id))reqs.set(r.id,r);
    const result={...fresh,requirements:[...reqs.values()],testcases:[...old.testcases,...added]};
    result.coverage=this.coverageReport(result.requirements,result.testcases);result.pairwise=QA.pairwiseReport(result.pairwisePlans,result.testcases);result.stats={...result.stats,generated:result.testcases.length,covered:result.coverage.covered};
    this.lastResult=result;this.lastSpec=spec;
    response={action,agent:'chat-qa-designer',answer:added.length?'Đã bổ sung '+added.length+' testcase mới, giữ nguyên '+old.testcases.length+' testcase trước đó.':'Không tìm thấy testcase mới khác biệt trong phạm vi engine hiện tại; giữ nguyên bảng cũ.',sources:[],result};
   }
  }else response=this.executeChatAction(question,{...context,resolvedAction:action});
  if(!response.cancelled){
   const turn={question:String(question).slice(0,4000),answer:String(response.answer).slice(0,12000),sources:(response.sources??[]).slice(0,30),action,agent:response.agent,time:Date.now()};
   const lastAction=action==='answer'?m.lastAction:action;
   const next={turns:[...m.turns,turn].slice(-30),lastAction,focus:this.chatFocus?QA.clone(this.chatFocus):null,updatedAt:Date.now()};
   this.agentMemory.delete(key);this.agentMemory.set(key,next);while(this.agentMemory.size>20)this.agentMemory.delete(this.agentMemory.keys().next().value);
  }
  return response;
 }

 executeChatAction(question,{spec,agent='general',options={},currentResult=null,allowReplace=true,resolvedAction}={}){
  const action=resolvedAction??QA.routeChatAction(question,agent);
  if(action==='answer')return {action,agent:'assistant',...this.ask(question,{spec})};
  if(!spec||!String(spec).trim())return {action,agent:'assistant',answer:'Hãy nhập hoặc import spec trước. Sau đó tôi có thể thực hiện yêu cầu này.',sources:[]};
  if(action==='diagram'){
   const model=this.analyzeSpec(spec),plan=QA.advancedPlan(spec,model,this.knowledge).advanced,diagrams=QA.logicDiagrams(model,plan);
   return {action,agent:'chat-spec-analyst',model,diagrams,answer:'Đã tạo '+diagrams.length+' sơ đồ từ spec. Sơ đồ nghiệp vụ thể hiện các nhánh đã trích xuất; nhánh chưa rõ được đánh dấu riêng.',sources:[]};
  }
  if(action==='generate'){
   if(!allowReplace)return {action,agent:'chat-qa-designer',answer:'Đã giữ nguyên bảng testcase hiện tại.',sources:[],cancelled:true};
   const r=this.callAgent('chat-qa-designer','generate',{spec,options:{universal:true,autoPairwise:true,advanced:true,...options}}).result;
   const types={};for(const c of r.testcases)types[c.type]=(types[c.type]??0)+1;
   const answer=['Đã sinh '+r.testcases.length+' testcase vào Workspace.','Độ bao phủ có căn cứ: '+r.coverage.covered+'/'+r.coverage.total+' yêu cầu.','Cần QA xác nhận: '+r.testcases.filter(c=>c.needsReview).length+'.',...Object.entries(types).map(([type,n])=>'• '+type+': '+n),...(r.testcases.length?['Bạn có thể mở bảng testcase, chỉnh sửa hoặc tải CSV/JSON.']:['Không tìm thấy đủ yêu cầu có thể sinh testcase. Kiểm tra định dạng và nội dung spec.'])].join('\n');
   return {action,agent:'chat-qa-designer',answer,sources:[],result:r};
  }
  if(action==='analyze'){
   const model=this.callAgent('chat-spec-analyst','analyze',{spec}).result;
   return {action,agent:'chat-spec-analyst',model,answer:['Đã phân tích đặc tả.',...model.operations.map(o=>'• '+o.id),'Field: '+model.fields.length,'Quy tắc nghiệp vụ: '+model.businessRules.length,'Ánh xạ lỗi: '+model.errorMappings.length,'Điểm cần làm rõ: '+model.unresolvedRequirements.length].join('\n'),sources:model.fields.slice(0,8).map(f=>this.sourceName(f.source))};
  }
  if(action==='review'){
   const revision=this.analyzeSpec(spec).revision;
   if(!currentResult||currentResult.model.revision!==revision)return {action,agent:'chat-quality-reviewer',answer:'Chưa có bảng testcase cho spec hiện tại. Hãy yêu cầu “Sinh testcase” trước.',sources:[]};
   const {coverage,audit}=this.callAgent('chat-quality-reviewer','review',{result:currentResult}).result;
   return {action,agent:'chat-quality-reviewer',answer:['Đã đánh giá bảng testcase hiện tại.','Bao phủ có căn cứ: '+coverage.covered+'/'+coverage.total,'Trùng lặp: '+audit.duplicates.length,'Cảnh báo kiểm chứng: '+audit.criticWarnings.length,'Cần QA xác nhận: '+audit.reviewRequired,...coverage.gaps.slice(0,10).map(g=>'• '+g.message)].join('\n'),sources:[],audit};
  }
  const plan=this.callAgent('chat-payload-planner',action,{spec}).result;
  const list=action==='payload'?plan.payloads:plan.links;
  return {action,agent:'chat-payload-planner',answer:list.length?JSON.stringify(list.slice(0,8),null,2):'Chưa có dữ liệu đủ căn cứ cho '+(action==='payload'?'payload':'chuỗi API')+'. Cần OpenAPI JSON hoặc contract chi tiết.',sources:[]};
 }

 generate(spec,options){return this.generateTestcases(spec,options);}
 validateTestcases(testcases,spec){
  const model=this.analyzeSpec(spec),requirements=this.requirements(model);
  return this.callAgent('verification','verify',{model,requirements,cases:testcases}).result;
 }
 analyzeCoverage(testcases,spec){return coverage(this.extractRequirements(spec),testcases);}
 ask(question,context={}){
  const multi=this.catalog?.pack?.semantic.routing.allowMultipleIntents&&
   String(question).split(/(?<=\?)\s*|[;\n]+|\s+(?:và|va|and)\s+(?=(?:cho (?:toi|tôi) biết|bao nhiêu|bao nhieu|khi nao|khi nào|tại sao|tai sao|what|which|how|why|trường nào|truong nao|neu|nếu|mã lỗi|ma loi|endpoint|phi bao nhieu|phí bao nhiêu)\b)/iu).map(part=>part.trim()).filter(Boolean);
  if(multi?.length>1){
   const replies=multi.slice(0,5).map(part=>this.ask(part,context));
   return {answer:replies.map((reply,index)=>(index+1)+'. '+reply.answer).join('\n\n'),
    sources:[...new Set(replies.flatMap(reply=>reply.sources))].slice(0,30)};
  }

  const q=QA.normalize(question);
  const spec=typeof context==='string'?context:context.spec;
  const hasSpec=spec!=null&&String(spec).trim()!=='';
  const projectId=context?.projectId;
   if(!hasSpec&&this.chatSpec!=null){this.chatSpec=null;this.chatModel=null;this.chatFocus=null;}
  if(projectId!==this.chatProjectId){this.chatModel=null;this.chatFocus=null;this.chatProjectId=projectId;}
  if(hasSpec&&spec!==this.chatSpec){this.chatSpec=spec;this.chatFocus=null;this.chatModel=null;}
  if(hasSpec&&!this.chatModel)this.chatModel=this.lastSpec===spec?this.lastResult?.model??this.analyzeSpec(spec):this.analyzeSpec(spec);
  const stt=q.match(/\b(?:testcase|test case|stt|case)\s+(\d+\.\d+)\b/)?.[1];
  const coverageQuestion=/coverage|thieu testcase|chua co testcase|can lam ro|spec con thieu gi/.test(q);
  const testcaseQuestion=/can kiem thu gi|can test gi|testcase nao|test gi|sinh bao nhieu testcase/.test(q);
  const query=hasSpec&&QA.analyzeQuery?QA.analyzeQuery(question,this.chatModel,this.chatFocus,this.chatConfig()):null;
  const intentCandidates=this.intentModel?.predict(question)??[];
  if(query)query.learnedIntents=intentCandidates;
  const dialogue=this.chatConfig().conversation;
  const scope=hasSpec?this.chatModel?.revision??spec:null;
  const scopedHistory=this.chat.filter(item=>item.scope===scope&&item.projectId===projectId);
   let response=QA.conversationReply?.(question,dialogue,scopedHistory);
   if(!response&&hasSpec&&!stt&&!coverageQuestion&&!testcaseQuestion){
    response=QA.scenarioReply?.(question,this.chatModel,query,scopedHistory,this.chatFocus);
    if(response?.focus)this.chatFocus=response.focus;
    if(query&&response?.scenario)query.scenario=response.scenario;
   }
  if(!response&&query&&!stt&&!coverageQuestion&&!testcaseQuestion){
   response=QA.explainConstraint(query,this.chatModel);
   if(response?.focus)this.chatFocus=response.focus;
  }
  if(!response&&hasSpec&&(stt||coverageQuestion||testcaseQuestion)){
   const result=this.lastSpec===spec&&this.lastResult?this.lastResult:this.generateTestcases(spec);
   if(stt){
    const row=this.toRows(result).find(row=>row.stt===stt);
    response=row?{answer:row.description+'\nMong muốn: '+row.expected,sources:[this.sourceName(row.source)]}:
     {answer:'Không tìm thấy testcase '+stt+' trong bảng hiện tại.',sources:[]};
   }else if(coverageQuestion){
    response={answer:[...new Set([...result.coverage.missing.map(r=>r.requirementId+' · '+r.text),...result.questions])].join('\n')||
     'Mỗi yêu cầu đã phân tích có ít nhất một testcase.',sources:result.coverage.missing.map(r=>this.sourceName(r.source))};
   }else{
    response={answer:result.stats.generated+' testcase cho '+result.coverage.covered+'/'+result.coverage.total+' yêu cầu.\n'+
     result.requirements.map(r=>r.text).join('\n'),sources:result.requirements.map(r=>this.sourceName(r.source))};
   }
  }
  if(!response&&hasSpec&&QA.answerSpec){
   const fuzzy=query?.method==='fuzzy'?query.fields[0]?.name:null;
   const config=this.chatConfig();
   const learned=intentCandidates[0];
   if(learned?.exact)config.intents[learned.intent]=[...(config.intents[learned.intent]??[]),question];
   response=QA.answerSpec(fuzzy?question+' '+fuzzy:question,this.chatModel,spec,this.chatFocus,config);
   if(!response&&learned&&!learned.exact&&intentCandidates[1]&&learned.logScore-intentCandidates[1].logScore>=Math.log(3)){
    config.intents[learned.intent]=[...(config.intents[learned.intent]??[]),question];
    response=QA.answerSpec(question,this.chatModel,spec,this.chatFocus,config);
   }
   if(response?.focus?.kind==='field')for(const id of response.focus.ids)this.catalog?.mark('chat:fields');
   if(response?.focus)this.chatFocus=response.focus;
  }
  if(!response){
   const definition=!hasSpec&&this.catalog?.retrieve(question,{section:'apiKnowledge',limit:1})[0];
   if(definition&&/\bHTTP\s+[1-5]\d\d\b/i.test(question)){
    const status=question.match(/\bHTTP\s+([1-5]\d\d)\b/i)[1];
    const record=this.catalog.documents.get('http:'+status)?.record;
    if(record){
     this.catalog.mark(record.id);
     response={answer:'HTTP '+status+' · '+record.text+' (kiến thức chung).',sources:[record.id]};
    }
   }
   const generic=hasSpec?[]:this.catalog?.retrieve(question,{limit:3,projectId}).filter(hit=>hit.record.reviewStatus==='approved'||hit.exact)??[];
   if(!response&&generic.length){
    for(const hit of generic)this.catalog.mark(hit.record.id);
    response={answer:generic.map(hit=>hit.record.text).join('\n'),sources:generic.map(hit=>hit.record.id)};
   }
   const hits=hasSpec?[]:this.retrieveKnowledge(question,4).filter(hit=>hit.similarity>=.26);
   response??={answer:hits.length?hits.map(hit=>hit.entry.spec??hit.entry.concept).join('\n'):
    hasSpec?dialogue?.unknown?.spec??'Chưa tìm thấy thông tin trả lời câu hỏi này trong spec hiện tại.':
    dialogue?.unknown?.general??'Chưa đủ căn cứ trong dữ liệu local để trả lời.',
    sources:hits.map(hit=>hit.entry.id+' · '+hit.entry.source)};
  }
  const reply={answer:response.answer,...(response.kind?{kind:response.kind}:{}),...(response.scenario?{scenario:response.scenario}:{}),sources:[...new Set(response.sources)].slice(0,30)};
  this.lastQuery=query;
  this.lastQuestion=question;
  this.chat.push({question,...reply,scope,projectId});if(this.chat.length>50)this.chat.shift();
  return reply;
 }
 chatConfig(){
  const old=root.QA5_DEFAULT?.chat??{}, current=this.catalog?.pack?.chat??{};
  const conversation=old.conversation;
  const intents={...old.intents,...current.intents};
  for(const [id,phrases] of Object.entries(conversation?.intentPhrases??{})){
   intents[id]=[...new Set([...(intents[id]??[]),...phrases])];
  }
  return {conversation,aliases:this.catalog?.pack?.semantic.aliases,intents,locations:{...old.locations,...current.locations},concepts:{...old.concepts,...current.concepts}};
 }
 sourceName(source){return source?.line?'Dòng '+source.line:source?.pointer??'Spec hiện tại';}
 toRows(result=this.lastResult){
  if(!result)return [];
  const rows=[];
  let group=0;
  const display=text=>String(text??'').replace(/\bresponse\.body\s*·\s*/gi,'');
  for(const req of result.requirements){
   const cases=result.testcases.filter(c=>c.requirementId===req.id);
   if(!cases.length)continue;
   group++;
   rows.push({stt:String(group),description:display(req.text),expected:'',yesNo:'',requirementId:req.id,source:req.source});
   for(const [index,c] of cases.entries())rows.push({stt:group+'.'+(index+1),caseId:c.id,requirementId:req.id,source:req.source,
    description:display([c.title,...c.steps.map((step,i)=>(i+1)+'. '+step)].join('\n')),expected:display(c.expected),yesNo:c.yesNo??''});
  }
  return rows;
 }
 exportTestcases(format='json',result=this.lastResult){
  const rows=this.toRows(result).map(({stt,description,expected,yesNo})=>({stt,description,expected,yesNo}));
  if(format==='json')return JSON.stringify(rows,null,2);
  if(format==='csv')return '\ufeff'+[['STT','Mô tả cách làm','Mong muốn','Yes/No'],...rows.map(row=>Object.values(row))]
   .map(row=>row.map(value=>'"'+String(value).replaceAll('"','""')+'"').join(',')).join('\r\n');
  throw Error('Định dạng export không hỗ trợ.');
 }
 captureFeedback(feedback){
  if(!['approved','correction','rejected','duplicate','missing'].includes(feedback?.quality))throw Error('Cần chọn đánh giá chất lượng riêng khỏi Yes/No.');
  const privacy=value=>String(value??'').replace(/\bBearer\s+[A-Za-z0-9._-]{12,}/gi,'Bearer [REDACTED]')
   .replace(/\b(?:password|api[_-]?key|secret)\s*[:=]\s*[^\s,;]+/gi,match=>match.split(/[:=]/)[0]+'=[REDACTED]');
  const item={id:'FB-'+(this.knowledge.feedback.length+1),quality:feedback.quality,reason:privacy(feedback.reason).slice(0,2000),
   requirement:privacy(feedback.requirement),testcase:{
    title:privacy(feedback.testcase?.title),type:feedback.testcase?.type,
    steps:(feedback.testcase?.steps??[]).map(privacy),expected:privacy(feedback.testcase?.expected),
   },timestamp:new Date().toISOString()};
  let imported;
  if(!['rejected','duplicate'].includes(item.quality)){
   const domain=this.lastResult?.model?.domains?.[0]?.domain??'general';
   imported=this.knowledge.merge([{id:'CASE-'+item.id,spec:item.requirement,testcases:[item.testcase],source:'qa-feedback',
    kind:'testcase-feedback',domain,sourceRef:{...(typeof feedback.sourceRef==='object'?feedback.sourceRef:{location:feedback.sourceRef??null}),revision:this.lastResult?.model?.revision??null,operation:feedback.operation??null},createdAt:item.timestamp,
    content:{requirement:item.requirement,testcase:item.testcase},status:'pending',reviewer:null}]);
  }
  this.knowledge.feedback.push(item);
  if(!imported?.added)this.knowledge.version++;
  this.remember();
  return {...item,entryId:imported?.added?'CASE-'+item.id:null};
 }
 learn(feedback){return this.callAgent('learning','capture-feedback',{feedback}).result;}
 reviewKnowledge(id,decision,{benchmark}={}){
  const previousResult=this.lastResult;
  if(!benchmark||decision!=='approved'){
   const item=this.knowledge.review(id,decision);this.remember();return item;
  }
  const before=this.benchmark(benchmark), snapshot=this.saveCheckpoint();
  try{
   const item=this.knowledge.review(id,decision);
   const after=this.benchmark(benchmark);
   const metrics=['fieldPrecision','fieldRecall','requiredAccuracy','boundaryRecall','expectedFragmentRecall','coverage','retrievalAt3'];
   if(metrics.some(metric=>before[metric]!=null&&after[metric]<before[metric])||after.optionalViolations>before.optionalViolations){
    throw Error('Không duyệt vì chỉ số benchmark giảm. Mục giữ nguyên trạng thái cũ.');
   }
   this.remember();
   return item;
  }catch(error){
   this.loadCheckpoint(snapshot);
   throw error;
  }finally{this.lastResult=previousResult;}
 }
 async importSpecs(files,{report=()=>{}}={}){
  const list=Array.from(files??[]);
  if(!list.length||list.length>50)throw Error('Chọn từ 1 đến 50 tệp spec mỗi lượt.');
  const previous={result:this.lastResult,spec:this.lastSpec,usage:this.catalog?new Map(this.catalog.usage):null};
  const entries=[], failures=[];
  let documents=0, testcaseDrafts=0;
  try{
   for(const [index,file] of list.entries()){
    const name=String(file?.name??'').trim();
    report({index:index+1,total:list.length,name});
    await new Promise(resolve=>setTimeout(resolve,0));
    try{
     if(!/\.(md|markdown|txt|tsv|json)$/i.test(name)||typeof file.text!=='function')throw Error('Định dạng spec chưa hỗ trợ.');
     if(file.size>5*1024*1024)throw Error('Spec vượt 5 MiB.');
     const text=(await file.text()).trim();
     if(!text)throw Error('Spec rỗng.');
     const parsed=/\.json$/i.test(name)?JSON.parse(text):text;
     if(typeof parsed==='object'&&(!parsed||!(
       parsed.paths||['input','output','header','responseHeader','query','path','businessRules','decisionRules'].some(key=>Array.isArray(parsed[key]))
     )))throw Error('JSON cần là OpenAPI, Swagger hoặc contract spec. Dùng Import JSON cho bộ mẫu học.');
     const result=this.generateTestcases(parsed,{onlyExplicitExpected:true});
     const {model}=result;
     const singleOperation=model.operations.length===1?model.operations[0].id:null;
     const domain=model.domains?.[0]?.domain??'general';
     const local=[];
     const put=(category,id,spec,location,body,operation=singleOperation)=>{
      if(!spec?.trim()||!location)return;
      const testcase=result.testcases.filter(c=>c.requirementId===id&&c.explicitExpected&&c.source==='acceptance-spec')
       .map(c=>({title:c.title,type:c.type,steps:c.steps.slice(),expected:c.explicitExpected}));
      local.push({
       kind:'spec-import',spec:spec.slice(0,20000),domain,source:file.webkitRelativePath||name,
       sourceRef:{document:file.webkitRelativePath||name,revision:model.revision,requirementId:id,
        operation, ...(location.line?{line:location.line}:{pointer:location.pointer})},
       content:{category,...body,excerpt:location.text??null},testcases:testcase,
      });
     };
     for(const f of model.fields)put('field',f.id,f.name+' · '+f.location+' · '+(f.type??'kiểu chưa rõ')+
      (f.description?' · '+f.description:''),f.source,
      {name:f.name,location:f.location,datatype:f.type,required:f.required,format:f.format},f.operation??singleOperation);
     for(const r of model.businessRules)put('rule',r.id,r.text,r.source,{categoryName:r.category,expected:r.expected??null});
     for(const [i,e] of model.errorMappings.entries())put('error','ERR-'+(i+1),
      ['HTTP '+e.status,e.code,e.condition].filter(Boolean).join(' · '),e.source,{status:e.status,code:e.code??null},e.operation??singleOperation);
     for(const role of model.access?.roles??[])put('role','ROLE-'+role.code,role.code+' · '+role.scope,role.source,
      {name:role.name,scope:role.scope});
     if(!local.length)throw Error('Không trích được mục tri thức có vị trí nguồn.');
     entries.push(...local);documents++;testcaseDrafts+=local.reduce((total,item)=>total+item.testcases.length,0);
    }catch(error){failures.push({name,error:error.message});}
   }
   const merged=entries.length?this.importKnowledge(entries):{added:0,total:this.knowledge.entries.size};
   return {...merged,documents,extracted:entries.length,testcaseDrafts,failures};
  }finally{
   this.lastResult=previous.result;this.lastSpec=previous.spec;
   if(previous.usage)this.catalog.usage=previous.usage;
  }
 }
 async importTrainingData(files){
  const list=Array.isArray(files)?files:Array.from(files??[]);
  const entries=[];
  const loaded=[];
  for(const file of list){
   if(Number(file?.size)>25*1024*1024)throw Error('Mỗi tệp JSON tối đa 25 MiB.');
   const bytes=typeof file?.arrayBuffer==='function'?await file.arrayBuffer():null;
   const data=bytes?JSON.parse(new TextDecoder().decode(bytes)):
    typeof file?.text==='function'?JSON.parse(await file.text()):typeof file==='string'?JSON.parse(file):file;
   loaded.push({file,data,bytes});
  }
  for(const manifest of loaded.filter(item=>Array.isArray(item.data?.shards))){
   for(const shard of manifest.data.shards.filter(shard=>shard.sha256)){
    const local=loaded.find(({file})=>file?.webkitRelativePath?.endsWith('/'+shard.file));
    if(!local?.bytes)continue; // A partial selection can import any selected shard.
    if(!root.crypto?.subtle)throw Error('Trình duyệt không có SHA-256 để xác minh manifest.');
    const digest=new Uint8Array(await root.crypto.subtle.digest('SHA-256',local.bytes));
    const checksum=[...digest].map(byte=>byte.toString(16).padStart(2,'0')).join('');
    if(checksum!==shard.sha256)throw Error('Checksum không khớp: '+shard.file);
   }
  }
  const packs=[];
  for(const {data} of loaded){
   if(data?.schemaVersion!=null&&![1,2].includes(data.schemaVersion))throw Error('Schema không được hỗ trợ.');
   if(data?.shards&&!data.entries&&!data.examples)continue;
   if(data?.testDesign&&data.agents){packs.push(data);continue;}
   if(data?.chat&&!data.entries&&!data.examples){
    if(![1,2,undefined].includes(data.schemaVersion))throw Error('Schema chat không được hỗ trợ.');
    const pack=QA.clone(packs.at(-1)??this.catalog?.pack);
    if(!pack)throw Error('Thiếu knowledge pack cơ sở.');
    for(const section of ['intents','locations','concepts'])pack.chat[section]={...pack.chat[section],...data.chat[section]};
    packs.push(pack);continue;
   }
   const incoming=Array.isArray(data)?data:data?.entries??data?.examples;
   if(!Array.isArray(incoming))throw Error('Tệp không có entries/examples.');
   entries.push(...incoming);
  }
  if(!entries.length&&!packs.length)throw Error('Không có mẫu dữ liệu.');
  const next=packs.length?new QA.Catalog(packs.at(-1),this.catalog?.overlays??[]):null;
  if(next?.conflicts.length)throw Error('Pack có '+next.conflicts.length+' ID mâu thuẫn.');
  const result=entries.length?this.knowledge.merge(entries):{added:0,total:this.knowledge.entries.size};
  if(next){
   this.catalog=next;this.installPipeline();this.knowledge.version++;
   this.chatModel=null;this.chatFocus=null;
  }
  this.remember();
  return {...result,packVersion:next?.pack.metadata.knowledgeVersion};

 }
 importKnowledge(data){
  if(data?.testDesign&&data?.agents){
   const next=new QA.Catalog(data,this.catalog?.overlays??[]);
   if(next.conflicts.length)throw Error('Pack có ID mâu thuẫn.');
   this.catalog=next;this.installPipeline();this.knowledge.version++;
   this.chatModel=null;this.chatFocus=null;this.remember();
   return {added:0,total:this.knowledge.entries.size,packVersion:next.pack.metadata.knowledgeVersion};
  }
  if(data?.schemaVersion!=null&&![1,2].includes(data.schemaVersion))throw Error('Schema không được hỗ trợ.');
  const result=this.knowledge.merge(data);this.remember();return result;
 }
 reviewCatalogRecord(id,decision){
  if(!['approved','rejected'].includes(decision))throw Error('Trạng thái review không được hỗ trợ.');
  const revision=this.catalog?.overlays.find(record=>record.id===id);
  if(!revision)throw Error('Chỉ duyệt được bản biên tập trong catalog.');
  const pack=QA.clone(this.catalog.pack);
  if(revision.rule&&decision==='approved'){
   const index=pack.testDesign.rules.findIndex(rule=>rule.id===revision.rule.id);
   if(index<0)pack.testDesign.rules.push(revision.rule);
   else pack.testDesign.rules[index]=revision.rule;
  }
  const next=new QA.Catalog(pack,this.catalog.overlays.map(record=>record.id===id?{...record,reviewStatus:decision}:record));
  next.usage=new Map(this.catalog.usage);this.catalog=next;this.knowledge.version++;this.remember();
  return this.catalog.documents.get(id).record;
 }
 incrementalTrain(data){return this.importKnowledge(data);}
 train(){
  const start=performance.now();
  this.knowledge.rebuild();
  return {modelVersion:this.knowledge.version,trainingMs:performance.now()-start,documents:this.knowledge.documents.size};
 }
 exportTrainingData(){return this.saveCheckpoint();}
 approveIntent(text,intent){
  if(!Object.hasOwn(this.chatConfig().intents,intent))throw Error('Intent chưa được hỗ trợ.');
  if(this.intentModel.add({text,intent,status:'approved'})){this.knowledge.version++;this.remember();}
 }
 findKnowledgePath(spec,from,to,depth){return QA.shortestPath(this.buildKnowledgeGraph(spec),from,to,depth);}
 exportDomain(domain){
  if(!Object.hasOwn(this.catalog.pack.businessDomains,domain))throw Error('Domain không hợp lệ.');
  return {schemaVersion:1,domain,entries:[...this.knowledge.entries.values()].filter(e=>e.domain===domain),
   catalogRecords:[...this.catalog.documents.values()].map(d=>d.record).filter(r=>r.domain===domain||r.domains?.includes(domain))};
 }
 saveCheckpoint(){
  const snapshot=this.knowledge.checkpoint();snapshot.model.datasetVersion=snapshot.version;
  snapshot.agentMemory=QA.clone([...(this.agentMemory??new Map()).entries()]);
  if(this.intentModel)snapshot.intentExamples=[...this.intentModel.records.values()];
  if(this.catalog?.pack){
   snapshot.knowledgePack=QA.clone(this.catalog.pack);snapshot.catalogRecords=QA.clone(this.catalog.overlays);
   snapshot.usage=Object.fromEntries(this.catalog.usage);
  }
  return snapshot;
 }
 editCatalogRecord(record){
  if(!this.catalog?.pack)throw Error('Thiếu knowledge pack.');
  if(!record?.id||!record?.text?.trim())throw Error('Cần ID và nội dung.');
  const existing=this.catalog.documents.get(record.id)?.record;
  let rule;
  if(existing?.section==='testDesign.rules'||record.text.trim().startsWith('{')){
   const parsed=JSON.parse(record.text);
   if(existing?.section==='testDesign.rules'||parsed.triggers){
    rule={...parsed,id:existing?.id??record.id,requiresEvidence:true,status:'candidate'};
    const validation=QA.clone(this.catalog.pack);
    validation.testDesign.rules=validation.testDesign.rules.filter(item=>item.id!==rule.id).concat(rule);
    this.catalog.validate(validation);
   }
  }
  const revision={...record,rule,id:existing?record.id+'@v'+(this.knowledge.version+1):record.id,
   section:'manager',reviewStatus:'pending',previousId:existing?.id};
  const next=new QA.Catalog(this.catalog.pack,[...this.catalog.overlays,revision]);
  if(next.conflicts.length)throw Error('ID mâu thuẫn.');
  next.usage=new Map(this.catalog.usage);
  this.catalog=next;this.knowledge.version++;this.remember();return revision;
 }

 remember(){
  const snapshot=this.saveCheckpoint();
  this.checkpoints.set(snapshot.version,snapshot);
  if(this.checkpoints.size>5)this.checkpoints.delete(this.checkpoints.keys().next().value);
 }
 loadCheckpoint(snapshot){
  if(snapshot?.schemaVersion!==1||!Array.isArray(snapshot.entries)||!Number.isInteger(snapshot.version))throw Error('Checkpoint không hợp lệ.');
  if(snapshot.entries.some(entry=>!['pending','reference','approved','rejected','deprecated'].includes(entry?.reviewStatus)))throw Error('Trạng thái trong checkpoint không hợp lệ.');
  const restored=new QA.KnowledgeStore(snapshot.entries);
  const regenerated=restored.checkpoint().model;
  if(snapshot.model && (snapshot.model.algorithm!==regenerated.algorithm||
      JSON.stringify(snapshot.model.counts)!==JSON.stringify(regenerated.counts)))throw Error('Trọng số checkpoint không khớp dataset.');
  restored.feedback=Array.isArray(snapshot.feedback)?QA.clone(snapshot.feedback):[];
  restored.version=snapshot.version;
  const catalog=QA.Catalog?new QA.Catalog(snapshot.knowledgePack??root.QA5_DEFAULT?.primaryPack,snapshot.catalogRecords??[]):null;
  if(catalog?.conflicts.length)throw Error('Checkpoint có ID catalog mâu thuẫn.');
  if(catalog)catalog.usage=new Map(Object.entries(snapshot.usage??{}).filter(([,n])=>Number.isFinite(n)&&n>=0));
  const intentModel=QA.IntentModel?new QA.IntentModel(snapshot.intentExamples??[]):null;
  this.knowledge=restored;this.intentModel=intentModel;this.catalog=catalog;this.chatModel=null;this.chatFocus=null;
  this.agentMemory=new Map((Array.isArray(snapshot.agentMemory)?snapshot.agentMemory:[]).filter(x=>Array.isArray(x)&&typeof x[0]==='string'&&Array.isArray(x[1]?.turns)).slice(-20));this.activeAgentMemory=null;this.chat=[];
  if(this.catalog?.pack)this.installPipeline();
  this.remember();
  return this.getStatistics();
 }
 rollback(version){
  const snapshot=this.checkpoints.get(Number(version));
  if(!snapshot)throw Error('Checkpoint không có trong phiên.');
  return this.loadCheckpoint(snapshot);
 }
 getStatistics(){
  const entries=[...this.knowledge.entries.values()];
  const count=status=>entries.filter(entry=>entry.reviewStatus===status).length;
  return {datasetVersion:this.knowledge.version,modelVersion:1,examples:entries.length,
   approved:count('approved'),pending:count('pending'),reference:count('reference'),
   testcases:entries.reduce((sum,e)=>sum+(e.testcases?.length??0),0),vocabulary:this.knowledge.postings.size,
   catalogRecords:this.catalog?.documents.size??0,rules:this.catalog?.pack?.testDesign.rules.length??0,
   techniques:this.catalog?.pack?.testDesign.techniques.length??0,usedKnowledge:this.catalog?.usage.size??0,
   knowledgeVersion:this.catalog?.pack?.metadata.knowledgeVersion,
   feedback:this.knowledge.feedback.length,inferenceMs:this.lastResult?.stats.inferenceMs};
 }
 benchmark(dataset){
  const previousResult=this.lastResult, previousSpec=this.lastSpec;
  const usage=this.catalog?new Map(this.catalog.usage):null;
  try{return this.measureBenchmark(dataset);}
  finally{this.lastResult=previousResult;this.lastSpec=previousSpec;if(usage)this.catalog.usage=usage;}
 }
 measureBenchmark(dataset){
  const start=performance.now(), details=[];
  let tp=0,fp=0,fn=0,optionalViolations=0,boundaryHits=0,boundaryTotal=0,retrievalHits=0,retrievalTotal=0;
  let requiredHits=0,requiredTotal=0,expectedHits=0,expectedTotal=0,covered=0,requirementsTotal=0;
  for(const example of dataset.examples??dataset){
   const result=this.generateTestcases(example.spec);
   const expected=new Map((example.fields??[]).map(f=>[f.location+':'+f.name,f]));
   const actual=new Map(result.model.fields.map(f=>[f.location+':'+f.name,f]));
   for(const [key,f] of expected){
    if(actual.has(key)){tp++;if(actual.get(key).required===f.required)requiredHits++;}
    else fn++;
    requiredTotal++;
    const cases=result.testcases.filter(c=>c.requirementId===actual.get(key)?.id);
    if(f.required===false&&cases.length)optionalViolations++;
    for(const boundary of f.boundaries??[]){boundaryTotal++;if(cases.some(c=>c.type==='boundary'&&c.data===boundary))boundaryHits++;}
   }
   for(const key of actual.keys())if(!expected.has(key))fp++;
   for(const fragment of example.expectedFragments??[]){
    expectedTotal++;
    if(result.testcases.some(c=>c.expected.includes(fragment)))expectedHits++;
   }
   covered+=result.coverage.covered;requirementsTotal+=result.coverage.total;
   if(example.retrieval){
    retrievalTotal++;
    if(this.retrieveKnowledge(example.retrieval.query,3).some(hit=>hit.entry.id===example.retrieval.id))retrievalHits++;
   }
   details.push({id:example.id,cases:result.testcases.length,coverage:result.coverage.covered+'/'+result.coverage.total,
    inferenceMs:result.stats.inferenceMs});
  }
  const ratio=(a,b)=>b?a/b:null;
  return {examples:details.length,fieldPrecision:ratio(tp,tp+fp),fieldRecall:ratio(tp,tp+fn),
   requiredAccuracy:ratio(requiredHits,requiredTotal),optionalViolations,boundaryRecall:ratio(boundaryHits,boundaryTotal),
   expectedFragmentRecall:ratio(expectedHits,expectedTotal),coverage:ratio(covered,requirementsTotal),
   retrievalAt3:ratio(retrievalHits,retrievalTotal),elapsedMs:performance.now()-start,details};
 }
 dispose(){for(const provider of this.providers.values())provider.dispose?.();this.providers.clear();this.orchestrator.history.length=0;this.chat.length=0;this.lastResult=null;}
}
QA.coverageForUI=coverage;
QA.LocalAgent=LocalAgent;
QA.Orchestrator=Orchestrator;
QA.TestcaseAI=TestcaseAI;
root.TestcaseAI=TestcaseAI;
if(typeof module!=='undefined'&&module.exports)module.exports=TestcaseAI;
})(globalThis);
