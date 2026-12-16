(function(root){
'use strict';
const $=id=>document.getElementById(id);
const ai=new root.TestcaseAI();
root.testcaseAI=ai;
const storageKey='testcase-ai.checkpoint.v5';
const baselineKey='testcase-ai.benchmark.v5';
const database=new QA5.LocalDatabase();
let persistenceTimer;
let result, analyzed, baseline, feedbackCase;
let rows=[];
const sample=`# API đăng ký mượn thiết bị
- Method: POST
- Endpoint: /loans

## Request Body
| Field | Type | Required | Description |
|---|---|---|---|
| duration | Integer | Yes | Từ 1 đến 30 ngày |
| deliveryMode | String | Yes | Chỉ chấp nhận PICKUP hoặc COURIER |
| pickupPointId | String | No | Điểm nhận |
| note | String | No | Ghi chú |

## Success Response Body
HTTP Status: 201
| Field | Type | Required | Description |
|---|---|---|---|
| loanId | String | Yes | UUID v4 |
| fee | Integer | Yes | Từ 0 đến 200000 VND |

## Business Rules
BR01. Nếu deliveryMode = PICKUP thì pickupPointId bắt buộc.
BR02. Nếu duration từ 15 trở lên thì fee bằng 90000, ngược lại fee bằng 30000.
BR03. Mã thiết bị phải duy nhất.
`;
function el(tag,text,cls){
 const node=document.createElement(tag);
 if(text!=null)node.textContent=text;
 if(cls)node.className=cls;
 return node;
}
function notify(id,message,error=false){
 $(id).textContent=message;
 $(id).classList.toggle('error',error);
}
function work(id,fn){
 return async event=>{try{await fn(event);}catch(error){notify(id,error.message,true);}};
}
function persist(){
 const checkpoint=ai.saveCheckpoint();
 const draft=result?{spec:$('spec').value,richHTML:specMode==='rich'?specRich.innerHTML:null,result:QA5.clone(result)}:null;
 database.save({knowledge:checkpoint,learning:[...ai.checkpoints.values()],feedback:checkpoint.feedback,testcases:draft}).catch(()=>{
  try{
   localStorage.setItem(storageKey,JSON.stringify(checkpoint));
   if(draft)localStorage.setItem(storageKey+'.draft',JSON.stringify(draft));
  }catch(error){notify('knowledgeStatus','Không lưu được dữ liệu local. Hãy export checkpoint.',true);}
 });
 return true;
}
function schedulePersistence(){
 clearTimeout(persistenceTimer);
 persistenceTimer=setTimeout(persist,250);
}
try{
 const saved=localStorage.getItem(storageKey);
 if(saved)ai.loadCheckpoint(JSON.parse(saved));
 else{
  const legacy=localStorage.getItem('testcase-ai.train.v4.0');
  if(legacy)ai.importKnowledge(JSON.parse(legacy).examples??[]);
 }
 baseline=JSON.parse(localStorage.getItem(baselineKey)??'null');
}catch(error){notify('knowledgeStatus','Không đọc được dữ liệu đã lưu. '+error.message,true);}
function download(filename,content,type='application/json'){
 const url=URL.createObjectURL(new Blob([content],{type}));
 const link=el('a');link.href=url;link.download=filename;link.click();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}

/* Rich clipboard: rebuild a restricted DOM; never insert clipboard HTML directly. */
const specRich=$('specRich'),specRaw=$('spec'),specWrap=$('specEditorWrap');
let specMode='rich',specSync=false;
const richTags=new Set('P DIV BR H1 H2 H3 H4 H5 H6 TABLE THEAD TBODY TFOOT TR TH TD UL OL LI STRONG B EM I U S CODE PRE BLOCKQUOTE A HR SPAN'.split(' '));
const blockedTags=new Set('SCRIPT STYLE IFRAME OBJECT EMBED SVG MATH FORM INPUT BUTTON TEXTAREA SELECT LINK META IMG VIDEO AUDIO CANVAS TEMPLATE'.split(' '));
function cleanSpecHTML(html){
 const doc=new DOMParser().parseFromString(html,'text/html'),fragment=document.createDocumentFragment();
 function visit(node,target){
  if(node.nodeType===3){target.append(document.createTextNode(node.nodeValue));return;}
  if(node.nodeType!==1||blockedTags.has(node.tagName))return;
  if(!richTags.has(node.tagName)){for(const child of node.childNodes)visit(child,target);return;}
  const tag=node.tagName.toLowerCase(),out=document.createElement(tag);
  if(['TD','TH'].includes(node.tagName))for(const a of ['rowspan','colspan']){const n=Number(node.getAttribute(a));if(Number.isInteger(n)&&n>1&&n<=50)out.setAttribute(a,String(n));}
  if(tag==='a'){const href=node.getAttribute('href')??'';if(/^https?:\/\//i.test(href)){out.href=href;out.rel='noopener noreferrer';out.target='_blank';}}
  for(const child of node.childNodes)visit(child,out);
  target.append(out);
 }
 for(const node of doc.body.childNodes)visit(node,fragment);
 return fragment;
}
function tableText(table){
 const rows=[...table.rows],grid=[];
 for(let i=0;i<rows.length;i++){
  grid[i]??=[];let j=0;
  for(const cell of rows[i].cells){
   while(grid[i][j]!==undefined)j++;
   const value=cell.textContent.replace(/\s+/g,' ').trim();
   const width=Math.min(50,cell.colSpan||1),height=Math.min(50,cell.rowSpan||1);
   for(let y=i;y<Math.min(rows.length,i+height);y++){
    grid[y]??=[];for(let x=j;x<j+width;x++)grid[y][x]=value;
   }j+=width;
  }
 }
 const width=Math.max(0,...grid.map(r=>r.length));
 return grid.map(r=>Array.from({length:width},(_,i)=>r[i]??'').join('\t')).join('\n');
}
function richSpecText(editor=specRich){
 const out=[];
 function walk(node){
  if(node.nodeType===3){out.push(node.nodeValue);return;}
  if(node.nodeType!==1)return;
  const tag=node.tagName;
  if(tag==='TABLE'){out.push('\n',tableText(node),'\n');return;}
  if(tag==='PRE'){out.push('\n'+String.fromCharCode(96).repeat(3)+'\n',node.textContent,'\n'+String.fromCharCode(96).repeat(3)+'\n');return;}
  if(/^H[1-6]$/.test(tag)){out.push('\n','#'.repeat(Number(tag[1]))+' '+node.textContent.trim(),'\n');return;}
  if(tag==='BR'){out.push('\n');return;}
  if(tag==='LI')out.push('\n- ');
  for(const child of node.childNodes)walk(child);
  if(['P','DIV','LI','UL','OL','BLOCKQUOTE','HR'].includes(tag))out.push('\n');
 }
 for(const child of editor.childNodes)walk(child);
 return out.join('').replace(/\n{3,}/g,'\n\n').trim();
}
function editorStatus(message){
 $('specEditorStatus').textContent=message;
 $('specEditorCount').textContent=specRaw.value.length.toLocaleString('vi-VN')+' ký tự';
}
function syncRichSpec(){
 if(specSync)return;
 specSync=true;specRaw.value=richSpecText();specRaw.dispatchEvent(new Event('input',{bubbles:true}));specSync=false;
 editorStatus('Đã đồng bộ nội dung cho AI');
}
function renderSpecText(text,editor=specRich){
 editor.replaceChildren();
 const lines=String(text??'').split(/\r?\n/);
 for(let i=0;i<lines.length;){
  const line=lines[i];
  if(line.includes('\t')||/^\s*\|.*\|\s*$/.test(line)){
   const table=el('table'),body=el('tbody');table.append(body);let first=true;
   while(i<lines.length&&(lines[i].includes('\t')||/^\s*\|.*\|\s*$/.test(lines[i]))){
    const raw=lines[i++];if(/^\s*\|?[\s:|-]+\|?\s*$/.test(raw)&&raw.includes('-'))continue;
    const tr=el('tr'),cells=raw.includes('\t')?raw.split('\t'):raw.trim().replace(/^\||\|$/g,'').split('|');
    for(const value of cells)tr.append(el(first?'th':'td',value.trim()));body.append(tr);first=false;
   }editor.append(table);continue;
  }
  const h=line.match(/^(#{1,6})\s+(.+)/);editor.append(h?el('h'+h[1].length,h[2]):el('div',line||'\u00a0'));i++;
 }
}
function switchSpecMode(mode){
 if(mode===specMode)return;
 if(mode==='text')syncRichSpec();else renderSpecText(specRaw.value);
 specMode=mode;specRich.hidden=mode!=='rich';$('specRichTools').hidden=mode!=='rich';specRaw.hidden=mode!=='text';
 $('specRichTab').setAttribute('aria-pressed',String(mode==='rich'));$('specTextTab').setAttribute('aria-pressed',String(mode==='text'));
}
function setSpecValue(text,richHTML){
 specRaw.value=String(text??'');
 if(richHTML)specRich.replaceChildren(cleanSpecHTML(richHTML));else renderSpecText(specRaw.value);
 if(/^\s*[\[{]/.test(specRaw.value)){specMode='text';specRich.hidden=true;$('specRichTools').hidden=true;specRaw.hidden=false;$('specRichTab').setAttribute('aria-pressed','false');$('specTextTab').setAttribute('aria-pressed','true');}
 specRaw.dispatchEvent(new Event('input',{bubbles:true}));editorStatus('Đã nạp đặc tả');
}
$('specRichTab').onclick=()=>switchSpecMode('rich');
$('specTextTab').onclick=()=>switchSpecMode('text');
specRich.addEventListener('input',syncRichSpec);
specRaw.addEventListener('input',()=>{if(!specSync&&specMode==='text')editorStatus('Đang chỉnh sửa Text / JSON');});
specRich.addEventListener('paste',event=>{
 event.preventDefault();const html=event.clipboardData?.getData('text/html'),plain=event.clipboardData?.getData('text/plain')??'';
 if((html??plain).length>10*1024*1024){editorStatus('Nội dung vượt 10 MiB.');return;}
 const fragment=html?cleanSpecHTML(html):document.createDocumentFragment();
 if(!html)for(const line of plain.split(/\r?\n/))fragment.append(el('div',line||'\u00a0'));
 const sel=window.getSelection(),range=sel?.rangeCount?sel.getRangeAt(0):null;
 if(range&&specRich.contains(range.commonAncestorContainer)){range.deleteContents();const last=fragment.lastChild;range.insertNode(fragment);if(last){range.setStartAfter(last);range.collapse(true);sel.removeAllRanges();sel.addRange(range);}}else specRich.append(fragment);
 syncRichSpec();editorStatus(html?'Đã dán tài liệu có định dạng':'Đã dán văn bản');
});
$('specRichTools').querySelectorAll('[data-format]').forEach(b=>{b.onmousedown=e=>e.preventDefault();b.onclick=()=>{specRich.focus();document.execCommand(b.dataset.format,false,b.dataset.value??null);syncRichSpec();};});
$('specExpand').onclick=()=>{specWrap.classList.toggle('expanded');(specMode==='rich'?specRich:specRaw).focus();};
document.addEventListener('keydown',e=>{if(e.key==='Escape')specWrap.classList.remove('expanded');});

const shownSource=source=>source?.line?'Dòng '+source.line:source?.pointer??'';
function refreshViews(){
 const stats=ai.getStatistics();
 $('modelStats').textContent=[
  'Knowledge '+(stats.knowledgeVersion??'')+' · '+stats.rules+' quy tắc · '+stats.techniques+' kỹ thuật · '+stats.usedKnowledge+' mục đã dùng',
  'Dataset v'+stats.datasetVersion+' · '+stats.examples+' mục · '+stats.approved+' đã duyệt · '+stats.pending+' chờ duyệt',
  'Multinomial Naive Bayes v'+stats.modelVersion+' · '+stats.vocabulary+' token · '+stats.testcases+' testcase mẫu',
  stats.inferenceMs!=null?'Lần phân tích gần nhất: '+stats.inferenceMs.toFixed(1)+' ms':'',
 ].filter(Boolean).join(' | ');
 $('versions').replaceChildren();
 for(const version of ai.checkpoints.keys()){
  const option=el('option','v'+version);option.value=version;$('versions').append(option);
 }
 $('versions').value=ai.knowledge.version;
 const configured=ai.catalog?.pack?.agents.pipeline;
 const agents=configured?[...configured.map(a=>ai.orchestrator.agents.get(a.id)).filter(Boolean),...[...ai.orchestrator.agents.values()].filter(a=>a.id.startsWith('chat-'))]:[...ai.orchestrator.agents.values()];
 $('agentList').replaceChildren(...agents.map(agent=>{
  const row=el('div',agent.id+' · '+agent.role,'library-item');
  if(['api-contract','business-reasoning'].includes(agent.id)){
   const check=el('input');check.type='checkbox';check.checked=agent.enabled;
   check.setAttribute('aria-label','Bật '+agent.id);check.onchange=()=>{agent.enabled=check.checked;};
   row.prepend(check);
  }
  return row;
 }));
 const correction=$('intentCorrection'), currentIntent=correction.value;
 correction.replaceChildren(new Option('Chọn intent',''),...Object.keys(ai.chatConfig().intents).map(id=>new Option(id,id)));
 correction.value=currentIntent;
 $('approveIntent').disabled=!ai.lastQuestion;
 const graph=analyzed?QA5.graphFrom(analyzed):null;
 for(const id of ['pathFrom','pathTo']){
  const select=$(id), previous=select.value;
  select.replaceChildren(new Option('Chọn nút',''),...(graph?.nodes??[]).map(n=>new Option(n.id,n.id)));
  select.value=previous;
 }
 $('queryDebug').textContent=ai.lastQuery?JSON.stringify(ai.lastQuery,null,2):'Chưa có câu hỏi về spec.';
 $('agentHistory').textContent=JSON.stringify(ai.orchestrator.history.slice(-24).reverse(),null,2);
 refreshKnowledge();
}
function refreshKnowledge(){
 const query=QA5.normalize($('knowledgeSearch').value), status=$('reviewFilter').value;
 const domain=$('domainFilter').value;
 const matching=[...ai.knowledge.entries.values()].filter(e=>(!domain||e.domain===domain)&&(!status||e.reviewStatus===status)&&
  QA5.normalize([e.id,e.spec,e.concept,e.source].join(' ')).includes(query));
 $('entries').replaceChildren(el('p',matching.length+' mục', 'muted'),...matching.slice(0,80).map(entry=>{
  const row=el('details',null,'library-item');
  row.append(el('summary',entry.id+' · '+(entry.spec??entry.concept)));
  row.append(el('p',entry.reviewStatus+' · '+entry.source,'source'));
  if(entry.kind==='spec-import'){
   const ref=entry.sourceRef;
   row.append(el('p',[ref.operation,ref.requirementId,shownSource(ref)].filter(Boolean).join(' · '),'source'));
   if(entry.content?.excerpt)row.append(el('pre',entry.content.excerpt));
   if(entry.content?.expected)row.append(el('p','Kết quả trong spec · '+entry.content.expected));
   if(!entry.testcases.length)row.append(el('p','Mục tham chiếu có nguồn','muted'));
  }
  if(entry.testcases?.length||entry.testcaseTemplates?.length)row.append(el('pre',JSON.stringify(entry.testcases??entry.testcaseTemplates,null,2)));
  for(const [status,label] of [['approved','Duyệt'],['rejected','Loại'],['deprecated','Ngừng dùng']]){
   if(entry.reviewStatus===status)continue;
   const button=el('button',label);
   button.onclick=work('knowledgeStatus',()=>{
    if(status==='approved'&&!confirm('Xác nhận đã QA kiểm tra nội dung trước khi dùng để học?'))return;
    ai.reviewKnowledge(entry.id,status,{benchmark:root.QA5_BENCHMARK});
    notify('knowledgeStatus',entry.id+' → '+status+(persist()?'':'. Hãy lưu checkpoint để giữ thay đổi.'));
    refreshViews();
   });
   row.append(button);
  }
  return row;
 }));
 const catalog=ai.catalog;
 if(!catalog)return;
 const currentDomains=Object.keys(catalog.pack.businessDomains);
 for(const id of ['domainFilter','catalogDomain']){
  const target=$(id),selected=target.value;
  target.replaceChildren(new Option(id==='domainFilter'?'Tất cả':'Chung',''),...currentDomains.map(d=>new Option(d,d)));
  target.value=currentDomains.includes(selected)?selected:'';
 }
 const records=(query?catalog.retrieve(query,{limit:100,domain,includePending:true,includeProjects:true}).map(hit=>hit.record):[...catalog.documents.values()].map(doc=>doc.record))
  .filter(record=>(!domain||record.domain===domain||record.domains?.includes(domain)||record.category===domain)&&(!status||record.reviewStatus===status));
 $('catalogStats').textContent=catalog.documents.size+' mục catalog · '+catalog.usage.size+' mục đã dùng · '+catalog.duplicates.length+' trùng · '+catalog.conflicts.length+' mâu thuẫn';
 if(catalog.conflicts.length||catalog.duplicates.length){
  const diagnostics=el('details');diagnostics.append(el('summary','Chi tiết trùng lặp và mâu thuẫn'),
   el('pre',JSON.stringify({conflicts:catalog.conflicts,duplicates:catalog.duplicates},null,2)));$('entries').append(diagnostics);
 }
 $('entries').append(el('h2','Catalog chính'));
 for(const record of records.slice(0,100)){
  const row=el('details',null,'library-item');
  row.append(el('summary',record.id+' · '+record.name),el('p',record.section+' · '+(record.domain??record.category??'chung')+' · đã dùng '+(catalog.usage.get(record.id)??0),'muted'),
   el('pre',record.text));
  const edit=el('button','Tạo phiên bản sửa');
  edit.onclick=()=>{
   $('catalogId').value=record.id;$('catalogName').value=record.name;
   $('catalogDomain').value=record.domain??'';
   const raw=record.section==='testDesign.rules'?catalog.pack.testDesign.rules.find(rule=>rule.id===record.id):null;
   $('catalogText').value=raw?JSON.stringify(raw,null,2):record.text;$('catalogEditor').open=true;$('catalogText').focus();
  };
  row.append(edit);
  if(record.section==='manager'&&record.reviewStatus==='pending')for(const [decision,label] of [['approved','Duyệt'],['rejected','Loại']]){
   const button=el('button',label);
   button.onclick=work('knowledgeStatus',()=>{
    ai.reviewCatalogRecord(record.id,decision);persist();refreshViews();
    notify('knowledgeStatus',record.id+' → '+decision);
   });
   row.append(button);
  }
  $('entries').append(row);
 }

}
function renderCases(){
 const target=$('cases');
 target.replaceChildren();
 if(!rows.length){target.append(el('p','Chưa có testcase.','muted'));return;}
 const filter=QA5.normalize($('filter').value);
 const table=el('table',null,'qa'), head=el('thead'), hr=el('tr'), body=el('tbody');
 for(const label of ['STT','Mô tả cách làm','Mong muốn','Yes/No'])hr.append(el('th',label));
 head.append(hr);
 let group, printedGroup;
 for(const row of rows){
  if(!row.caseId){group=row;continue;}
  if(filter&&!QA5.normalize(row.description+' '+row.expected+' '+group?.description).includes(filter))continue;
  if(group&&group!==printedGroup){
   const tr=el('tr',null,'group');
   const desc=el('td',group.description);
   if(shownSource(group.source))desc.append(el('div',shownSource(group.source),'source'));
   tr.append(el('td',group.stt),desc,el('td'),el('td'));body.append(tr);printedGroup=group;
  }
  const tr=el('tr'), num=el('td',row.stt), desc=el('td',row.description), expected=el('td',row.expected), cell=el('td'), select=el('select');
  const testcase=result.testcases.find(c=>c.id===row.caseId);
  if(testcase?.needsReview)num.append(el('div','QA xem lại','reviewnote'));
  for(const value of ['', 'Yes', 'No']){const option=el('option',value||'—');option.value=value;select.append(option);}
  select.value=row.yesNo;select.className=row.yesNo.toLowerCase();select.setAttribute('aria-label','Kết quả '+row.stt);
  select.onchange=()=>{row.yesNo=select.value;testcase.yesNo=row.yesNo;select.className=row.yesNo.toLowerCase();schedulePersistence();};
  cell.append(select);
  tr.onclick=()=>{$('selected').value=row.stt;};
  for(const [node,key] of [[desc,'description'],[expected,'expected']]){
   node.contentEditable='plaintext-only';node.setAttribute('aria-label',key+' '+row.stt);
   node.oninput=()=>{
    row[key]=node.innerText;row.yesNo='';testcase.yesNo='';select.value='';select.className='';
    schedulePersistence();
    if(key==='expected')testcase.expected=row.expected;
    else {const [title,...steps]=row.description.split('\n').filter(Boolean);testcase.title=title??'';testcase.steps=steps.length?steps.map(s=>s.replace(/^\d+\.\s*/,'')):[title??''];}
   };
  }
  tr.append(num,desc,expected,cell);body.append(tr);
 }
 table.append(head,body);
 const wrap=el('div',null,'tablewrap');wrap.append(table);target.append(wrap);
}

let logicDiagrams=[],logicZoom=1,logicSVG=null;
const svgNS='http://www.w3.org/2000/svg';
function svgEl(tag,attrs={},text){const n=document.createElementNS(svgNS,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));if(text!=null)n.textContent=text;return n;}
function logicLines(label,max=32){
 const lines=[];for(const paragraph of String(label).split('\n')){
  let line='';for(const word of paragraph.split(/\s+/)){if(line&&line.length+word.length+1>max){lines.push(line);line='';}while(word.length>max&& !line){lines.push(word.slice(0,max));line=word.slice(max);break;}if(line&&line===word.slice(max)&&word.length>max)continue;line+=(line?' ':'')+word;}lines.push(line);
 }return lines.filter(Boolean).slice(0,8);
}
function paintLogic(){
 const d=logicDiagrams[Number($('logicSelect').value)||0],canvas=$('logicCanvas');canvas.replaceChildren();logicSVG=null;
 if(!d){$('logicSource').textContent='';return;}
 const positions=new Map(),w=960;
 const rows=new Map();for(const n of d.nodes){const lines=logicLines(n.label,n.type==='decision'?25:32);const height=n.type==='decision'?Math.max(112,lines.length*16+52):Math.max(54,lines.length*17+26);rows.set(n.row,Math.max(rows.get(n.row)??0,height));positions.set(n.id,{...n,lines,h:height,x:160+n.col*320});}
 let y=35;for(const row of [...rows.keys()].sort((a,b)=>a-b)){const h=rows.get(row);for(const pos of positions.values())if(pos.row===row)pos.y=y+h/2;y+=h+74;}
 const height=Math.max(170,y-35),svg=svgEl('svg',{xmlns:svgNS,viewBox:'0 0 '+w+' '+height,width:w*logicZoom,height:height*logicZoom,role:'img','aria-label':d.title});
 const defs=svgEl('defs'),marker=svgEl('marker',{id:'logicArrow',viewBox:'0 0 10 10',refX:9,refY:5,markerWidth:7,markerHeight:7,orient:'auto-start-reverse'});marker.append(svgEl('path',{d:'M 0 0 L 10 5 L 0 10 z',fill:'#64748b'}));defs.append(marker);svg.append(defs);
 for(const e of d.edges){
  const a=positions.get(e.from),b=positions.get(e.to);if(!a||!b)continue;
  let x1=a.x,y1=a.y+a.h/2,x2=b.x,y2=b.y-b.h/2,path,lx,ly;
  if(a.row===b.row){const sign=b.x>a.x?1:-1;x1=a.x+130*sign;x2=b.x-130*sign;y1=a.y;y2=b.y;path='M '+x1+' '+y1+' L '+x2+' '+y2;lx=(x1+x2)/2;ly=y1-8;}
  else{const mid=(y1+y2)/2;path='M '+x1+' '+y1+' V '+mid+' H '+x2+' V '+y2;lx=(x1+x2)/2;ly=mid-7;}
  svg.append(svgEl('path',{d:path,fill:'none',stroke:'#64748b','stroke-width':1.6,'marker-end':'url(#logicArrow)',...(e.style==='dashed'?{'stroke-dasharray':'6 5'}:{})}));
  if(e.label){const label=String(e.label).slice(0,42);svg.append(svgEl('text',{x:lx,y:ly,'text-anchor':'middle','font-size':12,'font-family':'system-ui',fill:'#344563',stroke:'#fbfcfe','stroke-width':5,'paint-order':'stroke'},label));}
 }
 for(const p of positions.values()){
  const g=svgEl('g',{tabindex:0,role:'button','aria-label':p.label});const title=svgEl('title',{},p.label+(p.source?'\n'+p.source:''));g.append(title);
  const fill=p.type==='decision'?'#fff5db':p.type==='terminal'?'#e3f4ea':p.type==='unknown'?'#fff1f1':'#edf3ff',stroke=p.type==='decision'?'#b68a31':p.type==='terminal'?'#388963':p.type==='unknown'?'#bf7373':'#7294d5';
  if(p.type==='decision')g.append(svgEl('polygon',{points:[p.x,p.y-p.h/2,p.x+145,p.y,p.x,p.y+p.h/2,p.x-145,p.y].join(' '),fill,stroke,'stroke-width':1.5}));
  else g.append(svgEl('rect',{x:p.x-130,y:p.y-p.h/2,width:260,height:p.h,rx:p.type==='terminal'?27:9,fill,stroke,'stroke-width':1.5,...(p.type==='unknown'?{'stroke-dasharray':'5 4'}:{})}));
  p.lines.forEach((line,i)=>g.append(svgEl('text',{x:p.x,y:p.y-(p.lines.length-1)*8+i*16+4,'text-anchor':'middle','font-family':'system-ui','font-size':12,fill:'#172b4d'},line)));
  const inspect=()=>{$('logicSource').textContent=p.label+(p.source?' · '+p.source:' · Sơ đồ kiểm thử suy diễn, không phải trình tự thực thi đã xác nhận');};g.addEventListener('click',inspect);g.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();inspect();}});svg.append(g);
 }
 canvas.append(svg);logicSVG=svg;$('logicSource').textContent=d.source?'Nguồn: '+d.source:'Sơ đồ contract tổng quát; không khẳng định thứ tự xử lý nội bộ.';
}
function updateLogic(model,advanced,provided){
 logicDiagrams=provided??QA5.logicDiagrams(model,advanced);const select=$('logicSelect');select.replaceChildren(...logicDiagrams.map((d,i)=>{const o=el('option',d.title.slice(0,130));o.value=String(i);return o;}));
 logicZoom=1;$('logicStatus').textContent=logicDiagrams.length+' sơ đồ · Chọn luồng hoặc quy tắc cần xem';paintLogic();
}
$('logicSelect').onchange=paintLogic;
$('logicZoomIn').onclick=()=>{logicZoom=Math.min(2,logicZoom+.15);paintLogic();};
$('logicZoomOut').onclick=()=>{logicZoom=Math.max(.35,logicZoom-.15);paintLogic();};
$('logicFull').onclick=()=>$('logicPanel').classList.toggle('full');
document.addEventListener('keydown',e=>{if(e.key==='Escape')$('logicPanel').classList.remove('full');});
$('logicExport').onclick=()=>{if(logicSVG)download('jsai-logic.svg',new XMLSerializer().serializeToString(logicSVG),'image/svg+xml');};
$('drawLogic').onclick=work('logicStatus',()=>{const spec=$('spec').value.trim();if(!spec)throw Error('Nhập spec trước.');const model=ai.analyzeSpec(spec);const plan=QA5.advancedPlan(spec,model,ai.knowledge).advanced;updateLogic(model,plan);});

function showResult(){
 $('caseSource').hidden=true;
 rows=ai.toRows(result);
 result.coverage=ai.coverageReport(result.requirements,result.testcases);
 $('count').textContent=result.testcases.length;
 $('coverage').textContent=result.coverage.covered+'/'+result.coverage.total;
 $('reviewCount').textContent=result.testcases.filter(c=>c.needsReview).length;
 $('questions').replaceChildren(...result.questions.map(q=>el('p',q,'question')),
  ...result.coverage.gaps.slice(0,30).map(g=>el('p',g.requirementId+' · '+g.message,'question')));
 if(!result.questions.length)$('questions').append(el('p','Chưa phát hiện điểm cần làm rõ trong các kiểm tra hiện có.','muted'));
 $('matrix').replaceChildren(...result.coverage.matrix.map(r=>el('p',r.requirementId+' · '+r.testcaseIds.length+' testcase · '+r.text+(r.source?' · '+shownSource(r.source):''))));
 result.pairwise=QA5.pairwiseReport(result.pairwisePlans,result.testcases);
 $('pairwiseMatrix').replaceChildren(...result.pairwise.map(p=>el('p',p.operation+' · '+p.fields.length+' field · '+p.selectedRows+' tổ hợp · '+p.coveredPairs+'/'+p.totalPairs+' cặp ('+Math.round(p.coverage*100)+'%) · '+p.unresolvedPairs+' cặp chưa xác định · '+p.truncatedFields+' field vượt giới hạn')));
 $('advancedSummary').textContent=result.advanced?JSON.stringify({payloads:result.advanced.payloads.length,links:result.advanced.links,chains:result.advanced.chains.length,businessChecks:result.advanced.businessChecks,learning:result.advanced.learning,quality:result.qualityAudit},null,2):'Chưa bật chế độ nâng cao.';
 $('advancedSummary').textContent=result.advanced?JSON.stringify({payloads:result.advanced.payloads.length,links:result.advanced.links,chains:result.advanced.chains.length,quality:result.qualityAudit},null,2):'Chưa có phân tích nâng cao.';
 $('structured').textContent=JSON.stringify(result.model,null,2);
 updateLogic(result.model,result.advanced);renderCases();refreshViews();
}
function run(){
 const spec=$('spec').value.trim();if(!spec)throw Error('Nhập spec trước.');
 result=ai.generateTestcases(spec,{maxCases:$('limit').value,includeSuggestions:$('suggestions').checked,onlyExplicitExpected:$('onlyExplicitExpected').checked,universal:$('universalMode').checked,autoPairwise:$('autoPairwise').checked,advanced:$('advancedMode').checked});analyzed=result.model;
 $('selected').value='';$('feedbackPanel').hidden=true;
 showResult();schedulePersistence();notify('status',result.testcases.length+' testcase · '+result.stats.inferenceMs.toFixed(1)+' ms.');
}
function selectedRow(){
 const row=rows.find(row=>row.stt===$('selected').value.trim()&&row.caseId);
 if(!row)throw Error('Chọn STT của một testcase, ví dụ 1.1.');
 return row;
}
function exportRows(delimiter){
 const fields=['STT','Mô tả cách làm','Mong muốn','Yes/No'];
 const values=[fields,...rows.map(row=>[row.stt,row.description,row.expected,row.yesNo])];
 if(delimiter==='\t')return values.map(r=>r.map(v=>String(v).replaceAll('\t',' ').replaceAll('\n',' ↵ ')).join('\t')).join('\n');
 return '\ufeff'+values.map(r=>r.map(value=>'"'+String(value).replaceAll('"','""')+'"').join(',')).join('\r\n');
}
document.querySelectorAll('[data-tab]').forEach(button=>{button.onclick=()=>{
 document.querySelectorAll('[data-tab]').forEach(other=>{
  $(other.dataset.tab).hidden=other!==button;
  other.setAttribute('aria-selected',String(other===button));
 });
 refreshViews();
};});
$('sample').onclick=()=>{setSpecValue(sample);};
$('chooseSpec').onclick=()=>$('specFile').click();
$('specFile').onchange=work('status',async event=>{
 const f=event.target.files[0];if(!f)return;
 if(f.size>10*1024*1024)throw Error('Spec tối đa 10 MiB.');
 setSpecValue(await f.text());
 notify('status','Đã đọc '+f.name+'.');
});
$('analyze').onclick=work('status',()=>{
 analyzed=ai.analyzeSpec($('spec').value);
 updateLogic(analyzed);$('structured').textContent=JSON.stringify(analyzed,null,2);
 $('structured').closest('details').open=true;
 notify('status',analyzed.fields.length+' field · '+analyzed.businessRules.length+' quy tắc.');
 refreshViews();
});
$('generate').onclick=work('status',()=>{
 if(rows.some(row=>row.yesNo)&&!confirm('Sinh lại sẽ thay bảng đang thực thi. Tiếp tục?'))return;
 run();
});
$('graph').onclick=work('status',()=>{
 if(!analyzed)throw Error('Hãy phân tích spec trước.');
 download('knowledge-graph.json',JSON.stringify(QA5.graphFrom(analyzed),null,2));
});

let chatRevision=null,chatBusy=false,chatRecords=[],chatSessions=[],chatSession='default';
const chatHistoryKey='jsai.chat.sessions.v1';
try{chatSessions=JSON.parse(localStorage.getItem(chatHistoryKey)||'[]');if(!Array.isArray(chatSessions))chatSessions=[];}catch{chatSessions=[];}
function archiveChat(){if(!chatRecords.length)return;chatSessions.unshift({revision:chatRevision,session:chatSession,records:chatRecords.slice(),time:Date.now()});chatSessions=chatSessions.slice(0,20);try{localStorage.setItem(chatHistoryKey,JSON.stringify(chatSessions));}catch{}chatRecords=[];}
function dockChat(open){$('chatDock').hidden=!open;document.body.classList.toggle('chat-open',open);$('chatLauncher').setAttribute('aria-expanded',String(open));if(open){chatScope();$('question').focus();}else $('chatLauncher').focus();}
$('chatLauncher').onclick=()=>dockChat(true);$('chatClose').onclick=()=>dockChat(false);
$('headerChat').onclick=()=>dockChat($('chatDock').hidden);
$('specToggle').onclick=()=>{const hidden=!$('specPane').hidden;$('specPane').hidden=hidden;$('workspace').classList.toggle('spec-hidden',hidden);$('specToggle').setAttribute('aria-expanded',String(!hidden));$('specToggle').textContent=hidden?'Hiện đặc tả':'Ẩn đặc tả';};
document.querySelectorAll('.export-options button').forEach(b=>b.addEventListener('click',()=>b.closest('details').open=false));
$('chatSource').onclick=()=>{$('specChat').classList.remove('expanded');$('chatExpand').setAttribute('aria-expanded','false');$('chatExpand').textContent='⤢';dockChat(false);if($('specPane').hidden)$('specToggle').click();(specMode==='rich'?specRich:specRaw).focus();specWrap.scrollIntoView({block:'center'});};
function chatScope(){
 const spec=$('spec').value.trim(),revision=spec?QA5.specRevision(spec):null;
 const memory=ai.getAgentMemory(spec,chatSession);$('chatMemoryCount').textContent='Bộ nhớ · '+memory.turns.length+' lượt';
 $('chatContext').textContent=spec?'Đang dùng spec hiện tại · '+spec.length.toLocaleString('vi-VN')+' ký tự':'Chưa có spec · Kiến thức chung';
 $('chatDot').classList.toggle('active',!!spec);
 if(chatRevision!==revision){archiveChat();chatRevision=revision;clearChat(false);}
 return spec;
}
function clearChat(reset=true){
 if(reset){archiveChat();chatSession='chat-'+Date.now();ai.activeAgentMemory=null;}
 $('chatLog').querySelectorAll('.chat-message').forEach(n=>n.remove());
 $('chatWelcome').hidden=false;$('answer').textContent='';
 ai.chat=[];ai.chatFocus=null;ai.lastQuestion=null;ai.lastQuery=null;
 if(reset){$('question').value='';$('question').style.height='';$('chatStatus').textContent='';}
}
function appendChat(role,body,sources=[],error=false){
 const item=el('article',null,'chat-message '+role+(error?' error':''));
 item.append(el('div',role==='user'?'Bạn':'✦ JSAI','chat-message-label'),el('div',body,'chat-bubble'));
 if(role==='assistant'&&!error){
  const tools=el('div',null,'chat-tools'),copy=el('button','Sao chép');
  copy.type='button';copy.onclick=async()=>{try{await navigator.clipboard.writeText(body+(sources.length?'\nNguồn: '+sources.join(', '):''));copy.textContent='Đã sao chép';}catch{const range=document.createRange();range.selectNodeContents(item.querySelector('.chat-bubble'));const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);copy.textContent='Đã chọn văn bản';}};
  tools.append(copy);item.append(tools);
  if(sources.length){const details=el('details',null,'chat-sources');details.append(el('summary','Nguồn tham chiếu · '+sources.length),el('div',sources.join(' · ')));item.append(details);}
 }
 $('chatWelcome').hidden=true;$('chatLog').append(item);$('chatLog').scrollTop=$('chatLog').scrollHeight;return item;
}
function resizeChat(){const input=$('question');input.style.height='auto';input.style.height=Math.min(126,input.scrollHeight)+'px';$('ask').disabled=chatBusy||!input.value.trim();}
async function sendChat(){
 if(chatBusy)return;
 const q=$('question').value.trim();if(!q)return;
 const spec=chatScope();chatBusy=true;$('question').value='';resizeChat();
 appendChat('user',q);const pending=appendChat('assistant','Đang phân tích…',[],true);pending.classList.remove('error');
 $('chatStatus').textContent='Đang phân tích đặc tả…';
 try{
  await new Promise(resolve=>setTimeout(resolve,20));
  const action=ai.resolveChatAction(q,{spec,agent:$('chatAgent').value,session:chatSession});
  const allowReplace=action!=='generate'||!rows.some(r=>r.yesNo)||confirm('Sinh lại sẽ thay bảng đang thực thi. Tiếp tục?');
  const response=ai.dispatchChat(q,{spec:spec||undefined,agent:$('chatAgent').value,session:chatSession,currentResult:result,allowReplace,options:{maxCases:$('limit').value,includeSuggestions:$('suggestions').checked,onlyExplicitExpected:$('onlyExplicitExpected').checked,universal:$('universalMode').checked,autoPairwise:$('autoPairwise').checked,advanced:$('advancedMode').checked}});
  pending.remove();
  if(chatScope()!==spec)return;
  const message=appendChat('assistant',response.answer,response.sources??[]);
  const agentNames={'chat-qa-designer':'QA Designer','chat-spec-analyst':'Spec Analyst','chat-quality-reviewer':'Quality Reviewer','chat-payload-planner':'Payload & API Planner'};
  if(agentNames[response.agent])message.querySelector('.chat-message-label').textContent='✦ '+agentNames[response.agent];
  if(response.result){
   result=response.result;analyzed=result.model;$('selected').value='';$('feedbackPanel').hidden=true;showResult();schedulePersistence();
   const actions=el('div',null,'chat-tools'),view=el('button','Mở bảng testcase'),csv=el('button','Tải CSV');
   view.onclick=()=>{dockChat(false);$('cases').scrollIntoView({block:'start'});};csv.onclick=()=>download('testcases.csv',exportRows(','),'text/csv;charset=utf-8');actions.append(view,csv);message.append(actions);
  }else if(response.model){analyzed=response.model;$('structured').textContent=JSON.stringify(analyzed,null,2);}
  if(response.diagrams){updateLogic(response.model,null,response.diagrams);const view=el('button','Mở sơ đồ logic');view.onclick=()=>{dockChat(false);$('logicPanel').scrollIntoView({block:'start'});};message.append(view);}
  chatRecords.push({question:q,answer:response.answer,sources:response.sources??[]});
  $('answer').textContent=response.answer;schedulePersistence();refreshViews();
 }catch(error){pending.remove();appendChat('assistant','Không thể xử lý câu hỏi: '+error.message,[],true);}
 finally{chatBusy=false;$('chatStatus').textContent='';resizeChat();$('question').focus();}
}
$('ask').onclick=sendChat;
$('question').addEventListener('input',resizeChat);
$('question').addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing){event.preventDefault();sendChat();}});
$('spec').addEventListener('input',chatScope);
$('chatNew').onclick=()=>{clearChat();resizeChat();$('question').focus();};
$('chatExpand').onclick=()=>{const open=$('specChat').classList.toggle('expanded');$('chatExpand').setAttribute('aria-expanded',String(open));$('chatExpand').setAttribute('aria-label',open?'Thu nhỏ chat':'Mở rộng chat');$('chatExpand').textContent=open?'⤡':'⤢';$('question').focus();};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('specChat').classList.contains('expanded'))$('chatExpand').click();});
$('chatWelcome').querySelectorAll('[data-chat-prompt]').forEach(button=>button.onclick=()=>{$('question').value=button.dataset.chatPrompt;sendChat();});
chatScope();resizeChat();
$('chatMemoryClear').onclick=()=>{if(!confirm('Xóa bộ nhớ hội thoại hiện tại?'))return;ai.clearAgentMemory($('spec').value.trim(),chatSession);chatSessions=chatSessions.filter(s=>s.session!==chatSession||s.revision!==chatRevision);try{localStorage.setItem(chatHistoryKey,JSON.stringify(chatSessions));}catch{}chatRecords=[];clearChat(false);chatScope();schedulePersistence();};
const agentPrompts={general:'Nhập câu hỏi về spec…',analyst:'Hỏi về field, rule hoặc endpoint…',qa:'Hỏi về testcase, giá trị biên…',critic:'Hỏi về coverage hoặc rủi ro…'};
$('chatAgent').onchange=()=>{$('question').placeholder=agentPrompts[$('chatAgent').value];const prompts={general:['Tóm tắt spec này','Field nào bắt buộc?','Spec này còn rủi ro gì?','Cần kiểm thử gì?'],analyst:['Endpoint là gì?','Field nào bắt buộc?','Quy tắc nghiệp vụ là gì?','Luồng xử lý'],qa:['Sinh testcase cho spec này','Giá trị biên','Cần làm rõ gì?','Mã lỗi nào?'],critic:['Spec này còn rủi ro gì?','Coverage','Còn thiếu testcase nào?','Căn cứ đâu?']};$('chatWelcome').querySelectorAll('[data-chat-prompt]').forEach((b,i)=>{b.dataset.chatPrompt=prompts[$('chatAgent').value][i];b.textContent=b.dataset.chatPrompt;});};
$('chatActions').onclick=()=>{const open=$('chatActionList').hidden;$('chatActionList').hidden=!open;$('chatActions').setAttribute('aria-expanded',String(open));};
$('chatActionList').querySelectorAll('[data-action]').forEach(b=>b.onclick=()=>{if(chatBusy)return;$('chatActionList').hidden=true;$('chatActions').setAttribute('aria-expanded','false');const a=b.dataset.action;if(a==='summary'||a==='review'){$('question').value=a==='summary'?'Tóm tắt spec này':'Coverage';sendChat();return;}try{const spec=chatScope();if(!spec)throw Error('Nhập spec trước.');if(a==='generate'){if(rows.some(r=>r.yesNo)&&!confirm('Thay bảng testcase hiện tại?'))return;run();appendChat('assistant','Đã sinh '+result.testcases.length+' testcase trong Workspace.');}else{if(!result?.advanced||result.model.revision!==QA5.specRevision(spec))throw Error('Hãy sinh testcase với AI nâng cao cho spec hiện tại.');appendChat('assistant',JSON.stringify(result.advanced.payloads.slice(0,3),null,2));}}catch(e){appendChat('assistant',e.message,[],true);}});
$('chatHistory').onclick=()=>{const panel=$('chatHistoryList');panel.hidden=!panel.hidden;if(panel.hidden)return;panel.replaceChildren(el('small','Hội thoại đã lưu trên thiết bị'));for(const session of chatSessions.filter(s=>s.revision===chatRevision)){const b=el('button',session.records[0]?.question?.slice(0,70)||'Hội thoại');b.onclick=()=>{archiveChat();clearChat(false);chatSession=session.session??'default';ai.activeAgentMemory=null;chatRecords=session.records.slice();for(const r of chatRecords){appendChat('user',r.question);appendChat('assistant',r.answer,r.sources);}panel.hidden=true;};panel.append(b);}};
window.addEventListener('pagehide',archiveChat);


