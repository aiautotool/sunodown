const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
for(const file of ['src/document','src/knowledge','src/reasoning','knowledge/default','src/chat','src/catalog','src/business-logic','src/query','src/intelligence','src/engine'])require('../'+file);
const AI=globalThis.TestcaseAI;
const QA=globalThis.QA5;
const transfer=fs.readFileSync(path.join(__dirname,'../transfer-regression.md'),'utf8');
const holdout=require('../benchmark/holdout.json');

test('held-out Markdown, TSV, OpenAPI and Swagger preserve field source and optional semantics',()=>{
 const ai=new AI();
 const b=ai.benchmark(holdout);
 assert.equal(b.fieldPrecision,1);
 assert.equal(b.fieldRecall,1);
 assert.equal(b.requiredAccuracy,1);
 assert.equal(b.optionalViolations,0);
 assert.equal(b.boundaryRecall,1);
 assert.equal(b.expectedFragmentRecall,1);
 assert.equal(b.retrievalAt3,1);
});

test('transfer values and linked expressions use the current spec',()=>{
 const ai=new AI(), r=ai.generate(transfer);
 const values=r.testcases.map(c=>c.expected).join('\n');
 for(const expected of ['fee = 3000; totalAmount = 502999','fee = 5000; totalAmount = 505000','fee = 5000; totalAmount = 505001',
  'Số dư khả dụng dưới ngưỡng 505000','HTTP 400, code = INVALID_AMOUNT','HTTP 409'])assert(values.includes(expected),expected);
 const required=r.model.fields.filter(f=>f.required===true);
 assert(required.every(f=>f.source.line>0));
 assert(!r.testcases.some(c=>r.model.fields.some(f=>f.id===c.requirementId&&!f.required)));
 const output=new Set(r.model.fields.filter(f=>f.location.startsWith('response')).map(f=>f.id));
 assert(!r.testcases.some(c=>output.has(c.requirementId)&&c.steps.some(s=>/đặt response|bỏ response/i.test(s))));
 assert.equal(r.coverage.covered,r.coverage.total);
 assert(QA.traverse(r.graph,'entity:amount').some(n=>n.id==='entity:totalAmount'));
 assert(r.testcases.every(c=>c.yesNo===''));
});

test('safe expression interpreter rejects executable text and unknown operators',()=>{
 assert.equal(QA.evaluate({operator:'subtract',operands:['maximum',1]},{maximum:5}),4);
 assert.throws(()=>QA.evaluate({operator:'constructor',operands:[0,1]},{}));
 assert.throws(()=>QA.evaluate('globalThis.alert()'));
 assert.throws(()=>QA.evaluate({operator:'divide',operands:[1,0]},{}));
});

test('conditional optional only generates a rule scenario',()=>{
 const ai=new AI();
 const r=ai.generate('## Request Body\n|Field|Type|Required|Description|\n|---|---|---|---|\n|pickupPointId|String|No|Location|\n## Business Rules\nBR01. Nếu mode = PICKUP thì pickupPointId bắt buộc.');
 assert.equal(r.testcases.length,2);
 assert(r.testcases.every(c=>c.type==='conditional'&&c.requirementId===r.model.businessRules[0].id));
 assert.equal(r.model.fields[0].required,false);
});

test('feedback stays outside retrieval until approved; No is not a quality decision',()=>{
 const ai=new AI(), spec='Phiếu hiệu chuẩn chỉ được kết sổ sau khi bộ phận đo lường xác nhận lần hai.';
 assert.throws(()=>ai.learn({quality:'No'}));
 const testcase={title:'Kết sổ sau xác nhận',type:'workflow',steps:['Xác nhận hai lần và thử kết sổ.'],expected:'Phiếu được kết sổ.'};
 const review=ai.learn({quality:'correction',requirement:spec,testcase});
 assert.equal(ai.knowledge.entries.get(review.entryId).reviewStatus,'pending');
 assert.equal(ai.generate(spec).testcases.length,0);
 ai.reviewKnowledge(review.entryId,'approved');
 const reviewed=ai.generate(spec).testcases[0];
 assert.equal(reviewed.expected,testcase.expected);
 assert.equal(reviewed.source,'reviewed-case');
 const saved=ai.saveCheckpoint();
 const restored=new AI([]);
 restored.loadCheckpoint(saved);
 assert.equal(restored.generate(spec).testcases[0].expected,testcase.expected);
 const broken=structuredClone(saved);broken.model.counts.workflow.total++;
 assert.throws(()=>restored.loadCheckpoint(broken),/khớp/);
 ai.rollback(1);
 assert.equal(ai.generate(spec).testcases.length,0);
});

test('strict source verification rejects invented HTTP and code',()=>{
 const ai=new AI(), result=ai.generate(transfer);
 const first=result.testcases[0];
 const bad=[{...first,expected:'HTTP 418.'},{...first,expected:'code = INVENTED_CODE.'}];
 const verified=ai.validateTestcases(bad,transfer);
 assert.equal(verified.cases.length,0);
 assert.equal(verified.warnings.length,2);
});

test('checkpoint IDs preserve content; corrupt duplicate import is atomic',()=>{
 const ai=new AI([]);
 const entry={id:'same',spec:'Example',testcases:[{title:'a',steps:['b'],expected:'c'}]};
 assert.throws(()=>ai.importKnowledge([entry,{...entry,spec:'conflict'}]),/Trùng ID/);
 assert.equal(ai.knowledge.entries.size,0);
 ai.importKnowledge([entry]);
 assert.equal(ai.importKnowledge([entry]).added,0);
});

test('agent selection and limited output preserve breadth',()=>{
 const ai=new AI();
 const result=ai.generate(transfer,{maxCases:7,includeSuggestions:false});
 assert.equal(result.coverage.covered,7);
 assert(ai.orchestrator.history.some(record=>record.agent==='critic'));
 const info=ai.callAgent('boundary-agent','analyze',{field:{type:'number',minimum:0,maximum:1}});
 assert.deepEqual(info.result.values,[0,1]);
 assert(info.result.warning.includes('step'));
 assert.deepEqual(Object.keys(JSON.parse(ai.exportTestcases('json'))[0]),['stt','description','expected','yesNo']);
});

test('untrusted external provider is disabled unless explicitly permitted',async()=>{
 const ai=new AI();
 let calls=0;
 ai.registerAgentProvider({id:'fixture',execute:(_,data)=>{calls++;return data;}});
 await assert.rejects(ai.callProvider('fixture','test',{data:{text:'test'}}),/chấp thuận/);
 assert.equal(calls,0);
 const result=await ai.callProvider('fixture','test',{data:{text:'test'},allowExternalCalls:true});
 assert.equal(result.reviewStatus,'pending');
});

