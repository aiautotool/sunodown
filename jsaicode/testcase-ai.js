/* TestcaseAI v1.1 — standalone browser / Node.js, MIT-style usage. */
(function(root){
'use strict';
const fold=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/gi,'d').toLowerCase();
const clean=s=>String(s??'').trim();
const stop=new Set('a an the is are be to of in on for by with and or as it must should can may user nguoi dung la va cua cho duoc phai co mot cac nhung khi thi se voi tai trong tren'.split(' '));
const tokens=s=>fold(s).match(/[a-z_][a-z_0-9]*|\d+/g)?.filter(x=>!stop.has(x))||[];
const unique=a=>[...new Set(a)];
const validTypes=['positive','negative','boundary','validation','security','permission','workflow','integration','performance','compatibility','custom'];
const aliases={happy:'positive',happy_path:'positive',error:'negative',edge:'boundary',auth:'permission',authorization:'permission',api:'integration'};
const normType=s=>aliases[fold(s)]|| (validTypes.includes(fold(s))?fold(s):'custom');
const fields={positive:'Luồng hợp lệ',negative:'Luồng không hợp lệ',boundary:'Giá trị biên',validation:'Kiểm tra dữ liệu',security:'Bảo mật',permission:'Phân quyền',workflow:'Trạng thái',integration:'Tích hợp',performance:'Hiệu năng',compatibility:'Tương thích',custom:'Kiểm tra bổ sung'};
const match=(s,r)=>r.test(fold(s));
const RULES={
 required:/\b(required|mandatory|not empty|non.empty|must be provided|bat buoc|khong duoc (?:de )?trong|khong rong)\b/,
 numeric:/\b(number|numeric|integer|decimal|amount|quantity|price|age|so nguyen|so thuc|so luong|so tien|gia tien|tuoi|kieu so)\b/,
 length:/\b(length|characters?|chars?|ky tu|do dai|digits?|chu so)\b/,
 format:/\b(email|e-mail|phone|telephone|regex|format|url|date|dinh dang|so dien thoai|ngay sinh|yyyy|dd\/mm)\b/,
 unique:/\b(unique|duplicate|already exists|trung lap|duy nhat|da ton tai|khong trung)\b/,
 permission:/\b(admin|administrator|role|permission|authorized|unauthorized|login|log in|sign in|token|authentication|authorization|phan quyen|quyen|dang nhap|quan tri|khach|guest)\b/,
 workflow:/\b(status|state|approve|reject|cancel|pending|draft|submitted|completed|transition|trang thai|phe duyet|tu choi|huy|cho duyet|hoan thanh|chuyen trang thai)\b/,
 api:/\b(api|http|endpoint|request|response|webhook|timeout|retry|network|server|ket noi|may chu|tich hop)\b/,
 security:/\b(password|mat khau|secret|token|session|xss|sql injection|encrypt|bao mat|otp)\b/,
 performance:/\b(performance|latency|concurrent|throughput|response time|hieu nang|dong thoi|thoi gian phan hoi|tai dong thoi)\b/,
 compatibility:/\b(browser|mobile|desktop|responsive|ios|android|trinh duyet|thiet bi)\b/,
 enum:/\b(one of|allowed values|enum|only accepts|chi chap nhan|chi cho phep|mot trong)\b/,
 conditional:/\b(if|when|unless|only if|neu|khi|chi khi|tru khi)\b/,
};
function clauses(spec){return clean(spec).split(/\n+|;\s*|(?<=[.!?])\s+(?=[A-ZÀ-Ỹ])/u).map(s=>s.replace(/^\s*(?:[-*•]|\d+[.)])\s+/,'').trim()).filter(Boolean).slice(0,150);}
function subject(s){let f=s.match(/^(?:field\s+|trường\s+)?([\p{L}\d_ -]{1,65}?)\s*(?::|\bmust\b|\bshould\b|\bis required\b|\brequired\b|\bphải\b|\bbắt buộc\b|\bkhông được\b|\bđược phép\b|\btối thiểu\b|\btối đa\b)/iu);return f?f[1].trim():s.match(/^.{1,65}?(?=\s+(?:from|between|từ|trong khoảng)\s)/iu)?.[0]||s.slice(0,65);}
function bounds(s){let t=fold(s), n='(-?\\d+(?:[.,]\\d+)?)', num=x=>Number(x.replace(',','.'));let a=t.match(new RegExp('(?:from|between|tu|trong khoang)\\s*'+n+'\\s*(?:to|and|den|toi|[-–])\\s*'+n))||t.match(new RegExp(n+'\\s*[-–]\\s*'+n));let b={};if(a){b.min=num(a[1]);b.max=num(a[2]);}else{let m=t.match(new RegExp('(?:at least|min(?:imum)?|toi thieu|it nhat|khong nho hon|>=|≥)\\s*[:=]?\\s*'+n));let x=t.match(new RegExp('(?:at most|max(?:imum)?|toi da|khong vuot qua|khong lon hon|<=|≤)\\s*[:=]?\\s*'+n));let gt=t.match(new RegExp('(?:greater than|lon hon|>)\\s*'+n)),lt=t.match(new RegExp('(?:less than|nho hon|<)\\s*'+n));if(m)b.min=num(m[1]);else if(gt){b.min=num(gt[1]);b.minExclusive=true;}if(x)b.max=num(x[1]);else if(lt){b.max=num(lt[1]);b.maxExclusive=true;}}return Object.keys(b).length&&!(b.min>b.max)?b:null;}
function fill(s,ctx){return String(s??'').replace(/\{\{\s*(field|requirement|value)\s*\}\}/g,(_,k)=>ctx[k]??'');}
function parseData(data){if(typeof data==='string')data=JSON.parse(data);let arr=Array.isArray(data)?data:data?.examples;if(!Array.isArray(arr))throw Error('JSON phải là mảng hoặc có thuộc tính examples (mảng).');if(arr.length>10000)throw Error('Tối đa 10.000 mẫu mỗi lần import.');return arr.map((e,i)=>{if(!e||typeof e.spec!=='string'||!clean(e.spec)||e.spec.length>20000)throw Error(`Mẫu ${i+1}: spec không hợp lệ.`);if(!Array.isArray(e.testcases)||!e.testcases.length||e.testcases.length>200)throw Error(`Mẫu ${i+1}: testcases phải có 1–200 phần tử.`);let testcases=e.testcases.map((c,j)=>{if(!c||typeof c.title!=='string'||!clean(c.title)||typeof c.expected!=='string'||!clean(c.expected))throw Error(`Mẫu ${i+1}, testcase ${j+1}: thiếu title hoặc expected.`);return {title:clean(c.title).slice(0,2000),type:normType(c.type),steps:(Array.isArray(c.steps)?c.steps:[c.steps||'Thực hiện thao tác theo spec.']).map(x=>clean(x).slice(0,2000)).filter(Boolean).slice(0,30),expected:clean(c.expected).slice(0,4000),data:clean(c.data).slice(0,2000),template:c.template===true, ...(Array.isArray(c.keywords)?{keywords:c.keywords.map(x=>fold(x).trim()).filter(Boolean).slice(0,20)}:{})};});return {spec:clean(e.spec),testcases};});}
class TestcaseAI {
 constructor(data=[]){this.examples=[];this.importTrainData(data);}
 importTrainData(data,{replace=false}={}){let incoming=parseData(data);let all=replace?[]:this.examples.slice();let seen=new Set(all.map(x=>JSON.stringify(x)));let added=0;for(let x of incoming){let key=JSON.stringify(x);if(!seen.has(key)){all.push(x);seen.add(key);added++;}}if(all.length>20000)throw Error('Tối đa 20.000 mẫu trong bộ nhớ.');this.examples=all;this._fit();return {added,total:all.length};}
 train(data,options){return this.importTrainData(data,options);}
 exportTrainData(){return {version:1,examples:JSON.parse(JSON.stringify(this.examples))};}
 stats(){return {examples:this.examples.length,testcases:this.examples.reduce((n,x)=>n+x.testcases.length,0),vocabulary:this.idf.size};}
 _fit(){let df=new Map();let docs=this.examples.map(x=>tokens(x.spec));for(let ts of docs)for(let t of unique(ts))df.set(t,(df.get(t)||0)+1);this.idf=new Map([...df].map(([t,n])=>[t,Math.log((docs.length+1)/(n+1))+1]));this.vectors=docs.map(ts=>this._vector(ts));}
 _vector(ts){let m=new Map();for(let t of ts)m.set(t,(m.get(t)||0)+1);let len=0;for(let [t,n] of m){let w=(1+Math.log(n))*(this.idf.get(t)||Math.log(this.examples.length+1)+1);m.set(t,w);len+=w*w;}len=Math.sqrt(len)||1;for(let [t,w] of m)m.set(t,w/len);return m;}
 retrieve(spec,k=5){let q=this._vector(tokens(spec));return this.vectors.map((v,i)=>{let score=0;for(let [t,w] of q)score+=w*(v.get(t)||0);return {index:i,similarity:Math.min(1,score),example:this.examples[i]};}).filter(x=>x.similarity>0).sort((a,b)=>b.similarity-a.similarity).slice(0,k);}
 analyze(spec){if(typeof spec!=='string'||!clean(spec))throw Error('Spec không được để trống.');if(spec.length>30000)throw Error('Spec tối đa 30.000 ký tự.');return clauses(spec).map((text,i)=>{let features=Object.keys(RULES).filter(k=>match(text,RULES[k]));let range=bounds(text);return {id:`R${String(i+1).padStart(3,'0')}`,text,field:subject(text),features,range};});}
 generate(spec,{maxCases=100,includeSuggestions=true,apiMode=false}={}){if(apiMode||typeof spec==='object')return this.generateAPI(spec,{maxCases});let requirements=this.analyze(spec), cases=[],seen=new Set(),questions=[];maxCases=Math.max(1,Math.min(500,Math.floor(Number(maxCases)||100)));for(let r of requirements){let {text,field,features,range}=r,has=k=>features.includes(k);let neighbors=this.retrieve(text,5);let scoreByType={};for(let n of neighbors.filter(n=>n.similarity>=.18))for(let t of unique(n.example.testcases.map(c=>c.type)))scoreByType[t]=(scoreByType[t]||0)+n.similarity;let local=[];
 const add=(type,title,steps,expected,data='',source='rule',review=false)=>{let key=r.id+'|'+fold(title)+'|'+fold(data);if(seen.has(key))return;seen.add(key);local.push({requirementId:r.id,requirement:text,type,title,steps,expected,data,source,needsReview:review,relevance:Math.round(Math.min(1,(scoreByType[type]||0)/2)*100)});};
 const run=v=>[`Mở chức năng có trường ${field}; nhập dữ liệu hợp lệ cho các trường khác.`,`Nhập ${v} vào trường ${field}.`,'Gửi biểu mẫu hoặc thực hiện thao tác lưu; kiểm tra phản hồi.'];
 const generic=`Thực hiện đúng điều kiện: ${text}`;
 if(!range&&!has('format')&&!has('permission')&&!has('workflow')&&!has('conditional'))add('positive',`Đáp ứng yêu cầu — ${field}`,[`Mở chức năng liên quan đến yêu cầu: ${text}`,`Thiết lập dữ liệu thỏa yêu cầu; thực hiện thao tác tương ứng.`,`Đối chiếu phản hồi và dữ liệu với yêu cầu.`],`Yêu cầu được đáp ứng: ${text}`,'Dữ liệu hợp lệ theo spec','rule',true);
 if(has('required')&&!match(text,/\b(optional|not required|khong bat buoc)\b/)){for(let [name,value] of [['Bỏ trống','(empty)'],['Chỉ khoảng trắng','   '],['Không gửi trường','(missing/null)']])add('validation',`${name}: ${field}`,[`Mở biểu mẫu có trường ${field}; điền hợp lệ các trường khác.`,name==='Bỏ trống'?`Để trống ${field}.`:name==='Chỉ khoảng trắng'?`Nhập 3 dấu cách vào ${field}.`:`Gửi yêu cầu không có thuộc tính ${field} (nếu có API).`,'Gửi dữ liệu; kiểm tra phản hồi và dữ liệu đã lưu.'],`Từ chối gửi dữ liệu do ${field} không có giá trị hợp lệ; không lưu bản ghi thiếu trường bắt buộc.`,value,'rule',name!=='Bỏ trống');}
 if(range){let length=has('length'),unit=length?'ký tự':'giá trị',isInteger=length||match(text,/\b(integer|so nguyen|quantity|so luong|tuoi|age)\b/);let decimals=Math.max(...[range.min,range.max].filter(v=>v!==undefined).map(v=>(String(v).split('.')[1]||'').length),0);let step=isInteger?1:10**(-Math.max(0,decimals));let precisionUnknown=!isInteger&&!match(text,/\b(integer|so nguyen|decimal places|chu so thap phan)\b/);let vals=unique([...(range.min===undefined?[]:[range.min-step,range.min,range.min+step]),...(range.max===undefined?[]:[range.max-step,range.max,range.max+step]),...(range.min!==undefined&&range.max!==undefined?[isInteger?Math.floor((range.min+range.max)/2):(range.min+range.max)/2]:[])] .map(v=>Number(v.toFixed(Math.min(10,decimals+2))))).filter(v=>!length||v>=0);for(let v of vals){let ok=(range.min===undefined||(range.minExclusive?v>range.min:v>=range.min))&&(range.max===undefined||(range.maxExclusive?v<range.max:v<=range.max));let data=length?`${v} ký tự`:(String(v));let input=length&&Number.isInteger(v)&&v<=256?`Chuỗi ${v} ký tự (ví dụ: ${v===0?'chuỗi rỗng':'A'.repeat(v)})`:data;add('boundary',`${field}: ${v} ${unit}`,run(input),ok?`Chấp nhận ${field} ${length?'có độ dài ': '= '}${data} nếu các điều kiện khác đều hợp lệ.`:`Từ chối ${field} ${length?'có độ dài ': '= '}${data} vì ngoài giới hạn quy định; không lưu giá trị không hợp lệ.`,data,'rule',precisionUnknown&&!length);}if(precisionUnknown&&!length)questions.push(`${r.id}: Xác nhận độ chính xác và bước nhỏ nhất của giá trị số.`);}
 if(match(text,/\b(integer|so nguyen)\b/))add('validation',`Số thập phân cho trường số nguyên: ${field}`,run('1.5'),'Từ chối vì yêu cầu kiểu số nguyên.','1.5');
 if(has('numeric')&&!has('length')&&!match(text,/\b(phone|so dien thoai)\b/))add('validation',`Sai kiểu số: ${field}`,run('abc'),'Không chấp nhận kiểu dữ liệu không phải số.','abc','rule',true);
 if(has('format')){let email=match(text,/\b(e-?mail)\b/),phone=match(text,/\b(phone|telephone|so dien thoai)\b/),date=match(text,/\b(date|ngay sinh|yyyy|dd\/mm)\b/);let bad=email?['abc','a@','@example.com']:phone?['abc','12x34']:date?['2026-02-30','not-a-date']:['invalid-format'];for(let v of bad)add('validation',`Sai định dạng ${field}: ${v}`,run(v),'Không chấp nhận dữ liệu sai định dạng nếu spec quy định định dạng này.',v,'rule',true);if(email)add('positive',`Email hợp lệ: ${field}`,run('qa@example.com'),'Chấp nhận email đúng định dạng nếu thỏa các điều kiện khác.','qa@example.com','rule',true);}
 if(has('unique')&&!match(text,/\b(allow duplicates|cho phep trung lap)\b/))add('negative',`Dữ liệu trùng: ${field}`,['Tạo bản ghi hợp lệ.','Tạo bản ghi thứ hai trùng giá trị cần duy nhất.','Kiểm tra kết quả và dữ liệu lưu.'],'Không tạo bản ghi trùng nếu spec yêu cầu duy nhất.','Giá trị đã tồn tại','rule',true);
 if(has('enum')){add('validation',`Giá trị ngoài tập cho phép: ${field}`,run('Giá trị không thuộc danh sách'),'Từ chối giá trị ngoài tập hợp được phép.','Ngoài danh sách','rule',true);questions.push(`${r.id}: Xác nhận tập giá trị được phép nếu chưa liệt kê rõ.`);}
 if(has('conditional')){add('negative',`Điều kiện không thỏa: ${field}`,run('Thay đổi điều kiện IF/WHEN thành sai'), 'Không áp dụng nhánh điều kiện nếu điều kiện sai; kết quả thay thế cần xác nhận.','Điều kiện = false','rule',true);}
 const roleRule=text.match(/^Chỉ\s+(.+?)\s+(?:có quyền|được phép)\s+(.+?)[.!]?$/iu);
 if(roleRule){let [,role,action]=roleRule;add('positive',`Quyền ${role}: ${action}`,[`Đăng nhập bằng tài khoản có vai trò ${role}.`,`Chuẩn bị dữ liệu hợp lệ cho thao tác ${action}.`,`Thực hiện ${action}; kiểm tra phản hồi và dữ liệu.`],`Cho phép ${action} khi các điều kiện nghiệp vụ khác được đáp ứng.`);add('permission',`Không có quyền ${action}`,[`Đăng nhập bằng tài khoản không có quyền ${role}.`,`Chuẩn bị dữ liệu hợp lệ giống testcase được cấp quyền.`,`Thử ${action}; kiểm tra phản hồi và dữ liệu.`],`Từ chối ${action}; không thay đổi dữ liệu trái phép.`);}
 if(has('permission')&&!roleRule){add('permission',`Truy cập với quyền không phù hợp: ${field}`,['Chuẩn bị tài khoản không có quyền tương ứng.','Thực hiện thao tác yêu cầu.','Kiểm tra phản hồi và dữ liệu.'],'Không được cấp quyền vượt chính sách; hành vi cụ thể cần xác nhận.','Tài khoản không đủ quyền','rule',true);}
 if(has('workflow')&&!roleRule){add('workflow',`Chuyển trạng thái không hợp lệ: ${field}`,['Chuẩn bị bản ghi tại trạng thái nguồn không được phép.','Thử thao tác chuyển trạng thái.','Kiểm tra trạng thái sau thao tác.'],'Không chuyển trạng thái trái với quy tắc đã định nghĩa.','Trạng thái nguồn không hợp lệ','rule',true);questions.push(`${r.id}: Xác nhận ma trận chuyển trạng thái và quyền thao tác.`);}
 if(has('api')){add('integration',`Lỗi kết nối: ${field}`,['Mô phỏng lỗi mạng hoặc timeout trên môi trường test.','Gọi chức năng.','Kiểm tra phản hồi và trạng thái dữ liệu.'],'Xử lý lỗi theo hợp đồng API, không báo thành công sai.','Timeout / network error','rule',true);questions.push(`${r.id}: Xác nhận HTTP status, timeout, retry và tính idempotent nếu có.`);}
 if(has('security')){add('security',`Dữ liệu nhạy cảm: ${field}`,['Thực hiện thao tác với dữ liệu nhạy cảm giả lập.','Kiểm tra phản hồi và log được phép truy cập.'],'Dữ liệu nhạy cảm không bị lộ ngoài chính sách.','Dữ liệu giả lập','rule',true);}
 if(has('performance')){add('performance',`Đo hiệu năng: ${field}`,['Chuẩn bị môi trường và tải kiểm thử.','Chạy thao tác, đo thời gian phản hồi.','So sánh với ngưỡng SLA trong spec.'],'Đạt SLA đã xác nhận.','Tải và SLA theo spec','rule',true);}
 if(has('compatibility'))add('compatibility',`Kiểm tra môi trường: ${field}`,['Mở chức năng trên từng môi trường được hỗ trợ.','Thực hiện luồng chính.'],'Chức năng đáp ứng spec trên các môi trường hỗ trợ.','Danh sách môi trường theo spec','rule',true);
 // Retrieval-based learning: only exact requirements reuse literal testcases. Explicit templates may transfer across similar requirements.
 for(let n of neighbors){let exact=fold(clean(n.example.spec))===fold(clean(text));for(let c of n.example.testcases){let transferable=c.template&&n.similarity>=.22&&(!c.keywords?.length||c.keywords.every(k=>fold(text).includes(k)));if(!exact&&!transferable)continue;let ctx={field,requirement:text,value:'Dữ liệu theo spec'};add(c.type,fill(c.title,ctx),c.steps.map(s=>fill(s,ctx)),fill(c.expected,ctx),fill(c.data,ctx),exact?'training-exact':'training-template',!exact);}}
 if(!features.length&&!range)questions.push(`${r.id}: Chưa phát hiện ràng buộc cụ thể; cần làm rõ input, output và điều kiện lỗi.`);
 // Keep the core positive first; learned relevance prioritizes other candidates, not invents requirements.
 local.sort((a,b)=>Number(b.source==='training-exact')-Number(a.source==='training-exact')||Number(b.type==='positive')-Number(a.type==='positive')||Number(a.needsReview)-Number(b.needsReview)||b.relevance-a.relevance);cases.push(local);}
 // For a full-spec training match, reuse verified literal examples even when the spec has multiple clauses.
 for(let ex of this.examples.filter(e=>requirements.length>1&&fold(clean(e.spec))===fold(clean(spec)))){for(let c of ex.testcases){let ct=unique(tokens([c.title,c.expected,c.data,...c.steps].join(' ')));let ranked=requirements.map((r,i)=>({i,score:unique(tokens(r.text)).filter(t=>ct.includes(t)).length})).sort((a,b)=>b.score-a.score);let i=ranked[0].i,r=requirements[i],ctx={field:r.field,requirement:r.text,value:'Dữ liệu theo spec'};let title=fill(c.title,ctx);if(cases.some(a=>a.some(x=>fold(x.title)===fold(title)&&x.source==='training-exact')))continue;cases[i].unshift({requirementId:r.id,requirement:r.text,type:c.type,title,steps:c.steps.map(s=>fill(s,ctx)),expected:fill(c.expected,ctx),data:fill(c.data,ctx),source:'training-exact',needsReview:ranked[0].score===0||ranked[0].score===ranked[1]?.score,relevance:100});}}
 // Round-robin across requirements so limits do not silently favor early clauses.
 let selected=[], eligible=cases.map(a=>a.filter(c=>includeSuggestions||!c.needsReview));let total=eligible.reduce((n,a)=>n+a.length,0);for(let i=0;selected.length<maxCases&&eligible.some(a=>a.length>i);i++)for(let a of eligible){if(a[i]&&selected.length<maxCases)selected.push(a[i]);}selected=selected.map((c,i)=>({id:`TC-${String(i+1).padStart(3,'0')}`,...c,priority:['security','permission','positive'].includes(c.type)?'High':'Medium'}));return {testcases:selected,requirements,questions:unique(questions),stats:{generated:selected.length,totalCandidates:total,truncated:total>selected.length,covered:unique(selected.map(c=>c.requirementId)).length,trainingExamples:this.examples.length}};
 }
 // Four-column QA output; group header has an integer STT, execution rows have dotted STT.
 toRows(result){const rows=[];for(const [i,r] of result.requirements.entries()){const group=result.testcases.filter(c=>c.requirementId===r.id);if(!group.length)continue;rows.push({stt:String(i+1),description:r.text,expected:'',yesNo:''});for(const [j,c] of group.entries()){const stt=`${i+1}.${j+1}`;rows.push({stt,description:[c.title,...c.steps.map((step,k)=>`${k+1}. ${step}`),...(c.needsReview?['[Cần QA xác nhận điều kiện kiểm thử]']:[])].join('\n'),expected:c.expected,yesNo:''});}}return rows;}
 generateAPI(spec,{maxCases=500}={}) {
 const requirements=[],testcases=[],questions=[]; let fields=[];
 if(typeof spec==='string' && spec.trim().startsWith('{')) spec=JSON.parse(spec);
 if(typeof spec==='object') { for(const section of ['input','output','header','responseHeader']) {const list=spec[section]||[];if(!Array.isArray(list))throw Error('Mỗi nhóm API phải là mảng field');for(const f of list)fields.push({...f,section});} }
 else {let section='input';for(const line of String(spec).split(/\n/)){let s=line.trim();if(!s)continue;let h=s.match(/^(request headers?|response headers?|headers?|input|output|request body|response body|query|path)\s*:?$/i);if(h){section=/response header/i.test(h[1])?'responseHeader':/header/i.test(h[1])?'header':/output|response/i.test(h[1])?'output':'input';continue;}if(/\boptional\b|not required|không bắt buộc/i.test(s))continue;if(!/\brequired\b|bắt buộc/i.test(s))continue;let name=s.replace(/^[-*|\s]+/,'').split(/[\s:|,]+/)[0];let type=s.match(/\b(integer|number|string|boolean|array|object)\b/i)?.[0].toLowerCase();let range=s.match(/(?:from|between|từ)\s*(-?\d+(?:\.\d+)?)\s*(?:to|and|đến|–|-)\s*(-?\d+(?:\.\d+)?)/i);let min=s.match(/\bmin(?:imum)?\s*[:=]?\s*(-?\d+(?:\.\d+)?)/i),max=s.match(/\bmax(?:imum)?\s*[:=]?\s*(-?\d+(?:\.\d+)?)/i);fields.push({section,name,type,required:true,min:range?Number(range[1]):min?Number(min[1]):undefined,max:range?Number(range[2]):max?Number(max[1]):undefined});}}
 for(const f of fields){if(f.required!==true)continue;if(!f.name){questions.push('Field required thiếu tên');continue;}const out=['output','responseHeader'].includes(f.section),label=({input:'Input',output:'Output',header:'Request header',responseHeader:'Response header'})[f.section],name=label+' '+f.name,id='R'+String(requirements.length+1).padStart(3,'0');requirements.push({id,text:name+' (required)',features:['required',f.type||'unknown']});const add=(title,steps,expected,type='validation',data='')=>testcases.push({requirementId:id,title,steps,expected,type,data,needsReview:false,source:'api-contract'});const send='Gửi request với tất cả trường bắt buộc hợp lệ.';if(out){add('Kiểm tra trường bắt buộc',[send,'Kiểm tra '+name+' trong response.'],name+' phải xuất hiện.','positive');if(f.type)add('Kiểm tra kiểu dữ liệu',[send,'Kiểm tra kiểu dữ liệu của '+name+'.'],name+' có kiểu '+f.type+' theo spec.');if(f.nullable!==true)add('Kiểm tra null',[send,'Kiểm tra giá trị '+name+'.'],name+' không được null.');if(['number','integer'].includes(f.type)&&(f.min!=null||f.minimum!=null||f.max!=null||f.maximum!=null)){const lo=f.min??f.minimum,hi=f.max??f.maximum;add('Kiểm tra giới hạn output',[send,'Đọc giá trị '+name+' trong response.'],name+' phải thỏa '+[lo!=null?'minimum '+lo:null,hi!=null?'maximum '+hi:null].filter(Boolean).join(' và ')+'.','boundary');}continue;}const mutate=(value)=>['Chuẩn bị request hợp lệ.','Chỉ thay đổi '+name+': '+value+'.','Gửi request và kiểm tra response.'];add('Kiểm tra giá trị hợp lệ', [send], 'Request không bị từ chối do '+name+'.','positive');add('Kiểm tra thiếu trường',mutate('loại bỏ trường'),'API từ chối request do thiếu '+name+'.','negative');if(f.nullable!==true)add('Kiểm tra null',mutate('null'),'API từ chối null tại '+name+'.','negative');if(f.type)add('Kiểm tra sai kiểu',mutate(f.type==='string'?'123 (number)':'"abc" (string)'),'API từ chối giá trị sai kiểu '+f.type+'.','negative');if(['number','integer'].includes(f.type)){let lo=f.min??f.minimum,hi=f.max??f.maximum;let step=f.type==='integer'?1:f.step;if(step==null){step=0.01;questions.push(name+': dùng bước biên 0.01 giả định; xác nhận độ chính xác.');}if(!(step>0&&Number.isFinite(step)))throw Error('step phải dương');if(lo!=null&&!Number.isFinite(lo)||hi!=null&&!Number.isFinite(hi)||lo!=null&&hi!=null&&lo>hi)throw Error('Giới hạn không hợp lệ: '+name);let vals=new Set();for(let b of [lo,hi])if(b!=null)for(let d of [-step,0,step])vals.add(Number((b+d).toPrecision(15)));for(let v of [...vals].sort((a,b)=>a-b)){let ok=(lo==null||v>=lo)&&(hi==null||v<=hi);add('Kiểm tra giá trị biên '+v,mutate(String(v)),ok?'API chấp nhận '+name+' về mặt giới hạn.':'API từ chối '+name+' ngoài giới hạn.','boundary',String(v));}} }
 if(!requirements.length)questions.push('Không tìm thấy field required rõ ràng. Kiểm tra định dạng spec.');let total=testcases.length;let selected=testcases.slice(0,Math.max(1,Number(maxCases)||500));return {requirements,testcases:selected,questions,stats:{generated:selected.length,totalCandidates:total,truncated:total>selected.length,covered:new Set(selected.map(c=>c.requirementId)).size,trainingExamples:this.examples.length}};
 }
 generateRows(spec,options){return this.toRows(this.generate(spec,options));}
 generateTestcases(spec,options){return this.generate(spec,options).testcases;}
 learn(spec,testcases){return this.importTrainData([{spec,testcases}]);}
}
TestcaseAI.types=fields; if(typeof module!=='undefined'&&module.exports)module.exports=TestcaseAI;else root.TestcaseAI=TestcaseAI;
})(typeof globalThis!=='undefined'?globalThis:this);
/* Local retrieval and structured reasoning, no network or external model. */
(function(root){
const Base=typeof module!=='undefined'&&module.exports?module.exports:root.TestcaseAI;
const norm=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').toLowerCase();
const words=s=>norm(s).replace(/\b(bat buoc|mandatory|not optional)\b/g,'required').replace(/\b(gia tri bien|boundary value)\b/g,'boundary').replace(/\b(phan quyen|authorization|permission)\b/g,'permission').replace(/\b(trung lap|duplicate|duy nhat)\b/g,'unique').replace(/\b(phan hoi|response|output)\b/g,'response').match(/[a-z0-9_]+/g)||[];
class LocalQA extends Base {
 constructor(data=[]){super(data);this.history=[];}
 retrieve(query,k=5){const q=words(query), docs=this.examples.map(e=>words(e.spec+' '+e.testcases.map(t=>t.title).join(' '))), avg=docs.reduce((s,d)=>s+d.length,0)/Math.max(1,docs.length)||1;const df=new Map();for(const d of docs)for(const w of new Set(d))df.set(w,(df.get(w)||0)+1);return docs.map((d,i)=>{const counts=new Map();for(const w of d)counts.set(w,(counts.get(w)||0)+1);let score=0;for(const w of new Set(q)){const f=counts.get(w)||0;score+=Math.log(1+(docs.length-(df.get(w)||0)+.5)/((df.get(w)||0)+.5))*f*2.2/(f+1.2*(.25+.75*d.length/avg));}return {index:i,example:this.examples[i],similarity:score/(score+3),score};}).filter(x=>x.score>0).sort((a,b)=>b.score-a.score).slice(0,k);}
 expandOpenAPI(doc){const operations=[];const resolve=(s,seen=[])=>{if(!s?.$ref)return s||{};const r=s.$ref;if(!r.startsWith('#/')||seen.includes(r))throw Error('Reference ngoài hoặc vòng lặp: '+r);let v=doc;for(const p of r.slice(2).split('/'))v=v?.[p.replace(/~1/g,'/').replace(/~0/g,'~')];if(!v)throw Error('Không tìm thấy '+r);return resolve(v,[...seen,r]);};
 const flatten=(schema,prefix='',depth=0)=>{if(depth>12)throw Error('Schema quá sâu hoặc đệ quy');const s=resolve(schema);if(s.allOf||s.oneOf||s.anyOf)throw Error('Schema tổ hợp cần QA chuẩn hóa');let arr=[];for(const name of s.required||[]){const p=resolve(s.properties?.[name]);const path=prefix+name;arr.push({...p,name:path,required:true,nullable:p.nullable===true||Array.isArray(p.type)&&p.type.includes('null'),type:Array.isArray(p.type)?p.type.find(t=>t!=='null'):p.type});if(p.properties||p.$ref)arr.push(...flatten(p,path+'.',depth+1));if(p.type==='array'&&p.items)arr.push(...flatten(p.items,path+'[].',depth+1));}return arr;};
 for(const [path,item] of Object.entries(doc.paths||{}))for(const [method,op] of Object.entries(item)){if(!['get','post','put','patch','delete','head','options','trace'].includes(method))continue;const spec={input:[],header:[],output:[],responseHeader:[]};const params=new Map();for(const raw of [...(item.parameters||[]),...(op.parameters||[])]){const p=resolve(raw);params.set(p.in+':'+p.name,p);}for(const p of params.values())if(p.required===true||p.in==='path')spec[p.in==='header'?'header':'input'].push({...resolve(p.schema),name:p.in==='header'?p.name:p.in+'.'+p.name,required:true});const body=resolve(op.requestBody);if(body.required===true)spec.input.push(...flatten(body.content?.['application/json']?.schema));for(const [status,raw] of Object.entries(op.responses||{})){if(!/^2(?:\d\d|XX)$/.test(status))continue;const response=resolve(raw);const output=flatten(response.content?.['application/json']?.schema);spec.output.push(...output.map(f=>({...f,name:status+' '+f.name})));for(const [name,h] of Object.entries(response.headers||{})){const p=resolve(h);if(p.required===true)spec.responseHeader.push({...resolve(p.schema),name:status+' '+name,required:true});}}operations.push({name:method.toUpperCase()+' '+path,spec});}return operations;}
 generateAPI(spec,opts={}){let parsed=spec;if(typeof spec==='string'&&spec.trim().startsWith('{'))parsed=JSON.parse(spec);if(!parsed?.paths)return super.generateAPI(spec,opts);const requirements=[],testcases=[],questions=[];for(const op of this.expandOpenAPI(parsed)){const r=super.generateAPI(op.spec,{maxCases:500});for(const req of r.requirements){const id='R'+(requirements.length+1);requirements.push({...req,id,text:op.name+' — '+req.text});for(const c of r.testcases.filter(c=>c.requirementId===req.id))testcases.push({...c,requirementId:id,steps:[op.name,...c.steps]});}questions.push(...r.questions.map(q=>op.name+': '+q));if(r.stats.truncated)questions.push(op.name+': giới hạn nội bộ 500 testcase.');}const selected=testcases.slice(0,Math.max(1,Number(opts.maxCases)||500));return {requirements,testcases:selected,questions,stats:{generated:selected.length,totalCandidates:testcases.length,truncated:selected.length<testcases.length,covered:new Set(selected.map(c=>c.requirementId)).size,trainingExamples:this.examples.length}};}
 ask(question,spec){const q=norm(question);let answer='',sources=[];if(spec&&/testcase|test case|kiem thu|phan tich|required|optional|coverage|thieu|bien/.test(q)){try{const api=typeof spec==='object'||/^\s*\{|^\s*(input|output|header|request body)\s*:?\s*$/im.test(spec);const r=this.generate(spec,{apiMode:api,maxCases:500});answer=`Phân tích ${r.requirements.length} yêu cầu; sinh ${r.stats.generated} testcase.\n`+r.requirements.map(x=>x.text+': '+r.testcases.filter(c=>c.requirementId===x.id).length+' testcase').join('\n')+(r.questions.length?'\nCần làm rõ:\n'+r.questions.join('\n'):'');if(r.stats.truncated)answer+='\nKết quả bị giới hạn.';sources=['Spec hiện tại'];}catch(e){answer='Không thể phân tích: '+e.message;}}else{const hits=this.retrieve(question,3).filter(x=>x.similarity>=.35);if(hits.length){answer='Kiến thức liên quan trong database local:\n'+hits.map(h=>h.example.spec+'\n'+h.example.testcases.slice(0,3).map(t=>t.title+': '+t.expected).join('\n')).join('\n\n');sources=hits.map(h=>'JSON example '+(h.index+1));}else answer='Chưa đủ kiến thức trong JSON để trả lời. Hãy bổ sung spec hoặc mẫu đã xác nhận.';}const result={answer,sources};this.history.push({question,...result});return result;}
}
LocalQA.types=Base.types;if(typeof module!=='undefined'&&module.exports)module.exports=LocalQA;else root.TestcaseAI=LocalQA;
})(typeof globalThis!=='undefined'?globalThis:this);
(function(root){
'use strict';
const Base=typeof module!=='undefined'&&module.exports?module.exports:root.TestcaseAI;
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/đ/g,'d');
const canonical=s=>norm(s).replace(/mat khau/g,'password').replace(/khong bat buoc|not required/g,'optional').replace(/bat buoc|mandatory/g,'required').replace(/gia tri bien/g,'boundary').replace(/so nguyen/g,'integer').replace(/so luong/g,'quantity').replace(/phan quyen/g,'permission').replace(/duy nhat|trung lap/g,'unique').replace(/phan hoi/g,'response');
const D=256,H=16, labels=Object.keys(Base.types);
function vector(s){const a=new Float64Array(D),t=canonical(s).match(/[a-z0-9_]+/g)||[];for(const w of t){for(const g of [w,...Array.from({length:Math.max(0,w.length-2)},(_,i)=>w.slice(i,i+3))]){let h=2166136261;for(const c of g)h=Math.imul(h^c.charCodeAt(0),16777619);a[(h>>>0)%D]+=1;}}const l=Math.hypot(...a)||1;return a.map(v=>v/l);}
class TinyNetwork{constructor(){let seed=713;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return(seed/4294967296-.5)*.25};this.w=Array.from({length:H},()=>Array.from({length:D},rand));this.v=Array.from({length:labels.length},()=>Array.from({length:H},rand));this.b=Array(labels.length).fill(0);}
 forward(x){const h=this.w.map(row=>Math.tanh(row.reduce((s,w,j)=>s+w*x[j],0)));const y=this.v.map((row,i)=>1/(1+Math.exp(-Math.max(-30,Math.min(30,this.b[i]+row.reduce((s,w,j)=>s+w*h[j],0))))));return {h,y};}
 fit(examples){const data=examples.slice(-2000).map(e=>({x:vector(e.spec),y:labels.map(l=>+e.testcases.some(t=>t.type===l))}));for(let ep=0;ep<20;ep++)for(const {x,y} of data){const f=this.forward(x),d=f.y.map((v,i)=>v-y[i]);const dh=f.h.map((h,j)=>(1-h*h)*d.reduce((s,v,i)=>s+v*this.v[i][j],0));for(let i=0;i<d.length;i++){this.b[i]-=.04*d[i];for(let j=0;j<H;j++)this.v[i][j]-=.04*d[i]*f.h[j];}for(let j=0;j<H;j++)for(let k=0;k<D;k++)this.w[j][k]-=.04*dh[j]*x[k];}return this;}
 predict(s){return this.forward(vector(s)).y;}}
class QA3 extends Base{
 importShards(shards){const examples=shards.flatMap(s=>{if(typeof s==="string")s=JSON.parse(s);if(!Array.isArray(s)&&!Array.isArray(s?.examples))throw Error("Invalid shard");return Array.isArray(s)?s:s.examples;});return this.importTrainData(examples);}
 _fit(){super._fit();this.neural=new TinyNetwork().fit(this.examples);this.embeddings=this.examples.map(e=>vector(e.spec));}
 stats(){return {...super.stats(),neuralParameters:H*D+labels.length*(H+1),neuralTrainingSamples:Math.min(2000,this.examples.length)};}
 exportTrainData(){return {...super.exportTrainData(),version:3,model:{architecture:[D,H,labels.length],labels,weights:{w:this.neural.w,v:this.neural.v,b:this.neural.b}},note:'Weights derived deterministically from examples; rebuilt on import.'};}
 classify(text){const scores=this.neural.predict(text);return labels.map((type,i)=>({type,score:scores[i]})).sort((a,b)=>b.score-a.score);}
 retrieve(q,k=5){const x=vector(q),lex=new Map(super.retrieve(q,this.examples.length).map(r=>[r.index,r.similarity]));return this.examples.map((example,index)=>{const semantic=this.embeddings[index].reduce((s,v,j)=>s+v*x[j],0), lexical=lex.get(index)||0;return {example,index,similarity:.72*lexical+.28*semantic,lexical,semantic};}).filter(r=>r.lexical>0||r.semantic>.48).sort((a,b)=>b.similarity-a.similarity).slice(0,k);}
 generate(spec,opts={}){if(typeof spec==='string'&&/^\s*\{/.test(spec))return this.generate(JSON.parse(spec),opts);if(typeof spec==='string'&&/^\s*(input|output|headers?|request body|response body|query|path)\s*:?\s*$/im.test(spec))return this.generateAPI(spec,opts);if(spec?.decisionRules)return this.generateDecision(spec,opts);const r=super.generate(spec,opts);if(typeof spec==='string'&&!opts.apiMode){const cache=new Map(r.requirements.map(x=>[x.id,new Map(this.classify(x.text).map(v=>[v.type,v.score]))]));for(const c of r.testcases)c.neuralScore=cache.get(c.requirementId)?.get(c.type)??0; r.testcases.sort((a,b)=>Number(a.needsReview)-Number(b.needsReview)||b.neuralScore-a.neuralScore);}return r;}
 generateDecision(spec,{maxCases=500}={}){const requirements=[],testcases=[],questions=[];for(const rule of spec.decisionRules){const id='R'+(requirements.length+1);if(!rule.field||!['>=','>','<=','<','=='].includes(rule.operator)||!Number.isFinite(rule.threshold)||typeof rule.then!=='string'||typeof rule.else!=='string'){questions.push('Decision rule thiếu dữ liệu hoặc toán tử không hỗ trợ.');continue;}requirements.push({id,text:rule.field+' '+rule.operator+' '+rule.threshold,features:['conditional','boundary']});const step=rule.step??(rule.type==='integer'?1:.01);if(!Number.isFinite(step)||step<=0)throw Error('step không hợp lệ');if(rule.step==null&&rule.type!=='integer')questions.push('Xác nhận bước biên '+step+' cho '+rule.field);for(const v of [...new Set([-step,0,step].map(d=>Number((rule.threshold+d).toPrecision(15))))]){const t=rule.threshold,yes=({'>=':v>=t,'>':v>t,'<=':v<=t,'<':v<t,'==':v===t})[rule.operator];testcases.push({requirementId:id,title:'Kiểm tra điều kiện tại '+v,steps:['Chuẩn bị dữ liệu hợp lệ cho các điều kiện khác.',`Thiết lập ${rule.field} = ${v}.`,'Thực hiện chức năng và kiểm tra kết quả.'],expected:yes?rule.then:rule.else,type:'boundary',data:String(v),source:'decision-rule',needsReview:rule.step==null&&rule.type!=='integer'});}}const selected=testcases.slice(0,maxCases);return {requirements,testcases:selected,questions,stats:{generated:selected.length,covered:new Set(selected.map(c=>c.requirementId)).size,truncated:selected.length<testcases.length}};}
 ask(question,spec){const q=norm(question);if(spec&&/bao nhieu|danh sach|liet ke|gia tri bien|boundary|thieu|phan tich|testcase|kiem thu|required|optional/.test(q)){try{const r=this.generate(spec,{maxCases:500});let answer;if(/bien|boundary/.test(q)){const cases=r.testcases.filter(c=>c.type==='boundary');answer=cases.length?cases.map(c=>c.title+' — '+c.expected).join('\n'):'Không tìm thấy ràng buộc biên rõ ràng.';}else if(/thieu|mo ho/.test(q))answer=r.questions.join('\n')||'Chưa phát hiện điểm cần làm rõ bằng các luật hiện tại; không đảm bảo spec đầy đủ.';else answer=`Phân tích ${r.requirements.length} yêu cầu; sinh ${r.testcases.length} testcase.\n`+r.requirements.map(x=>x.text).join('\n');const result={answer,sources:['Spec hiện tại']};this.history.push({question,...result});return result;}catch(e){return {answer:'Không thể phân tích: '+e.message,sources:[]};}}return super.ask(question,spec);}
}
QA3.types=Base.types;if(typeof module!=='undefined'&&module.exports)module.exports=QA3;else root.TestcaseAI=QA3;
})(typeof globalThis!=='undefined'?globalThis:this);