$('exportAdvanced').onclick=()=>{if(result?.advanced)download('advanced-api-report.json',JSON.stringify({analysis:result.advanced,quality:result.qualityAudit},null,2));};
$('exportPairwise').onclick=()=>{if(result)download('pairwise-matrix.json',JSON.stringify({coverage:result.pairwise,rows:result.testcases.filter(c=>c.pairwise).map(c=>({id:c.id,assignments:c.testData.assignments,expected:c.expected}))},null,2));};
$('filter').oninput=renderCases;
$('csv').onclick=()=>download('testcases.csv',exportRows(','),'text/csv;charset=utf-8');
$('json').onclick=()=>download('testcases.json',JSON.stringify(rows.map(({stt,description,expected,yesNo})=>({stt,description,expected,yesNo})),null,2));
function wordTableHTML(){
 const table=el('table');
 table.style.cssText='border-collapse:collapse;width:100%;font-family:Calibri,Arial,sans-serif;font-size:11pt';
 const widths=[8,49,34,9];
 const addRow=(parent,values,{header=false,group=false}={})=>{
  const tr=el('tr');
  for(const [index,value] of values.entries()){
   const cell=el(header?'th':'td');
   cell.style.cssText='border:1px solid #9ca3af;padding:5px;vertical-align:top;width:'+widths[index]+'%';
   if(header||group)cell.style.cssText+=';background-color:#e8eef7;font-weight:bold';
   for(const [lineIndex,line] of String(value??'').split(/\r?\n/).entries()){
    if(lineIndex)cell.append(el('br'));
    cell.append(document.createTextNode(line));
   }
   if(!cell.childNodes.length)cell.append(document.createTextNode('\u00a0'));
   tr.append(cell);
  }
  parent.append(tr);
 };
 const head=el('thead'), body=el('tbody');
 addRow(head,['STT','Mô tả cách làm','Mong muốn','Yes/No'],{header:true});
 for(const row of rows)addRow(body,[row.stt,row.description,row.expected,row.yesNo],{group:!row.caseId});
 table.append(head,body);
 return table.outerHTML;
}
$('copyWord').onclick=work('status',async()=>{
 if(!rows.length)throw Error('Sinh testcase trước khi sao chép.');
 const html=wordTableHTML(), plain=exportRows('\t');
 let copied=false;
 const onCopy=event=>{
  if(!event.clipboardData)return;
  event.clipboardData.setData('text/html',html);
  event.clipboardData.setData('text/plain',plain);
  event.preventDefault();
  copied=true;
 };
 document.addEventListener('copy',onCopy);
 try{
  document.execCommand?.('copy');
 }catch{copied=false;}
 finally{document.removeEventListener('copy',onCopy);}
 if(!copied){
  try{
   await navigator.clipboard.write([new ClipboardItem({
    'text/html':new Blob([html],{type:'text/html'}),
    'text/plain':new Blob([plain],{type:'text/plain'}),
   })]);
  }catch{throw Error('Trình duyệt chưa cấp quyền ghi bảng vào clipboard.');}
 }
 notify('status','Đã sao chép bảng testcase. Mở Word và dán.');
});
$('copy').onclick=work('status',async()=>{
 const content=exportRows('\t');
 try{await navigator.clipboard.writeText(content);}
 catch{
  const area=el('textarea');area.value=content;document.body.append(area);area.select();
  const copied=document.execCommand('copy');area.remove();if(!copied)throw Error('Không thể truy cập clipboard. Dùng CSV.');
 }
 notify('status','Đã copy bảng TSV.');
});
$('addCase').onclick=work('status',()=>{
 if(!result?.requirements.length)throw Error('Sinh testcase trước để có nhóm yêu cầu.');
 const input=$('selected').value.trim();
 const chosen=rows.find(row=>row.stt===input)||rows.find(row=>row.stt===input.split('.')[0]);
 const req=chosen?.requirementId??result.requirements[0].id;
 const id='MANUAL-'+Date.now();
 result.testcases.push({id,requirementId:req,title:'Testcase mới',steps:[],expected:'',yesNo:'',needsReview:true,source:'manual'});
 showResult();schedulePersistence();$('selected').value=rows.find(row=>row.caseId===id).stt;
});
$('deleteCase').onclick=work('status',()=>{
 const row=selectedRow();
 if(!confirm('Xóa testcase '+row.stt+' khỏi bảng hiện tại?'))return;
 result.testcases=result.testcases.filter(c=>c.id!==row.caseId);
 showResult();schedulePersistence();$('selected').value='';$('feedbackPanel').hidden=true;
});
$('inspectSource').onclick=work('status',()=>{
 const row=selectedRow(), test=result.testcases.find(c=>c.id===row.caseId);
 const sources=[test.evidence??row.source,...test.supportingEvidence??[]].filter(Boolean);
 const excerpts=[...new Set(sources.map(source=>[shownSource(source),source.text?.trim()].filter(Boolean).join(' · ')))];
 $('caseSourceText').textContent=[
  'Testcase '+row.stt,
  test.requirementRefs?.length?'Yêu cầu: '+test.requirementRefs.join(', '):'',
  test.explicitCondition?'Điều kiện trong spec: '+test.explicitCondition:'',
  test.explicitExpected?'Kết quả nêu trong spec: '+test.explicitExpected:'',
  !test.explicitExpected&&test.needsReview?'Kỳ vọng cần QA xác nhận.':'',
  !test.explicitExpected&&!test.needsReview?'Kỳ vọng được diễn giải hoặc tính từ các ràng buộc dưới đây.':'',
  ...excerpts,
 ].filter(Boolean).join('\n\n');
 $('caseSource').hidden=false;$('caseSource').open=true;
});
$('feedbackPreview').onclick=work('status',()=>{
 feedbackCase=selectedRow().caseId;
 $('feedbackTarget').textContent='Testcase '+$('selected').value+'.';
 $('feedbackPanel').hidden=false;$('feedbackReason').focus();
});
$('saveFeedback').onclick=work('status',()=>{
 const testcase=result?.testcases.find(c=>c.id===feedbackCase);
 if(!testcase)throw Error('Testcase không còn trong bảng.');
 const req=result.requirements.find(r=>r.id===testcase.requirementId);
 const saved=ai.learn({requirement:req.ruleText??req.text,sourceRef:req.source?.line?'Dòng '+req.source.line:req.source?.pointer,operation:req.field?.operation??req.rule?.operation??null,operation:req.field?.operation??req.rule?.operation??null,testcase,quality:$('quality').value,reason:$('feedbackReason').value});
 notify('status',saved.entryId?'Đã lưu '+saved.entryId+' ở trạng thái chờ duyệt.':'Đã ghi nhận phản hồi chất lượng.');
 persist();$('feedbackPanel').hidden=true;$('feedbackReason').value='';refreshViews();
});
$('learnSpecs').onclick=()=>$('learnSpecFiles').click();
$('learnSpecFiles').onchange=work('knowledgeStatus',async event=>{
 const files=[...event.target.files];
 if(!files.length)return;
 const button=$('learnSpecs');
 button.disabled=true;
 try{
  const imported=await ai.importSpecs(files,{report:({index,total,name})=>
   notify('knowledgeStatus','Đang phân tích '+index+'/'+total+' · '+name)});
  $('reviewFilter').value='pending';$('domainFilter').value='';$('knowledgeSearch').value='';
  persist();refreshViews();
  notify('knowledgeStatus','Đã đọc '+imported.documents+' spec; thêm '+imported.added+
   ' mục chờ duyệt trên '+imported.extracted+' mục trích được.'+
   imported.failures.map(item=>'\\n'+item.name+' · '+item.error).join(''),Boolean(imported.failures.length));
 }finally{button.disabled=false;event.target.value='';}
});
$('import').onclick=()=>$('trainFiles').click();
$('importFolder').onclick=()=>$('trainFolder').click();
for(const id of ['trainFiles','trainFolder'])$(id).onchange=work('knowledgeStatus',async event=>{
 const files=[...event.target.files].filter(f=>f.name.endsWith('.json'));
 if(files.some(file=>file.size>25*1024*1024))throw Error('Mỗi tệp JSON tối đa 25 MiB.');
 notify('knowledgeStatus','Đang đọc '+files.length+' tệp JSON…');
 const imported=await ai.importTrainingData(files);
 event.target.value='';
 notify('knowledgeStatus',(imported.packVersion?'Đã nạp knowledge pack '+imported.packVersion+'. ':'')+'Đã thêm '+imported.added+' mục chờ duyệt.'+(persist()?'':' Hãy export checkpoint để lưu.'));
 refreshViews();
});
$('approveIntent').onclick=work('intentStatus',()=>{
 const intent=$('intentCorrection').value;
 if(!ai.lastQuestion||!intent)throw Error('Hãy hỏi rồi chọn intent đúng.');
 ai.approveIntent(ai.lastQuestion,intent);persist();
 notify('intentStatus','Đã duyệt intent '+intent+' và cập nhật bộ phân loại.');
});
$('findPath').onclick=work('pathResult',()=>{
 if(!analyzed)throw Error('Hãy phân tích spec trước.');
 const from=$('pathFrom').value,to=$('pathTo').value;
 if(!from||!to)throw Error('Chọn nút nguồn và nút đích.');
 const path=QA5.shortestPath(QA5.graphFrom(analyzed),from,to);
 $('pathResult').textContent=path?JSON.stringify(path,null,2):'Không tìm thấy đường có hướng trong 3 bước.';
});
$('exportDomain').onclick=work('knowledgeStatus',()=>{
 const domain=$('domainFilter').value;
 if(!domain)throw Error('Chọn domain trước khi export.');
 download('knowledge-'+domain+'.json',JSON.stringify(ai.exportDomain(domain),null,2));
});
$('exportFeedback').onclick=()=>download('feedback.json',JSON.stringify({schemaVersion:1,feedback:ai.knowledge.feedback},null,2));
$('backup').onclick=()=>download('testcase-ai-checkpoint.json',JSON.stringify(ai.saveCheckpoint(),null,2));
$('restore').onclick=()=>$('checkpointFile').click();
$('checkpointFile').onchange=work('knowledgeStatus',async event=>{
 const file=event.target.files[0];if(!file)return;
 if(!confirm('Khôi phục checkpoint sẽ thay kho tri thức đang dùng. Tiếp tục?')){event.target.value='';return;}
 ai.loadCheckpoint(JSON.parse(await file.text()));
 event.target.value='';persist();refreshViews();notify('knowledgeStatus','Đã khôi phục checkpoint.');
});
$('knowledgeSearch').oninput=refreshKnowledge;
$('reviewFilter').onchange=refreshKnowledge;
$('domainFilter').onchange=refreshKnowledge;
$('newKnowledge').onclick=()=>{
 for(const id of ['catalogId','catalogName','catalogDomain','catalogText'])$(id).value='';
 $('catalogEditor').open=true;$('catalogId').focus();
};
$('saveKnowledge').onclick=work('knowledgeStatus',()=>{
 const record=ai.editCatalogRecord({id:$('catalogId').value.trim(),name:$('catalogName').value.trim(),
  domain:$('catalogDomain').value,text:$('catalogText').value.trim()});
 persist();refreshViews();
 notify('knowledgeStatus','Đã lưu '+record.id+' trong catalog, chờ xác minh trước khi dùng suy luận.');
});