test('chat answers natural questions from the current spec with source references',()=>{
 const ai=new AI();
 const lookup=q=>ai.ask(q,{spec:transfer});
 const expiry=lookup('Giao dịch hết hạn sau bao lâu?');
 assert.match(expiry.answer,/300 giây/);
 assert(expiry.sources.includes('Dòng 67'));
 const fee=lookup('Phí chuyển tiền tính thế nào?');
 for(const amount of ['0 VND','3.000','5.000'])assert(fee.answer.includes(amount));
 assert(!fee.answer.includes('Hạn mức chuyển tiền'));
 const duplication=lookup('Gửi lại cùng X-Request-ID thì sao?');
 assert.match(duplication.answer,/HTTP 409/);
 assert.match(duplication.answer,/HTTP 201/);
 assert.match(lookup('description có bắt buộc không?').answer,/description .*không bắt buộc/);
 assert.match(lookup('Còn kiểu dữ liệu thì sao?').answer,/description .*string/);
 assert.match(lookup('Khi nào bị DUPLICATE_REQUEST?').answer,/HTTP 409/);
 assert.match(lookup('Endpoint là gì?').answer,/POST \/api\/v1\/transfer\/submit/);
 assert.match(lookup('Nhiệt độ ở Hà Nội thế nào?').answer,/chưa tìm thấy/i);
 const other='## Business Rules\nBR01. Giao dịch hết hạn sau 60 giây và không còn được phép xác nhận.';
 const changed=ai.ask('Bao lâu thì hết hạn?',{spec:other});
 assert.match(changed.answer,/60 giây/);
 assert(!changed.answer.includes('300'));
});

test('main pack indexes all sections, 107 rules, 8 techniques and invokes the configured pipeline',()=>{
 const ai=new AI();
 assert.equal(ai.catalog.pack.testDesign.rules.length,107);
 assert.equal(ai.catalog.pack.testDesign.techniques.length,8);
 const sections=new Set([...ai.catalog.documents.values()].map(d=>d.record.section.split('.')[0]));
 for(const section of ['chat','metadata','semantic','testDesign','apiKnowledge','businessDomains','reasoning','coverage','learning','agents','examples'])assert(sections.has(section));
 const inline=ai.generate(ai.catalog.pack.examples[0].spec);
 assert.deepEqual(inline.testcases.filter(c=>c.type==='boundary').map(c=>c.data),[99,100,101,499,500,501]);
 assert(inline.testcases.some(c=>c.knowledgeRuleIds.includes('QA-0026')));
 assert(inline.testcases.some(c=>c.knowledgeRuleIds.includes('QA-0001')));
 assert.deepEqual(ai.orchestrator.history.map(a=>a.agent),ai.catalog.pack.agents.pipeline.map(a=>a.id));
 const unknown=ai.generate(ai.catalog.pack.examples[2].spec);
 assert(unknown.testcases.some(c=>c.expected.startsWith('TBD')&&c.knowledgeRuleIds.length));
 assert.equal(unknown.coverage.covered,0);
 assert(unknown.coverage.gaps.length);
});

test('logical rules preserve Boolean operators, exception and separate branches',()=>{
 const ai=new AI();
 const spec='## Business Rules\nBR01. Nếu (type = INTERNATIONAL hoặc vip = true) và NOT (blocked = true) thì currency bắt buộc, trừ khi region = LOCAL.\nBR02. If amount >= 20 and vip = true then waived, else standard fee.';
 const r=ai.generate(spec);
 const [first,second]=r.model.businessRules;
 assert.equal(QA.evaluateCondition(first.logic.condition,{type:'DOMESTIC',vip:true,blocked:false}),true);
 assert.equal(QA.evaluateCondition(first.logic.condition,{type:'INTERNATIONAL',vip:true,blocked:true}),false);
 assert.equal(QA.evaluateCondition(first.logic.unless,{region:'LOCAL'}),true);
 assert(r.testcases.some(c=>c.requirementId===first.id&&c.title.includes('Thiếu currency')));
 assert(r.testcases.some(c=>c.requirementId===first.id&&c.expected.startsWith('TBD')));
 assert(r.testcases.some(c=>c.requirementId===second.id&&c.expected==='standard fee'));
});

test('pack import, legacy chat merge, edit review and rollback preserve versions',async()=>{
 const ai=new AI(), version=ai.knowledge.version;
 const pack=QA.clone(ai.catalog.pack);
 pack.schemaVersion=2;pack.metadata.knowledgeVersion='2.1-test';
 await ai.importTrainingData([pack,{schemaVersion:1,chat:{intents:{route:['điểm gọi dịch vụ']}}}]);
 assert.equal(ai.catalog.pack.metadata.knowledgeVersion,'2.1-test');
 assert.match(ai.ask('điểm gọi dịch vụ',{spec:transfer}).answer,/POST/);
 const record=ai.editCatalogRecord({id:'LOCAL-001',name:'Runbook',text:'Archive recovery can be checked against recovery logs.',domain:'reporting'});
 assert(!ai.catalog.retrieve(record.text).some(hit=>hit.record.id===record.id));
 ai.reviewCatalogRecord(record.id,'approved');
 assert(ai.catalog.retrieve(record.text).some(hit=>hit.record.id===record.id&&hit.exact));
 const restored=new AI();
 restored.loadCheckpoint(ai.exportTrainingData());
 assert.equal(restored.catalog.pack.metadata.knowledgeVersion,'2.1-test');
 ai.rollback(version);
 assert.equal(ai.catalog.pack.metadata.knowledgeVersion,'2.0.0');
});

test('multipart chat uses current document, and coverage detects gaps under a limit',()=>{
 const ai=new AI();
 const answer=ai.ask('Endpoint la gi? Giao dich het han sau bao lau?',{spec:transfer});
 assert.match(answer.answer,/POST.*transfer/);
 assert.match(answer.answer,/300 giây/);
 const small=ai.generate(transfer,{maxCases:2});
 assert(small.coverage.gaps.some(g=>g.kind==='boundary'));
 assert(small.coverage.gaps.some(g=>g.kind==='negative'));
});

test('reviewed rule edit changes active catalog only after review',()=>{
 const ai=new AI();
 const old=ai.catalog.pack.testDesign.rules.find(r=>r.id==='QA-0065');
 const edited=ai.editCatalogRecord({id:old.id,text:JSON.stringify({...old,scenario:'Phát lại payload theo chính sách replay của đặc tả.'})});
 assert.equal(ai.catalog.pack.testDesign.rules.find(r=>r.id===old.id).scenario,old.scenario);
 ai.reviewCatalogRecord(edited.id,'approved');
 assert.match(ai.catalog.pack.testDesign.rules.find(r=>r.id===old.id).scenario,/Phát lại payload/);
 assert.equal(ai.catalog.pack.testDesign.rules.length,107);
});

test('pairwise uses declared enums and exclusions; risk uses confirmed input only',()=>{
 const ai=new AI();
 const fields=[{name:'mode',enum:['A','B']},{name:'route',enum:['IN','OUT']},{name:'sync',enum:['ON','OFF']}];
 const spec={input:fields.map(f=>({...f,type:'string',required:true})),testDesign:{
  pairwise:{parameters:fields.map(f=>({name:f.name,values:f.enum})),exclude:[{mode:'B',route:'OUT'}]},
  risks:{F2:{impact:4,likelihood:3}},
 }};
 const r=ai.generate(spec), pairs=r.testcases.filter(c=>c.techniqueId==='pairwise');
 assert(pairs.length);
 assert(pairs.every(c=>c.expected.startsWith('TBD')&&!(c.testData.mode==='B'&&c.testData.route==='OUT')));
 assert(r.testcases.some(c=>c.techniqueId==='risk_based'&&c.riskScore===12));
});

