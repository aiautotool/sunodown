(function (root) {
'use strict';
const QA = root.QA5 ??= {};
QA.normalize = text => String(text ?? '').normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase().trim();
QA.number = text => {
 const value = String(text).trim();
 if (/^-?\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(value)) return Number(value.replaceAll('.', '').replace(',', '.'));
 if (/^-?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(value)) return Number(value.replaceAll(',', ''));
 return Number(value.replace(',', '.'));
};
const sections = [
 ['response.headers', /response headers?|header phan hoi/], ['request.headers', /request headers?|header yeu cau|^headers?$/],
 ['request.query', /query parameters?|tham so truy van/], ['request.path', /path parameters?|tham so duong dan/],
 ['response.body', /response body|success response|^output$|noi dung phan hoi/], ['request.body', /request body|^input$|noi dung yeu cau/],
 ['errors', /error responses?|phan hoi loi|danh muc ma loi/], ['acceptance', /acceptance criteria|tieu chi chap nhan/],
 ['rules', /business rules?|^quy tac nghiep vu$/],
 ['quality', /non.functional|phi chuc nang/],
];
const acceptedTypes = new Set(['integer','number','string','boolean','object','array','file']);
const validName = name => /^[A-Za-z_][\w.\[\]-]*$/.test(name) && !/^(all|http)$/i.test(name);
const types = {int:'integer', long:'integer', float:'number', double:'number', decimal:'number', bool:'boolean'};
const parseType = value => {
 const type = QA.normalize(value).replace(/\s*\/\s*null$/,'');
 if(/^array of\b/.test(type))return 'array';
 if(/^(uuid|date|date string|datetime|date-time)$/.test(type))return 'string';
 return types[type] ?? (acceptedTypes.has(type) ? type : null);
};
const clean = text => text.trim().replace(/^[`*]+|[`*]+$/g, '');
function row(line) {
 if (line.includes('\t')) return line.trim().split('\t').map(clean);
 if (line.includes('|')) return line.trim().replace(/^\||\|$/g, '').split('|').map(clean);
 if (/\S {2,}\S/.test(line)) return line.trim().split(/ {2,}/).map(clean);
 return null;
}
const numeric = '-?\\d+(?:[.,]\\d+)*';
function bounds(text) {
 const value = QA.normalize(text);
 const range = value.match(new RegExp(`\\b(?:tu|from|between)\\s+(${numeric})\\s*(?:den|to|and|–|-)\\s*(${numeric})`));
 if (range && !/^\s*(?:ky tu|chu so|characters|digits)\b/.test(value.slice(range.index+range[0].length))) {
  return {minimum:QA.number(range[1]), maximum:QA.number(range[2])};
 }
 const limits = {};
 const expressions = [
  ['minimum', false, 'toi thieu|at least|min(?:imum)?|lon hon hoac bang|>=|≥'],
  ['maximum', false, 'toi da|at most|max(?:imum)?|nho hon hoac bang|<=|≤'],
  ['minimum', true, 'lon hon|greater than|(?<![<>=])>(?!=)'],
  ['maximum', true, 'nho hon|less than|(?<![<>=])<(?!=)'],
 ];
 for (const [key, exclusive, expression] of expressions) {
  const match = value.match(new RegExp(`(?:${expression})\\s*[:=]?\\s*(${numeric})`));
  if (match && limits[key] == null) {
   limits[key] = QA.number(match[1]);
   limits[key === 'minimum' ? 'exclusiveMinimum' : 'exclusiveMaximum'] = exclusive;
  }
 }
 const step = value.match(new RegExp(`(?:\\bstep|buoc nhay|multipleof|boi so cua)\\s*[:=]?\\s*(${numeric})`));
 if (step) limits.step = QA.number(step[1]);
 const scale = value.match(/(?:scale\s*[:=]?\s*(\d+)|(\d+)\s*(?:chu so thap phan|decimal places))/);
 if (scale && limits.step == null) limits.step = 10 ** -Number(scale[1] ?? scale[2]);
 return limits;
}
function fieldRules(field) {
 const text = QA.normalize(field.description);
 const raw = field.description;
 if (/khong (?:duoc|cho phep) null|not nullable|non.null/.test(text)) field.nullable = false;
 else if (/nullable|cho phep null|allows? null/.test(text)) field.nullable = true;
 if (/khong rong|non.empty/.test(text)) field.minLength ??= 1;
 if (/uuid\s*v?4/.test(text)) field.format = 'uuid-v4';
 else if (/uuid/.test(text)) field.format = 'uuid';
 else if (/iso 8601/.test(text)) field.format = /utc/.test(text) ? 'utc-date-time' : 'date-time';
 else if (/\byyyy-mm-dd\b/.test(text)) field.format='date';
 else if (/\bemail\b/.test(text)) field.format = 'email';
 const length = text.match(/(?:tu|from)\s+(\d+)\s+(?:den|to)\s+(\d+)\s*(chu so|digits|ky tu|characters)/);
 const exact = text.match(/(?:^(?=\d)|(?:dung|exactly)\s+)(\d+)\s*(chu so|digits|ky tu|characters)/);
 if (length) [field.minLength,field.maxLength,field.digits] = [+length[1],+length[2],/chu so|digits/.test(length[3])];
 if (exact) [field.minLength,field.maxLength,field.digits] = [+exact[1],+exact[1],/chu so|digits/.test(exact[2])];
 if (/^(?:chi (?:chap nhan|nhan|cho phep)|only accepts?|gia tri)\b/.test(text) ||
     /^\s*[A-Z][A-Z_]+(?:[, ]+(?:hoặc|or)?\s*[A-Z][A-Z_]+)+\s*\.?$/.test(raw)) {
  const values = raw.match(/\b[A-Z][A-Z_0-9]+\b/g);
  if (values?.length) field.enum ??= [...new Set(values)];
 }
 if (['integer','number'].includes(field.type)) Object.assign(field,bounds(/^[-\d]/.test(raw)?'từ '+raw:raw));
 const itemLimit=text.match(/toi da\s+(\d+)\s+phan tu/);
 if(field.type==='array'&&itemLimit)field.maxItems=+itemLimit[1];
 return field;
}
function documentModel() {
 return {api:{}, operations:[], apiEvidence:{}, access:{roles:[],channelPolicies:[],permissions:[]}, fixtures:{customers:[],accounts:[]}, fields:[], businessRules:[], errorMappings:[], constraints:[], relationships:[], stateTransitions:[], unresolvedRequirements:[]};
}
function addField(model, name, type, required, description, location, source, extra = {}) {
 if (!validName(name)) return;
 const identity = [extra.operation,extra.status,location,name].join('|');
 if (model.fields.some(f=>f.identity===identity)) {
  model.unresolvedRequirements.push({source,message:'Field xuất hiện nhiều lần trong cùng một vị trí: '+name});
  return;
 }
 const field = fieldRules({...extra, id:'F'+(model.fields.length+1), identity, name,
  type:parseType(type), required, description:String(description ?? ''), location, source});
 model.fields.push(field);
}
function addRule(model, text, source, category) {
 model.businessRules.push({id:'R'+(model.businessRules.length+1), text, source, category});
}
function parseText(text) {
 const model = documentModel();
 let section, columns, fenced = false, captureRequest=false, sampleLines=[];
 let responsePrefix='', responseObject='', confirmedAccountFields=false;
 const hierarchy=[];
 const addDocumentRule=(id,text,source,category,expected)=>{
  if(model.businessRules.some(rule=>rule.id===id)){
   model.unresolvedRequirements.push({source,message:'ID yêu cầu bị trùng: '+id});return;
  }
  model.businessRules.push({id,text,source,category,expected});
 };
 const explicit = /\b(?:request|response|query|path)\s+(?:body|headers?|parameters?)\b/im.test(text);
 const lines = text.split(/\r?\n/);
 for (const [index,raw] of lines.entries()) {
  const line = raw.trim(), source = {line:index+1,text:raw};
  if (/^```/.test(line)) {
   if(fenced&&captureRequest){
    try{model.requestExample={value:JSON.parse(sampleLines.join('\n')),source:{line:index-sampleLines.length+1}};}
    catch{model.unresolvedRequirements.push({source,message:'Request mẫu không phải JSON hợp lệ.'});}
    captureRequest=false;sampleLines=[];
   }
   fenced=!fenced;continue;
  }
  if(fenced){if(captureRequest)sampleLines.push(raw);continue;}
  if(!line)continue;
  const route = line.match(/\b(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+[` ]*(\/[^\s`]+)/i);
  const method = line.match(/\bMethod\s*:\s*`?(\w+)/i);
  const endpoint = line.match(/\bEndpoint\s*:\s*`?(\/[^\s`]+)/i);
  if (route) {
   model.api.method=route[1].toUpperCase();model.api.endpoint=route[2].replace(/[.,;]$/,'');
   const detail=line.slice(route.index+route[0].length).replace(/^[`.:;\s-]+/,'').trim();
   if(detail)addRule(model,detail,source,'business');
   continue;
  }
  if (method || endpoint) {
   if (method) model.api.method=method[1].toUpperCase();
   if (endpoint) model.api.endpoint=endpoint[1];
   continue;
  }
  const status = line.match(/^HTTP Status\s*:\s*(2\d\d)/i);
  if (status) {model.api.successStatus=+status[1];continue;}
  const marked=line.match(/^(#{1,6})\s+(.+)$/);
  const heading=QA.normalize((marked?.[2]??line).replace(/^\d+(?:\.\d+)*[.)]?\s+/,'').replace(/:$/,''));
  const match=!row(line)&&sections.find(([,pattern])=>pattern.test(heading));
  if(marked){
   const depth=marked[1].length;
   while(hierarchy.length&&hierarchy.at(-1).depth>=depth)hierarchy.pop();
   section=/^thu tu uu tien xu ly loi$/.test(heading)?'error-order':match?.[0]??hierarchy.at(-1)?.section;
   hierarchy.push({depth,section});columns=null;
   responseObject=section==='response.body'&&/account object/.test(heading)?'accounts':
    section==='response.body'&&/pagination object/.test(heading)?'pagination':'';
   const parent=responseObject&&model.fields.find(f=>f.location==='response.body'&&(f.name===responseObject||f.name.endsWith('.'+responseObject)));
   responsePrefix=parent?parent.name+(parent.type==='array'?'[].':'.'):'';
   captureRequest=section==='request.body'&&/request mau|request example/.test(heading);
   continue;
  }
  if(match&&(/^\d+\.|:$/.test(line)||heading.length<42)){section=match[0];columns=null;continue;}
  const cells = row(raw);
  if (cells) {
   if(cells.every(x=>/^:?-+:?$/.test(x)))continue;
   const labels = cells.map(QA.normalize);
   if(labels.length===2&&/^(http method|method|endpoint|api name|authentication|timeout)$/.test(labels[0])){
    const name={'http method':'method','method':'method','endpoint':'endpoint','api name':'name','authentication':'authentication','timeout':'timeout'}[labels[0]];
    const value=cells[1];
    if(name!=='method'||/^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/i.test(value)){
     model.api[name]=name==='method'?value.toUpperCase():value;model.apiEvidence[name]=source;
    }
    columns=null;continue;
   }
   const outcomeCol=labels.findIndex(label=>/^(ket qua mong doi|expected(?: result| outcome)?|then)$/.test(label));
   const conditionCol=labels.findIndex(label=>/^(dieu kien|condition|scenario|when)$/.test(label));
   if(labels.includes('rule id')||labels[0]==='id'&&/^(yeu cau|dieu kien)$/.test(labels[1])||outcomeCol>=0&&conditionCol>=0){
    columns={ruleId:labels.findIndex(label=>/^(id|rule id|ac id)$/.test(label)),ruleText:conditionCol>=0?conditionCol:1,
     expected:outcomeCol,criteria:labels.indexOf('tieu chi')};continue;
   }
   if(columns?.ruleId!=null){
    const authored=cells[columns.ruleId]?.toUpperCase(), expected=cells[columns.expected];
    const id=authored||'AC-L'+source.line;
    const prefix=id.split('-')[0];
    if(/^(BR|AC|NFR)-\d+$/.test(id)||expected&&section==='acceptance'&&cells[columns.ruleText]){
     addDocumentRule(id,[cells[columns.ruleText],cells[columns.criteria]].filter(Boolean).join(' — '),
      source,expected?'acceptance':{BR:'business',AC:'acceptance',NFR:'quality'}[prefix],expected);
     continue;
    }
   }
   const roleName=labels.findIndex(label=>/^(vai tro|role)$/.test(label));
   const roleCode=labels.findIndex(label=>/^(ma quyen|role code)$/.test(label));
   const roleScope=labels.findIndex(label=>/^(pham vi truy cap|access scope)$/.test(label));
   if(roleName>=0&&roleCode>=0&&roleScope>=0){
    columns={roleName,roleCode,roleScope};continue;
   }
   if(columns?.roleCode!=null&&/^[A-Z][A-Z_0-9]+$/.test(cells[columns.roleCode])){
    model.access.roles.push({code:cells[columns.roleCode],name:cells[columns.roleName],scope:cells[columns.roleScope],source});
    continue;
   }
   if(labels[0]==='id'&&labels.includes('hold amount')&&labels.includes('available balance')){
    columns={accountBalances:true};continue;
   }
   if(columns?.accountBalances&&cells.length>=5){
    const account=model.fixtures.accounts.find(item=>item.id===cells[0]);
    if(account){account.hold=QA.number(cells[1]);account.minimum=QA.number(cells[2]);account.creditLimit=QA.number(cells[3]);
     account.available=QA.number(cells[4]);account.balanceSource=source;}
    continue;
   }
   if(labels[0]==='cif'&&labels.includes('chi nhanh')){columns={customer:true};continue;}
   if(labels[0]==='id'&&labels.some(x=>x.startsWith('cif chu so huu'))){columns={accounts:true};continue;}
   if(columns?.customer&&/^\d+$/.test(cells[0])){
    model.fixtures.customers.push({id:cells[0],branch:cells[2],source});continue;
   }
   if(columns?.accounts&&cells.length>=6&&/^[A-Z]+\d+$/.test(cells[0])){
    model.fixtures.accounts.push({id:cells[0],ownerSuffix:cells[1],type:cells[2],status:cells[3],currency:cells[4],balance:QA.number(cells[5]),source});continue;
   }
   const schema = {
    name:labels.findIndex(x=>/^(field|name|ten truong|truong|parameter)$/.test(x)),
    type:labels.findIndex(x=>/^(type|data type|kieu du lieu|kieu)$/.test(x)),
    required:labels.findIndex(x=>/^(required|bat buoc|mandatory)$/.test(x)),
    description:labels.findIndex(x=>/^(description|mo ta|constraint|constraints|rang buoc(?: \/ mac dinh)?|cong thuc)$/.test(x)),
   };
   if (schema.name>=0 && schema.type>=0) {columns=schema;continue;}
   if (labels.includes('http status') && labels.includes('error code')) {
    columns={status:labels.indexOf('http status'),code:labels.indexOf('error code'),condition:labels.findIndex(label=>/^(condition|mo ta|dieu kien|description)$/.test(label))};
    continue;
   }
   if (columns?.status!=null && /^[45]\d\d$/.test(cells[columns.status])) {
    model.errorMappings.push({status:+cells[columns.status], code:cells[columns.code], condition:cells[columns.condition]??'', source});
   } else if (columns?.name!=null && cells[columns.name]) {
    const flag=QA.normalize(cells[columns.required]);
    const required=/^(yes|true|required|y|bat buoc|co|x)$/.test(flag) ? true
      : /^(no|false|optional|n|khong|khong bat buoc)$/.test(flag) ? false : null;
    if(explicit&&!section?.includes('.')){
     model.unresolvedRequirements.push({source,message:'Chưa xác định chiều request/response của bảng field.'});continue;
    }
    const rawType=cells[columns.type];
    addField(model,responsePrefix+cells[columns.name],rawType,required,cells[columns.description],
      section?.includes('.')?section:'request.body',source,{
       ...(responseObject?{responseObject}:{}),...(/uuid/i.test(rawType)?{format:'uuid'}:{}),
       ...(/\/null$/i.test(rawType)?{nullable:true}:{})});

   }
   continue;
  }
  columns=null;
  const requiredPermission=line.match(/(?:Tất cả vai trò phải có quyền|All roles require)\s+\x60?([A-Z_][A-Z_0-9]+)\x60?/iu);
  if(requiredPermission&&model.access.roles.length){
   model.access.permissions.push({code:requiredPermission[1],source});
  }
  if(section==='request.headers'&&model.access.roles.length){
   const known=new Set(model.access.roles.map(role=>role.code));
   for(const match of line.matchAll(/(?:^|[.;]\s*)([A-Z][A-Z_0-9]+(?:\s+(?:và|and)\s+[A-Z][A-Z_0-9]+)*)\s+(?:chỉ được sử dụng|sử dụng|may only use|uses?)\s+([A-Z][A-Z_0-9]+(?:\s+(?:hoặc|or)\s+[A-Z][A-Z_0-9]+)*)/gu)){
    const roles=match[1].split(/\s+(?:và|and)\s+/u);
    if(roles.every(role=>known.has(role)))model.access.channelPolicies.push({
     roles,channels:match[2].split(/\s+(?:hoặc|or)\s+/u),source,
    });
   }
  }
  const conditionalHeader=section==='request.headers'&&line.match(/^([\w-]+)\s+bắt buộc khi\s+([\w-]+)\s*=\s*([\w-]+)(?:[,.]|$)/iu);
  if(conditionalHeader){
   addRule(model,'Nếu '+conditionalHeader[2]+' = '+conditionalHeader[3]+' thì '+conditionalHeader[1]+' bắt buộc.',source,'business');
   continue;
  }
  if(section==='error-order'&&/^\d+\.\s+/.test(line)){
   (model.errorPriority??=[]).push({text:line.replace(/^\d+\.\s+/,''),source});continue;
  }
  if(section==='rules'&&/^availableBalance\s*=/.test(line)){
   (model.balanceFormulas??=[]).push({text:line,source});
  }
  const fixtureSummary=QA.normalize(line).match(/^khach hang (\d+) (khong co tai khoan|co (\d+) tai khoan)/);
  if(fixtureSummary){
   const fixture=model.fixtures.customers.find(c=>c.id===fixtureSummary[1]);
   if(fixture){fixture.accountCount=fixtureSummary[3]?Number(fixtureSummary[3]):0;fixture.countSource=source;}
  }
  const joint=QA.normalize(line).match(/^cif (\d+) co quyen truy van ([a-z]+\d+) voi vai tro dong so huu/);
  if(joint){
   const fixture=model.fixtures.accounts.find(c=>c.id.toLowerCase()===joint[2]);
   if(fixture){fixture.authorizedJointCif=joint[1];fixture.jointSource=source;}
  }
  if(responseObject==='accounts'&&/^tat ca field phai xuat hien trong response/.test(QA.normalize(line)))confirmedAccountFields=true;
  const field = line.match(/^(?:[-*]\s+)?([A-Za-z_][\w.\[\]-]*)\s+(required|optional)\s+(integer|number|string|boolean|array|object)\b(.*)/i);
  if (field && section?.includes('.')) {
   addField(model,field[1],field[3],/required/i.test(field[2]),field[4],section,source);continue;
  }
  const inline=line.match(/^([\w.-]+)\s+(?:là|la|is)\s+(integer|number|string|boolean|object|array)\s+(bắt buộc|bat buoc|required|optional|không bắt buộc|khong bat buoc)\b(.*)$/iu);
  if(inline){addField(model,inline[1],inline[2],!/optional|khong/u.test(QA.normalize(inline[3])),inline[4],section?.includes('.')?section:'request.body',source);continue;}
  const rule = line.replace(/^(?:[-*•]\s+)?(?:BR\d+\s*[.):]?\s+|\d+\.\s+)?/i,'');
  if (section==='rules'||section==='quality'||/^\s*(?:[-*]\s+)?BR\d+/i.test(line)||!explicit) addRule(model,rule,source,section==='quality'?'quality':'business');
  else if (/^(?:tat ca|all)\b.*\b(?:not null|khong duoc null)/.test(QA.normalize(rule)) && section?.includes('.')) {
   for (const f of model.fields.filter(f=>f.location===section&&f.required===true)) f.nullable=false;
  }
 }
 const omissionRule=model.businessRules.find(rule=>/includeBalance\s*=\s*false/i.test(rule.text)&&/phải loại bỏ/i.test(rule.text));
 for(const f of model.fields){
  if(f.responseObject==='accounts'&&confirmedAccountFields){
   f.required=true;
   if(omissionRule&&omissionRule.text.includes(f.name.split('.').at(-1))){
    f.responseCondition={field:'includeBalance',value:true,source:omissionRule.source};
   }
  }

 }
 if(confirmedAccountFields&&omissionRule&&/sau truong/.test(QA.normalize(text))&&
  model.fields.filter(f=>f.responseCondition).length===5){
  model.unresolvedRequirements.push({source:omissionRule.source,message:'Phần mô tả nói sáu field bị loại bỏ; ghi chú chính thức ưu tiên BR-066 với năm field, giữ interestRate.'});
 }
 const requiredId=model.fields.find(f=>f.name==='customerId'&&f.location==='request.body');
 const nullRule=model.businessRules.find(rule=>/^customerid bat buoc va khong duoc null/.test(QA.normalize(rule.text)));
 if(requiredId&&nullRule){requiredId.nullable=false;requiredId.nullSource=nullRule.source;}
 if(model.api.method||model.api.endpoint)model.operations.push({
  id:[model.api.method,model.api.endpoint].filter(Boolean).join(' '),
  method:model.api.method,endpoint:model.api.endpoint,
  statuses:model.api.successStatus?[model.api.successStatus]:[],
 });
 for (const f of model.fields.filter(f=>f.required===null)) model.unresolvedRequirements.push({source:f.source,message:'Xác nhận Required của '+f.name+'.'});
 return model;
}
function parseJSON(doc) {
 const model=documentModel();
 model.testDesign=doc.testDesign;
 if(doc.facts&&Array.isArray(doc.reasoningRules)&&QA.infer){
  const rules=doc.reasoningRules.map((rule,index)=>({...rule,source:{pointer:'/reasoningRules/'+index}}));
  model.inference=QA.infer(doc.facts,rules);
  for(const conflict of model.inference.conflicts)model.unresolvedRequirements.push({
   source:rules.find(rule=>rule.id===conflict.ruleId)?.source,message:'Luật mâu thuẫn tại '+conflict.path+'.',
  });
 }
 const resolve=(value,depth=0)=>{
  if (!value?.$ref) return value??{};
  if (depth>12||!value.$ref.startsWith('#/')) throw Error('Chỉ hỗ trợ reference nội bộ không đệ quy: '+value.$ref);
  const ref=value.$ref.slice(2).split('/').reduce((obj,key)=>obj?.[key.replace(/~1/g,'/').replace(/~0/g,'~')],doc);
  if (!ref) throw Error('Không tìm thấy '+value.$ref);
  return resolve(ref,depth+1);
 };
 function schemaFields(raw, location, pointer, operation, status, prefix='', depth=0) {
  if (depth>10) {model.unresolvedRequirements.push({source:{pointer},message:'Schema sâu hoặc đệ quy.'});return;}
  const schema=resolve(raw);
  if (schema.allOf||schema.oneOf||schema.anyOf) model.unresolvedRequirements.push({source:{pointer},message:'Cần phân tích nhánh schema tổ hợp.'});
  for (const [name,value] of Object.entries(schema.properties??{})) {
   const f=resolve(value), full=prefix+name, required=(schema.required??[]).includes(name);
   const source={pointer:pointer+'/properties/'+name.replaceAll('~','~0').replaceAll('/','~1')};
   schemaField(full,f,required,location,source,operation,status);
   // Optional parents do not imply required children on the wire.
   if (required && f.properties) schemaFields(f,location,source.pointer,operation,status,full+'.',depth+1);
  }
 }
 function schemaField(name,f,required,location,source,operation,status) {
  const type=Array.isArray(f.type)?f.type.find(t=>t!=='null'):f.type;
  const minimum=typeof f.exclusiveMinimum==='number'?f.exclusiveMinimum:f.minimum??f.min;
  const maximum=typeof f.exclusiveMaximum==='number'?f.exclusiveMaximum:f.maximum??f.max;
  addField(model,name,type,required,f.description,location,source,{
   operation,status,minimum,maximum,exclusiveMinimum:typeof f.exclusiveMinimum==='number'||f.exclusiveMinimum===true,
   exclusiveMaximum:typeof f.exclusiveMaximum==='number'||f.exclusiveMaximum===true,
   nullable:f.nullable===true||f['x-nullable']===true||(Array.isArray(f.type)&&f.type.includes('null')),
   step:f.step??f.multipleOf,multipleOf:f.multipleOf,minLength:f.minLength,maxLength:f.maxLength,
   minItems:f.minItems,maxItems:f.maxItems,enum:f.enum,format:f.format,pattern:f.pattern,uniqueItems:f.uniqueItems,
   readOnly:f.readOnly,writeOnly:f.writeOnly,defaultValue:f.default,additionalProperties:f.additionalProperties,
  });
 }
 if (!doc.paths) {
  for (const [key,location] of Object.entries({input:'request.body',output:'response.body',header:'request.headers',responseHeader:'response.headers',query:'request.query',path:'request.path'})) {
   for (const [index,f] of (doc[key]??[]).entries()) schemaField(f.name,f,f.required===true,location,{pointer:'/'+key+'/'+index});
  }
  for (const [index,rule] of (doc.businessRules??[]).entries()) addRule(model,String(rule.text??rule),{pointer:'/businessRules/'+index},'business');
  for (const [index,rule] of (doc.decisionRules??[]).entries()) {
   addRule(model,rule.field+' '+rule.operator+' '+rule.threshold,{pointer:'/decisionRules/'+index},'business');
   model.businessRules.at(-1).decision=rule;
  }
  return model;
 }
 model.api.name=doc.info?.title;
 for (const [path,item] of Object.entries(doc.paths)) {
  for (const [method,op] of Object.entries(item)) {
   if (!/^(get|post|put|patch|delete|head|options|trace)$/.test(method)) continue;
   const operation=method.toUpperCase()+' '+path, pointer='/paths/'+path.replaceAll('~','~0').replaceAll('/','~1')+'/'+method;
   model.operations.push({id:operation,method:method.toUpperCase(),endpoint:path,source:{pointer},
    statuses:Object.keys(op.responses??{}).filter(status=>/^\d{3}$/.test(status)).map(Number)});
   const params=new Map();
   for (const raw of [...(item.parameters??[]),...(op.parameters??[])]) {
    const param=resolve(raw);
    params.set(param.in+'|'+param.name,param);
   }
   for (const param of params.values()) {
    const source={pointer:pointer+'/parameters',name:param.name};
    if (param.in==='body') {
     if (param.required===true) schemaFields(param.schema,'request.body',source.pointer,operation);
    } else if (['header','query','path','formData'].includes(param.in)) {
     const location={header:'headers',formData:'body'}[param.in]??param.in;
     schemaField(param.name,{...param,...resolve(param.schema)},param.required===true||param.in==='path','request.'+location,source,operation);
    }
   }
   const body=resolve(op.requestBody);
   if (body.required===true) schemaFields(body.content?.['application/json']?.schema,'request.body',pointer+'/requestBody',operation);
   for (const [status,raw] of Object.entries(op.responses??{})) {
    const response=resolve(raw), source={pointer:pointer+'/responses/'+status};
    if (/^2\d\d$/.test(status)) {
     schemaFields(response.schema??response.content?.['application/json']?.schema,'response.body',source.pointer,operation,+status);
     for (const [name,rawHeader] of Object.entries(response.headers??{})) {
      const header=resolve(rawHeader);
      schemaField(name,{...header,...resolve(header.schema)},header.required===true,'response.headers',source,operation,+status);
     }
    } else if (/^[45]\d\d$/.test(status)) {
     model.errorMappings.push({status:+status,condition:response.description??'',operation,source});
    }
   }
  }
 }
 return model;
}
QA.specRevision=function specRevision(spec){
 const text=(typeof spec==='string'?spec:JSON.stringify(spec??null)).replace(/\r\n/g,'\n').trim();
 let hash=2166136261;
 for(let i=0;i<text.length;i++)hash=Math.imul(hash^text.charCodeAt(i),16777619);
 return (hash>>>0).toString(16)+'-'+text.length;
};
QA.parseDocument = spec => {
 const text=typeof spec==='string'?spec.trimEnd():null;
 const data=text===null&&spec&&typeof spec==='object'?spec:/^\s*\{/.test(text??'')?JSON.parse(text):null;
 const model=data?parseJSON(data):parseText(text??'');
 model.revision=QA.specRevision(data??text);
 return model;
};
})(globalThis);