$('rollback').onclick=work('trainingStatus',()=>{
 const version=$('versions').value;
 if(!version||!confirm('Quay về checkpoint v'+version+'?'))return;
 ai.rollback(version);persist();refreshViews();notify('trainingStatus','Đã khôi phục v'+version+'.');
});
$('benchmark').onclick=work('trainingStatus',()=>{
 if(!root.QA5_BENCHMARK)throw Error('Thiếu bộ benchmark.');
 const previous=ai.lastResult, previousSpec=ai.lastSpec;const current=ai.benchmark(root.QA5_BENCHMARK);
 ai.lastResult=previous;ai.lastSpec=previousSpec;
 const benchmarkReport={datasetVersion:ai.knowledge.version,result:current};
 if(!baseline){baseline=benchmarkReport;try{localStorage.setItem(baselineKey,JSON.stringify(baseline));}catch{}}
 const metrics=['fieldPrecision','fieldRecall','requiredAccuracy','boundaryRecall','retrievalAt3'];
 const diff=Object.fromEntries(metrics.filter(key=>current[key]!=null&&baseline.result[key]!=null).map(key=>[key,current[key]-baseline.result[key]]));
 $('benchmarkResult').textContent=JSON.stringify({baseline:baseline.datasetVersion,current:benchmarkReport,diff},null,2);
 notify('trainingStatus',Object.values(diff).some(v=>v<0)?'Có chỉ số giảm so với lần đo gốc. Xem lại dữ liệu mới hoặc rollback.':'Đã chạy bộ spec độc lập.');
 refreshViews();
});