test('cross-field comparator creates one passing and one failing case',()=>{
 const ai=new AI();
 const r=ai.generate({input:[{name:'startDate',type:'string',format:'date',required:true},
  {name:'endDate',type:'string',format:'date',required:true}],businessRules:['endDate must be greater than startDate.']});
 assert(r.model.businessRules[0].logic.cross);
 const cases=r.testcases.filter(c=>c.requirementId===r.model.businessRules[0].id);
 assert(cases.some(c=>c.expected.startsWith('Vi phạm')));
 assert(cases.some(c=>c.expected.startsWith('Đạt')));
});

test('verb and success status remain available for operations without response fields',()=>{
 const ai=new AI();
 const spec={openapi:'3.0.3',paths:{'/items/{id}':{delete:{responses:{204:{description:'Deleted'}}}}}};
 assert.match(ai.ask('Endpoint là gì?',{spec}).answer,/DELETE \/items\/\{id\}/);
 assert.match(ai.ask('Mã thành công là gì?',{spec}).answer,/HTTP 204/);
});

test('Rovo query analysis distinguishes missing, null and numeric violations with context',()=>{
 const ai=new AI();
 const q=text=>ai.ask(text,{spec:transfer});
 const combined=q('Trường amount có bắt buộc không và nếu truyền âm thì sao?');
 assert.match(combined.answer,/bắt buộc/);
 assert.match(combined.answer,/amount = -1 vi phạm/);
 assert.match(q('Nếu bỏ trường đó thì sao?').answer,/vi phạm yêu cầu bắt buộc/);
 assert.match(q('Nếu truyền null thì sao?').answer,/null/);
 assert.match(q('amout có bắt buộc không?').answer,/amount/);
 assert.equal(ai.lastQuery.method,'fuzzy');
 assert.doesNotMatch(combined.answer,/HTTP 400/);
});

test('hybrid catalog ranking and approved intent reload work offline',()=>{
 const ai=new AI();
 const hit=ai.catalog.retrieve('idempotency replay').find(row=>row.record.id==='QA-0065');
 assert(hit?.cosine>0);
 assert(hit?.bm25>0);
 ai.approveIntent('Cho xem đầu vào cụ thể','fields');
 ai.approveIntent('Tóm lược mục tiêu công việc','overview');
 assert.equal(ai.intentModel.predict('đầu vào cụ thể')[0].intent,'fields');
 const restored=new AI();
 restored.loadCheckpoint(ai.saveCheckpoint());
 assert.equal(restored.intentModel.predict('Cho xem đầu vào cụ thể')[0].intent,'fields');
 assert.throws(()=>restored.approveIntent('Cho xem đầu vào cụ thể','overview'),/nhãn khác/);
 assert(restored.exportDomain('banking').catalogRecords.length);
});

test('shortest path respects link direction and traversal limit',()=>{
 const ai=new AI();
 const path=ai.findKnowledgePath(transfer,'entity:amount','entity:totalAmount');
 assert(path?.edges.length);
 assert.equal(ai.findKnowledgePath(transfer,'entity:amount','entity:totalAmount',0),null);
});

test('verified JSON rules derive facts, preserve conflicts and ignore unreviewed rules',()=>{
 const ai=new AI(),rules=[
  {id:'finish',status:'verified',conditions:{path:'allowed',operator:'eq',value:true},conclusions:[{path:'result',value:'accepted'}]},
  {id:'check',status:'verified',conditions:{path:'amount',operator:'gte',value:10},conclusions:[{path:'allowed',value:true},{path:'amount',value:0}]},
  {id:'draft',status:'pending',conditions:{path:'amount',operator:'exists'},conclusions:[{path:'invented',value:true}]},
 ];
 const spec={facts:{amount:20},reasoningRules:rules};
 const r=ai.analyzeSpec(spec);
 assert(r.inference.derived.some(f=>f.path==='result'&&f.source.pointer==='/reasoningRules/0'));
 assert(!r.inference.derived.some(f=>f.path==='invented'));
 assert.equal(r.inference.conflicts[0].current,20);
 assert.equal(ai.reason({action:'infer',goal:'result'},{facts:spec.facts,rules}).value,'accepted');
});

test('project knowledge cannot leak into an unrelated default catalog query',()=>{
 const ai=new AI();
 const row=ai.editCatalogRecord({id:'PROJECT-NOTE',name:'Scoped',text:'Project octopus retention',projectId:'octopus'});
 ai.reviewCatalogRecord(row.id,'approved');
 assert(!ai.catalog.retrieve(row.text).some(h=>h.record.id===row.id));
 assert(!ai.catalog.retrieve(row.text,{projectId:'other'}).some(h=>h.record.id===row.id));
 assert(ai.catalog.retrieve(row.text,{projectId:'octopus'}).some(h=>h.record.id===row.id));
});

test('BRD account-list tables preserve direction, stable IDs and error conditions',()=>{
 const ai=new AI(), spec=fs.readFileSync(path.join(__dirname,'fixtures/get-account-list.md'),'utf8');
 const r=ai.generate(spec);
 assert.equal(r.model.api.method,'POST');
 assert.equal(r.model.api.endpoint,'/api/v1/accounts/list');
 assert.equal(r.model.businessRules.filter(x=>x.id.startsWith('BR-')).length,68);
 assert.equal(r.model.businessRules.filter(x=>x.id.startsWith('AC-')).length,24);
 assert.equal(r.model.businessRules.filter(x=>x.id.startsWith('NFR-')).length,12);
 assert.equal(r.model.errorMappings.filter(x=>x.condition).length,28);
 const field=name=>r.model.fields.find(f=>f.name===name);
 assert.equal(field('data.accounts').location,'response.body');
 assert.equal(field('data.accounts[].interestRate').responseCondition,undefined);
 assert.equal(field('data.accounts[].balance').responseCondition.value,true);
 const responseCases=r.testcases.filter(c=>r.model.fields.some(f=>f.id===c.requirementId&&f.location.startsWith('response')));
 assert(responseCases.every(c=>!c.steps.some(step=>/khỏi request|^Đặt response/.test(step))));
 const positive=r.testcases.find(c=>c.title==='Chấp nhận customerId');
 assert.equal(positive.data,'0000000001');
 assert.equal(field('customerId').nullable,false);
});

test('BRD account-list generates concrete acceptance, priority and balance scenarios',()=>{
 const ai=new AI(), r=ai.generate(fs.readFileSync(path.join(__dirname,'fixtures/get-account-list.md'),'utf8'));
 const cases=new Map(r.testcases.map(c=>[c.requirementId,c]));
 assert.equal(r.testcases.filter(c=>c.requirementId.startsWith('AC-')).length,24);
 assert.match(cases.get('AC-006').expected,/422.*ACC011/);
 assert.match(cases.get('AC-014').expected,/ACC009/);
 assert.match(cases.get('AC-016').expected,/interestRate vẫn xuất hiện/);
 assert.match(cases.get('AC-017').expected,/HTTP 200.*Che tám chữ số/);
 assert.match(cases.get('AC-021').expected,/5 tài khoản.*totalPages = 3.*totalRecords = 205.*hasNext = false/);
 assert.match(cases.get('ERROR-ORDER-AUTH').expected,/401.*AUTH003/);
 assert.match(cases.get('CALC-ACC001').expected,/13950000/);
 assert.match(cases.get('CALC-ACC010').expected,/23000000/);
 assert(r.testcases.some(c=>c.title.includes('Thiếu X-Device-ID')&&c.steps.some(s=>s.includes('MOBILE'))));
});

