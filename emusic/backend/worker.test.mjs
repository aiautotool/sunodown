import test from 'node:test';
import assert from 'node:assert/strict';
import worker,{validateRequest,validateAnalysis} from './worker.mjs';
test('rights and bounded input',()=>{
 assert.throws(()=>validateRequest('analyze',{rightsConfirmed:false,lines:['你好']}));
 assert.throws(()=>validateRequest('analyze',{rightsConfirmed:true,lines:['hello'],level:'beginner'}));
 assert.doesNotThrow(()=>validateRequest('analyze',{rightsConfirmed:true,lines:['你好'],level:'beginner'}));
});
test('AI must preserve source index and words',()=>{
 const line={index:0,pinyin:'nǐ hǎo',vi:'xin chào',grammar:'Chào hỏi',example:'你好！',words:[{zh:'你好',pinyin:'nǐ hǎo',vi:'xin chào'},{zh:'学习',pinyin:'xuéxí',vi:'học'}]};
 assert.equal(validateAnalysis({lines:[line]},['你好'])[0].words.length,1);
 assert.throws(()=>validateAnalysis({lines:[{...line,index:2}]},['你好']));
});
test('health and unknown API',async()=>{
 const response=await worker.fetch(new Request('https://emusic.test/api/v1/health'),{});
 assert.equal((await response.json()).service,'emusic');
 assert.equal((await worker.fetch(new Request('https://emusic.test/api/v1/nope'),{})).status,404);
});
test('fail closed without budget DB',async()=>{
 const request=new Request('https://emusic.test/api/v1/analyze',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({rightsConfirmed:true,lines:['你好'],level:'beginner'})});
 assert.equal((await worker.fetch(request,{AI:{}})).status,503);
});
test('authenticated-budget mock and validated AI',async()=>{
 const req=new Request('https://emusic.test/api/v1/analyze',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({rightsConfirmed:true,lines:['你好'],level:'beginner'})});
 const env={DB:{prepare:()=>({bind:()=>({first:async()=>({n:1})})})},AI:{run:async()=>({response:{lines:[{index:0,pinyin:'nǐ hǎo',vi:'xin chào',grammar:'Chào hỏi',example:'你好吗？',words:[{zh:'你好',pinyin:'nǐ hǎo',vi:'xin chào'}]}]}})}};
 const result=await worker.fetch(req,env);assert.equal(result.status,200);assert.equal((await result.json()).lines[0].vi,'xin chào');
});