/* Notebook is separate from the workspace agent state; source selection is explicit. */

const nbRich=$('nbSourceRich'),nbRaw=$('nbSourceText');
let nbMode='rich',nbRawDirty=false;
function nbSyncRich(){nbRaw.value=richSpecText(nbRich);nbRawDirty=false;$('nbPasteStatus').textContent='Đã đồng bộ '+nbRaw.value.length.toLocaleString('vi-VN')+' ký tự cho AI';}
function nbSwitchMode(mode){
 if(mode===nbMode)return;
 if(mode==='text')nbSyncRich();
 else if(nbRawDirty){renderSpecText(nbRaw.value,nbRich);nbRawDirty=false;}
 nbMode=mode;nbRich.hidden=mode!=='rich';nbRaw.hidden=mode!=='text';$('nbRichTools').hidden=mode!=='rich';
 $('nbRichTab').setAttribute('aria-pressed',String(mode==='rich'));$('nbTextTab').setAttribute('aria-pressed',String(mode==='text'));
}
$('nbRichTab').onclick=()=>nbSwitchMode('rich');$('nbTextTab').onclick=()=>nbSwitchMode('text');
nbRich.addEventListener('input',nbSyncRich);nbRaw.addEventListener('input',()=>{nbRawDirty=true;});
nbRich.addEventListener('paste',event=>{
 event.preventDefault();const html=event.clipboardData?.getData('text/html')??'',plain=event.clipboardData?.getData('text/plain')??'';
 if((html||plain).length>2000000){$('nbPasteStatus').textContent='Nội dung vượt giới hạn 2 MB.';return;}
 const fragment=html?cleanSpecHTML(html):document.createDocumentFragment();
 if(!html)for(const line of plain.split(/\r?\n/))fragment.append(el('div',line||'\u00a0'));
 const sel=window.getSelection(),range=sel?.rangeCount?sel.getRangeAt(0):null;
 if(range&&nbRich.contains(range.commonAncestorContainer)){range.deleteContents();const last=fragment.lastChild;range.insertNode(fragment);if(last){range.setStartAfter(last);range.collapse(true);sel.removeAllRanges();sel.addRange(range);}}
 else nbRich.append(fragment);
 nbSyncRich();$('nbPasteStatus').textContent=html?'Đã dán tài liệu có định dạng · '+nbRich.querySelectorAll('table').length+' bảng':'Đã dán văn bản';
});
$('nbRichTools').querySelectorAll('[data-format]').forEach(b=>{b.onmousedown=e=>e.preventDefault();b.onclick=()=>{nbRich.focus();document.execCommand(b.dataset.format,false,b.dataset.value??null);nbSyncRich();};});
$('nbExpand').onclick=()=>$('nbEditorWrap').classList.toggle('expanded');
document.addEventListener('keydown',e=>{if(e.key==='Escape')$('nbEditorWrap').classList.remove('expanded');});
function nbSourceHTML(){if(nbMode==='rich')nbSyncRich();if(nbRawDirty)return null;const clean=document.createElement('div');clean.append(cleanSpecHTML(nbRich.innerHTML));return clean.innerHTML||null;}
function nbResetEditor(){nbRich.replaceChildren();nbRaw.value='';nbRawDirty=false;nbSwitchMode('rich');$('nbEditorWrap').classList.remove('expanded');$('nbPasteStatus').textContent='Giữ bảng, tiêu đề và định dạng';}