test('BRD testcase prose includes concrete values and avoids redundant send steps',()=>{
 const ai=new AI(), r=ai.generate(fs.readFileSync(path.join(__dirname,'fixtures/get-account-list.md'),'utf8'));
 const cif=r.testcases.find(c=>c.title==='Chấp nhận customerId');
 assert.deepEqual(cif.steps,['Đặt customerId trong request body thành "0000000001". Gửi tới POST /api/v1/accounts/list với các phần còn lại hợp lệ.']);
 assert.match(cif.expected,/giữ nguyên số 0 ở đầu/);
 const keyword=r.testcases.find(c=>c.requirementId==='AC-023');
 assert.equal(keyword.steps.filter(s=>/^Gửi /.test(s)).length,1);
 assert(keyword.steps.some(s=>s.includes('"THANH TOÁN"')&&s.includes('"THANH TOAN"')));
});

test('preserves explicit outcomes and extracts executable acceptance-table assignments',()=>{
 const ai=new AI();
 const spec='POST /shipments\n## Request Body\n|Field|Type|Required|Description|\n|---|---|---|---|\n|enabled|Boolean|Yes|Flag|\n|count|Integer|Yes|Quantity|\n## Acceptance Criteria\n|Condition|Expected result|\n|---|---|\n|enabled = true AND count = 0|Đưa đơn vào hàng chờ xử lý.|\n|unknownField = true|Ghi thông báo nội bộ.|';
 const result=ai.generate(spec,{onlyExplicitExpected:true});
 assert.equal(result.testcases.length,1);
 const [c]=result.testcases;
 assert.equal(c.explicitExpected,'Đưa đơn vào hàng chờ xử lý.');
 assert.equal(c.expected,c.explicitExpected);
 assert(c.steps.includes('Đặt enabled = true.'));
 assert(c.steps.includes('Đặt count = 0.'));
 assert.match(c.evidence.text,/Đưa đơn vào hàng chờ xử lý/);
 assert(result.questions.some(q=>q.includes('Chưa ánh xạ')));
});

test('BRD cross-field rules derive three comparisons and keep error/fixture context',()=>{
 const ai=new AI(), spec=fs.readFileSync(path.join(__dirname,'fixtures/get-account-list.md'),'utf8');
 const r=ai.generate(spec);
 const balances=r.testcases.filter(c=>c.requirementId==='BR-025');
 const dates=r.testcases.filter(c=>c.requirementId==='BR-036');
 assert.equal(balances.length,3);
 assert.equal(dates.length,3);
 assert(balances.every(c=>c.testData.includeBalance===true&&c.testData.currencies.length===1));
 assert(balances.some(c=>c.testData.minBalance===c.testData.maxBalance&&c.expected.startsWith('Đạt')));
 assert(balances.some(c=>c.expected.includes('HTTP 422, code = ACC011')));
 assert(dates.some(c=>c.expected.includes('HTTP 422, code = ACC012')));
 assert(dates.every(c=>/^\d{4}-\d{2}-\d{2}$/.test(c.testData.openedFrom)));
 assert(r.coverage.matrix.find(row=>row.requirementId==='BR-046').testcaseIds.length);
 assert.equal(ai.generate(spec,{onlyExplicitExpected:true}).testcases.filter(c=>c.requirementId==='BR-025')[0].expected,
  'HTTP 422, code = ACC011. minBalance lớn hơn maxBalance.');
});

test('joins permissions, filters and account fixtures with isolated changes',()=>{
 const ai=new AI(),spec=fs.readFileSync(path.join(__dirname,'fixtures/get-account-list.md'),'utf8');
 const r=ai.generate(spec), joined=r.testcases.filter(c=>c.source==='composed-access-filter');
 assert.equal(joined.length,6);
 const byId=new Map(joined.map(c=>[c.requirementId,c]));
 const same=byId.get('ACCESS-FILTER-SAME-BRANCH'), other=byId.get('ACCESS-FILTER-OTHER-BRANCH'), channel=byId.get('ACCESS-FILTER-WRONG-CHANNEL');
 assert.deepEqual(same.testData.payload,other.testData.payload);
 assert.deepEqual(same.testData.payload,channel.testData.payload);
 assert.deepEqual(same.testData.headers,other.testData.headers);
 assert.match(same.testData.scope,/HCM001/);
 assert.match(other.testData.scope,/HN001/);
 assert.deepEqual(same.expectedAccountIds,['ACC001','ACC002','ACC004','ACC006']);
 assert.match(other.expected,/HTTP 403, code = AUTH004/);
 assert.match(channel.expected,/HTTP 403, code = AUTH004/);
 assert(same.supportingEvidence.some(s=>s.text.includes('| TELLER |')));
 assert.deepEqual(byId.get('FILTER-OR-TYPES').expectedAccountIds,['ACC001','ACC002','ACC003','ACC006','ACC007','ACC008']);
 assert.deepEqual(byId.get('FILTER-AND-DIMENSIONS').expectedAccountIds,['ACC001','ACC002']);
 const on=byId.get('FILTER-JOINT-IN'),off=byId.get('FILTER-AND-DIMENSIONS');
 assert.deepEqual({...on.testData.payload,includeJoint:false},off.testData.payload);
 assert.deepEqual(on.expectedAccountIds.filter(id=>!off.expectedAccountIds.includes(id)),['ACC009']);
 assert(on.supportingEvidence.some(s=>s.text.includes('có quyền truy vấn ACC009')));
 assert.match(off.expected,/Không có ACC009/);
 const noOr=ai.generate(spec.split('\n').filter(line=>!line.startsWith('| BR-018 ')).join('\n'));
 assert(!noOr.testcases.some(c=>c.requirementId==='FILTER-OR-TYPES'));
 const moved=ai.generate(spec.replace('| 0000000001 | Nguyễn Test A | HCM001 |','| 0000000001 | Nguyễn Test A | NEW99 |'));
 assert.match(moved.testcases.find(c=>c.requirementId==='ACCESS-FILTER-SAME-BRANCH').testData.scope,/NEW99/);
});

