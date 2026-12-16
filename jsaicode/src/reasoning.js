(function (QA) {
'use strict';
const N='-?\\d+(?:[.,]\\d+)*';
const clean = value=>value.trim().replace(/[.!]$/,'');
const normalized = QA.normalize;
const fieldName = (text, model) => {
 const n=normalized(text);
 const found=model.fields.find(f=>normalized(f.name)===n);
 if(found)return found.name;
 const alias=globalThis.QA5_DEFAULT?.fieldAliases?.[n];
 if(model.fields.some(f=>f.name===alias))return alias;
 const byDescription=model.fields.filter(f=>normalized(f.description).startsWith(n+' '));
 const names=new Set(byDescription.map(f=>f.name));
 return names.size===1?[...names][0]:clean(text);
};
const opMap={'từ':'gte','from':'gte','at least':'gte','ít nhất':'gte','dưới':'lt','below':'lt','under':'lt','>=':'gte','>':'gt','<':'lt','<=':'lte'};
function quantity(text){return QA.number(text);}
function extractDecision(rule, model){
 if(rule.decision){
  const d=rule.decision, operator={'>=':'gte','>':'gt','<=':'lte','<':'lt','==':'eq'}[d.operator];
  if(operator&&Number.isFinite(d.threshold)&&d.field&&typeof d.then==='string'&&typeof d.else==='string')return {
   variable:d.field,operator,threshold:d.threshold,step:d.type==='integer'?1:d.step,thenText:d.then,elseText:d.else,
  };
  return null;
 }
 const re=new RegExp(`^(?:Nếu|If)\\s+(?:(\\w+)\\s*=\\s*([\\w-]+)\\s+(?:và|and)\\s+)?(.+?)\\s+(từ|dưới|ít nhất|from|at least|below|under|>=|<=|>|<)\\s*(${N})(?:\\s+(?:VND|USD|đ|units?))?(?:\\s+(?:trở lên|or more))?[, ]+?(?:thì|then)\\s+(.+)$`,'iu');
 const match=rule.text.match(re);
 if(!match)return null;
 const [,guardField,guardValue,subject,operator,thresholdText,consequence]=match;
 const clauses=consequence.split(/[,;. ]+\b(?:otherwise|else)\b\s*[:,]?\s*|[,;. ]+ngược lại\s*[:,]?\s*/iu);
 const assignment=new RegExp(`^(.+?)\\s*(?:=|bằng|là|is|equals?)?\\s+(${N})(?:\\s+(?:VND|USD|đ|units?))?\\.?$`,'iu');
 const then=clean(clauses[0]).match(assignment);
 if(!then)return null;
 const otherwise=clauses[1]?.match(new RegExp(`^(?:(.*?)\\s+)?(${N})(?:\\s+(?:VND|USD|đ|units?))?\\.?$`,'iu'));
 const variable=fieldName(subject,model);
 const output=fieldName(then[1],model);
 const field=model.fields.find(f=>f.name===variable&&f.location.startsWith('request'));
 // Money specified in whole currency units allows a one-unit step in these examples.
 const integral=field?.type==='integer'||(!field&&/\bVND\b/i.test(rule.text)&&Number.isInteger(quantity(thresholdText)));
 return {variable,operator:opMap[operator.toLowerCase()],threshold:quantity(thresholdText),step:integral?1:field?.step,
  guard:guardField?{field:guardField,value:guardValue}:null,output,
  thenValue:quantity(then[2]),elseValue:otherwise?quantity(otherwise[2]):undefined};
}
function extractRule(rule, model){
 const {text}=rule;
 const d=extractDecision(rule,model);
 if(d)return {...rule,concept:'threshold',decision:d};
 const constant=text.match(new RegExp(`^(?:Nếu|If)\\s+(\\w+)\\s*=\\s*([\\w-]+)\\s+(?:thì|then)\\s+(.+?)\\s*(?:bằng|=|equals|is)\\s*(${N})(?:\\s+\\w+)?\\.?$`,'iu'));
 if(constant)return {...rule,concept:'conditional-value',guard:{field:constant[1],value:constant[2]},output:fieldName(constant[3],model),value:quantity(constant[4])};
 const numberRange=text.match(new RegExp(`^(.+?) phải là số nguyên,\\s*tối thiểu\\s+(${N})\\s*\\w*\\s+và tối đa\\s+(${N})`,'iu'));
 if(numberRange)return {...rule,concept:'numeric-range',entity:fieldName(numberRange[1],model),
  minimum:quantity(numberRange[2]),maximum:quantity(numberRange[3])};
 const daily=text.match(new RegExp(`^Hạn mức (.+?) trong ngày là\\s+(${N}).*?cộng với\\s+(\\w+)\\s+không được vượt quá hạn mức`,'iu'));
 if(daily)return {...rule,concept:'cumulative-limit',entity:daily[1],threshold:quantity(daily[2]),variable:daily[3]};
 const conditionalRequired=text.match(/^(?:Nếu|If)\s+(\w+)\s*=\s*([\w-]+)[, ]+?(?:thì|then)\s+(\w+)\s+(?:là )?(?:bắt buộc|required|is required)[.!]?$/iu);
 if(conditionalRequired&&model.fields.some(f=>f.name===conditionalRequired[3]&&f.location.startsWith('request')))return {
  ...rule,concept:'conditional-required',guard:{field:conditionalRequired[1],value:conditionalRequired[2]},entity:conditionalRequired[3]};
 const unique=text.match(/^([\w.-]+) phải duy nhất trong database(?:,|[.!]|$)/iu) ?? text.match(/^(.+?)\s+(?:phải (?:là )?duy nhất|không (?:được trùng(?: lặp)?|cho phép lặp lại)|must be unique|must not (?:repeat|be duplicated)|has to be unique)(?:[,.!]|$)/iu);
 if(unique)return {...rule,concept:'uniqueness',entity:unique[1]};
 const transition=text.match(/^(.+?)\s+(?:chuyển từ|can transition from|transitions? from)\s+([\w-]+)\s+(?:sang|đến|to)\s+([\w-]+)[.!]?$/iu)
  ??text.match(/^(.+?)\s+([\w-]+)\s+được\s+.+?\s+thành\s+([\w-]+)[.!]?$/iu);
 if(transition)return {...rule,concept:'state',entity:transition[1],from:transition[2],to:transition[3]};
 const permission=text.match(/^(?:Chỉ|Only)\s+(.+?)\s+(?:có quyền|được phép|may|can)\s+(.+?)[.!]?$/iu);
 if(permission)return {...rule,concept:'permission',actor:permission[1],action:permission[2]};
 const state=text.match(/^(.+?)\s+chỉ được\s+(.+?)\s+khi\s+(?:ở trạng thái\s+)?([\w-]+)[.!]?$/iu);
 if(state)return {...rule,concept:'state-gate',entity:state[1],action:state[2],state:state[3]};
 const expiry=text.match(new RegExp(`^(.+?)\\s+hết hạn sau\\s+(${N})\\s+(giây|phút|giờ).*?không còn được phép\\s+(.+?)(?:\\s+và chuyển sang\\s+([\\w-]+))?[.!]?$`,'iu'));
 if(expiry)return {...rule,concept:'expiry',entity:expiry[1],duration:quantity(expiry[2]),unit:expiry[3],action:expiry[4],state:expiry[5]};
 const balance=text.match(/^(.+?)\s+(?:phải\s+)?(?:lớn hơn hoặc bằng|at least|must be >=|>=)\s+([\w]+)(?:\s*\+\s*([\w]+))?[.!]?$/iu);
 if(balance)return {...rule,concept:'lower-limit',entity:fieldName(balance[1].replace(/\s+của.*$/iu,''),model),operands:balance.slice(2).filter(Boolean)};
 const owner=text.match(/^(.+?)\s+phải tồn tại(?:, (thuộc sở hữu của người dùng đang đăng nhập))?\s+và có trạng thái\s+([\w-]+)[.!]?$/iu);
 if(owner)return {...rule,concept:'owner',entity:owner[1],owner:Boolean(owner[2]),state:owner[3]};
 const stored=text.match(/^(.+?)\s+được lưu với trạng thái\s+([\w-]+)[.!]?$/iu);
 if(stored)return {...rule,concept:'stored-state',entity:stored[1],state:stored[2]};
 const duration=text.match(/(?:^|\b)([\w.-]+)\s+(?:phải\s+)?(?:bằng|equals|=)\s+([\w.-]+)\s*([+*-])\s*([\w.-]+)[.!]?$/iu);
 if(duration)return {...rule,concept:'formula',output:duration[1],operator:{'+':'add','-':'subtract','*':'multiply'}[duration[3]],operands:[duration[2],duration[4]]};
 const evidence=normalized(text);
 const conflict=text.match(/cùng (X-Request-ID|idempotency key).*?request body khác nhau.*?HTTP\s+(\d{3})/iu);
 if(conflict)return {...rule,concept:'idempotency-conflict',key:conflict[1],status:+conflict[2]};
 if(/(?:idempotency key|cung x-request-id|same idempotency key)/.test(evidence)&&/(?:mot ban ghi|mot giao dich|khong tao them|only one)/.test(evidence)){
  return {...rule,concept:'idempotency',key:text.match(/X-Request-ID|idempotency key/i)?.[0]??'request ID',
   concurrent:/dong thoi|concurrent/.test(evidence), status:text.match(/HTTP\s+(\d{3})/i)?.[1]};
 }
 if(/rollback/.test(evidence)&&/khong de lai|khong hoan chinh|no partial/.test(evidence))return {...rule,concept:'atomicity'};
 const success=text.match(/^Chỉ trả về HTTP (2\d\d) sau khi (.+?) đã được lưu thành công[.!]?$/iu);
 if(success)return {...rule,concept:'save-before-success',status:+success[1],entity:success[2]};
 const uu=text.match(/tự sinh\s+(\w+)\s+theo chuẩn UUID v4/i);
 if(uu)return {...rule,concept:'generated-uuid',entity:uu[1]};
 if(/khong lam thay doi so du/.test(evidence))return {...rule,concept:'unchanged-balance'};
 if(/khong duoc giong nhau|must be different/.test(evidence))return {...rule,concept:'distinct'};
 return {...rule,concept:'unresolved'};
}
QA.structure = function structure(model, knowledge){
 for(const field of model.fields){
  if(field.minimum!=null||field.maximum!=null)model.constraints.push({id:'C-'+field.id,concept:'numeric-boundary',
   field:field.name,requirementId:field.id,minimum:field.minimum,maximum:field.maximum,step:field.step,
   exclusiveMinimum:field.exclusiveMinimum,exclusiveMaximum:field.exclusiveMaximum,source:field.source});
  const formula=field.description.match(/^(?:bằng|equals)\s+(\w+)\s*([+*-])\s*(\w+)(?:\s+(giây|phút|seconds?|minutes?))?[.!]?$/iu);
  if(formula)model.relationships.push({id:'REL-'+field.id,requirementId:field.id,concept:'formula',
   output:field.name,operator:{'+':'add','-':'subtract','*':'multiply'}[formula[2]],operands:formula.slice(1,4).filter((_,i)=>i!==1),
   unit:formula[4],source:field.source});
 }
 model.businessRules=model.businessRules.map(rule=>{
  const parsed=extractRule(rule,model);
  const knowledgeHits=knowledge.retrieve(rule.text,3).map(hit=>({id:hit.entry.id,source:hit.entry.source,similarity:hit.similarity}));
  if(parsed.concept==='state')model.stateTransitions.push({ruleId:rule.id,entity:parsed.entity,from:parsed.from,to:parsed.to,source:rule.source});
  if(parsed.decision?.output)model.relationships.push({id:'REL-'+rule.id,requirementId:rule.id,concept:'determines',
   operands:[parsed.decision.variable,...(parsed.decision.guard?[parsed.decision.guard.field]:[])],output:parsed.decision.output,source:rule.source});
  if(parsed.concept==='formula')model.relationships.push({...parsed,id:'REL-'+rule.id,requirementId:rule.id});
  return {...parsed,knowledgeHits,classification:knowledge.classify(rule.text).slice(0,2)};
 });
 const groups=new Map();
 for(const rule of model.businessRules){
  const d=rule.decision;
  if(!d?.output)continue;
  const key=JSON.stringify([d.variable,d.output,d.guard,d.operator,d.threshold]);
  const group=groups.get(key)??[];
  group.push(rule);groups.set(key,group);
 }
 for(const group of groups.values()){
  if(new Set(group.map(r=>r.decision.thenValue)).size>1){
   for(const rule of group)rule.conflict=true;
   model.unresolvedRequirements.push({source:group[0].source,message:'Các quy tắc '+group.map(r=>r.id).join(', ')+' cho kết quả mâu thuẫn tại cùng điều kiện.'});
  }
 }
 return model;
};
QA.graphFrom = function graphFrom(model){
 const nodes=[], edges=[], indexed=new Set();
 const node=(id,type,data={})=>{if(!indexed.has(id)){indexed.add(id);nodes.push({id,type,...data});}};
 const edge=(from,relation,to,evidence)=>edges.push({from,relation,to,evidence});
 for(const field of model.fields){
  node(field.id,'field',{name:field.name,location:field.location,required:field.required,source:field.source});
  node('entity:'+field.name,'entity',{name:field.name});edge(field.id,'identifies','entity:'+field.name,field.source);
 }
 for(const rule of model.businessRules){
  node(rule.id,'businessRule',{text:rule.text,concept:rule.concept,source:rule.source});
  for(const hit of rule.knowledgeHits){
   node(hit.id,'knowledge',{source:hit.source});edge(rule.id,'retrieves',hit.id,rule.source);
  }
  if(rule.from&&rule.to){
   node('state:'+rule.from,'state');node('state:'+rule.to,'state');edge('state:'+rule.from,'transitions_to','state:'+rule.to,rule.source);
  }
 }
 for(const constraint of model.constraints){
  node(constraint.id,'constraint',constraint);edge(constraint.requirementId,'constrains',constraint.id,constraint.source);
 }
 for(const rel of model.relationships){
  node('entity:'+rel.output,'entity',{name:rel.output});
  for(const input of rel.operands){
   node('entity:'+input,'entity',{name:input});edge('entity:'+input,rel.concept,'entity:'+rel.output,rel.source);
  }
 }
 return {nodes,edges};
};
QA.traverse = (graph,id,depth=3) => {
 const visited=new Set([id]), queue=[[id,0]];
 for(let index=0;index<queue.length;index++){
  const [from,level]=queue[index];
  if(level>=depth)continue;
  for(const edge of graph.edges.filter(edge=>edge.from===from)){
   if(!visited.has(edge.to)){visited.add(edge.to);queue.push([edge.to,level+1]);}
  }
 }
 return graph.nodes.filter(node=>visited.has(node.id));
};

const endpoint=(model,operation)=>operation||[model.api.method,model.api.endpoint].filter(Boolean).join(' ')||'API trong đặc tả';
const display=value=>typeof value==='string'?JSON.stringify(value):String(value);
const knownExample={integer:1,number:1,string:'QA sample',boolean:false,array:[1],object:{}};
const formats={
 uuid:['550e8400-e29b-41d4-a716-446655440000','not-a-uuid'],
 'uuid-v4':['550e8400-e29b-41d4-a716-446655440000','not-a-uuid'],
 email:['qa@example.com','invalid-email'],
 'date-time':['2026-01-01T00:00:00Z','not-a-date'],'utc-date-time':['2026-01-01T00:00:00Z','not-a-date'],
};
function make(requirementId,title,steps,expected,type='validation',extras={}){
 return {requirementId,title,steps,expected,type,source:'spec',needsReview:false,...extras};
}
function mapInvalid(model, field, reason){
 const matching=model.errorMappings.filter(e=>!e.operation||e.operation===field.operation).filter(e=>{
  const condition=normalized(e.condition);
  if(reason==='boundary'){
   return /ngoai gioi han|out of range/.test(condition)&&(/\bso tien\b/.test(condition)&&/\bso tien\b/.test(normalized(field.description))||
    condition.includes(normalized(field.name)));
  }
  if(reason==='missing'){
   if(field.name.toLowerCase()==='authorization'&&model.errorMappings.some(row=>/thieu (?:access )?token|missing token/.test(normalized(row.condition)))){
    return /thieu (?:access )?token|missing token/.test(condition);
   }
   return /thieu truong bat buoc|missing required/.test(condition);
  }
  if(reason==='type')return /sai kieu|invalid type|wrong type/.test(condition);
  if(reason==='format')return /sai dinh dang|invalid format/.test(condition);
  if(reason==='field-format')return condition.includes(normalized(field.name))&&/khong hop le|invalid/.test(condition);
  return false;
 });
 return matching.length===1?'HTTP '+matching[0].status+(matching[0].code?', code = '+matching[0].code:'')+'. ':'';
}
QA.boundaryValues = function boundaryValues(field){
 const {minimum,maximum}=field;
 const step=field.type==='integer'?1:field.step;
 if((minimum!=null&&!Number.isFinite(minimum))||(maximum!=null&&!Number.isFinite(maximum))||
    minimum>maximum||(minimum===maximum&&minimum!=null&&(field.exclusiveMinimum||field.exclusiveMaximum)))return {values:[],warning:'Giới hạn mâu thuẫn hoặc không hợp lệ.'};
 if(minimum==null&&maximum==null)return {values:[]};
 if(step==null)return {values:[...new Set([minimum,maximum].filter(v=>v!=null))],warning:'Chưa biết step/precision; chỉ kiểm tra tại ngưỡng được ghi trong spec.'};
 if(!Number.isFinite(step)||step<=0)return {values:[],warning:'Step phải là số dương hữu hạn.'};
 return {values:[...new Set([minimum,maximum].filter(v=>v!=null).flatMap(v=>[-step,0,step].map(delta=>QA.evaluate({operator:'add',operands:[v,delta]},{}))))].sort((a,b)=>a-b)};
};
function meets(field,value){
 return (field.minimum==null||(field.exclusiveMinimum?value>field.minimum:value>=field.minimum))&&
 (field.maximum==null||(field.exclusiveMaximum?value<field.maximum:value<=field.maximum))&&
 (!field.multipleOf||Math.abs(value/field.multipleOf-Math.round(value/field.multipleOf))<1e-8);
}
QA.meetsNumeric = meets;
QA.contractCases = function contractCases(model){
 const cases=[],warnings=[], requirements=[];
 for(const field of model.fields.filter(f=>f.required===true)){
  const output=field.location.startsWith('response'), header=field.location.endsWith('headers'), route=endpoint(model,field.operation);
  const label=field.location+' · '+field.name;
  requirements.push({id:field.id,text:label+(field.description?' — '+field.description:''),source:field.source,field,features:['required',field.type??'unknown']});
  const send='Gửi request hợp lệ tới '+route+(field.responseCondition?' với '+field.responseCondition.field+' = '+field.responseCondition.value:'')+'.';
  const arrayPath=field.name.match(/^(.+)\[\]\.(.+)$/);
  const read=arrayPath?'Trong từng phần tử của '+arrayPath[1]+', kiểm tra '+arrayPath[2]+'.':
   'Kiểm tra '+field.name+' trong '+(header?'header phản hồi':'response body')+(field.status?' của HTTP '+field.status:'')+'.';
  const add=(title,steps,expected,type,meta)=>cases.push(make(field.id,title,steps,expected,type,meta));
  if(output){
   add('Phản hồi có '+(arrayPath?.[2]??field.name),[send,read],arrayPath?arrayPath[2]+' xuất hiện trong mỗi phần tử của '+arrayPath[1]+'.':field.name+' xuất hiện trong phản hồi.','positive');
   if(field.type&&!header){
    const typeName={string:'chuỗi',integer:'số nguyên',number:'số',boolean:'boolean (true hoặc false)',array:'mảng',object:'đối tượng'};
    add('Kiểu dữ liệu của '+(arrayPath?.[2]??field.name),[send,read],(arrayPath?.[2]??field.name)+' được trả về dưới dạng '+(typeName[field.type]??field.type)+'.');
   }
   if(field.nullable===false&&!header)add('Giá trị khác null',[send,read],field.name+' khác null.');
   if(field.format)add('Định dạng '+field.format,[send,read],field.name+' đúng định dạng '+field.format+'.');
   if(field.enum?.length)add('Giá trị được phép',[send,read],field.name+' thuộc '+field.enum.map(display).join(', ')+'.');
   if(field.minimum!=null||field.maximum!=null)add('Giới hạn phản hồi',[send,read],
    field.name+' thỏa '+[field.minimum!=null?(field.exclusiveMinimum?'> ':'≥ ')+field.minimum:null,
    field.maximum!=null?(field.exclusiveMaximum?'< ':'≤ ')+field.maximum:null].filter(Boolean).join(' và ')+'.','boundary');
   const rel=model.relationships.find(rel=>rel.requirementId===field.id&&rel.concept==='formula');
   if(rel)add('Đối chiếu công thức',[send,read,'Lấy '+rel.operands.join(' và ')+' từ dữ liệu phản hồi.'],field.name+' = '+rel.operands.join({add:' + ',subtract:' - ',multiply:' × '}[rel.operator])+(rel.unit?' '+rel.unit:'')+'.');
   if(/trung voi.*request|bang.*trong request|matches.*request/.test(normalized(field.description))){
    add('Đối chiếu với request',[send,read,'So sánh với giá trị tương ứng trong request đã gửi.'],field.name+' khớp giá trị tương ứng trong request.');
   }
   continue;
  }
  const location={'request.body':'request body','request.headers':'header','request.query':'query string','request.path':'đường dẫn'}[field.location]??'request';
  const change=instruction=>[instruction+' Gửi tới '+route+' với các phần còn lại hợp lệ.'];
  const set=value=>change('Đặt '+field.name+' trong '+location+' thành '+display(value)+'.');
  const reject=(reason,text)=>mapInvalid(model,field,reason)+text;
  const fixture=model.requestExample?.value;
  const fromSample=field.location==='request.body'&&fixture&&Object.hasOwn(fixture,field.name)?fixture[field.name]:undefined;
  const sampleValid=field.type==='string'&&typeof fromSample==='string'&&
   fromSample.length>=(field.minLength??0)&&fromSample.length<=(field.maxLength??Infinity)&&
   (!field.digits||/^[0-9]+$/.test(fromSample))&&(!field.enum||field.enum.includes(fromSample));
  const rawValid=sampleValid?fromSample:field.enum?.[0]??formats[field.format]?.[0]??(field.minLength>0&&field.minLength<=250?'1'.repeat(field.minLength):
   (['integer','number'].includes(field.type)?(QA.boundaryValues(field).values.find(v=>meets(field,v))??knownExample[field.type]):knownExample[field.type]));
  const mime=field.name.toLowerCase()==='content-type'&&/^application\/json$/i.test(field.description)?field.description:undefined;
  const needsFixture=field.location==='request.headers'&&/authorization|x-channel/i.test(field.name)&&!field.enum;
  const valid=mime??(needsFixture?undefined:rawValid);
  if(valid!==undefined)add('Chấp nhận '+field.name,set(valid),sampleValid&&field.digits?
   field.name+' được nhận dưới dạng chuỗi '+display(valid)+(valid.startsWith('0')?', giữ nguyên số 0 ở đầu.':'.'):
   display(valid)+' đáp ứng kiểm tra của '+field.name+'.','positive',
   {data:valid,needsReview:Boolean(field.description&&!field.enum&&!field.format&&field.minimum==null&&field.minLength==null)});
  if(needsFixture)add('Chấp nhận '+field.name,change('Dùng '+field.name+' hợp lệ theo vai trò và kênh của tài khoản kiểm thử.'),
   field.name+' hợp lệ với vai trò và kênh đã chọn.','positive',{needsReview:true});
  add('Thiếu '+field.name,change('Bỏ '+field.name+' khỏi '+location+'.'),reject('missing','API báo thiếu '+field.name+'.'),'negative');
  if(!header){
   if(field.type)add('Sai kiểu '+field.name,set(field.type==='string'?123:'abc'),reject('type','API báo '+field.name+' sai kiểu dữ liệu.'),'negative');
   if(field.nullable===false)add('Null tại '+field.name,set(null),'Từ chối do '+field.name+' không cho phép null.','negative');
   if(field.nullable===true)add('Null được phép tại '+field.name,set(null),'Không từ chối '+field.name+' vì null nếu thỏa điều kiện còn lại.','positive');
  }
  if(formats[field.format])add('Sai định dạng '+field.name,set(formats[field.format][1]),reject('format','Từ chối do sai định dạng '+field.format+'.'),'negative');
  if(field.enum?.length){
   for(const value of field.enum.slice(1,20))add('Giá trị '+display(value),set(value),'Chấp nhận giá trị được liệt kê nếu thỏa điều kiện còn lại.','positive');
   const outside=typeof field.enum[0]==='number'?Math.max(...field.enum.filter(Number.isFinite))+1:'__OUTSIDE_ENUM__';
   if(!field.enum.includes(outside)&&field.type!=='boolean')add('Ngoài danh sách '+field.name,set(outside),'Từ chối do giá trị ngoài tập được phép.','negative');
  }
  if(['number','integer'].includes(field.type)){
   const boundary=QA.boundaryValues(field);
   if(boundary.warning)warnings.push({source:field.source,message:field.name+': '+boundary.warning});
   for(const value of boundary.values)add('Giá trị biên '+value,set(value),
    meets(field,value)?'Đạt ràng buộc số của '+field.name+'.':reject('boundary','Từ chối do vi phạm ràng buộc số của '+field.name+'.'),
    'boundary',{data:value,derivation:{kind:'boundary',accepted:meets(field,value)}});
  }
  if(field.type==='string'&&field.minLength>0&&field.nullable===false)add('Chuỗi rỗng tại '+field.name,set(''),
   reject('field-format','Từ chối vì field không đạt độ dài tối thiểu.'),'negative');
  if(field.type==='string'&&(field.minLength!=null||field.maxLength!=null)){
   const lengths=QA.boundaryValues({type:'integer',minimum:field.minLength,maximum:field.maxLength}).values.filter(v=>v>=0&&v<=1000);
   for(const length of lengths){
    const value=typeof valid==='string'&&valid.length===length?valid:'1'.repeat(length);
    add('Độ dài '+length,set(value),length>=(field.minLength??0)&&length<=(field.maxLength??Infinity)
     ?field.name+' có '+length+' ký tự, đúng độ dài cho phép.':reject('field-format','API từ chối '+field.name+' có '+length+' ký tự.'),'boundary',{data:value});
   }
   if(field.digits)add('Ký tự không phải chữ số',set('A'+'1'.repeat(Math.max(0,Math.min(1000,(field.minLength??1)-1)))),reject('field-format','Từ chối do có ký tự không phải chữ số.'),'negative');
  }
  if(field.type==='array'&&field.minItems>0)add('Mảng rỗng',set([]),'Từ chối do '+field.name+' cần ít nhất '+field.minItems+' phần tử.','boundary');
 }
 return {requirements,cases,warnings};
};
function contextAt(model, d, value){
 const context={[d.variable]:value};
 if(d.guard)context[d.guard.field]=d.guard.value;
 const matched=model.businessRules.filter(rule=>{
  const decision=rule.decision;
  if(!decision?.output||rule.conflict||decision.variable!==d.variable)return false;
  if(decision.guard&&context[decision.guard.field]!==decision.guard.value)return false;
  return QA.evaluate({operator:decision.operator,operands:[value,decision.threshold]}, {})||decision.elseValue!=null;
 });
 for(const rule of matched){
  const decision=rule.decision;
  const yes=QA.evaluate({operator:decision.operator,operands:[value,decision.threshold]},{});
  const candidate=yes?decision.thenValue:decision.elseValue;
  if(Object.hasOwn(context,decision.output)&&context[decision.output]!==candidate)throw Error('Mâu thuẫn kết quả '+decision.output+'.');
  context[decision.output]=candidate;
 }
 const pending=model.relationships.filter(rel=>rel.concept==='formula'&&!rel.unit);
 const relations=[];
 for(let round=0;round<3;round++){
  let changed=false;
  for(const rel of pending){
   if(Object.hasOwn(context,rel.output)||!rel.operands.every(key=>Number.isFinite(context[key])))continue;
   context[rel.output]=QA.evaluate({operator:rel.operator,operands:rel.operands},context);
   relations.push(rel);
   changed=true;
  }
  if(!changed)break;
 }
 return {context,relations,decisionIds:matched.map(r=>r.id)};
}
QA.composeAt = contextAt;
function templateCases(knowledge, concept, parameters, rule){
 const strategy=knowledge.strategies(concept).find(e=>
  (e.applicability?.required!==true||parameters.required===true) &&
  (!e.applicability?.dataTypes?.length||e.applicability.dataTypes.includes(parameters.type)));
 if(!strategy)return [];
 const entries=[];
 for(const template of strategy.testcaseTemplates){
  try {
   const bindings={...parameters};
   if(template.valueExpression)bindings.value=QA.evaluate(template.valueExpression,parameters);
   const fill=text=>text.replace(/\{\{\s*(\w+)\s*\}\}/g,(_,name)=>{
    if(!Object.hasOwn(bindings,name))throw Error('Thiếu tham số '+name);
    return String(bindings[name]);
   });
   entries.push(make(rule.id,fill(template.title??template.id),[fill(template.description)],fill(template.expected),
    template.type??'validation',{source:'knowledge-template',knowledgeId:strategy.id,needsReview:strategy.source!=='authored-qa5'}));
  }catch(error){if(!(error instanceof Error))throw error;}
 }
 return entries;
}
function acceptanceScenario(model,rule){
 if(!rule.expected||!model.api.endpoint)return null;
 const text=normalized(rule.text), sample=model.requestExample?.value??{}, customer=sample.customerId;
 const fixtures=model.fixtures??{customers:[],accounts:[]};
 const empty=fixtures.customers.find(c=>c.accountCount===0);
 const own=fixtures.accounts.filter(a=>customer&&a.ownerSuffix===customer.slice(-4));
 const joint=fixtures.accounts.find(a=>a.authorizedJointCif===customer);
 const refs=[rule.id], evidence=[rule.source];
 const support=match=>{
  const source=model.businessRules.find(r=>r.category==='business'&&match.test(normalized(r.text)));
  if(source){refs.push(source.id);evidence.push(source.source);}
  return source;
 };
 let setup, check, expected=rule.expected, type='conditional', m;
 const cif=id=>'Đặt customerId = '+JSON.stringify(id)+'.';
 const error=(status,match)=>{
  const found=model.errorMappings.filter(e=>e.status===status&&match.test(normalized(e.condition)));
  if(found.length===1&&!expected.includes(found[0].code)){
   expected+='; code = '+found[0].code+'.';evidence.push(found[0].source);
  }
 };
 if(/^request hop le, co tai khoan/.test(text)&&customer&&own.length){
  const account=own.find(a=>a.status==='ACTIVE');
  setup=[cif(customer),'Dùng token có ACCOUNT_READ và kênh đúng vai trò; bỏ bộ lọc tùy chọn.'];
  if(account){expected+='; accounts có '+account.id+'.';evidence.push(account.source);}
 }else if(/^khach hang khong co tai khoan/.test(text)&&empty){
  setup=[cif(empty.id),'Dùng token có quyền với CIF này, bỏ bộ lọc.'];evidence.push(empty.countSource);
 }else if(/^khach hang khong ton tai, co quyen/.test(text)){
  setup=['Dùng token có quyền truy vấn toàn bộ CIF và một CIF đúng định dạng đã xác nhận không tồn tại.'];
  error(404,/khach hang khong ton tai/);
 }else if(/^token het han/.test(text)){
  setup=['Giữ payload hợp lệ, dùng token kiểm thử đã hết hạn trong Authorization.'];
  type='negative';support(/token het han/);error(401,/token het han/);
 }else if(/^truy van khach hang ngoai pham vi/.test(text)&&customer){
  const other=fixtures.customers.find(c=>c.id!==customer);
  if(!other)return null;
  setup=['Dùng CUSTOMER của CIF '+customer+' có ACCOUNT_READ và kênh được phép.',cif(other.id)];
  type='permission';support(/customer khong duoc truy van cif/);error(403,/khong co quyen truy van cif/);
 }else if(/^khoang so du khong hop le/.test(text)){
  setup=['Chọn currencies = ["VND"], includeBalance = true, minBalance = 200, maxBalance = 100.'];
  type='negative';support(/minbalance khong duoc lon hon maxbalance/);
 }else if(/^khoang ngay khong hop le/.test(text)){
  setup=['Đặt openedFrom = "2025-01-02" và openedTo = "2025-01-01"; giữ các field khác hợp lệ.'];
  type='negative';support(/openedfrom khong lon hon openedto/);
 }else if((m=text.match(/^pagesize lon hon (\d+)/))){
  setup=['Đặt page = 1 và pageSize = '+(Number(m[1])+1)+'.'];type='negative';
 }else if(/^truy van closed khi includeclosed = false/.test(text)){
  setup=['Đặt statuses = ["CLOSED"], includeClosed = false.'];type='negative';support(/statuses chua closed/);
 }else if(/^khong co quyen bo che/.test(text)){
  setup=['Dùng vai trò khác AUDITOR, có ACCOUNT_READ và quyền truy vấn CIF nhưng thiếu ACCOUNT_UNMASK.',
   'Đặt maskAccountNumber = false.'];type='permission';support(/maskaccountnumber = false yeu cau quyen/);
 }else if(/^core banking (timeout|khong kha dung)/.test(text)){
  const late=text.includes('timeout');
  setup=[late?'Cấu hình Mock Core Banking phản hồi muộn hơn timeout quy định.':'Cấu hình Mock Core Banking không khả dụng.'];
  type='integration';error(late?504:503,late?/core banking timeout/:/core banking khong kha dung/);
 }else if(/^vuot rate limit/.test(text)){
  const limit=model.businessRules.find(r=>/request thu (\d+) trong cua so tra http 429/.test(normalized(r.text)));
  const event=limit&&normalized(limit.text).match(/request thu (\d+)/)?.[1], window=limit&&normalized(limit.text).match(/(\d+) giay/)?.[1];
  if(!event||!window)return null;
  setup=['Dùng một token hợp lệ trong môi trường mock với cửa sổ rate limit sạch.',
   'Gửi '+(Number(event)-1)+' yêu cầu hợp lệ trong '+window+' giây bằng cùng token; gửi yêu cầu tiếp theo trong cửa sổ đó.'];
  type='integration';error(429,/vuot gioi han so luong request/);
  if(/retry-after/i.test(limit.text))expected=expected.replace(/\.$/,'')+'; có header Retry-After.';
  evidence.push(limit.source);refs.push(limit.id);
 }else if(/^truy van tai khoan dong so huu hop le|^includejoint = false/.test(text)&&customer&&joint){
  const include=!text.startsWith('includejoint');
  setup=['Dùng CUSTOMER của CIF '+customer+' trên kênh được phép.',cif(customer),'Đặt includeJoint = '+include+'; bỏ bộ lọc tùy chọn.'];
  expected+='; '+(include?'có ':'không có ')+joint.id+'.';evidence.push(joint.jointSource);
  support(include?/includejoint = true/:/includejoint = false/);
 }else if(/^includebalance = false/.test(text)){
  const omit=support(/includebalance = false phai loai bo/);
  if(!omit)return null;
  setup=['Dùng CIF có tài khoản. Đặt includeBalance = false, bỏ minBalance và maxBalance, dùng sortBy phi tài chính.'];
  check='Đối chiếu các field của từng đối tượng trong data.accounts.';
  expected=omit.text;
  const retained=model.fields.find(f=>f.name.endsWith('.interestRate')&&f.required&&!f.responseCondition);
  if(retained){expected+=' interestRate vẫn xuất hiện.';evidence.push(retained.source);}
 }else if(/^auditor yeu cau bo che/.test(text)){
  setup=['Dùng AUDITOR có ACCOUNT_READ trên kênh INTERNAL, truy vấn CIF có tài khoản, đặt maskAccountNumber = false.'];
  type='permission';support(/auditor luon nhan du lieu da che/);
  const mask=support(/che tam chu so dau/);if(mask)expected+='; '+mask.text;
 }else if(/^phan trang vuot tong so trang/.test(text)){
  const fixture=fixtures.customers.find(c=>c.accountCount>100);
  if(!fixture)return null;
  const size=100, page=Math.ceil(fixture.accountCount/size)+1;
  setup=[cif(fixture.id),'Dùng token có quyền với CIF này, bỏ bộ lọc và đặt page = '+page+', pageSize = '+size+'.'];
  support(/page vuot tong so trang/);evidence.push(fixture.countSource);
 }else if(/^dieu kien loc khong co ket qua/.test(text)&&customer&&own.length&&own.every(a=>a.currency!=='JPY')&&joint?.currency!=='JPY'){
  setup=[cif(customer),'Dùng CUSTOMER có quyền với CIF này; chỉ lọc currencies = ["JPY"].'];
  check='Đối chiếu accounts và totalRecords.';
 }else if(/^goi api nhieu lan/.test(text)){
  setup=['Ghi trạng thái và số dư tài khoản trước test bằng kênh quan sát được phép.',
   'Gửi hai lần cùng payload hợp lệ trên dataset cố định.'];
  check='So sánh trạng thái và số dư tài khoản trước/sau.';type='integration';
 }else if((m=text.match(/^truy van cif (\d+), pagesize = (\d+), page = (\d+)/))){
  const [,id,size,page]=m, fixture=fixtures.customers.find(c=>c.id===id&&Number.isInteger(c.accountCount));
  setup=[cif(id),'Dùng token có quyền; bỏ bộ lọc tùy chọn. Đặt pageSize = '+size+', page = '+page+'.'];
  check='Đếm data.accounts và đối chiếu data.pagination.';
  if(fixture){
   const total=fixture.accountCount,pages=Math.ceil(total/Number(size));
   expected=expected.replace(/\.$/,'')+'. Tổng số tài khoản là '+total+' (totalRecords = '+total+'); hasNext = '+(Number(page)<pages)+' và hasPrevious = '+(Number(page)>1&&pages>0)+'.';
   evidence.push(fixture.countSource);
  }
 }else if((m=text.match(/^loc vnd voi minbalance = (\d+(?:\.\d+)?)/))){
  setup=['Đặt currencies = ["VND"], includeBalance = true và minBalance = '+m[1]+'. Bỏ maxBalance.'];
  type='negative';support(/vnd hoac jpy.*so nguyen/);
 }else if(/^tim kiem thanh toan co dau hoac khong dau/.test(text)&&customer){
  setup=[cif(customer),'Gửi hai request cùng bộ lọc, lần lượt keyword = "THANH TOÁN" và keyword = "THANH TOAN".'];
  check='So sánh tập accountId của hai phản hồi.';support(/tim kiem ten khong phan biet hoa thuong va dau/);
 }else if(/^nhieu ban ghi co cung openeddate/.test(text)){
  const large=fixtures.customers.find(c=>c.accountCount>100);
  if(!large)return null;
  setup=[cif(large.id),'Dùng fixture có cùng openedDate; bỏ bộ lọc, đặt sortBy = "openedDate", đọc hai trang liên tiếp.'];
  check='So sánh accountId theo thứ tự tăng dần, kể cả tại ranh giới hai trang.';
  support(/sap xep phu theo accountid asc/);
 }else{
  const assignments=QA.explicitAssignments?.(rule.text,model);
  if(!assignments)return null;
  setup=Object.entries(assignments).map(([field,value])=>'Đặt '+field+' = '+JSON.stringify(value)+'.');
 }
 const alreadySends=setup.some(step=>/^Gửi |(?:sau đó )?gửi yêu cầu tiếp theo/i.test(step));
 const instruction='Dùng request hợp lệ cho '+endpoint(model)+' làm mẫu.';
 const steps=[instruction,...setup,...(alreadySends?[]:['Gửi request.']),...(check?[check]:[])];
 return make(rule.id,rule.text,steps,expected,type,
  {source:'acceptance-spec',explicitExpected:rule.expected,explicitCondition:rule.text,requirementRefs:[...new Set(refs)],supportingEvidence:evidence.filter(Boolean)});
}

function documentedScenario(model,rule){
 const text=normalized(rule.text);
 const route=endpoint(model), sample=model.requestExample?.value??{};
 const send='Gửi request tới '+route+' và kiểm tra phản hồi.';
 const add=(title,steps,expected,type='conditional')=>make(rule.id,title,steps,expected,type);
 if(/^customerid la string, phai giu nguyen so 0 o dau/.test(text)&&/^0\d+$/.test(sample.customerId??'')){
  return add('CIF giữ số 0 ở đầu',['Dùng token có quyền với CIF mẫu.', 'Đặt customerId = '+JSON.stringify(sample.customerId)+'.',send,
   'Đối chiếu data.customerId với payload đã gửi.'],'data.customerId là string '+JSON.stringify(sample.customerId)+'; giữ nguyên số 0 ở đầu.');
 }
 if(/^array rong khong ap dung dieu kien loc/.test(text)&&Array.isArray(sample.accountTypes)){
  return add('Array rỗng tương đương không lọc',['Dùng CIF có tài khoản và dataset cố định.','Gửi hai request giống nhau, một lần bỏ accountTypes, một lần đặt accountTypes = [].',
   'So sánh tập accountId và totalRecords.'],'Hai phản hồi có cùng tập tài khoản và cùng totalRecords.');
 }
 if(/^khoang so du bao gom ca hai gia tri bien/.test(text)){
  const fixture=model.fixtures?.accounts.find(a=>a.status==='ACTIVE'&&a.balance>0);
  const owner=fixture&&model.fixtures.customers.find(c=>c.id.endsWith(fixture.ownerSuffix));
  if(fixture&&owner)return add('Khoảng số dư nhận cả hai biên',
   ['Dùng dữ liệu '+fixture.id+' và quyền truy vấn CIF '+owner.id+'.',
    'Chọn currencies = ["'+fixture.currency+'"], includeBalance = true và đặt minBalance = maxBalance = '+fixture.balance+'.',send],
   'Tài khoản '+fixture.id+' nằm trong kết quả vì số dư đúng tại cả hai biên.','boundary');
 }
 if(/^neu gia tri sortby bang nhau, sap xep phu theo accountid asc/.test(text)){
  const owner=model.fixtures?.customers.find(c=>c.accountCount>100);
  if(owner)return add('Tie-break theo accountId qua ranh giới trang',
   ['Dùng CIF '+owner.id+' với dữ liệu có cùng openedDate, đặt sortBy = "openedDate", sortDirection = "DESC", pageSize = 100.',
    'Gửi page = 1 và page = 2 tới '+route+'. Kiểm tra thứ tự trong từng trang và tại ranh giới trang.'],
   'Các tài khoản cùng openedDate được xếp theo accountId ASC; không trùng trong hai trang khi dữ liệu nguồn cố định.');
 }
 if(rule.category==='quality'&&/p95 khong vuot \d+ ms/.test(text)){
  const profile=model.businessRules.find(r=>/p95.*nguoi dung dong thoi.*request\/giay.*phut/.test(normalized(r.text)));
  if(profile)return make(rule.id,'Đo P95 theo cấu hình tải đã xác nhận',
   ['Dùng dataset cố định, môi trường kiểm thử được phép và token riêng cho từng người dùng.',
    profile.text,'Đo latency từ phía client và tính P95 trên mẫu hợp lệ.'],rule.text,'performance',
   {source:'spec',requirementRefs:[rule.id,profile.id],supportingEvidence:[rule.source,profile.source]});
 }
 return null;
}

function addAccessFilterScenarios(model,requirements,cases){
 const {fixtures,access}=model;
 if(!model.api.endpoint||!fixtures?.accounts.length||!access?.permissions.length)return;
 const route=endpoint(model);
 const policy=(role)=>access.channelPolicies.find(p=>p.roles.includes(role.code));
 const rule=(pattern)=>model.businessRules.find(r=>r.category==='business'&&pattern.test(normalized(r.text)));
 const accessErrors=model.errorMappings.filter(e=>/khong co quyen truy van cif hoac kenh/.test(normalized(e.condition)));
 const exactError=accessErrors.length===1?accessErrors[0]:null;
 const or=rule(/cac phan tu trong cung mot bo loc.*theo or/);
 const and=rule(/cac bo loc khac nhau.*theo and/);
 const closed=rule(/mac dinh khong tra ve tai khoan closed/);
 const jointAllowed=rule(/includejoint = true.*co quyen truy cap/);
 const jointExcluded=rule(/includejoint = false.*loai bo tai khoan dong so huu/);
 const branchRule=rule(/teller chi duoc truy van khach hang thuoc chi nhanh/);
 const byId=new Map(fixtures.customers.map(c=>[c.id,c]));
 const bySuffix=new Map();
 for(const customer of fixtures.customers){
  const suffix=customer.id.slice(-4);
  bySuffix.set(suffix,bySuffix.has(suffix)?null:customer);
 }
 // An ambiguous owner suffix cannot prove which accounts the request may return.
 if(fixtures.accounts.some(account=>!bySuffix.get(account.ownerSuffix)))return;
 const sample=model.requestExample?.value??{};
 const customer=byId.get(sample.customerId)??fixtures.customers.find(c=>fixtures.accounts.some(a=>bySuffix.get(a.ownerSuffix)===c));
 if(!customer||customer.accountCount!=null&&customer.accountCount>fixtures.accounts.length)return;
 const mandatory=['customerId','accountTypes','statuses','currencies','includeJoint'];
 if(!mandatory.every(name=>model.fields.some(f=>f.location==='request.body'&&f.name===name)))return;
 const ownerAccounts=fixtures.accounts.filter(a=>bySuffix.get(a.ownerSuffix)===customer);
 const openAccounts=ownerAccounts.filter(a=>a.status!=='CLOSED');
 const jointAccounts=fixtures.accounts.filter(a=>a.authorizedJointCif===customer.id&&a.status!=='CLOSED'&&!ownerAccounts.includes(a));
 const pages=model.fields.find(f=>f.location==='request.body'&&f.name==='page');
 const pageSize=model.fields.find(f=>f.location==='request.body'&&f.name==='pageSize');
 const size=Math.max(1,ownerAccounts.length+jointAccounts.length,pageSize?.minimum??1);
 if(pages?.type!=='integer'||pageSize?.type!=='integer'||!Number.isInteger(pageSize.maximum)||
    !meets(pages,1)||!meets(pageSize,size))return;
 const pagination={page:1,pageSize:size};
 const declaredFilters=[
  ['accountTypes','type'],['statuses','status'],['currencies','currency'],
 ];
 const matches=(accounts,input)=>accounts.filter(account=>declaredFilters.every(([field,property])=>
  !input[field]?.length||input[field].includes(account[property])));
 const refs=(...rules)=>rules.filter(Boolean).map(rule=>rule.id);
 const evidence=(...sources)=>sources.flat().filter(Boolean);
 const accountIds=accounts=>accounts.map(a=>a.id).sort();
 const create=(id,title,actor,parameters,expected,meta)=>{
  const source=meta.rules?.[0]?.source??actor.role.source;
  const {role,channel,scope}=actor;
  const headers={'X-Channel':channel};
  const payload={customerId:customer.id,...parameters,...pagination};
  const steps=[
   'Dùng token '+role.code+' hợp lệ có '+access.permissions.map(p=>p.code).join(', ')+
    (scope?' và '+scope:'')+'.',
   'Gửi '+route+' với X-Channel = '+channel+' và payload '+JSON.stringify(payload)+
    '. Giữ các header bắt buộc khác hợp lệ; bỏ các bộ lọc tùy chọn còn lại.',
  ];
  if(meta.witnesses?.length)steps.push('Đối chiếu data.accounts và totalRecords trên bộ fixture cố định.');
  requirements.push({id,text:title,features:['permission','fixture'],source});
  cases.push(make(id,title,steps,expected,meta.type??'conditional',{
   source:'composed-access-filter',testData:{actor:role.code,scope,headers,payload},
   requirementRefs:[id,...refs(...meta.rules)],
   supportingEvidence:evidence(actor.role.source,actor.policy.source,access.permissions.map(p=>p.source),
    customer.source,pages.source,pageSize.source,meta.sources,meta.rules.map(r=>r?.source)),
   ...meta.result,
  }));
 };
 const teller=access.roles.find(r=>r.code==='TELLER'&&/khach hang thuoc chi nhanh/.test(normalized(r.scope)));
 const tellerPolicy=teller&&policy(teller);
 if(tellerPolicy&&branchRule&&closed&&jointExcluded&&exactError&&model.api.successStatus){
  const other=fixtures.customers.find(c=>c.branch&&c.branch!==customer.branch);
  const homeChannel=tellerPolicy.channels[0];
  const sampleStatus=openAccounts.find(a=>a.status==='ACTIVE')?.status;
  const values=sampleStatus?{statuses:[sampleStatus],includeJoint:false}:null;
  const expectedAccounts=values?matches(openAccounts,values):[];
  if(other&&homeChannel&&expectedAccounts.length){
   const ids=accountIds(expectedAccounts), rules=[branchRule,closed,jointExcluded];
   const home={role:teller,policy:tellerPolicy,channel:homeChannel,scope:'được cấp quyền tại chi nhánh '+customer.branch};
   create('ACCESS-FILTER-SAME-BRANCH','TELLER lọc tài khoản trong chi nhánh được cấp quyền',home,values,
    'HTTP '+model.api.successStatus+'. Tập accountId là '+ids.join(', ')+'; totalRecords = '+ids.length+'.',
    {rules,sources:ownerAccounts.map(a=>a.source),witnesses:ids,result:{expectedAccountIds:ids}});
   create('ACCESS-FILTER-OTHER-BRANCH','TELLER giữ nguyên bộ lọc nhưng truy vấn CIF ngoài chi nhánh',
    {...home,scope:'chỉ được cấp quyền tại chi nhánh '+other.branch},values,
    'HTTP '+exactError.status+', code = '+exactError.code+'.', {rules:[branchRule],type:'permission',sources:[other.source,exactError.source]});
   const otherPolicy=access.channelPolicies.find(p=>p.channels.includes('WEB')&&!tellerPolicy.channels.includes('WEB'));
   if(otherPolicy)create('ACCESS-FILTER-WRONG-CHANNEL','TELLER đúng chi nhánh nhưng dùng kênh ngoài phạm vi',
    {...home,channel:'WEB'},values,'HTTP '+exactError.status+', code = '+exactError.code+'.',
    {rules:[],type:'permission',sources:[otherPolicy.source,exactError.source]});
  }
 }
 const ownRole=access.roles.find(r=>r.code==='CUSTOMER'&&/tai khoan cua chinh minh/.test(normalized(r.scope)));
 const ownPolicy=ownRole&&policy(ownRole);
 if(!ownPolicy||!or||!and||!closed||!jointAllowed||!jointExcluded||!model.api.successStatus)return;
 const types=Array.isArray(sample.accountTypes)?sample.accountTypes.filter(value=>openAccounts.some(a=>a.type===value)):
  [...new Set(openAccounts.map(a=>a.type))].slice(0,2);
 const status=openAccounts.find(a=>a.status==='ACTIVE')?.status;
 const currency=Array.isArray(sample.currencies)&&sample.currencies.length===1?sample.currencies[0]:null;
 // Require independent fixture witnesses: both OR branches survive, and each AND filter removes a real account.
 if(new Set(types).size<2||!status||!currency)return;
 const actor={role:ownRole,policy:ownPolicy,channel:ownPolicy.channels.includes('WEB')?'WEB':ownPolicy.channels[0],
  scope:'thuộc CIF '+customer.id};
 const andInput={accountTypes:[...new Set(types)],statuses:[status],currencies:[currency],includeJoint:false};
 const andOutput=matches(openAccounts,andInput);
 const orOutput=matches(openAccounts,{accountTypes:andInput.accountTypes});
 const fixtureSources=evidence(customer.source,ownerAccounts.map(a=>a.source));
 const mistakeOrAcross=openAccounts.filter(a=>declaredFilters.some(([field,property])=>andInput[field].includes(a[property])));
 const bothKinds=andInput.accountTypes.every(type=>andOutput.some(a=>a.type===type));
 const statusWitness=matches(openAccounts,{...andInput,statuses:[]}).some(a=>a.status!==status);
 const currencyWitness=matches(openAccounts,{...andInput,currencies:[]}).some(a=>a.currency!==currency);
 const writeFilter=(id,title,params,result,examples,rules,check,sources=fixtureSources)=>{
  const ids=accountIds(result);
  create(id,title,actor,params,'HTTP '+model.api.successStatus+'. Tập accountId là '+ids.join(', ')+
   '; totalRecords = '+ids.length+'. '+check,{rules,sources,witnesses:examples,result:{expectedAccountIds:ids}});
 };
 const matchingJoint=matches(jointAccounts,andInput);
 const jointSources=evidence(fixtureSources,matchingJoint.flatMap(a=>[a.source,a.jointSource,bySuffix.get(a.ownerSuffix)?.source]));
 const andDistinguishes=bothKinds&&statusWitness&&currencyWitness&&mistakeOrAcross.length>andOutput.length;
 if(andDistinguishes){
  writeFilter('FILTER-OR-TYPES','OR giữa các loại tài khoản trong accountTypes',
   {accountTypes:andInput.accountTypes,includeJoint:false},orOutput,accountIds(orOutput),[or,closed,jointExcluded],
   'Kết quả có dữ liệu thuộc cả '+andInput.accountTypes.join(' và ')+'.');
  const excluded=mistakeOrAcross.filter(a=>!andOutput.includes(a));
  writeFilter('FILTER-AND-DIMENSIONS','AND giữa loại tài khoản, trạng thái và tiền tệ',
   andInput,andOutput,accountIds(andOutput),[or,and,closed,jointExcluded],
   'Các tài khoản '+accountIds(excluded).join(', ')+' minh họa những bản ghi sẽ lọt nếu ghép các bộ lọc bằng OR.'+
    (matchingJoint.length?' Không có '+accountIds(matchingJoint).join(', ')+' khi includeJoint = false.':''),jointSources);
 }
 if(andOutput.length&&matchingJoint.length){
  const ids=accountIds(matchingJoint);
  writeFilter('FILTER-JOINT-IN','Tài khoản đồng sở hữu có quyền và khớp bộ lọc',
   {...andInput,includeJoint:true},[...andOutput,...matchingJoint],ids,[and,or,closed,jointAllowed],
   'Có tài khoản đồng sở hữu '+ids.join(', ')+'.',jointSources);
  if(!andDistinguishes)writeFilter('FILTER-JOINT-OUT','Cùng bộ lọc nhưng tắt tài khoản đồng sở hữu',
   andInput,andOutput,ids,[and,or,closed,jointExcluded],
   'Không có '+ids.join(', ')+'.',jointSources);
 }
}

function addCompositeScenarios(model,requirements,cases){
 if(!model.api.endpoint)return;
 const route=endpoint(model);
 const publish=(id,text,source,title,steps,expected,type,evidence)=>{
  requirements.push({id,text,features:[type],source});
  cases.push(make(id,title,steps,expected,type,{source:'composed-spec',supportingEvidence:evidence}));
 };
 const order=model.errorPriority??[];
 const auth=order.findIndex(item=>/xac thuc token/.test(normalized(item.text)));
 const required=order.findIndex(item=>/field bat buoc/.test(normalized(item.text)));
 const requiredField=model.fields.find(f=>f.location==='request.body'&&f.required);
 const expired=model.errorMappings.find(e=>/token het han/.test(normalized(e.condition)));
 if(auth>=0&&required>auth&&requiredField&&expired){
  publish('ERROR-ORDER-AUTH','Ưu tiên xác thực trước field bắt buộc',order[auth].source,
   'Token hết hạn đồng thời thiếu field bắt buộc',
   ['Chuẩn bị request hợp lệ cho '+route+'.','Dùng token kiểm thử đã hết hạn và bỏ '+requiredField.name+' khỏi payload.','Gửi request và đối chiếu lỗi đầu tiên.'],
   'HTTP '+expired.status+', code = '+expired.code+'.','negative',[order[auth].source,order[required].source,requiredField.source,expired.source]);
 }
 const field=model.fields.find(f=>f.location==='response.body'&&f.name.endsWith('.availableBalance'));
 const formulas=model.balanceFormulas??[];
 if(!field||!formulas.length)return;
 const fixtures=model.fixtures?.accounts??[];
 const selected=fixtures.filter(a=>Number.isFinite(a.available)).reduce((groups,account)=>{
  const group=account.status==='ACTIVE'?account.type:'NON_ACTIVE';
  if(!groups.has(group))groups.set(group,account);
  return groups;
 },new Map());
 for(const [group,account] of selected){
  const formula=group==='CREDIT'?formulas.find(f=>/creditLimit\s*-\s*balance\s*-\s*holdAmount/.test(f.text)):
   ['CURRENT','SAVINGS','TERM_DEPOSIT'].includes(group)?formulas.find(f=>/balance\s*-\s*holdAmount\s*-\s*minimumBalance/.test(f.text)):null;
  if(!formula)continue;
  const calculated=group==='CREDIT'?Math.max(0,account.creditLimit-account.balance-account.hold):
   Math.max(0,account.balance-account.hold-account.minimum);
  const rounded=Number(calculated.toPrecision(14));
  const owner=model.fixtures.customers.find(item=>item.id.endsWith(account.ownerSuffix));
  if(!owner||rounded!==account.available)continue;
  publish('CALC-'+account.id,'Công thức số dư khả dụng · '+group,formula.source,'Đối chiếu số dư khả dụng của '+account.id,
   ['Dùng fixture '+account.id+' của CIF '+owner.id+' và token có quyền truy vấn.',
    'Gửi request hợp lệ tới '+route+' với customerId = '+JSON.stringify(owner.id)+', includeBalance = true; bỏ bộ lọc tùy chọn.',
    'Tìm '+account.id+' trong data.accounts, đối chiếu balance và các toán hạng với bộ fixture.'],
   'availableBalance = '+rounded+' '+account.currency+' theo '+formula.text+'.','conditional',
   [formula.source,account.source,account.balanceSource,owner.source]);
 }
}

QA.businessCases = function businessCases(model, knowledge){
 const cases=[], warnings=[], requirements=[];
 const route=endpoint(model);
 const send='Gửi request tới '+route+' và kiểm tra phản hồi.';
 for(const rule of model.businessRules){
  requirements.push({id:rule.id,text:rule.text,features:[rule.concept],source:rule.source,ruleText:rule.text,rule});
  const add=(title,steps,expected,type='workflow',meta)=>cases.push(make(rule.id,title,steps,expected,type,meta));
  const warning=message=>warnings.push({source:rule.source,requirementId:rule.id,message});
  if(rule.category==='acceptance'){
   const scenario=acceptanceScenario(model,rule);
   if(scenario)cases.push(scenario);
   else warning('Chưa ánh xạ điều kiện nghiệm thu thành bước kiểm thử: '+rule.id);
   continue;
  }
  const documented=documentedScenario(model,rule);
  if(documented){cases.push(documented);continue;}
  if(rule.conflict)continue;
  if(rule.concept==='threshold'){
   const d=rule.decision, emitted=new Set();
   const values=QA.boundaryValues({type:'number',minimum:d.threshold,step:d.step});
   if(values.warning)warning(values.warning);
   for(const value of values.values){
    try{
     const accepted=QA.evaluate({operator:d.operator,operands:[value,d.threshold]},{});
     const composed=contextAt(model,d,value);
     const {context}=composed;
     const own=d.output?context[d.output]:accepted?d.thenText:d.elseText;
     if(own==null||(!accepted&&d.elseValue==null&&d.elseText==null))continue;
     const variables={[d.variable]:value,...(d.guard?{[d.guard.field]:d.guard.value}:{})};
     const setup=Object.entries(variables).map(([key,val])=>key+' = '+val).join(', ');
     const expected=d.output?[d.output+' = '+own,...composed.relations.map(rel=>rel.output+' = '+context[rel.output])].join('; ')+'.':own;
     const signature=JSON.stringify([setup,expected]);
     if(emitted.has(signature))continue;
     emitted.add(signature);
     add('Kiểm tra ngưỡng '+d.variable+' = '+value,['Chuẩn bị dữ liệu hợp lệ; đặt '+setup+'.',send],expected,'boundary',{
      data:value,reasoning:{bindings:context,relationships:composed.relations.map(rel=>rel.id),requirementIds:composed.decisionIds},
     });
    }catch(error){warning(error.message);}
   }
  }else if(rule.concept==='conditional-required'){
   add('Thiếu field trong nhánh bắt buộc',['Đặt '+rule.guard.field+' = '+rule.guard.value+' và bỏ '+rule.entity+'.',send],
    'Từ chối vì thiếu '+rule.entity+' trong điều kiện đã nêu.','conditional');
  }else if(rule.concept==='numeric-range'){
   const range={type:'integer',minimum:rule.minimum,maximum:rule.maximum};
   for(const value of [...QA.boundaryValues(range).values,rule.minimum+0.5]){
    add('Kiểm tra '+rule.entity+' = '+value,['Chuẩn bị dữ liệu hợp lệ; đặt '+rule.entity+' = '+value+'.',send],
     meets(range,value)&&Number.isInteger(value)?'Đạt điều kiện số nguyên và giới hạn.':'Từ chối do vi phạm kiểu số nguyên hoặc giới hạn.',
     'boundary',{data:value});
   }
  }else if(rule.concept==='cumulative-limit'){
   const field=model.fields.find(f=>f.name===rule.variable&&f.location.startsWith('request'));
   if(field?.type==='integer'){
    const amount=field.minimum==null?null:Math.ceil(field.minimum)+(field.exclusiveMinimum&&Number.isInteger(field.minimum)?1:0);
    if(amount!=null&&amount>0&&amount<rule.threshold&&meets(field,amount))for(const total of [rule.threshold-1,rule.threshold,rule.threshold+1]){
     add('Tổng trong ngày '+total,['Đặt '+rule.variable+' = '+amount+'.','Chuẩn bị tổng đã thành công trong ngày = '+(total-amount)+'.',send],
      total>rule.threshold?'Từ chối do vượt hạn mức ngày.':'Đạt điều kiện hạn mức ngày.','boundary',{data:total});
    }
   }
  }else if(rule.concept==='idempotency-conflict'){
   add('Cùng khóa với payload khác',['Gửi request hợp lệ và lưu '+rule.key+'.',
    'Gửi lại bằng cùng người dùng và khóa, thay đổi một field trong payload sang giá trị hợp lệ.'],
    'API từ chối với HTTP '+rule.status+'.','integration');
  }else if(rule.concept==='conditional-value'){
   add('Kết quả theo '+rule.guard.field,['Đặt '+rule.guard.field+' = '+rule.guard.value+'; chuẩn bị dữ liệu còn lại hợp lệ.',send],
    rule.output+' = '+rule.value+'.','conditional');
  }else if(rule.concept==='lower-limit'){
   const reference=model.businessRules.find(candidate=>candidate.decision?.output&&!candidate.conflict&&candidate.decision.step>0);
   const d=reference?.decision;
   if(d){
    try{
     const {context}=contextAt(model,d,d.threshold);
     if(rule.operands.every(key=>Number.isFinite(context[key]))){
      const total=rule.operands.reduce((sum,key)=>QA.evaluate({operator:'add',operands:[sum,context[key]]},{}),0);
      const guards=d.guard?'; đặt '+d.guard.field+' = '+d.guard.value:'';
      for(const value of [total-d.step,total,total+d.step])add('Kiểm tra '+rule.entity+' = '+value,
       ['Đặt '+d.variable+' = '+d.threshold+guards+'.','Thiết lập '+rule.entity+' = '+value+'; ngưỡng tính được là '+total+'.',send],
       value<total?'Từ chối do '+rule.entity+' dưới ngưỡng '+total+'.':'Thỏa điều kiện '+rule.entity+' ≥ '+total+'.','boundary',
       {data:value,reasoning:{total,bindings:context}});
      continue;
     }
    }catch(error){warning(error.message);}
   }
   warning('Cần dữ liệu để tính ngưỡng '+rule.operands.join(' + ')+'.');
  }else if(rule.concept==='uniqueness'){
   const learned=templateCases(knowledge,'uniqueness',{entity:rule.entity},rule);
   if(learned.length)cases.push(...learned);
   else add('Tạo hai bản ghi trùng giá trị',['Tạo một bản ghi hợp lệ và ghi lại '+rule.entity+'.',
    'Tạo bản ghi thứ hai cùng '+rule.entity+', giữ các điều kiện khác hợp lệ.','Kiểm tra kết quả và bản ghi đã lưu.'],
    'Từ chối bản ghi thứ hai do trùng '+rule.entity+'.','negative');
  }else if(rule.concept==='state'){
   add('Chuyển '+rule.from+' → '+rule.to,['Chuẩn bị '+rule.entity+' ở trạng thái '+rule.from+'.',
    'Thực hiện thao tác chuyển trạng thái được mô tả trong yêu cầu.','Đọc lại bản ghi.'],'Trạng thái là '+rule.to+'.');
  }else if(rule.concept==='state-gate'){
   add('Thao tác ở '+rule.state,['Chuẩn bị '+rule.entity+' ở '+rule.state+'.','Thực hiện '+rule.action+'.'],'Cho phép '+rule.action+' nếu các điều kiện khác hợp lệ.');
   add('Thao tác ngoài '+rule.state,['Chuẩn bị '+rule.entity+' tại một trạng thái hợp lệ khác '+rule.state+'.','Thử '+rule.action+'.'],'Từ chối thao tác; trạng thái giữ nguyên.');
  }else if(rule.concept==='permission'){
   for(const allowed of [true,false])add(allowed?'Vai trò được phép':'Vai trò ngoài phạm vi',
    ['Đăng nhập bằng tài khoản '+(allowed?'thuộc ':'không thuộc ')+rule.actor+'.','Chuẩn bị đối tượng hợp lệ và thử '+rule.action+'.'],
    allowed?'Cho phép thao tác khi điều kiện khác hợp lệ.':'Từ chối thao tác; dữ liệu không đổi.','permission');
  }else if(rule.concept==='owner'){
   add('Đối tượng không tồn tại',['Dùng định danh đúng định dạng của '+rule.entity+' chưa tồn tại.',send],'Từ chối do '+rule.entity+' không tồn tại.','negative');
   add('Đối tượng sai trạng thái',['Chuẩn bị '+rule.entity+' tồn tại ở trạng thái khác '+rule.state+'.',send],'Từ chối do trạng thái không đạt yêu cầu.','negative');
   if(rule.owner)add('Đối tượng thuộc người dùng khác',['Dùng '+rule.entity+' ở '+rule.state+' thuộc người dùng khác.',send],'Từ chối do người đang đăng nhập không sở hữu đối tượng.','permission');
  }else if(rule.concept==='expiry'){
   for(const [label,offset] of [['Trước hạn',' − 1 giây'],['Đúng hạn',''],['Sau hạn',' + 1 giây']])add(label,
    ['Tạo '+rule.entity+'; ghi nhận thời điểm T.','Thử '+rule.action+' tại T + '+rule.duration+' '+rule.unit+offset+'.'],
    label==='Trước hạn'?'Chưa bị chặn bởi điều kiện hết hạn.':'Từ chối do hết hạn.'+(rule.state?' Trạng thái là '+rule.state+'.':''));
  }else if(rule.concept==='stored-state'){
   add('Đọc lại trạng thái đã lưu',['Gửi request hợp lệ tới '+route+'.','Dùng định danh trả về để đọc lại '+rule.entity+'.'],'Trạng thái là '+rule.state+'.');
  }else if(rule.concept==='idempotency'){
   add(rule.concurrent?'Request đồng thời':'Phát lại request',['Chuẩn bị request hợp lệ với '+rule.key+' cố định.',
    rule.concurrent?'Gửi hai bản sao cùng lúc.':'Gửi request hai lần với cùng người dùng, payload và khóa.','Đối chiếu định danh và số bản ghi.'],
    'Chỉ tạo một bản ghi.'+(rule.status?' Request phát lại trả HTTP '+rule.status+' theo đặc tả.':''),'integration');
  }else if(rule.concept==='atomicity'){
   add('Rollback khi lưu lỗi',['Thiết lập lỗi lưu dữ liệu trong môi trường test; ghi lại trạng thái trước test.',send,'Đọc lại các bản ghi thuộc thao tác.'],
    'Không để lại bản ghi xử lý dở dang.','integration');
  }else if(rule.concept==='save-before-success'){
   add('Xác minh lưu trước phản hồi',['Gửi request hợp lệ tới '+route+'.','Khi nhận HTTP '+rule.status+', kiểm tra bản ghi tương ứng.'],
    rule.entity+' đã được lưu.','integration');
   add('Lỗi lưu không báo thành công',['Thiết lập lỗi lưu trong môi trường kiểm thử.',send],'Không trả HTTP '+rule.status+'.','integration');
  }else if(rule.concept==='generated-uuid'){
   add('UUID do hệ thống sinh',['Gửi request hợp lệ tới '+route+'.','Đọc '+rule.entity+' trong phản hồi.'],rule.entity+' là UUID v4 hợp lệ.');
  }else if(rule.concept==='unchanged-balance'){
   add('Số dư trước và sau',['Ghi nhận số dư các tài khoản liên quan.','Gửi request hợp lệ tới '+route+'.','Đọc lại số dư.'],'Số dư giữ nguyên.');
  }else if(rule.concept==='distinct'){
   add('Dùng cùng giá trị cho hai đối tượng',['Chuẩn bị dữ liệu hợp lệ.','Theo quy tắc “'+rule.text+'”, dùng cùng một giá trị hợp lệ cho hai đối tượng.',send],'Từ chối do hai đối tượng phải khác nhau.','negative');
  }else if(rule.concept==='formula'){
   add('Đối chiếu công thức',['Chuẩn bị dữ liệu hợp lệ.',send,'Đọc '+rule.output+' và các toán hạng '+rule.operands.join(', ')+'.'],
    rule.output+' = '+rule.operands.join({add:' + ',subtract:' − ',multiply:' × '}[rule.operator])+'.','conditional');
  }
  const operation=model.operations.length===1?model.operations[0].id:undefined;
  const approved=knowledge.approvedCases(rule.text,{revision:model.revision,operation});
  // Exact reviewed cases fill gaps. An inferred scenario always takes precedence.
  if(!cases.some(c=>c.requirementId===rule.id)){
   for(const entry of approved){
    for(const item of entry.testcases)if(Array.isArray(item.steps)&&item.steps.every(step=>typeof step==='string')){
     add(item.title,item.steps,item.expected,item.type,{source:'reviewed-case',knowledgeId:entry.id});
    }
   }
  }
  if(!cases.some(c=>c.requirementId===rule.id))warning('Cần làm rõ hoặc bổ sung mẫu đã duyệt cho '+rule.id+': '+rule.text);
 }
 addCompositeScenarios(model,requirements,cases);
 addAccessFilterScenarios(model,requirements,cases);
 return {requirements,cases,warnings};
};
})(globalThis.QA5);
