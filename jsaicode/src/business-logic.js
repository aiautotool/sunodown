(function(QA){
'use strict';
const identifier=/^[A-Za-z_][\w.-]*$/;
const ops={'=':'eq','==':'eq','!=':'neq','>=':'gte','<=':'lte','>':'gt','<':'lt'};
const isWord=ch=>Boolean(ch&&/[\p{L}\p{N}_]/u.test(ch));
function split(text, words){
 let quote='', depth=0;
 for(let i=0;i<text.length;i++){
  const ch=text[i];
  if(quote){if(ch===quote&&text[i-1]!=='\\')quote='';continue;}
  if(ch==='"'||ch==="'"){quote=ch;continue;}
  if(ch==='('){depth++;continue;}
  if(ch===')'){depth--;continue;}
  if(depth||isWord(text[i-1]))continue;
  const word=words.find(word=>text.slice(i,i+word.length).toLowerCase()===word&&!isWord(text[i+word.length]));
  if(word)return [text.slice(0,i).trim(),text.slice(i+word.length).trim()];
 }
 return null;
}
function operand(text,fields,left=false){
 const value=text.trim();
 if(identifier.test(value)&&(left||fields.has(value)))return {field:value};
 if(/^[-+]?\d+(?:[.,]\d+)*$/.test(value))return {value:QA.number(value)};
 if(/^(true|false|null)$/i.test(value))return {value:JSON.parse(value.toLowerCase())};
 if(/^"[^"]*"$|^'[^']*'$/.test(value))return {value:value.slice(1,-1)};
 if(identifier.test(value))return {value};
 throw Error('Toán hạng chưa được hỗ trợ.');
}
function parse(text,fields,catalog,depth=0){
 if(depth>12||text.length>2000)throw Error('Điều kiện quá phức tạp.');
 text=text.trim();
 for(const [op,words] of [['or',['hoặc','hoac','or']],['and',['và','va','and']]]){
  const parts=split(text,words);
  if(parts)return {op,args:parts.map(part=>parse(part,fields,catalog,depth+1))};
 }
 const negation=text.match(/^(?:not|không|khong)\s+\((.+)\)$/iu);
 if(negation)return {op:'not',args:[parse(negation[1],fields,catalog,depth+1)]};
 if(text.startsWith('(')&&text.endsWith(')'))return parse(text.slice(1,-1),fields,catalog,depth+1);
 const symbol=text.match(/^([\w.-]+)\s*(>=|<=|!=|==|=|>|<)\s*(.+)$/);
 if(symbol)return {op:ops[symbol[2]],args:[operand(symbol[1],fields,true),operand(symbol[3],fields)]};
 const wordOps=[...catalog?.phrases??[]].filter(([phrase,op])=>/^[\p{L}]/u.test(phrase)&&['eq','neq','gte','lte','gt','lt'].includes(op))
  .flatMap(([phrase,op])=>[[phrase.toLowerCase(),op],[QA.normalize(phrase),op]]).sort((a,b)=>b[0].length-a[0].length);
 for(const [word,op] of wordOps){
  const parts=split(text,[word]);
  if(parts)return {op,args:[operand(parts[0],fields,true),operand(parts[1],fields)]};
 }
 throw Error('Không nhận diện được điều kiện.');
}
function evaluate(node,values,depth=0){
 if(depth>16||!node||typeof node!=='object')return undefined;
 if(Object.hasOwn(node,'field'))return Object.hasOwn(values,node.field)?values[node.field]:undefined;
 if(Object.hasOwn(node,'value'))return node.value;
 if(!Array.isArray(node.args))return undefined;
 const a=evaluate(node.args[0],values,depth+1),b=evaluate(node.args[1],values,depth+1);
 if(node.op==='not')return typeof a==='boolean'?!a:undefined;
 if(node.op==='and')return a===false||b===false?false:a===true&&b===true?true:undefined;
 if(node.op==='or')return a===true||b===true?true:a===false&&b===false?false:undefined;
 if(a===undefined||b===undefined)return undefined;
 if(node.op==='eq')return a===b;
 if(node.op==='neq')return a!==b;
 if(!(Number.isFinite(a)&&Number.isFinite(b))&&!(typeof a==='string'&&typeof b==='string'&&
  /^\d{4}-\d{2}-\d{2}$/.test(a)&&/^\d{4}-\d{2}-\d{2}$/.test(b)))return undefined;
 return {gt:()=>a>b,gte:()=>a>=b,lt:()=>a<b,lte:()=>a<=b}[node.op]?.();
}
function atomValues(tree,values=new Map()){
 if(!tree?.args)return values;
 const [a,b]=tree.args;
 if(a?.field){
  const set=values.get(a.field)??new Set();
  if(b?.field){
   set.add(1);set.add(2);
   if(!values.has(b.field))values.set(b.field,new Set([1,2]));
  }else if(typeof b?.value==='number'){
   for(const value of [b.value-1,b.value,b.value+1])set.add(value);
  }else if(b&&Object.hasOwn(b,'value')){
   set.add(b.value);set.add(typeof b.value==='boolean'?!b.value:b.value===null?'provided':'__OTHER__');
  }
  values.set(a.field,set);
 }
 for(const arg of tree.args)atomValues(arg,values);
 return values;
}
function action(text){
 const required=text.match(/^([\w.-]+)\s+(?:(?:là|la|is)\s+)?(?:bắt buộc|bat buoc|required)[.!]?$/iu);
 if(required)return {kind:'required',field:required[1],text};
 return {kind:'assert',text:text.replace(/[.!]$/,'')};
}
QA.explicitAssignments=function explicitAssignments(text,model){
 const fields=model.fields.filter(f=>f.location.startsWith('request'));
 const known=new Set(fields.map(f=>f.name));
 try{
  const condition=parse(text.trim().replace(/[.]$/,''),known);
  const assignments=new Map();
  const collect=node=>{
   if(node.op==='and')return node.args.every(collect);
   if(node.op!=='eq')return false;
   const [left,right]=node.args;
   if(!known.has(left.field)||!Object.hasOwn(right,'value'))return false;
   const key=left.field, value=right.value;
   const matching=fields.filter(f=>f.name===key);
   if(matching.length!==1||assignments.has(key)&&assignments.get(key)!==value)return false;
   const [field]=matching;
   if(field.enum&&!field.enum.includes(value)||value!==null&&field.type&&
     ({integer:Number.isInteger,number:Number.isFinite,string:v=>typeof v==='string',boolean:v=>typeof v==='boolean'}[field.type]??(()=>false))(value)===false)return false;
   assignments.set(key,value);return true;
  };
  return collect(condition)&&assignments.size?Object.fromEntries(assignments):null;
 }catch{return null;}
};
const relationalPhrases=[
 ['khong duoc lon hon','lte'],['khong lon hon','lte'],['khong duoc nho hon','gte'],['khong nho hon','gte'],
 ['must not exceed','lte'],['must not be greater than','lte'],['must not be less than','gte'],
 ['lon hon hoac bang','gte'],['nho hon hoac bang','lte'],['greater than or equal to','gte'],['less than or equal to','lte'],
 ['lon hon','gt'],['nho hon','lt'],['greater than','gt'],['less than','lt'],
];
function relation(text,fields){
 const match=text.trim().match(/^([\w.-]+)\s+(.+?)\s+([\w.-]+?)[.!]?$/u);
 if(!match||match[1]===match[3]||!fields.has(match[1])||!fields.has(match[3]))return null;
 const phrase=QA.normalize(match[2]);
 const op=relationalPhrases.find(([alias])=>alias===phrase)?.[1];
 return op?{op,args:[{field:match[1]},{field:match[3]}]}:null;
}
function comparisonError(model,condition){
 const inverse={lt:'gte',lte:'gt',gt:'lte',gte:'lt'};
 if(!inverse[condition.op])return null;
 const [left,right]=condition.args.map(a=>a.field);
 const fields=new Set([left,right]);
 const matches=model.errorMappings.filter(error=>{
  const failure=relation(error.condition,fields);
  return failure?.op===inverse[condition.op]&&failure.args[0].field===left&&failure.args[1].field===right;
 });
 return matches.length===1?matches[0]:null;
}
QA.enrichLogic=function enrichLogic(model,catalog){
 const fields=new Set(model.fields.filter(f=>f.location.startsWith('request')).map(f=>f.name));
 for(const rule of model.businessRules){
  if(rule.category==='acceptance')continue;
  const text=rule.text;
  const conditional=text.match(/^(?:nếu|neu|if|when)\s+(.+)$/iu);
  const cross=text.match(/^([\w.-]+)\s+(?:phải|phai|must)\s+(.+)$/iu);
  const direct=relation(text,fields);
  if(!conditional&&!cross&&!direct)continue;
  try{
   if(conditional){
    const parts=split(conditional[1],['thì','thi','then']);
    if(!parts)continue;
    const branches=split(parts[1],['ngược lại','nguoc lai','otherwise','else'])??[parts[1]];
    const exception=split(branches[0],['trừ khi','tru khi','unless'])??[branches[0]];
    const condition=parse(parts[0].replace(/[,;]\s*$/,''),fields,catalog);
    const unless=exception[1]?parse(exception[1].replace(/[.!]$/,''),fields,catalog):null;
    // Keep the existing arithmetic composition when no Boolean extension is needed.
    if(rule.decision&&!unless&&!['and','or','not'].includes(condition.op))continue;
    rule.logic={condition,unless,then:action(exception[0].replace(/[,;]\s*$/,'')),else:branches[1]?action(branches[1].replace(/^[:,\s]+/,'')):null};
    if(rule.logic.then.kind==='required'&&!fields.has(rule.logic.then.field)&&model.fields.length)delete rule.logic;
   }else if(rule.concept==='unresolved'){
    const condition=direct??parse(text.replace(/\s+(?:phải|phai|must)(?:\s+be)?\s+/iu,' ').replace(/[.!]$/,''),fields,catalog);
    if(condition.args[0]?.field&&condition.args[1]?.field){
     rule.logic={condition,cross:true,error:comparisonError(model,condition)};
    }
   }
  }catch(error){
   if(/\b(?:and|or|unless)\b|(?: và | hoặc | trừ khi )/iu.test(text)&&rule.concept==='unresolved')model.unresolvedRequirements.push({source:rule.source,message:'Cần làm rõ cấu trúc điều kiện: '+text});
  }
  if(rule.logic){
   const dependencies=[...atomValues(rule.logic.condition).keys()];
   rule.conditions=rule.logic.condition;rule.exceptions=rule.logic.unless?[rule.logic.unless]:[];
   rule.dependencies=dependencies;
   if(rule.logic.cross){
    const [left,right]=dependencies;
    model.relationships.push({id:'DEP-'+rule.id+'-'+left,concept:'cross-field-comparison',
     operands:[right],output:left,source:rule.source,requirementId:rule.id});
   }
   if(rule.logic.then?.field)for(const dep of dependencies)model.relationships.push({id:'DEP-'+rule.id+'-'+dep,
    concept:'conditional-required',operands:[dep],output:rule.logic.then.field,source:rule.source,requirementId:rule.id});
  }
 }
 return QA.detectLogicConflicts(model);
};
function crossFieldContext(model,dependencies){
 const fields=new Set(model.fields.filter(f=>f.location==='request.body').map(f=>f.name));
 const data={}, sources=[], refs=[];
 if(!dependencies.some(name=>/balance/i.test(name)))return {data,sources,refs};
 for(const rule of model.businessRules){
  const text=QA.normalize(rule.text);
  if(fields.has('currencies')&&/neu loc theo so du, currencies phai chua dung mot loai tien/.test(text)){
   const currencies=model.requestExample?.value?.currencies;
   if(!Array.isArray(currencies)||currencies.length!==1)return null;
   data.currencies=currencies;sources.push(rule.source);refs.push(rule.id);
  }
  if(fields.has('includeBalance')&&/includebalance = false thi khong duoc loc.*so du/.test(text)){
   data.includeBalance=true;sources.push(rule.source);refs.push(rule.id);
  }
 }
 return {data,sources,refs};
}
// Three-valued decision evaluation: missing inputs never imply ELSE.
QA.evaluateDecision=function(logic,data){
 const condition=evaluate(logic.condition,data);
 const exception=logic.unless?evaluate(logic.unless,data):false;
 if(exception===true)return {branch:'exception',outcome:null};
 if(exception!==false||typeof condition!=='boolean')return {branch:'unknown',outcome:null};
 const branch=condition?'then':'else';
 return {branch,outcome:logic[branch]??null};
};
// Only exact, same-scope predicates with incompatible explicit assignments
// are flagged. Different predicates are not assumed mutually exclusive.
function assignment(action){
 if(action?.kind!=='assert')return null;
 const m=action.text.match(/^([\w.-]+)\s*=\s*(.+)$/);
 if(!m)return null;
 try{return {field:m[1],value:operand(m[2],new Set()).value};}catch{return null;}
}
QA.detectLogicConflicts=function(model){
 const groups=new Map();
 for(const rule of model.businessRules){
  if(!rule.logic||rule.logic.cross)continue;
  for(const branch of ['then','else']){
   const a=assignment(rule.logic[branch]);if(!a||a.value===undefined)continue;
   const key=JSON.stringify([rule.operation??null,rule.logic.condition,rule.logic.unless,branch,a.field]);
   const list=groups.get(key)??[];list.push({rule,a});groups.set(key,list);
  }
 }
 for(const group of groups.values()){
  if(new Set(group.map(x=>JSON.stringify(x.a.value))).size<2)continue;
  for(const {rule} of group)rule.conflict=true;
  const ids=group.map(x=>x.rule.id);
  if(!model.unresolvedRequirements.some(x=>x.logicConflict===ids.join(',')))model.unresolvedRequirements.push({source:group[0].rule.source,logicConflict:ids.join(','),message:'Quy tắc logic mâu thuẫn: '+ids.join(', ')});
 }
 return model;
};

QA.logicCases=function logicCases(model,tbd){
 const cases=[];
 for(const rule of model.businessRules.filter(r=>r.logic&&!r.conflict)){
  const {logic}=rule;
  const values=atomValues(logic.unless,atomValues(logic.condition));
  for(const [name,options] of values){
   const field=model.fields.find(f=>f.name===name&&f.location.startsWith('request'));
   if(field?.enum?.length)values.set(name,new Set(field.enum));
   else if(field?.type==='boolean')values.set(name,new Set([false,true]));
   else if(field?.format==='date')values.set(name,new Set(['2026-01-01','2026-01-02']));
   else if(field?.minimum!=null||field?.maximum!=null)values.set(name,new Set([...options].filter(v=>Number.isFinite(v)&&QA.meetsNumeric(field,v))));
  }
  if([...values].some(([,set])=>!set.size))continue;
  let rows=[{}];
  for(const [field,set] of values)rows=rows.flatMap(row=>[...set].map(value=>({...row,[field]:value}))).slice(0,256);
  const seen=new Set();
  for(const data of rows){
   const decision=QA.evaluateDecision(logic,data);
   if(decision.branch==='unknown')continue;
   const value=evaluate(logic.condition,data);
   const equal=logic.cross&&data[logic.condition.args[0].field]===data[logic.condition.args[1].field];
   const branch=logic.cross?(equal?'equal':value?'valid':'invalid'):decision.branch;
   if(seen.has(branch))continue;
   if(logic.cross){
    const context=crossFieldContext(model,rule.dependencies??[]);
    if(!context)continue;
    const [left,right]=logic.condition.args.map(item=>item.field);
    const title=equal?left+' bằng '+right:value?'Khoảng '+left+' đến '+right+' hợp lệ':'Khoảng '+left+' đến '+right+' bị đảo';
    const error=!value&&logic.error;
    const expected=value?'Đạt quy tắc liên trường: '+rule.text:
     error?'HTTP '+error.status+', code = '+error.code+'. '+error.condition+'.':'Vi phạm ràng buộc: '+rule.text;
    seen.add(branch);
    add(title,{...context.data,...data},expected,undefined,error?expected:undefined,
     [...context.sources,...(error?[error.source]:[])],context.refs);
    continue;
   }
   const outcome=branch==='then'?logic.then:branch==='else'?logic.else:null;
   if(!outcome&&branch==='else'&&!logic.else&&!logic.unless)continue;
   seen.add(branch);
   if(outcome?.kind==='required'){
    add('Thiếu '+outcome.field+' khi điều kiện đúng',data,'Vi phạm điều kiện bắt buộc của '+outcome.field+'.','Bỏ '+outcome.field+' khỏi payload.');
    add('Có '+outcome.field+' khi điều kiện đúng',data,'Thỏa điều kiện có mặt của '+outcome.field+'.','Gửi '+outcome.field+' với dữ liệu hợp lệ.');
   }else add(branch==='exception'?'Nhánh ngoại lệ':'Nhánh '+branch.toUpperCase(),data,outcome?.text??tbd,undefined,outcome?.text);
  }
  function add(title,data,expected,extra,explicitExpected,supportingEvidence=[],contextRefs=[]){
   cases.push({requirementId:rule.id,title,steps:['Thiết lập '+JSON.stringify(data)+'.',...(extra?[extra]:[]),'Thực hiện thao tác theo spec và đối chiếu kết quả.'],
    expected,explicitExpected,supportingEvidence,setupRequirementRefs:contextRefs,type:'conditional',source:'spec-logic',needsReview:expected.startsWith('TBD'),testData:data,techniqueId:'decision_table'});
  }
 }
 return cases;
};
QA.evaluateCondition=evaluate;
})(globalThis.QA5);