test('bulk spec ingestion stores cited requirements and only explicit testcase drafts for review',async()=>{
 const ai=new AI();
 const current=ai.generate('Chỉ admin được phép duyệt hồ sơ.');
 const account=fs.readFileSync(path.join(__dirname,'fixtures/get-account-list.md'),'utf8');
 const maintenance=fs.readFileSync(path.join(__dirname,'../benchmark/maintenance-holdout/brd.md'),'utf8');
 const file=(name,content)=>({name,size:Buffer.byteLength(content),text:async()=>content});
 const files=[file('accounts.md',account),file('maintenance.md',maintenance)];
 const result=await ai.importSpecs([...files,file('training.json','{"examples":[]}')]);
 assert.equal(result.documents,2);
 assert.equal(result.failures.length,1);
 assert.equal(result.testcaseDrafts,25);
 assert.strictEqual(ai.lastResult,current);
 const rows=[...ai.knowledge.entries.values()].filter(item=>item.kind==='spec-import');
 assert.equal(rows.length,result.added);
 assert(rows.every(item=>item.reviewStatus==='pending'&&item.sourceRef.line>0));
 assert(rows.some(item=>item.sourceRef.document==='accounts.md'&&item.sourceRef.requirementId==='BR-019'&&!item.testcases.length));
 assert(!rows.some(item=>item.sourceRef.requirementId==='---'));
 const sample=rows.find(item=>item.sourceRef.document==='maintenance.md'&&item.sourceRef.requirementId==='AC-006');
 assert.equal(sample.testcases[0].expected,'HTTP 200. Có WO-101, WO-103, WO-104 và WO-106. totalRecords = 4.');
 assert(!ai.knowledge.documents.has(sample.id));
 ai.reviewKnowledge(sample.id,'approved');
 assert(ai.knowledge.documents.has(sample.id));
 assert(ai.knowledge.approvedCases(sample.spec,sample.sourceRef).some(item=>item.id===sample.id));
 assert(!ai.knowledge.approvedCases(sample.spec,{...sample.sourceRef,revision:'changed'}).some(item=>item.id===sample.id));
 const restored=new AI();
 restored.loadCheckpoint(ai.saveCheckpoint());
 assert.equal(restored.knowledge.entries.get(sample.id).reviewStatus,'approved');
 assert.equal((await ai.importSpecs(files)).added,0);
});

test('natural conversation handles greetings, informal questions and scoped source follow-ups',()=>{
 const ai=new AI();
 const ask=(text,spec=transfer)=>ai.ask(text,{spec});
 assert.match(ask('chào bạn').answer,/Chào|Mình đây/);
 const route=ask('gọi đường nào vậy?');
 assert.match(route.answer,/POST \/api\/v1\/transfer\/submit/);
 assert(route.sources.length);
 assert.deepEqual(ask('chỗ nào nói vậy?').sources,route.sources);
 assert.match(ask('cảm ơn nha').answer,/Không có gì|Rất vui/);
 assert.match(ask('gọn lại đi').answer,/POST \/api\/v1\/transfer\/submit/);
 const switched=ask('chỗ nào nói vậy?', 'GET /reports');
 assert.deepEqual(switched.sources,[]);
 assert(!switched.answer.includes('transfer'));
});

