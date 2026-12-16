(function(root){
'use strict';
const lines=[];
let passed=0, failed=0;
function assert(ok){if(!ok)throw Error('Kết quả không khớp kỳ vọng.');}
function test(name,fn){
 try{fn();passed++;lines.push('PASS · '+name);}
 catch(error){failed++;lines.push('FAIL · '+name+' · '+error.message);}
}
const spec={input:[{name:'amount',type:'integer',required:true,minimum:1,maximum:10}]};
test('Giá trị biên và traceability',()=>{
 const output=new root.TestcaseAI().generate(spec);
 assert(output.testcases.some(c=>c.data===0&&c.evidence.pointer==='/input/0'));
});
test('Học intent từ nhãn duyệt và khôi phục checkpoint',()=>{
 const ai=new root.TestcaseAI();
 ai.approveIntent('Có những chỗ nào cần đưa dữ liệu vào','fields');
 const restored=new root.TestcaseAI();
 restored.loadCheckpoint(ai.saveCheckpoint());
 assert(restored.intentModel.predict('Có những chỗ nào cần đưa dữ liệu vào')[0].intent==='fields');
});
test('Tìm HTTP theo catalog',()=>{
 const ai=new root.TestcaseAI();
 assert(ai.catalog.retrieve('HTTP 409').some(hit=>hit.record.id==='http:409'));
});
test('Đường đi ngắn nhất có hướng, chống lặp',()=>{
 const graph={nodes:[{id:'a'},{id:'b'},{id:'c'}],edges:[{from:'a',to:'b'},{from:'b',to:'a'},{from:'b',to:'c'}]};
 assert(root.QA5.shortestPath(graph,'a','c').edges.length===2);
 assert(root.QA5.shortestPath(graph,'c','a')===null);
});
document.getElementById('summary').textContent=passed+' đạt, '+failed+' lỗi.';
document.getElementById('results').textContent=lines.join('\n');
})(globalThis);
