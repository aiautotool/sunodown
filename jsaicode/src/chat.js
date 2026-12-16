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

/* Scenario reasoning v5.1: deterministic, evidence-scoped response plans. */
const scenarioPlans=[
 {id:'compare',triggers:['so sánh','khác nhau thế nào','khác gì','phân biệt','compare','difference between']},
 {id:'boundary',triggers:['giá trị biên','test biên','boundary values','boundary test','test ngưỡng','test những giá trị nào']},
 {id:'constraints',triggers:['ràng buộc gì','ràng buộc nào','có điều kiện gì','validation rules','constraints','giới hạn của','quy định của','kiểm tra những gì']},
 {id:'risks',triggers:['rủi ro','điểm chưa rõ','điểm nào cần làm rõ','thiếu thông tin','risk analysis','ambiguities','điểm mơ hồ']},
 {id:'example',triggers:['cho ví dụ','lấy ví dụ','ví dụ cụ thể','example please','give an example']},
 {id:'explain',triggers:['giải thích kỹ hơn','giải thích thêm','tại sao lại vậy','vì sao vậy','nói rõ hơn','why is that','tại sao','vì sao']},
 {id:'failure',triggers:['điều kiện nào khiến','trường hợp nào thất bại','khi nào thất bại','khi nào bị từ chối','failure conditions','when does it fail']},
 {id:'flow',triggers:['luồng xử lý','luồng nghiệp vụ','luồng trạng thái','các bước xử lý','business flow','state flow']},
 {id:'format',triggers:['kiểu dữ liệu nào','định dạng nào','kiểu dữ liệu gì','data type','định dạng của']},
 {id:'allowed',triggers:['giá trị nào được phép','giá trị hợp lệ nào','giá trị cho phép','allowed values','enum values']},
 {id:'default',triggers:['giá trị mặc định','mặc định là gì','default value']},
 {id:'presence',triggers:['missing null','null và rỗng','null và empty','bỏ trường và null','missing và null','khác nhau giữa missing','empty và blank']}
];
QA.scenarioPlans=scenarioPlans.map(({id,triggers})=>({id,triggers:[...triggers]}));
const scenarioSource=s=>s?.line?'Dòng '+s.line:s?.pointer??null;
const printable=v=>JSON.stringify(v)??String(v);
const distinct=items=>[...new Set(items.filter(Boolean))];
const fieldLabel=f=>f.name+' ('+[f.operation,f.location].filter(Boolean).join(' · ')+')';
function scenarioFacts(f){
 const facts=[];
 if(f.type)facts.push('Kiểu: '+f.type);
 if(f.required!=null)facts.push(f.required?'Bắt buộc gửi':'Không bắt buộc gửi');
 if(f.nullable!=null)facts.push(f.nullable?'Cho phép null':'Không cho phép null');
 if(f.minimum!=null)facts.push('Min '+(f.exclusiveMinimum?'> ':'≥ ')+f.minimum);
 if(f.maximum!=null)facts.push('Max '+(f.exclusiveMaximum?'< ':'≤ ')+f.maximum);
 if(f.multipleOf!=null)facts.push('Bội số của '+f.multipleOf);
 if(f.minLength!=null)facts.push('Độ dài tối thiểu '+f.minLength);
 if(f.maxLength!=null)facts.push('Độ dài tối đa '+f.maxLength);
 if(f.minItems!=null)facts.push('Ít nhất '+f.minItems+' phần tử');
 if(f.maxItems!=null)facts.push('Nhiều nhất '+f.maxItems+' phần tử');
 if(f.enum?.length)facts.push('Tập giá trị: '+f.enum.map(printable).join(', '));
 if(f.format)facts.push('Định dạng: '+f.format);
 if(f.digits)facts.push('Chỉ gồm chữ số');
 if(f.uniqueItems===true)facts.push('Các phần tử không trùng nhau');
 if(f.defaultValue!==undefined)facts.push('Mặc định: '+printable(f.defaultValue));
 return facts;
}
function scenarioBoundary(f){
 if(['integer','number'].includes(f.type)){
  const b=QA.boundaryValues(f);
  return {lines:b.values.map(v=>printable(v)+' → '+(QA.meetsNumeric(f,v)&&(f.type!=='integer'||Number.isInteger(v))?'đạt ràng buộc số':'vi phạm ràng buộc số')),warning:b.warning};
 }
 const string=f.type==='string',array=f.type==='array';
 const min=string?f.minLength:array?f.minItems:undefined,max=string?f.maxLength:array?f.maxItems:undefined;
 if((string||array)&&(min!=null||max!=null)){
  const b=QA.boundaryValues({type:'integer',minimum:min,maximum:max});
  return {lines:b.values.filter(n=>n>=0).map(n=>n+(string?' ký tự':' phần tử')+' → '+(n>=(min??0)&&n<=(max??Infinity)?'đạt giới hạn':'vi phạm giới hạn')),warning:b.warning};
 }
 return {lines:[],warning:'Spec chưa khai báo giới hạn định lượng cho field này.'};
}
function scenarioPresence(f){
 return [
  'Missing (không có key): '+(f.required===true?'vi phạm Required':f.required===false?'được bỏ theo khai báo Required':'chưa xác định Required'),
  'Null (key có giá trị null): '+(f.nullable===true?'cho phép theo nullable':f.nullable===false?'không cho phép theo nullable':'spec chưa xác định nullable'),
  'Empty (chuỗi rỗng): '+(f.type&&f.type!=='string'?'không đúng kiểu '+f.type:f.minLength>0?'vi phạm minLength '+f.minLength:'chưa đủ điều kiện kết luận toàn bộ quy tắc'),
  'Blank (chỉ khoảng trắng): spec cần nêu rõ quy tắc trim/blank; không đồng nhất với missing hoặc null.'
 ];
}
function scenarioExample(f){
 const enumValue=f.enum?.[0];
 if(enumValue!==undefined)return printable(enumValue)+' (thuộc tập enum)';
 if(f.type==='integer'||f.type==='number'){
  const v=QA.boundaryValues(f).values.find(x=>QA.meetsNumeric(f,x)&&(f.type!=='integer'||Number.isInteger(x)));
  if(v!==undefined)return printable(v)+' (đạt giới hạn số đã khai báo)';
 }
 if(f.type==='string'&&f.minLength!=null&&f.minLength<=64&&f.minLength<=(f.maxLength??Infinity)&&!f.format&&!f.pattern){
  return printable('1'.repeat(Math.max(0,f.minLength)))+' (đạt độ dài đã khai báo)';
 }
 return 'Chưa đủ dữ liệu để tạo ví dụ xác thực; cần fixture hoặc giá trị mẫu trong spec.';
}
QA.scenarioReply=function(question,model,query,history,focus){
 const text=canonical(question);
 const matches=plan=>plan.triggers.some(t=>includes(text,t));
 const emit=(id,lines,sources=[],fields=[])=>({answer:lines.join('\n'),sources:distinct(sources.map(s=>typeof s==='string'?s:scenarioSource(s))).slice(0,30),kind:'DERIVED',scenario:id,...(fields.length?{focus:{kind:'field',ids:fields.map(f=>f.id)}}:{})});
 const prior=[...history].reverse().find(x=>x.kind!=='conversation'&&x.answer&&x.sources?.length);
 const explicit=model?.fields?.filter(f=>includes(text,f.name))??[];
 let fields=explicit.length?explicit:model?.fields?.filter(f=>query?.fields?.some(x=>x.id===f.id))??[];
 const follow=/^(?:con|vay|the|cho vi du|lay vi du|vi du|tai sao|vi sao|giai thich|noi ro|so sanh|phan biet|gia tri bien|test bien|rang buoc|gia tri mac dinh|gia tri nao duoc phep)\b/.test(text);
 if(!fields.length&&follow&&focus?.kind==='field')fields=model?.fields?.filter(f=>focus.ids?.includes(f.id))??[];
 const location=query?.fields?.[0]?.location;
 if(fields.length>1&&location&&query?.fields?.length===1)fields=fields.filter(f=>f.id===query.fields[0].id);
 if(!model)return null;
 const fieldSources=fields.map(f=>f.source);
 const rulesFor=fs=>(model.businessRules??[]).filter(r=>fs.some(f=>includes(canonical(r.text),f.name)||r.entity===f.name||r.guard?.field===f.name));
 const hasPresence=scenarioPlans.find(x=>x.id==='presence').triggers.some(t=>includes(text,t))||(/\b(?:missing|khong gui|bo truong)\b/.test(text)&&/\bnull\b/.test(text)&&/\b(?:khac|so sanh|phan biet|empty|rong)\b/.test(text));
 if(hasPresence){
  if(fields.length===1)return emit('presence',[fieldLabel(fields[0]),...scenarioPresence(fields[0])],fieldSources,fields);
  if(fields.length>1)return {...emit('presence',['Bạn muốn phân biệt missing/null/empty cho field nào?',...fields.map(fieldLabel)]),kind:'UNKNOWN'};
  return {...emit('presence',['Missing: không gửi key. Null: gửi key có giá trị null. Empty: gửi chuỗi "" hoặc tập hợp rỗng. Blank: chuỗi chỉ chứa khoảng trắng.','Đây là khái niệm chung. Hãy chỉ định field để đối chiếu Required, nullable và các ràng buộc trong spec.']),kind:'GENERAL'};
 }
 const plan=scenarioPlans.find(x=>x.id!=='presence'&&matches(x));
 if(!plan)return null;
 if(plan.id==='compare'){
  if(fields.length<2)return null;
  if(fields.length>6)return {...emit('compare',['Có nhiều field trùng tên hoặc cùng khớp. Hãy chọn tối đa 6 field và chỉ rõ request/response.',...fields.slice(0,12).map(fieldLabel)]),kind:'UNKNOWN'};
  const lines=fields.flatMap(f=>[fieldLabel(f)+': '+(scenarioFacts(f).join('; ')||'chưa khai báo ràng buộc')]);
  const facts=fields.map(scenarioFacts);
  const common=facts[0].filter(x=>facts.every(list=>list.includes(x)));
  lines.push('Điểm giống theo khai báo: '+(common.join('; ')||'chưa tìm thấy thuộc tính chung đã khai báo')+'.');
  lines.push('Các khác biệt được liệt kê ở từng field; không suy diễn giá trị chưa ghi trong spec.');
  return emit('compare',lines,fieldSources,fields);
 }
 if(plan.id==='risks'){
  const unresolved=model.unresolvedRequirements??[];
  const uncertain=model.fields.filter(f=>f.required==null);
  const lines=[...unresolved.map(r=>r.message),...uncertain.map(f=>'Cần xác nhận Required: '+fieldLabel(f))];
  if(!model.errorMappings?.length)lines.push('Chưa trích xuất được ánh xạ lỗi; xác nhận mã lỗi và điều kiện từ chối.');
  if(!model.operations?.length&&!model.api?.endpoint)lines.push('Chưa xác định endpoint từ tài liệu.');
  if(!lines.length)lines.push('Chưa phát hiện điểm thiếu qua các kiểm tra cấu trúc này; điều đó không chứng minh spec đã đầy đủ.');
  return emit('risks',['Điểm cần QA xác nhận:',...distinct(lines).slice(0,20)], [...unresolved.map(r=>r.source),...uncertain.map(f=>f.source)]);
 }
 if(plan.id==='failure'){
  const relevant=fields.length?model.errorMappings.filter(e=>fields.some(f=>includes(canonical(errorText(e)),f.name))):model.errorMappings;
  const rules=rulesFor(fields);
  if(relevant.length||rules.length)return emit('failure',['Điều kiện và phản hồi được ghi trong spec:',...relevant.map(errorText),...rules.map(r=>r.text)], [...relevant.map(e=>e.source),...rules.map(r=>r.source)],fields);
  return null;
 }
 if(plan.id==='flow'){
  const transitions=model.stateTransitions??[];
  const rel=model.relationships??[];
  if(!transitions.length&&!rel.length)return null;
  return emit('flow',['Luồng được trích xuất (không tự thêm bước):',...transitions.map(t=>t.entity+': '+t.from+' → '+t.to),...rel.map(r=>r.operands.join(' + ')+' → '+r.output+' · '+r.concept)], [...transitions.map(t=>t.source),...rel.map(r=>r.source)]);
 }
 if(plan.id==='explain'&&!fields.length){
  if(!prior||!['tai sao','vi sao','tai sao lai vay','vi sao vay','giai thich ky hon','giai thich them','noi ro hon','why is that'].includes(text))return null;
  return {...emit('explain',['Căn cứ của câu trả lời trước:',prior.answer,'Đây là thông tin có nguồn; lý do thiết kế sâu hơn chưa thể kết luận nếu tài liệu không mô tả.'],prior.sources),kind:'conversation'};
 }
 if(!fields.length)return null;
 if(fields.length!==1)return {...emit(plan.id,['Có nhiều field phù hợp; hãy chỉ rõ vị trí hoặc tên field:',...fields.slice(0,12).map(fieldLabel)]),kind:'UNKNOWN'};
 const f=fields[0], facts=scenarioFacts(f), rules=rulesFor(fields);
 const sources=[...fieldSources,...rules.map(r=>r.source)];
 let lines=[fieldLabel(f)];
 switch(plan.id){
  case 'boundary': {const b=scenarioBoundary(f);lines.push(...b.lines);if(b.warning)lines.push(b.warning);lines.push('Kết quả chỉ đánh giá ràng buộc đã nêu; mã HTTP và kết quả cuối phải theo spec.');break;}
  case 'constraints': lines.push(...(facts.length?facts:['Chưa trích xuất được ràng buộc rõ ràng.']),...rules.map(r=>r.text));break;
  case 'example': lines.push('Ví dụ: '+scenarioExample(f),'Các trường và quy tắc khác vẫn cần được đáp ứng.');break;
  case 'format': lines.push('Kiểu dữ liệu: '+(f.type??'chưa khai báo'), 'Định dạng: '+(f.format??'chưa khai báo'));break;
  case 'allowed': lines.push(f.enum?.length?'Giá trị đã khai báo: '+f.enum.map(printable).join(', '):'Spec chưa khai báo tập enum; không tự suy ra danh sách giá trị.');break;
  case 'default': lines.push(f.defaultValue!==undefined?'Giá trị mặc định: '+printable(f.defaultValue):'Spec chưa khai báo giá trị mặc định. Không giả định giá trị mặc định.');break;
  case 'explain': lines.push(...(facts.length?facts:['Chưa có ràng buộc rõ ràng.']),...rules.map(r=>r.text),'Đây là căn cứ của đặc tả, không phải lý do thiết kế chưa được tài liệu nêu.');break;
  default:return null;
 }
 return emit(plan.id,lines,sources,fields);
};

})(globalThis);