test('scenario reasoning compares constraints, enumerations, defaults and boundaries from structured spec',()=>{
 const ai=new AI();
 const spec={input:[{name:'amount',type:'integer',required:true,minimum:10,maximum:20},{name:'fee',type:'integer',required:false,minimum:0,maximum:5},{name:'mode',type:'string',required:true,enum:['FAST','NORMAL'],default:'NORMAL'},{name:'nickname',type:'string',required:false,minLength:2,maxLength:4,nullable:true}]};
 const ask=q=>ai.ask(q,{spec});
 const compare=ask('So sánh amount và fee');
 assert.equal(compare.scenario,'compare');assert.match(compare.answer,/amount/);assert.match(compare.answer,/fee/);assert.match(compare.answer,/Không bắt buộc/);assert(compare.sources.length>=2);
 const boundary=ask('Giá trị biên amount');
 assert.equal(boundary.scenario,'boundary');assert.match(boundary.answer,/9 → vi phạm/);assert.match(boundary.answer,/10 → đạt/);assert.match(boundary.answer,/21 → vi phạm/);
 assert.match(ask('Giá trị nào được phép của mode?').answer,/"FAST".*"NORMAL"/);
 assert.match(ask('Giá trị mặc định của mode?').answer,/"NORMAL"/);
 assert.match(ask('Giá trị mặc định của fee?').answer,/chưa khai báo/);
 const length=ask('Test biên nickname');assert.match(length.answer,/1 ký tự → vi phạm/);assert.match(length.answer,/2 ký tự → đạt/);
 const presence=ask('Phân biệt missing và null của nickname');
 assert.equal(presence.scenario,'presence');assert.match(presence.answer,/được bỏ/);assert.match(presence.answer,/cho phép theo nullable/);
});
test('scenario follow-ups remain scoped and distinguish uncertainty',()=>{
 const ai=new AI();
 const spec={input:[{name:'quantity',type:'integer',required:true,minimum:3,maximum:7}]};
 const ask=q=>ai.ask(q,{spec,projectId:'p1'});
 assert.match(ask('quantity có những ràng buộc gì?').answer,/Min ≥ 3/);
 const example=ask('Cho ví dụ cụ thể đi');
 assert.equal(example.scenario,'example');assert.match(example.answer,/3 \(đạt giới hạn số/);
 assert.match(ask('Tại sao?').answer,/không phải lý do thiết kế/);
 const different=ai.ask('Cho ví dụ cụ thể đi',{spec:{input:[{name:'other',type:'string'}]},projectId:'p2'});
 assert(!different.answer.includes('quantity'));assert(!different.sources.includes('/input/0')||!different.answer.includes('3 (đạt'));
 const risk=ask('Spec này có rủi ro gì?');assert.equal(risk.scenario,'risks');assert.match(risk.answer,/ánh xạ lỗi/);
 assert.doesNotMatch(ask('Test biên quantity').answer,/HTTP 400/);
});
test('scenario failure and flow use declared evidence only',()=>{
 const ai=new AI();
 const fail=ai.ask('Điều kiện nào khiến giao dịch thất bại?',{spec:transfer});
 assert.equal(fail.scenario,'failure');assert(fail.sources.length);assert.match(fail.answer,/HTTP/);
 const empty=ai.ask('Luồng xử lý',{spec:'GET /health'});
 assert(!empty.answer.includes('→'));
});

test('universal API mode covers unfamiliar optional constraints and operation-level proposals without invented status',()=>{
 const ai=new AI();
 const spec={openapi:'3.0.3',paths:{'/devices':{post:{requestBody:{required:true,content:{'application/json':{schema:{type:'object',required:['enabled'],properties:{enabled:{type:'boolean'},tags:{type:'array',minItems:1,maxItems:3,uniqueItems:true},label:{type:'string',minLength:2,maxLength:5}}}}}},responses:{201:{description:'Created'},409:{description:'Device already exists'}}}}}};
 const result=ai.generate(spec,{universal:true});
 const cases=result.testcases;
 assert(cases.some(c=>c.title.includes('Bỏ field không bắt buộc tags')));
 assert(cases.some(c=>c.title==='Mảng chứa phần tử trùng'));
 assert(cases.some(c=>c.title==='Boolean dạng chuỗi'));
 assert(cases.some(c=>c.title==='Luồng phản hồi thành công 201'));
 assert(cases.some(c=>c.type==='performance'&&c.needsReview));
 assert(!cases.some(c=>/HTTP 400/.test(c.expected)));
 assert(!cases.some(c=>c.title.includes('Bỏ field không bắt buộc enabled')));
 const strict=ai.generate(spec,{universal:true,includeSuggestions:false});
 assert(!strict.testcases.some(c=>c.expected.startsWith('TBD')));
});
test('universal planner handles operation-only endpoints and distinct HTTP contracts',()=>{
 const ai=new AI();
 const spec={openapi:'3.0.3',paths:{'/health':{get:{responses:{200:{description:'OK'}}}},'/jobs/{id}':{delete:{responses:{204:{description:'Deleted'},404:{description:'Not found'}}}}}};
 const r=ai.generate(spec,{universal:true});
 assert(r.testcases.some(c=>c.requirementId==='U-OP-GET /health'&&c.expected.includes('HTTP 200')));
 assert(r.testcases.some(c=>c.requirementId==='U-OP-DELETE /jobs/{id}'&&c.expected.includes('HTTP 204')));
 assert(!r.testcases.some(c=>c.requirementId==='U-OP-GET /health'&&c.expected.includes('HTTP 204')));
 assert(!r.testcases.some(c=>c.requirementId==='U-OP-GET /health'&&c.title.includes('đồng thời')));
});

test('automatic pairwise covers all pairs without exhaustive Cartesian expansion',()=>{
 const ai=new AI();
 const spec={input:Array.from({length:6},(_,i)=>({name:'flag'+i,type:'boolean',required:true}))};
 const r=ai.generate(spec,{autoPairwise:true});
 assert.equal(r.pairwise.length,1);
 assert.equal(r.pairwise[0].totalPairs,60);
 assert.equal(r.pairwise[0].coveredPairs,60);
 assert(r.pairwise[0].selectedRows<64);
 assert(r.testcases.filter(c=>c.pairwise).every(c=>c.needsReview&&c.expected.startsWith('TBD')));
 const restricted=ai.generate(spec,{autoPairwise:true,maxCases:1});
 assert(restricted.pairwise[0].coverage<1);
});
test('automatic pairwise respects explicit exclusions and optional omission',()=>{
 const ai=new AI();
 const spec={input:[{name:'mode',type:'string',required:true,enum:['A','B']},{name:'flag',type:'boolean',required:false},{name:'channel',type:'string',required:true,enum:['WEB','APP']}],testDesign:{pairwise:{exclude:[{mode:'A',flag:true}]}}};
 const r=ai.generate(spec,{autoPairwise:true});
 const rows=r.testcases.filter(c=>c.pairwise).map(c=>c.testData.assignments);
 assert(rows.length);
 assert(rows.some(row=>row.some(a=>a.field==='flag'&&a.omit)));
 assert(rows.every(row=>!(row.find(a=>a.field==='mode').value==='A'&&row.find(a=>a.field==='flag').value===true)));
 assert.equal(r.pairwise[0].coverage,1);
});

test('advanced planner generates schema variants, explicit links and scoped quality audit',()=>{
 const ai=new AI();
 const spec={openapi:'3.0.3',paths:{'/items':{post:{operationId:'create',requestBody:{required:true,content:{'application/json':{schema:{oneOf:[{type:'object',required:['kind'],properties:{kind:{type:'string',enum:['A']}}},{type:'object',required:['kind'],properties:{kind:{type:'string',enum:['B']}}}]}}}},responses:{201:{description:'created',links:{read:{operationId:'read',parameters:{id:'$response.body#/id'}}}}}}},'/items/{id}':{get:{operationId:'read',parameters:[{in:'path',name:'id',required:true,schema:{type:'integer',minimum:1}}],responses:{200:{description:'ok'}}}}}};
 const r=ai.generate(spec,{advanced:true});
 assert(r.advanced.payloads.some(p=>p.variant==='oneOf branch 2'&&p.request.body.kind==='B'));
 assert(r.advanced.links.some(l=>l.evidence==='explicit'&&l.to==='GET /items/{id}'));
 assert(r.advanced.chains.length);
 assert(r.testcases.some(c=>c.advancedKind==='dependency'));
 assert(r.qualityAudit&&Array.isArray(r.qualityAudit.missing));
 assert(r.testcases.filter(c=>c.advancedKind).every(c=>c.needsReview));
});
test('advanced allOf merges properties and anyOf enumerates alternatives without guessing HTTP',()=>{
 const ai=new AI();
 const schema={allOf:[{type:'object',required:['a'],properties:{a:{type:'integer',minimum:2}}},{type:'object',required:['b'],properties:{b:{type:'boolean'}}}]};
 const spec={openapi:'3.0.3',paths:{'/x':{post:{requestBody:{required:true,content:{'application/json':{schema}}},responses:{202:{description:'accepted'}}}}}};
 const r=ai.generate(spec,{advanced:true});
 assert(r.advanced.payloads.some(p=>p.request.body.a===2&&p.request.body.b===true&&p.schemaStatus==='checked'));
 assert(!r.testcases.filter(c=>c.advancedKind).some(c=>/HTTP 400/.test(c.expected)));
});

test('chat action router actually generates workspace testcases including typo testcast',()=>{
 const ai=new AI();
 for(const prompt of ['sinh testcast','Tạo testcase cho API này','Viết bộ testcase','generate test cases','Sinh lại']){
  const r=ai.dispatchChat(prompt,{spec:transfer,options:{maxCases:30}});
  assert.equal(r.action,'generate');assert(r.result.testcases.length);assert.equal(ai.lastResult,r.result);
 }
 assert.equal(QA.routeChatAction('Sinh bao nhiêu testcase?'),'answer');
 assert.equal(QA.routeChatAction('không sinh testcase'),'answer');
 assert.equal(ai.dispatchChat('sinh testcase').result,undefined);
 assert.equal(ai.dispatchChat('sinh testcase',{spec:transfer,allowReplace:false}).cancelled,true);
});
test('chat agents execute analysis and review tools rather than only changing prompts',()=>{
 const ai=new AI(),r=ai.dispatchChat('sinh testcase',{spec:transfer,options:{maxCases:20}});
 const a=ai.dispatchChat('Phân tích spec',{spec:transfer});
 assert.equal(a.agent,'chat-spec-analyst');assert(a.model.fields.length);
 const review=ai.dispatchChat('Đánh giá coverage',{spec:transfer,currentResult:r.result});
 assert.equal(review.agent,'chat-quality-reviewer');assert(review.audit);
 assert(ai.orchestrator.history.some(x=>x.agent==='chat-quality-reviewer'));
 assert(ai.orchestrator.history.some(x=>x.agent==='chat-qa-designer'));
});

test('agent memory persists task context and isolates sessions and spec revisions',()=>{
 const ai=new AI(),spec=transfer;
 const first=ai.dispatchChat('sinh testcase',{spec,session:'a',options:{maxCases:5}});
 assert.equal(ai.getAgentMemory(spec,'a').lastAction,'generate');
 assert.equal(ai.resolveChatAction('tiếp tục',{spec,session:'a'}),'append');
 assert.equal(ai.resolveChatAction('tiếp tục',{spec,session:'b'}),'answer');
 assert.equal(ai.resolveChatAction('tiếp tục',{spec:'GET /other',session:'a'}),'answer');
 const restored=new AI();restored.loadCheckpoint(ai.saveCheckpoint());
 assert.equal(restored.resolveChatAction('đánh giá bảng vừa sinh',{spec,session:'a'}),'review');
 const next=restored.dispatchChat('sinh tiếp',{spec,session:'a',currentResult:first.result});
 assert.equal(next.action,'append');assert(next.result.testcases.length>=first.result.testcases.length);
 assert.deepEqual(next.result.testcases.slice(0,first.result.testcases.length),first.result.testcases);
 restored.clearAgentMemory(spec,'a');assert.equal(restored.getAgentMemory(spec,'a').turns.length,0);
});

test('workspace redesign preserves exact four-column testcase render and CSV contract',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
 const ui=fs.readFileSync(path.join(__dirname,'../src/ui.js'),'utf8');
 assert(html.includes('id="specPane"'));assert(html.includes('id="specRich"'));assert(html.includes('id="chatDock"'));
 assert(ui.includes("['STT','Mô tả cách làm','Mong muốn','Yes/No']"));
 assert(ui.includes('tr.append(num,desc,expected,cell)'));
 assert(ui.includes("tr.append(el('td',group.stt),desc,el('td'),el('td'))"));
 const ai=new AI();const result=ai.generate(transfer,{maxCases:5});
 const csv=ai.exportTestcases('csv',result);assert(csv.startsWith('\ufeff"STT","Mô tả cách làm","Mong muốn","Yes/No"'));
 assert.deepEqual(Object.keys(JSON.parse(ai.exportTestcases('json',result))[0]),['stt','description','expected','yesNo']);
});