const nbKey='jsai.notebooks.v1';
const nbId=()=>root.crypto?.randomUUID?.()??'nb-'+Date.now()+'-'+Math.random().toString(36).slice(2);
let notebooks=[],nbActive=null,nbPreviewId=null;
try{const saved=JSON.parse(localStorage.getItem(nbKey)||'null');if(Array.isArray(saved?.notebooks)){notebooks=saved.notebooks.filter(n=>Array.isArray(n.sources)&&Array.isArray(n.notes)&&Array.isArray(n.messages));nbActive=saved.active;}}catch{}
const newNotebook=title=>({id:nbId(),title,sources:[],notes:[],messages:[],memory:{version:1,contexts:{},turnCount:0}});
if(!notebooks.length){const n=newNotebook('Notebook kiểm thử');notebooks.push(n);nbActive=n.id;}
const activeNotebook=()=>notebooks.find(n=>n.id===nbActive)??notebooks[0];
function nbSave(){try{localStorage.setItem(nbKey,JSON.stringify({active:nbActive,notebooks}));$('nbStatus').textContent='Đã lưu local';}catch{$('nbStatus').textContent='Bộ nhớ trình duyệt đầy hoặc bị chặn. Hãy Export notebook.';}}
function nbShowSource(id,range){
 const s=activeNotebook().sources.find(x=>x.id===id);if(!s){$('nbStatus').textContent='Nguồn đã bị xóa.';return;}
 if(range?.revision&&range.revision!==QA5.specRevision(s.text)){$('nbStatus').textContent='Nguồn đã đổi phiên bản; hãy hỏi lại để cập nhật trích dẫn.';return;}
 nbPreviewId=id;$('nbPreview').hidden=false;$('nbPreview').open=true;$('nbPreviewTitle').textContent=s.title+(range?(range.pointer?' · '+range.pointer:' · dòng '+range.start+'–'+range.end):'');
 const rich=$('nbPreviewRich'),raw=$('nbPreviewText');rich.replaceChildren();rich.hidden=!!range||!s.richHTML;raw.hidden=!rich.hidden;if(!rich.hidden)rich.append(cleanSpecHTML(s.richHTML));
 $('nbPreviewText').textContent=range?.pointer?s.text:range?s.text.split(/\r?\n/).slice(range.start-1,range.end).map((line,i)=>(range.start+i)+'  '+line).join('\n'):s.text;
}
function nbNote(text){activeNotebook().notes.unshift({id:nbId(),text:String(text).slice(0,40000)});nbSave();nbRender();}
function nbRender(){
 const n=activeNotebook();nbActive=n.id;
 if(nbGraph&&nbGraph.scope!==QA5.notebookScope(n.sources)){$('nbGraphPanel').hidden=true;nbGraph=null;nbGraphSVG=null;}
 const ctx=n.memory?.contexts?.[QA5.notebookScope(n.sources)];$('nbMemoryStatus').textContent=(ctx?.turns.length??0)+' lượt trong ngữ cảnh hiện tại · '+(n.memory?.turnCount??0)+' lượt đã xử lý';$('nbMemoryFocus').textContent=ctx?.focus?'Chủ đề: '+ctx.focus:'Chưa có chủ đề ghi nhớ';
 const facts=QA5.notebookMemoryFacts(n);$('nbReviewedCount').textContent=facts.length+' kết quả đã duyệt còn hiệu lực';$('nbReviewedList').replaceChildren(...facts.map(f=>el('p',f.question,'muted')));
 $('nbSelect').replaceChildren(...notebooks.map(x=>new Option(x.title,x.id)));$('nbSelect').value=n.id;
 $('nbSourceCount').textContent=n.sources.filter(s=>s.enabled!==false).length+'/'+n.sources.length;
 $('nbSources').replaceChildren(...n.sources.map(s=>{
  const row=el('div',null,'nb-source'),check=el('input');check.type='checkbox';check.checked=s.enabled!==false;check.setAttribute('aria-label','Chọn nguồn '+s.title);check.onchange=()=>{s.enabled=check.checked;nbSave();nbRender();};
  const info=el('div');info.append(el('strong',s.title),el('small',s.text.length.toLocaleString('vi-VN')+' ký tự'));
  const view=el('button','Xem'),remove=el('button','×');view.onclick=()=>nbShowSource(s.id);remove.onclick=()=>{if(!confirm('Xóa nguồn '+s.title+'?'))return;n.sources=n.sources.filter(x=>x.id!==s.id);$('nbPreview').hidden=true;nbSave();nbRender();};
  row.append(check,info,view,remove);return row;
 }));
 const log=$('nbMessages');log.replaceChildren();
 if(!n.messages.length)log.append(el('p','Thêm nguồn tài liệu rồi đặt câu hỏi. Notebook chỉ trích xuất từ các nguồn bạn chọn.','muted'));
 for(const m of n.messages){
  const user=el('div',m.question,'nb-msg user'),answer=el('div',null,'nb-msg assistant');
  answer.append(el('div','✦ Notebook AI','nb-msg-label'),el('div',m.answer));
  if(m.citations?.length){const refs=el('div',null,'nb-citations');m.citations.forEach((c,i)=>{const b=el('button','['+(i+1)+'] '+c.title+' · '+(c.pointer??c.start));b.onclick=()=>nbShowSource(c.sourceId,c);refs.append(b);});answer.append(refs);}
  const save=el('button','Lưu ghi chú');save.onclick=()=>nbNote(m.answer+'\n\nNguồn: '+(m.citations??[]).map(c=>c.title+' '+(c.pointer??('dòng '+c.start))).join('; '));const actions=el('div',null,'nb-review-actions');actions.append(save);if(m.plan?.length)answer.append(el('div','Research Agent: '+m.plan.join(' → '),'nb-plan'));
 if(m.citations?.length){const approve=el('button','✓ Duyệt & ghi nhớ'),reject=el('button','Bỏ duyệt');approve.onclick=()=>{if(!QA5.notebookMemoryReview(n,m,true)){$('nbStatus').textContent='Nguồn không còn cùng phiên bản hoặc thiếu căn cứ.';return;}nbSave();nbRender();};reject.onclick=()=>{if(QA5.notebookMemoryReview(n,m,false)){nbSave();nbRender();}};actions.append(approve,reject);}answer.append(actions);log.append(user,answer);
 }log.scrollTop=log.scrollHeight;
 $('nbNotes').replaceChildren(...n.notes.map(note=>{
  const row=el('div',null,'nb-note'),area=el('textarea');area.value=note.text;area.setAttribute('aria-label','Ghi chú');area.onchange=()=>{note.text=area.value;nbSave();};
  const del=el('button','Xóa ghi chú');del.onclick=()=>{n.notes=n.notes.filter(x=>x.id!==note.id);nbSave();nbRender();};row.append(area,del);return row;
 }));
}
function nbAddSource(title,text,richHTML=null){
 const n=activeNotebook();if(!text.trim())throw Error('Nguồn chưa có nội dung.');
 if(text.length>500000||(richHTML?.length??0)>2000000)throw Error('Nguồn vượt giới hạn nội dung.');
 if(n.sources.length>=30)throw Error('Mỗi notebook tối đa 30 nguồn.');
 n.sources.push({id:nbId(),title:title.trim()||'Nguồn '+(n.sources.length+1),text,richHTML,enabled:true});
 nbSave();nbRender();
}