(function(root){
'use strict';
const Base=typeof module!=='undefined'&&module.exports?module.exports:root.TestcaseAI;
const norm=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/gi,'d').toLowerCase();
const num=s=>Number(s.replace(/[.,](?=\d{3}(?:[.,]|\b))/g,'' ).replace(',','.'));
const cells=s=>s.trim().replace(/^\||\|$/g,'').split('|').map(x=>x.trim().replace(/[`*]/g,''));
// Preserve accents and internal punctuation so similar requirements cannot reuse conflicting outcomes.
const ruleKey=text=>text.normalize('NFC').trim().replace(/[.!?]+$/,'').replace(/\s+/g,' ').toLowerCase();

function deriveBusinessCases(text) {
 const cases=[];
 const add=(title,steps,expected,type='workflow')=>cases.push({
  title,steps,expected,type,source:'spec-rule',needsReview:false,
 });
 const state=/^(.+?)\s+chỉ được\s+(.+?)\s+khi\s+(?:ở trạng thái\s+)?([\w-]+)[.!]?$/iu.exec(text);
 const transition=/^(.+?)\s+([A-Z][A-Za-z_-]+)\s+được\s+(.+?)\s+thành\s+([A-Z][A-Za-z_-]+)[.!]?$/u.exec(text);
 const expiry=/(.+?)\s+hết hạn sau\s+(\d+)\s+(giây|phút).*?không còn được phép\s+(.+?)(?:\s+và chuyển sang\s+([\w-]+))?[.!]?$/iu.exec(text);
 if(state){
  const [,entity,action,allowed]=state;
  add('Thực hiện ở '+allowed,[`Chuẩn bị ${entity} ở trạng thái ${allowed}, các điều kiện khác hợp lệ.`,`Thực hiện ${action}.`],`Cho phép ${action}.`);
  add('Chặn thao tác ngoài '+allowed,[`Chuẩn bị ${entity} ở một trạng thái hợp lệ khác ${allowed}.`,`Thực hiện ${action} với các điều kiện khác hợp lệ.`],`Từ chối ${action}; trạng thái của ${entity} giữ nguyên.`);
 }else if(transition){
  const [,entity,from,action,to]=transition;
  add(`Chuyển ${from} sang ${to}`,[`Chuẩn bị ${entity} ở trạng thái ${from} với dữ liệu hợp lệ.`,`Thực hiện ${action}; đọc lại trạng thái.`],`Trạng thái là ${to}.`);
 }else if(expiry){
  const [,entity,duration,unit,action,status]=expiry;
  const expected=`Hết hạn; từ chối ${action}.`+(status?` Trạng thái là ${status}.`:'');
  for(const [title,offset] of [['Ngay trước hạn','− 1 giây'],['Đúng thời điểm hết hạn',''],['Sau thời điểm hết hạn','+ 1 giây']]){
   add(title,[`Tạo ${entity}; ghi nhận thời điểm tạo T.`,`Tại T + ${duration} ${unit} ${offset}, thử ${action} với các điều kiện khác hợp lệ.`.replace(/ ,/,','), 'Kiểm tra kết quả và trạng thái.'],offset.startsWith('−')?'Chưa bị chặn bởi điều kiện hết hạn.':expected);
  }
 }
 return cases;
}

function selectCoveredCases(result, options) {
 const limit=Math.max(1,Math.min(500,Math.floor(Number(options.maxCases)||500)));
 const groups=new Map(result.requirements.map(req=>[req.id,[]]));
 const seen=new Set();
 for(const c of result.testcases){
  if(options.includeSuggestions===false&&c.needsReview)continue;
  const key=JSON.stringify([c.requirementId,c.steps,c.expected]);
  if(seen.has(key))continue;
  seen.add(key);
  groups.get(c.requirementId).push(c);
 }
 const lists=[...groups.values()];
 for(const list of lists)list.sort((a,b)=>Number(a.needsReview)-Number(b.needsReview)||
  Number(b.source==='training-exact')-Number(a.source==='training-exact'));
 const chosen=[];
 for(let round=0;chosen.length<limit&&lists.some(list=>list.length>round);round++){
  for(const list of lists){
   if(list[round])chosen.push(list[round]);
   if(chosen.length===limit)break;
  }
 }
 result.testcases=chosen.map((c,i)=>({...c,id:'TC-'+String(i+1).padStart(3,'0')}));
 result.stats={...result.stats,generated:chosen.length,totalCandidates:seen.size,
  truncated:seen.size>chosen.length,covered:new Set(chosen.map(c=>c.requirementId)).size};
 return result;
}

class QA32 extends Base{
 _fit(){
  super._fit();
  this.trainingByRule=new Map();
  for(const example of this.examples){
   const key=ruleKey(example.spec.replace(/^BR\d+\s+—\s+/i,''));
   const existing=this.trainingByRule.get(key)||[];
   existing.push(...example.testcases);
   this.trainingByRule.set(key,existing);
  }
 }
 ruleCases(text,requirementId){
  const learned=this.trainingByRule.get(ruleKey(text));
  if(!learned)return deriveBusinessCases(text).map(c=>({...c,requirementId}));
  const fill=value=>value.replace(/\{\{\s*(field|requirement|value)\s*\}\}/g,(_,key)=>
   key==='value'?'Dữ liệu theo spec':text);
  return learned.map(c=>({...c,requirementId,title:fill(c.title),steps:c.steps.map(fill),
   expected:fill(c.expected),data:fill(c.data),source:'training-exact',needsReview:false}));
 }

 parseMarkdown(text){const spec={input:[],output:[],header:[],responseHeader:[]},rules=[],errors=[],questions=[];let section='',table=null,fenced=false,endpoint='',status='',count=0;const seen=new Set();
 for(const raw of text.split(/\r?\n/)){const line=raw.trim(),n=norm(line);if(/^```/.test(line)){fenced=!fenced;continue;}if(fenced)continue;
 const ep=line.match(/(?:Endpoint\s*:\s*`?|\b(?:POST|GET|PUT|PATCH|DELETE)\s+)(\/[\w/{}.-]+)/i);if(ep)endpoint=ep[1];const st=line.match(/HTTP Status\s*:\s*(\d{3})/i);if(st)status=st[1];
 if(/^#{1,6}\s|^\d+\.\s/.test(line)){table=null;section=/response header/.test(n)?'responseHeader':/request header/.test(n)?'header':/error response/.test(n)?'errors':/response body|success response|output/.test(n)?'output':/request body|\binput\b/.test(n)?'input':/business rules|nghiep vu/.test(n)?'rules':'';continue;}
 if(/^\|/.test(line)){const c=cells(line),keys=c.map(norm);if(keys.includes('field')&&keys.includes('required')){table={name:keys.indexOf('field'),type:keys.indexOf('type'),required:keys.indexOf('required'),desc:keys.indexOf('description')};count++;if(!['input','output','header','responseHeader'].includes(section))questions.push('Bảng field chưa xác định được vị trí input/output/header.');continue;}if(keys.includes('http status')&&keys.includes('error code')){table={error:true};continue;}if(c.every(x=>/^:?-+:?$/.test(x)))continue;if(table?.error){if(/^\d{3}$/.test(c[0]))errors.push({status:c[0],code:c[1],condition:c[2]});continue;}if(!table||!spec[section])continue;const name=c[table.name],required=norm(c[table.required]||'');if(!/^(yes|true|required|y|bat buoc|co|x)$/.test(required))continue;if(!/^[A-Za-z_][\w.\[\]-]*$/.test(name)||seen.has(section+':'+name))continue;seen.add(section+':'+name);const type=norm(c[table.type]||''),description=c[table.desc]||'',f={name,type,description,required:true};const d=norm(description),r=d.match(/(?:tu|from|between)\s*([\d.,]+)\s*(?:den|to|and|–|-)\s*([\d.,]+)/);if(r&&/^(integer|number)$/.test(type)){f.min=num(r[1]);f.max=num(r[2]);}if(/nullable|cho phep null/.test(d)&&!/not nullable|khong cho phep null/.test(d))f.nullable=true;spec[section].push(f);continue;}
 table=null;const br=line.match(/^(?:[-*]\s+)?(BR\d+)[.):]?\s+(.+)/i);
 if(br)rules.push({id:br[1].toUpperCase(),text:br[2]});
 else if(section==='rules'&&/^(?:[-*•])\s+/.test(line))rules.push({id:'Rule-'+(rules.length+1),text:line.replace(/^[-*•]\s+/, '')});}
 return {spec,rules,errors,questions,endpoint,status,count};}
 generate(text,opts={}){
  if(typeof text==='string'&&/\|[^\n]*\bRequired\b[^\n]*\|/i.test(text))return this.generateMarkdown(text,opts);
  if(typeof text!=='string'||opts.apiMode||/^\s*\{|^\s*(input|output|headers?|request body|response body|query|path)\s*:?\s*$/im.test(text))return super.generate(text,opts);
  const result=super.generate(text,{...opts,maxCases:500});
  const enhanced=new Map(result.requirements.map(req=>[req.id,this.ruleCases(req.text,req.id)]));
  result.testcases=result.testcases.filter(c=>{
   const cases=enhanced.get(c.requirementId)||[];
   return !cases.some(added=>added.source===c.source&&added.title===c.title) &&
    !(c.source==='rule'&&c.needsReview&&cases.some(added=>added.type===c.type));
  });
  result.testcases.push(...[...enhanced.values()].flat());
  return selectCoveredCases(result,opts);
 }
 generateAPI(text,opts={}){if(typeof text==='string'&&/\|[^\n]*\bRequired\b[^\n]*\|/i.test(text))return this.generateMarkdown(text,opts);return super.generateAPI(text,opts);}
 generateMarkdown(text,opts={}){const p=this.parseMarkdown(text),r=super.generateAPI(p.spec,{maxCases:500});r.questions.push(...p.questions);const req=r.requirements,tc=r.testcases;const endpoint=p.endpoint?' tới '+p.endpoint:'';const add=(id,title,steps,expected,type='validation',needsReview=false)=>tc.push({requirementId:id,title,steps,expected,type,needsReview,source:'markdown-spec'});const success=p.status?'HTTP '+p.status+' nếu các điều kiện khác hợp lệ.':'Request thành công nếu các điều kiện khác hợp lệ.';
 for(const [section,fields] of Object.entries(p.spec))for(const f of fields){const label={input:'Input',output:'Output',header:'Request header',responseHeader:'Response header'}[section],g=req.find(x=>x.text===label+' '+f.name+' (required)');if(!g)continue;const id=g.id,out=section==='output'||section==='responseHeader',header=section==='header'||section==='responseHeader',d=norm(f.description),send='Gửi request hợp lệ'+endpoint+'.',field=f.name;g.text+=' — '+f.description;for(const c of tc.filter(x=>x.requirementId===id)){c.steps=c.steps.map(s=>s.replace('Gửi request','Gửi request'+endpoint));if(!out&&c.type==='boundary'&&/từ chối/i.test(c.expected)){const e=p.errors.find(e=>/so tien ngoai gioi han/.test(norm(e.condition))&&/so tien/.test(d));if(e)c.expected='HTTP '+e.status+', '+e.code+'.';}if(header&&/null|sai kiểu/.test(c.title)&&!out)c.needsReview=true;if(out&&header&&/null|kiểu dữ liệu/.test(c.title))c.needsReview=true;}
 const check=(title,value,expected)=>add(id,title,out?[send,'Đọc '+field+' trong response; '+value]:['Chuẩn bị request hợp lệ.','Đặt '+field+' = '+value+'.','Gửi request'+endpoint+'.'],expected);
 if(/uuid\s*v?4/.test(d)){if(out){check('Kiểm tra UUID v4','đối chiếu định dạng 8-4-4-4-12, version 4 và variant 8/9/a/b.','UUID v4 hợp lệ, dài 36 ký tự.');}else{check('UUID v4 hợp lệ','550e8400-e29b-41d4-a716-446655440000',success);check('UUID sai định dạng','not-a-uuid','API từ chối do UUID sai định dạng.');}}
 const len=d.match(/(?:tu|from)\s*(\d+)\s*(?:den|to)\s*(\d+)\s*(?:chu so|ky tu|digits|characters)/);const exact=d.match(/(?:dung|exactly)\s*(\d+)\s*(?:chu so|ky tu|digits|characters)/);if(!out&&(len||exact)){const lo=Number((len||exact)[1]),hi=Number(len?len[2]:exact[1]);if(lo>=1&&hi<=200)for(const v of new Set([lo-1,lo,lo+1,hi-1,hi,hi+1].filter(x=>x>=0))){check('Độ dài '+v+' ký tự',JSON.stringify('1'.repeat(v)),v>=lo&&v<=hi?'Đạt kiểm tra độ dài; các điều kiện nghiệp vụ khác vẫn phải hợp lệ.':'API từ chối do sai độ dài.');}}
 const vals=f.description.match(/\b[A-Z][A-Z_]{2,}\b/g)||[];if(/chi chap nhan|^gia tri|hoac/.test(d)&&! /^(integer|number)$/.test(f.type)&&vals.length&&vals.length<=6){for(const v of new Set(vals)){if(out)check('Kiểm tra giá trị '+v,'đối chiếu giá trị với '+v,field+' = '+v+' theo điều kiện tương ứng trong spec.');else check('Giá trị '+v,JSON.stringify(v),success);}if(!out)check('Giá trị ngoài danh sách','"INVALID_VALUE"','API từ chối giá trị ngoài danh sách cho phép.');}
 if(out&&/bang so tien trong request|trung voi.*request/.test(d))check('Đối chiếu request/response','so sánh với giá trị tương ứng trong request.',field+' trùng giá trị request.');
 if(out&&/bang amount \+ fee/.test(d))check('Kiểm tra công thức','tính amount + fee từ response.',field+' = amount + fee.');
 if(out&&/iso 8601/.test(d))check('Kiểm tra thời gian','parse thời gian theo ISO 8601 UTC.',field+' là thời gian ISO 8601 UTC hợp lệ.');
 }
 for(const b of p.rules){const id='BR-'+b.id;req.push({id,text:b.id+' — '+b.text,ruleText:b.text,features:['business-rule']});const reusable=this.ruleCases(b.text,id);
 if(reusable.length){tc.push(...reusable);continue;}
 const d=norm(b.text);const emit=(title,steps,expected,review=false)=>add(id,title,steps,expected,'workflow',review);let m;
 if((m=b.text.match(/Nếu\s+(\w+)\s*=\s*(\w+)\s+và\s+(\w+)\s+(dưới|từ)\s+([\d.,]+)(?:\s+VND)?(?:\s+trở lên)?\s+thì\s+phí\s+bằng\s+([\d.,]+)/i))){const [,kind,k,field,op,threshold,fee]=m,t=num(threshold),f=num(fee);for(const v of [t-1,t,t+1].filter(v=>op==='dưới'?v<t:v>=t))emit('Kiểm tra phí tại '+v,[`Đặt ${kind} = ${k}, ${field} = ${v}; chuẩn bị các điều kiện khác hợp lệ.`,'Gửi request'+endpoint+'.'],`fee = ${f}; totalAmount = ${v+f}.`);}
 else if((m=b.text.match(/Nếu\s+(\w+)\s*=\s*(\w+)\s+thì phí chuyển tiền bằng\s+([\d.,]+)/i))){emit('Kiểm tra phí theo loại giao dịch',[`Đặt ${m[1]} = ${m[2]}, chọn amount hợp lệ.`,`Gửi request${endpoint}.`],`fee = ${num(m[3])}; totalAmount = amount + fee.`);}
 else if((m=b.text.match(/^(.+?) phải là số nguyên,\s*tối thiểu\s+([\d.,]+)\s*(\w+)?\s+và tối đa\s+([\d.,]+)\s*(\w+)?[.!]?$/iu))){
  const [,subject,min,minUnit,max,maxUnit]=m;
  const lo=num(min),hi=num(max),unit=maxUnit||minUnit||'';
  if(Number.isSafeInteger(lo)&&Number.isSafeInteger(hi)&&lo<=hi){
   for(const value of new Set([lo-1,lo,lo+1,hi-1,hi,hi+1,lo+0.5])){
    const valid=Number.isInteger(value)&&value>=lo&&value<=hi;
    add(id,'Kiểm tra '+subject+' = '+value,['Chuẩn bị dữ liệu hợp lệ cho các điều kiện khác.',
     'Đặt '+subject+' = '+[value,unit].filter(Boolean).join(' ')+'.','Gửi request'+endpoint+'.'],
     valid?'Đạt kiểm tra kiểu số nguyên và giới hạn.':'Từ chối vì không đáp ứng kiểu số nguyên hoặc giới hạn.', 'boundary');
   }
  }
 }
 else if((m=b.text.match(/tự sinh\s+(\w+)\s+theo chuẩn UUID v4/i))){
  emit('Kiểm tra '+m[1]+' do hệ thống sinh',['Gửi request hợp lệ'+endpoint+'.','Đọc '+m[1]+' và đối chiếu định dạng UUID v4.'],m[1]+' được tự sinh và là UUID v4 hợp lệ.');
 }
 else if((m=b.text.match(/^(.+?) phải tồn tại(?:, thuộc sở hữu của người dùng đang đăng nhập)? và có trạng thái ([\w-]+)[.!]?$/iu))){
  const [,entity,requiredState]=m;
  const probe=(title,setup)=>emit(title,[setup,'Giữ các điều kiện khác hợp lệ; gửi request'+endpoint+'.','Kiểm tra phản hồi và dữ liệu đã lưu.'],'Từ chối do vi phạm điều kiện về '+entity+'.');
  probe(entity+' không tồn tại','Dùng định danh đúng định dạng nhưng không tồn tại cho '+entity+'.');
  probe(entity+' sai trạng thái','Chuẩn bị '+entity+' tồn tại ở trạng thái khác '+requiredState+'.');
  if(/thuộc sở hữu/iu.test(b.text))probe(entity+' thuộc người dùng khác','Dùng '+entity+' ở trạng thái '+requiredState+' nhưng thuộc người dùng khác.');
 }
 else if((m=b.text.match(/^(.+?) được lưu với trạng thái ([\w-]+)[.!]?$/iu))){
  emit('Kiểm tra trạng thái đã lưu',['Gửi request hợp lệ'+endpoint+'.','Đọc lại bản ghi theo định danh trả về.'],m[1]+' được lưu với trạng thái '+m[2]+'.');
 }
 else if((m=b.text.match(/^Chỉ trả về HTTP (\d{3}) sau khi (.+?) đã được lưu thành công[.!]?$/iu))){
  emit('Chỉ báo thành công sau khi lưu',[ 'Gửi request hợp lệ'+endpoint+'.','Khi nhận phản hồi, đối chiếu bản ghi tương ứng đã được lưu.' ],'Khi trả HTTP '+m[1]+', '+m[2]+' đã được lưu.');
  emit('Lưu thất bại không báo thành công',['Mô phỏng lỗi lưu trên môi trường kiểm thử.','Gửi request hợp lệ'+endpoint+' và kiểm tra HTTP status.'],'Không trả HTTP '+m[1]+'.');
 }
 else if(/tai khoan nguon va tai khoan nhan khong duoc giong/.test(d))emit('Hai tài khoản giống nhau',['Chuẩn bị tài khoản nguồn ACTIVE thuộc người dùng.','Đặt destinationAccount = sourceAccount; gửi request'+endpoint+'.'],'Từ chối giao dịch; không tạo bản ghi.');
 else if(/so du kha dung.*amount \+ fee/.test(d)){for(const delta of [-1,0,1])emit('Số dư tại biên '+delta,['Chuẩn bị request hợp lệ; xác định phí theo loại và số tiền giao dịch.',`Thiết lập số dư khả dụng = amount + fee ${delta<0?'- 1':delta>0?'+ 1':''} VND.`,`Gửi request${endpoint}.`],delta<0?'Từ chối do số dư không đủ.':'Đạt điều kiện số dư; các điều kiện khác phải hợp lệ.');}
 else if(/han muc.*trong ngay/.test(d)&&(m=d.match(/la ([\d.,]+) vnd/))){let limit=num(m[1]);for(const delta of [-1,0,1])emit('Hạn mức ngày tại '+(limit+delta),['Chọn amount hợp lệ và chuẩn bị đủ số dư.',`Thiết lập tổng giao dịch thành công trong ngày = ${limit+delta} - amount.`,`Gửi request${endpoint}.`],delta>0?'Từ chối do vượt hạn mức ngày.':'Đạt điều kiện hạn mức ngày.');}
 else if(/uuid.*duy nhat|transactionid.*khong duoc trung/.test(d))emit('Kiểm tra UUID duy nhất',['Gửi 100 request hợp lệ với định danh request khác nhau, đảm bảo hạn mức và dữ liệu hợp lệ.','Thu thập transactionId và kiểm tra trùng lặp.'],'100 transactionId khác nhau, đúng UUID v4.');
 else if(/dong thoi/.test(d)&&/cung x-request-id/.test(d))emit('Request đồng thời',['Gửi đồng thời 10 request giống nhau với cùng X-Request-ID.','Kiểm tra response và số bản ghi.'],'Chỉ tạo một bản ghi giao dịch.');
 else if(/gui lai cung x-request-id/.test(d)){const different=/khac nhau/.test(d);emit('Kiểm tra gửi lại request',['Gửi request hợp lệ và lưu response.','Gửi lại cùng người dùng và X-Request-ID, '+(different?'thay đổi request body.':'giữ nguyên request body.'),'Kiểm tra response và database.'],different?'HTTP 409; không tạo thêm giao dịch.':'HTTP 201; trả lại transactionId và response ban đầu; không tạo thêm giao dịch.');}
 else if(/khong lam thay doi so du/.test(d))emit('Kiểm tra số dư trước và sau',['Ghi nhận số dư hai tài khoản.','Submit hợp lệ.','Đọc lại số dư hai tài khoản.'],'Số dư không thay đổi.');
 else if(/rollback/.test(d))emit('Kiểm tra rollback',['Giả lập lỗi lưu database trong môi trường test.','Gửi request hợp lệ; kiểm tra response và database.'],'Không tồn tại bản ghi giao dịch không hoàn chỉnh.');
 else {r.questions.push(b.id+': chưa có bộ suy luận cụ thể; QA cần xác định dữ liệu và bước kiểm thử.');}}
 return selectCoveredCases(r,opts);}
}
QA32.types=Base.types;if(typeof module!=='undefined'&&module.exports)module.exports=QA32;else root.TestcaseAI=QA32;
})(typeof globalThis!=='undefined'?globalThis:this);