test('logic diagrams contain contract and explicit true false business branches',()=>{
 const ai=new AI();
 const spec={input:[{name:'mode',type:'string',required:true,enum:['A','B']},{name:'code',type:'string',required:false}],businessRules:['Nếu mode = A thì code bắt buộc.']};
 const r=ai.dispatchChat('Vẽ sơ đồ logic',{spec});
 assert.equal(r.action,'diagram');assert(r.diagrams.some(d=>d.kind==='api'));
 const rule=r.diagrams.find(d=>d.kind==='rule');
 assert(rule);assert(rule.nodes.some(n=>n.type==='decision'));assert(rule.edges.some(e=>e.label==='Đúng'));assert(rule.edges.some(e=>e.label==='Sai'));
 assert(rule.nodes.some(n=>n.type==='unknown'));
});
test('diagram UI retains four-column testcase render',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
 const ui=fs.readFileSync(path.join(__dirname,'../src/ui.js'),'utf8');
 assert(html.includes('id="logicCanvas"'));assert(ui.includes('createElementNS'));assert(ui.includes('tr.append(num,desc,expected,cell)'));
});

test('Notebook retrieves only selected sources and returns exact line citations',()=>{
 const sources=[{id:'a',title:'Payment',text:'Request Body\namount must be greater than 10\ncurrency VND',enabled:true},{id:'b',title:'Other',text:'amount must be 999',enabled:false}];
 const r=QA.notebookAnswer(sources,'amount');
 assert(r.citations.length);assert(r.citations.every(c=>c.sourceId==='a'));assert(r.answer.includes('amount must be greater than 10'));assert(!r.answer.includes('999'));
 assert.equal(QA.notebookAnswer(sources,'unmatchedzz').citations.length,0);
 assert(QA.notebookAnswer(sources,'Tóm tắt tài liệu').citations.length);
});
test('Notebook UI preserves workspace and four-column testcase contract',()=>{
 const fs=require('node:fs'),path=require('node:path'),html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8'),ui=fs.readFileSync(path.join(__dirname,'../src/ui.js'),'utf8');
 assert(html.includes('id="notebook"'));assert(html.includes('id="nbMessages"'));assert(ui.includes('nbSingleSource'));assert(ui.includes('tr.append(num,desc,expected,cell)'));
});

test('Notebook rich source keeps safe HTML and normalized text through Workspace transfer',()=>{
 const fs=require('node:fs'),path=require('node:path'),html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8'),ui=fs.readFileSync(path.join(__dirname,'../src/ui.js'),'utf8');
 assert(html.includes('id="nbSourceRich"'));assert(html.includes('id="nbPreviewRich"'));
 assert(ui.includes('richSpecText(nbRich)'));assert(ui.includes('cleanSpecHTML(s.richHTML)'));
 assert(ui.includes('setSpecValue(source.text,source.richHTML)'));
 assert(ui.includes('text,richHTML,enabled:true'));
 assert(ui.includes('tr.append(num,desc,expected,cell)'));
});

test('Notebook research remembers topic across turns and isolates selected source revisions',()=>{
 const ai=new AI(),n={sources:[{id:'a',title:'A',text:JSON.stringify({input:[{name:'amount',type:'integer',required:true,minimum:10}]})}]};
 const first=QA.notebookResearch(n,'Field amount có kiểu gì?',ai);
 assert(first.answer.includes('amount'));assert(first.citations.length);
 const second=QA.notebookResearch(n,'Có bắt buộc không?',ai);
 assert(second.followUp);assert(second.answer.includes('Required'));
 const restored=JSON.parse(JSON.stringify(n));
 assert(QA.notebookResearch(restored,'Nói rõ hơn',ai).followUp);
 restored.sources[0].text=JSON.stringify({input:[{name:'other',type:'string',required:false}]});
 assert(!QA.notebookResearch(restored,'Nói rõ hơn',ai).followUp);
 assert(!QA.notebookResearch({sources:restored.sources},'Nói rõ hơn',ai).followUp);
});
test('Notebook research identifies declared differences without mixing distinct endpoints',()=>{
 const ai=new AI(),n={sources:[{id:'a',title:'Old',text:JSON.stringify({input:[{name:'amount',type:'integer',required:true}]})},{id:'b',title:'New',text:JSON.stringify({input:[{name:'amount',type:'string',required:false}]})}]};
 const r=QA.notebookResearch(n,'So sánh amount',ai);assert(r.answer.includes('Khác biệt khai báo'));assert(r.answer.includes('type'));assert(r.citations.length>=2);
 n.sources[1].enabled=false;const s=QA.notebookResearch(n,'So sánh amount',ai);assert(!s.answer.includes('Khác biệt khai báo'));
});

test('Notebook concept search expands Vietnamese domain synonyms',()=>{
 assert(QA.notebookExpand('số tiền').includes('amount'));
 const r=QA.notebookRetrieve([{id:'a',title:'API',text:'amount minimum 10'}],'số tiền');
 assert(r.length);
});
test('Notebook reviewed memory is scoped by source revision and can be revoked',()=>{
 const ai=new AI(),n={sources:[{id:'a',title:'Spec',text:JSON.stringify({input:[{name:'amount',type:'integer',required:true}]})}]};
 const r=QA.notebookResearchAgent(n,'Field amount',ai);const msg={...r,question:'Field amount'};
 assert(QA.notebookMemoryReview(n,msg,true));assert.equal(QA.notebookResearchAgent(n,'Field amount',ai).intent,'reviewed-memory');
 assert(QA.notebookMemoryReview(n,msg,false));assert.equal(QA.notebookMemoryFacts(n).length,0);
 assert(QA.notebookMemoryReview(n,msg,true));n.sources[0].text+=' ';n.sources[0].text=n.sources[0].text.replace('integer','string');assert.equal(QA.notebookMemoryFacts(n).length,0);
});
test('Notebook graph separates source evidence and research agent decomposes compound tasks',()=>{
 const ai=new AI(),n={sources:[{id:'a',title:'Spec',text:transfer}]};
 const g=QA.notebookGraph(n.sources,ai);assert(g.nodes.some(x=>x.type==='field'));assert(g.edges.length);
 const r=QA.notebookResearchAgent(n,'Tóm tắt tài liệu; liệt kê field',ai);assert(r.plan[0].includes('2'));assert(r.citations.length);
 assert(QA.notebookResearchAgent(n,'Vẽ mind map',ai).graph.nodes.length);
});