let nbGraph=null,nbGraphSVG=null;
function nbPaintGraph(g){
 nbGraph=g;$('nbGraphPanel').hidden=false;const canvas=$('nbGraphCanvas');canvas.replaceChildren();
 const nodes=g.nodes.slice(0,100),positions=new Map(),columns=['source','api','field','rule'];
 const buckets=columns.map(type=>nodes.filter(n=>n.type===type));
 const width=1060,height=Math.max(200,...buckets.map(b=>b.length*58+50));
 const svg=svgEl('svg',{xmlns:svgNS,viewBox:'0 0 '+width+' '+height,width,height,role:'img','aria-label':'Notebook knowledge map'});
 for(const [i,b] of buckets.entries())b.forEach((n,j)=>positions.set(n.id,{x:135+i*260,y:40+j*58,n}));
 for(const edge of g.edges){const a=positions.get(edge.from),b=positions.get(edge.to);if(!a||!b)continue;svg.append(svgEl('path',{d:'M '+a.x+' '+a.y+' C '+((a.x+b.x)/2)+' '+a.y+' '+((a.x+b.x)/2)+' '+b.y+' '+b.x+' '+b.y,fill:'none',stroke:edge.relation==='possible dependency'?'#b7791f':'#94a3b8','stroke-width':1.1,...(edge.relation==='possible dependency'?{'stroke-dasharray':'5 4'}:{})}));}
 for(const {x,y,n} of positions.values()){
  const item=svgEl('g',{tabindex:0,role:'button','aria-label':n.label});item.append(svgEl('rect',{x:x-115,y:y-20,width:230,height:40,rx:8,fill:n.type==='source'?'#ede9fe':n.type==='rule'?'#fff5db':'#edf3ff',stroke:'#94a3b8'}),svgEl('text',{x,y:y+4,'text-anchor':'middle','font-size':12,'font-family':'system-ui',fill:'#172b4d'},String(n.label).slice(0,33)),svgEl('title',{},n.label));
  const inspect=()=>{$('nbGraphInfo').textContent=n.label+' · '+g.edges.filter(e=>e.from===n.id||e.to===n.id).map(e=>e.relation).join(', ');if(n.evidence?.sourceId)nbShowSource(n.evidence.sourceId,n.evidence.start||n.evidence.pointer?n.evidence:undefined);};item.onclick=inspect;item.onkeydown=e=>{if(e.key==='Enter')inspect();};svg.append(item);
 }
 canvas.append(svg);nbGraphSVG=svg;$('nbGraphInfo').textContent='Hiển thị '+nodes.length+'/'+g.nodes.length+' node; nét đứt là giả thuyết phụ thuộc. JSON chứa toàn bộ đồ thị.';
}
$('nbGraphExport').onclick=()=>{if(nbGraphSVG)download('notebook-mindmap.svg',new XMLSerializer().serializeToString(nbGraphSVG),'image/svg+xml');};
$('nbGraphJSON').onclick=()=>{if(nbGraph)download('notebook-knowledge-graph.json',JSON.stringify(nbGraph,null,2));};
$('nbGraphFull').onclick=()=>$('nbGraphPanel').classList.toggle('full');
document.addEventListener('keydown',e=>{if(e.key==='Escape')$('nbGraphPanel').classList.remove('full');});

