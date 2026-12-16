(function(QA){
'use strict';
const normalize=QA.catalogKey;
const phrase=(text,part)=>(' '+text+' ').includes(' '+normalize(part)+' ');
const pronoun=/\b(?:truong do|field do|tham so do|that field|this field)\b/;
const missing=/\b(?:khong (?:truyen|gui|nhap)|ko (?:truyen|gui|nhap)|bo (?:field|truong|tham so)|missing field|omit|omitted|absent)\b/;
const nullValue=/\bnull\b/;
const blank=/\b(?:blank|whitespace|khoang trang)\b/;
const empty=/\b(?:rong|empty)\b/;
function oneEdit(a,b){
 if(Math.abs(a.length-b.length)>1)return false;
 let i=0,j=0,difference=0;
 while(i<a.length&&j<b.length){
  if(a[i]===b[j]){i++;j++;continue;}
  if(++difference>1)return false;
  if(a.length>=b.length)i++;
  if(b.length>=a.length)j++;
 }
 return difference+(a.length-i)+(b.length-j)===1;
}
function compareNumber(raw){
 const normalized=QA.normalize(raw);
 if(/\b(?:am|negative)\b/.test(normalized))return {operator:'eq',value:-1,representative:true};
 const match=normalized.match(/(?:^|\s)(>=|<=|>|<|=|it nhat\s+|toi da\s+|lon hon\s+|nho hon\s+|at least\s+|at most\s+|greater than\s+|less than\s+)?\s*(-?\d+(?:[.,]\d+)*)(?=\s|[?!;,]|$)/);
 if(!match)return null;
 const operators={'it nhat':'ge','at least':'ge','>=':'ge','toi da':'le','at most':'le','<=':'le','lon hon':'gt','greater than':'gt','>':'gt','nho hon':'lt','less than':'lt','<':'lt','=':'eq'};
 return {operator:operators[match[1]?.trim()]??'eq',value:QA.number(match[2])};
}
QA.analyzeQuery=function analyzeQuery(raw,model,focus,config){
 const text=normalize(raw), words=new Set(text.split(' '));
 const location=Object.entries(config.locations??{}).find(([,labels])=>labels.some(label=>phrase(text,label)))?.[0];
 const pool=(model?.fields??[]).filter(f=>!location||f.location===location||f.location.startsWith(location+'.'));
 let fields=pool.filter(f=>phrase(text,f.name)), method='exact';
 if(!fields.length){
  fields=pool.filter(f=>(config.aliases?.[f.name]??[]).some(alias=>phrase(text,alias)));
  method='alias';
 }
 if(!fields.length&&(pronoun.test(text)||/^(?:neu|if|con|vay)\b/.test(text))){
  fields=pool.filter(f=>focus?.ids?.includes(f.id));method='context';
 }
 if(!fields.length){
  const guesses=pool.filter(f=>/^[a-z]{5,}$/i.test(f.name)&&[...words].some(word=>/^[a-z]{5,}$/.test(word)&&word[0]===f.name[0].toLowerCase()&&oneEdit(word,f.name.toLowerCase())));
  if(new Set(guesses.map(f=>f.name)).size===1){fields=guesses;method='fuzzy';}
 }
 const score=new Map();
 for(const [id,examples] of Object.entries(config.intents??{})){
  for(const example of examples){
   const tokens=normalize(example).split(' ');
   const overlap=tokens.filter(token=>words.has(token)).length;
   const value=phrase(text,example)?3+tokens.length/3:tokens.length>=3&&overlap>=tokens.length-1?overlap/tokens.length:0;
   if(value>(score.get(id)??0))score.set(id,value);
  }
 }
 const valueKind=missing.test(text)?'missing':nullValue.test(text)?'null':blank.test(text)?'blank':empty.test(text)?'empty':null;
 const numeric=fields.length&&/\b(?:neu|if|truyen|gui|send|value|am|negative|greater|less|lon hon|nho hon)\b/.test(text)?compareNumber(raw):null;
 if(valueKind||numeric)score.set('validation',5);
 return {text,fields:fields.map(f=>({id:f.id,name:f.name,operation:f.operation,location:f.location})),method:fields.length?method:null,
  intents:[...score].sort((a,b)=>b[1]-a[1]).slice(0,6).map(([id,score])=>({id,score})),valueKind,numeric,
  needsField:pronoun.test(text)&&!fields.length};
};
QA.explainConstraint=function explainConstraint(query,model){
 if(query.needsField)return {answer:'Bạn đang hỏi field nào trong spec?',sources:[],kind:'UNKNOWN'};
 if(!query.numeric&&!query.valueKind)return null;
 let fields=model.fields.filter(f=>query.fields.some(hit=>hit.id===f.id));
 if(fields.some(f=>f.location.startsWith('request')))fields=fields.filter(f=>f.location.startsWith('request'));
 if(!fields.length)return null;
 if(fields.length>1)return {answer:'Bạn muốn kiểm tra field nào? '+fields.map(f=>[f.operation,f.location,f.name].filter(Boolean).join(' · ')).join('; ')+'.',sources:[],kind:'UNKNOWN'};
 const [f]=fields;
 let answer, kind='DERIVED';
 if(query.valueKind==='missing'&&f.required!=null)answer=f.required?'Bỏ '+f.name+' sẽ vi phạm yêu cầu bắt buộc.':'Spec cho phép bỏ '+f.name+' theo khai báo field. Kiểm tra thêm điều kiện nghiệp vụ riêng nếu có.';
 else if(query.valueKind==='null'&&f.nullable!=null)answer=f.nullable?f.name+' cho phép null theo spec.':'Giá trị null vi phạm ràng buộc của '+f.name+'.';
 else if(query.valueKind==='empty'&&f.type==='string'&&f.minLength>0)answer='Chuỗi rỗng vi phạm minLength '+f.minLength+' của '+f.name+'.';
 else if(query.numeric?.operator==='eq'&&['integer','number'].includes(f.type)&&(f.minimum!=null||f.maximum!=null||f.multipleOf)){
  const {value,representative}=query.numeric;
  const valid=(f.type!=='integer'||Number.isInteger(value))&&QA.meetsNumeric(f,value);
  answer=(representative?'Ví dụ ':'')+f.name+' = '+value+(valid?' thỏa':' vi phạm')+' ràng buộc kiểu hoặc miền giá trị của field.';
 }
 if(!answer){kind='UNKNOWN';answer='Chưa đủ căn cứ để xác định kết quả cho '+f.name+' trong tình huống này.';}
 return {answer,sources:[f.source?.line?'Dòng '+f.source.line:f.source?.pointer??'Spec hiện tại'],kind,focus:{kind:'field',ids:[f.id]}};
};
})(globalThis.QA5);