test('modular dataset validates, stages imports and supports review without replacing baseline',()=>{
 require('../knowledge/training-default.js');require('../src/training-dataset.js');
 const d=new QA.TrainingDataset(globalThis.QA5_TRAINING_DEFAULT);
 assert.equal(d.stats.records,8);assert.equal(d.match('Tạo testcast').action,'generate');
 const p=d.export(),r={...p.modules[0].records[0],id:'NEW-001',utterances:['Tạo bộ kiểm thử mới'],negativeUtterances:[]};
 d.import({schemaVersion:1,version:'3.1',modules:[{id:'custom',records:[r]}]});
 assert.equal(d.match('Tạo bộ kiểm thử mới'),null);d.review(r.id,'approved');assert.equal(d.match('Tạo bộ kiểm thử mới').action,'generate');
 const before=d.stats.records;assert.throws(()=>d.import({schemaVersion:1,version:'3.1',modules:[{id:'custom',records:[r]}]}));assert.equal(d.stats.records,before);
});

test('training language routing executes through real agent dispatcher and preserves negation',()=>{
 require('../knowledge/training-default.js');require('../src/training-dataset.js');require('../src/training-language.js');
 const ai=new AI();ai.trainingDataset=new QA.TrainingDataset(globalThis.QA5_TRAINING_DEFAULT);
 const cases=require('../benchmark/training-routing-holdout.json');
 const before=cases.filter(([q,a])=>QA.routeChatAction(q,'general')===a).length;
 const after=cases.filter(([q,a])=>ai.resolveChatAction(q,{spec:transfer})===a).length;
 console.log('TRAINING_ROUTING_BENCHMARK '+JSON.stringify({before,after,total:cases.length}));
 assert.equal(after,cases.length);assert(after>=before);
 const r=ai.dispatchChat('Soạn testcase',{spec:transfer,allowReplace:false});
 assert.equal(r.action,'generate');assert.equal(r.cancelled,true);
 assert.equal(ai.resolveChatAction('Không tạo testcase',{spec:transfer}),'answer');
});

test('hybrid classifier ranks unseen typos and never auto-executes fuzzy suggestions',()=>{
 require('../knowledge/training-default.js');require('../src/training-dataset.js');require('../src/training-language.js');require('../src/hybrid-nlp.js');
 const d=new QA.TrainingDataset(globalThis.QA5_TRAINING_DEFAULT);
 const cases=require('../benchmark/hybrid-holdout.json');
 const before=cases.filter(([q,a])=>d.match(q)?.action===a).length;
 const after=cases.filter(([q,a])=>QA.hybridIntent(d,q)?.action===a).length;
 console.log('HYBRID_TYPO_BENCHMARK '+JSON.stringify({before,after,total:cases.length}));
 assert(after>=before);assert(after>=6);
 for(const [q] of cases){assert.equal(QA.hybridIntent(d,q).autoExecute,false);const r=QA.trainingRoute(d,q);if(r?.reason==='hybrid-suggestion')assert.equal(r.action,'answer');}
 for(const q of ['Không sinh testcasse','Why generate testcasse?','Sinh testcase và vẽ sơ đồ'])assert.equal(QA.hybridIntent(d,q),null);
});

test('V3.4 reference logic scenarios preserve unknown and exception precedence',()=>{
 const cases=require('../knowledge/training/logic-scenarios.json').records;
 let before=0,after=0;
 for(const c of cases){
  const condition=QA.evaluateCondition(c.logic.condition,c.input);
  const exception=c.logic.unless?QA.evaluateCondition(c.logic.unless,c.input):false;
  const legacy=condition===undefined||exception===undefined?'unknown':exception?'exception':condition?'then':'else';
  if(legacy===c.expectedBranch)before++;
  const result=QA.evaluateDecision(c.logic,c.input);
  if(result.branch===c.expectedBranch)after++;
  assert.equal(result.branch,c.expectedBranch,c.id);
  if(['unknown','exception'].includes(result.branch))assert.equal(result.outcome,null);
 }
 console.log('LOGIC_REFERENCE_BENCHMARK '+JSON.stringify({before,after,total:cases.length}));
 assert(after>=before);
});
test('V3.4 conflicting explicit logic outcomes are withheld',()=>{
 const condition={op:'eq',args:[{field:'vip'},{value:true}]};
 const rule=(id,text,operation)=>({id,operation,source:{line:1},logic:{condition,unless:null,then:{kind:'assert',text},else:null}});
 const model={businessRules:[rule('A','fee = 10','POST /a'),rule('B','fee = 20','POST /a'),rule('C','fee = 30','POST /b')],unresolvedRequirements:[]};
 QA.detectLogicConflicts(model);
 assert.equal(model.businessRules[0].conflict,true);assert.equal(model.businessRules[1].conflict,true);assert.equal(model.businessRules[2].conflict,undefined);
 assert.equal(model.unresolvedRequirements.length,1);QA.detectLogicConflicts(model);assert.equal(model.unresolvedRequirements.length,1);
 assert.equal(QA.logicCases({...model,fields:[]},'TBD').some(x=>x.requirementId==='A'||x.requirementId==='B'),false);
});


require('../src/storage');
test('memory rejects unreviewed truth and invalid source identity before storage',async()=>{
 const db=new QA.LocalDatabase();
 const base={id:'fact',kind:'semantic',status:'pending',sourceId:'spec',sourceVersion:'1'};
 db.memoryTransaction=()=>{throw Error('unexpected storage access');};
 await assert.rejects(db.putMemory('p',{...base,status:'approved'}),/pending review/);
 await assert.rejects(db.putMemory('p',{...base,sourceVersion:''}),/Source version/);
 await assert.rejects(db.putMemory('p',{...base,kind:'unknown'}),/Invalid memory kind/);
 await assert.rejects(db.putMemory('',base),/Project and id/);
});
test('memory approval transitions and project keys',async()=>{
 const db=new QA.LocalDatabase();
 let record={id:'fact',project:'p',status:'pending'};
 db.memoryTransaction=async(stores,mode,work)=>{
  let result,req={result:record};
  work({objectStore:()=>({get:key=>{assert.deepEqual(key,['p','fact']);return req;},put:(value,key)=>{assert.deepEqual(key,['p','fact']);record=value;}})},v=>{result=v;});
  req.onsuccess();return result;
 };
 assert.equal(await db.reviewMemory('p','fact','approved'),true);
 assert.equal(record.status,'approved');
 assert.equal(await db.reviewMemory('p','fact','pending'),false);
 assert.equal(await db.reviewMemory('p','fact','deprecated'),true);
 assert.equal(await db.reviewMemory('p','fact','pending'),true);
});