function nbAsk(question){
 const n=activeNotebook(),q=question.trim();if(!q)return;
 const reply=QA5.notebookResearchAgent(n,q,ai);if(reply.graph)nbPaintGraph(reply.graph);n.messages.push({question:q,...reply});n.messages=n.messages.slice(-40);$('nbQuestion').value='';nbSave();nbRender();
}
function nbSingleSource(){const list=activeNotebook().sources.filter(s=>s.enabled!==false);if(list.length!==1)throw Error('Chọn đúng một nguồn để sinh testcase hoặc sơ đồ; không trộn các API khác nhau.');return list[0];}
function nbWorkspace(source,action){
 if(rows.some(r=>r.yesNo)&&!confirm('Thay đặc tả đang kiểm thử?'))return;
 setSpecValue(source.text,source.richHTML);document.querySelector('[data-tab="workspace"]').click();
 if(action==='testcases')run();else if(action==='diagram'){$('drawLogic').click();$('logicPanel').scrollIntoView({block:'start'});}
}
$('nbSelect').onchange=()=>{nbActive=$('nbSelect').value;$('nbPreview').hidden=true;nbSave();nbRender();};
$('nbNew').onclick=()=>{const title=prompt('Tên notebook','Notebook mới');if(!title?.trim())return;const n=newNotebook(title.trim());notebooks.push(n);nbActive=n.id;$('nbPreview').hidden=true;nbSave();nbRender();};
$('nbRename').onclick=()=>{const n=activeNotebook(),title=prompt('Tên notebook',n.title);if(title?.trim()){n.title=title.trim();nbSave();nbRender();}};
$('nbDelete').onclick=()=>{if(!confirm('Xóa notebook và nguồn, ghi chú của nó?'))return;notebooks=notebooks.filter(n=>n.id!==nbActive);if(!notebooks.length)notebooks.push(newNotebook('Notebook kiểm thử'));nbActive=notebooks[0].id;$('nbPreview').hidden=true;nbSave();nbRender();};
$('nbAdd').onclick=()=>{$('nbAddForm').hidden=!$('nbAddForm').hidden;};
$('nbSaveSource').onclick=work('nbStatus',()=>{const richHTML=nbSourceHTML();nbAddSource($('nbSourceTitle').value,nbRaw.value,richHTML);$('nbSourceTitle').value='';nbResetEditor();$('nbAddForm').hidden=true;});
$('nbImport').onclick=()=>$('nbFiles').click();
$('nbFiles').onchange=work('nbStatus',async e=>{const files=[...e.target.files];for(const file of files){if(file.size>1000000)throw Error('File quá lớn: '+file.name);nbAddSource(file.name,await file.text());}e.target.value='';});
$('nbCurrent').onclick=work('nbStatus',()=>nbAddSource('Spec Workspace',specRaw.value,specMode==='rich'?specRich.innerHTML:null));
$('nbUseSource').onclick=()=>{const s=activeNotebook().sources.find(s=>s.id===nbPreviewId);if(s)nbWorkspace(s);};
$('nbAsk').onclick=()=>nbAsk($('nbQuestion').value);
$('nbQuestion').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();nbAsk($('nbQuestion').value);}};
document.querySelectorAll('[data-nb-prompt]').forEach(b=>b.onclick=()=>nbAsk(b.dataset.nbPrompt));
document.querySelectorAll('[data-nb-output]').forEach(b=>b.onclick=work('nbStatus',()=>{
 const action=b.dataset.nbOutput;
 if(action==='summary'){nbAsk('Tóm tắt tài liệu');return;}
 if(action==='mindmap'){nbAsk('Vẽ mind map');return;}
 if(action==='decisions'){nbAsk('Tìm mâu thuẫn và câu hỏi cho BA');return;}
 if(action==='requirements'){
  const parts=[];for(const s of activeNotebook().sources.filter(s=>s.enabled!==false)){try{const m=ai.analyzeSpec(s.text);parts.push(s.title+'\n'+m.fields.map(f=>f.location+' · '+f.name+' · '+(f.type??'?')+' · '+(f.required?'Required':'Optional/unknown')+' · '+shownSource(f.source)).join('\n')+'\n'+m.businessRules.map(r=>r.text+' · '+shownSource(r.source)).join('\n'));}catch(e){parts.push(s.title+': '+e.message);}}
  if(!parts.length)throw Error('Chọn nguồn trước.');nbNote(parts.join('\n\n'));return;
 }
 nbWorkspace(nbSingleSource(),action);
}));
$('nbMemoryClear').onclick=()=>{if(!confirm('Xóa bộ nhớ và hội thoại của notebook này? Nguồn và ghi chú vẫn giữ nguyên.'))return;const n=activeNotebook();n.memory={version:1,contexts:{},turnCount:0};n.messages=[];nbSave();nbRender();};
$('nbMemoryExport').onclick=()=>download('notebook-memory.json',JSON.stringify(activeNotebook().memory??{},null,2));
$('nbNoteAdd').onclick=()=>nbNote('');
$('nbExport').onclick=()=>download('jsai-notebook.json',JSON.stringify(activeNotebook(),null,2));
nbRender();


const datasetKey='jsai.training.dataset.v1';
let trainingDataset=new QA5.TrainingDataset(root.QA5_TRAINING_DEFAULT);
try{const saved=localStorage.getItem(datasetKey);if(saved)trainingDataset.replace(JSON.parse(saved));}catch{}
ai.trainingDataset=trainingDataset;
function renderDataset(){
 const stats=trainingDataset.stats;$('datasetStats').textContent=stats.modules+' module · '+stats.records+' scenario · '+stats.utterances+' câu mẫu · '+stats.active+' câu active';
 $('datasetRecords').replaceChildren(...trainingDataset.pack.modules.flatMap(m=>m.records).map(r=>{
  const line=el('div',null,'row');line.append(el('span',r.id+' · '+r.intent+' · '+r.reviewStatus));if(r.reviewStatus==='pending'){const approve=el('button','Duyệt'),reject=el('button','Từ chối');approve.onclick=work('datasetStatus',()=>{trainingDataset.review(r.id,'approved');saveDataset();});reject.onclick=work('datasetStatus',()=>{trainingDataset.review(r.id,'rejected');saveDataset();});line.append(approve,reject);}return line;
 }));
}
function saveDataset(){localStorage.setItem(datasetKey,JSON.stringify(trainingDataset.export()));renderDataset();}
$('datasetImport').onclick=()=>$('datasetFile').click();
$('datasetFile').onchange=work('datasetStatus',async e=>{const file=e.target.files[0];if(!file)return;if(file.size>2000000)throw Error('File quá lớn.');trainingDataset.import(JSON.parse(await file.text()));saveDataset();e.target.value='';notify('datasetStatus','Đã nhập ở trạng thái pending.');});
$('datasetExport').onclick=()=>download('jsai-training-dataset.json',JSON.stringify(trainingDataset.export(),null,2));
$('datasetReset').onclick=()=>{if(confirm('Khôi phục dataset mặc định?')){trainingDataset.replace(root.QA5_TRAINING_DEFAULT);saveDataset();}};
renderDataset();

async function initialize(){
 setSpecValue(sample);
 try{
  const local=await database.load();
  if(local.knowledge){
   ai.loadCheckpoint(local.knowledge);
   if(Array.isArray(local.learning))for(const checkpoint of local.learning.slice(-5))ai.checkpoints.set(checkpoint.version,checkpoint);
  }
  let draft=local.testcases;
  if(!draft){try{draft=JSON.parse(localStorage.getItem(storageKey+'.draft')??'null');}catch{}}
  if(draft?.spec&&draft.result?.testcases){
   setSpecValue(draft.spec,draft.richHTML);result=draft.result;analyzed=result.model;ai.lastSpec=draft.spec;ai.lastResult=result;
   showResult();notify('status','Đã khôi phục bảng testcase từ dữ liệu local.');return;
  }
 }catch(error){notify('knowledgeStatus','Dùng bản lưu dự phòng nếu IndexedDB không khả dụng.');}
 try{run();}catch(error){notify('status',error.message,true);refreshViews();}
}
initialize();
})(globalThis);
