
(function(root){
const QA=root.QA5,cache=new WeakMap();
const norm=q=>QA.normalize(String(q??'')).replace(/[^a-z0-9]+/g,' ').trim();
const tokens=q=>norm(q).split(' ').filter(Boolean);
const grams=q=>{const s=' '+norm(q)+' ',a=[];for(let i=0;i+2<s.length;i++)a.push(s.slice(i,i+3));return a;};
const counts=a=>{const m=new Map();for(const x of a)m.set(x,(m.get(x)||0)+1);return m;};
function cosine(a,b){let dot=0,aa=0,bb=0;for(const [k,v] of a){aa+=v*v;dot+=v*(b.get(k)||0);}for(const v of b.values())bb+=v*v;return aa&&bb?dot/Math.sqrt(aa*bb):0;}
function edit(a,b){let row=Array.from({length:b.length+1},(_,i)=>i);for(let i=1;i<=a.length;i++){const next=[i];for(let j=1;j<=b.length;j++)next[j]=Math.min(next[j-1]+1,row[j]+1,row[j-1]+(a[i-1]!==b[j-1]));row=next;}return 1-row[b.length]/Math.max(1,a.length,b.length);}
function build(dataset){
 const docs=[],df=new Map(),classes=new Map(),vocab=new Set();
 for(const m of dataset.pack.modules)for(const r of m.records)if(['reference','approved'].includes(r.reviewStatus))for(const q of r.utterances){
  const t=tokens(q),tf=counts(t),d={q:norm(q),tf,g:counts(grams(q)),len:t.length,action:r.action,id:r.id};docs.push(d);
  if(!classes.has(r.action))classes.set(r.action,{n:0,total:0,tf:new Map()});const c=classes.get(r.action);c.n++;c.total+=t.length;
  for(const [k,v] of tf){df.set(k,(df.get(k)||0)+1);vocab.add(k);c.tf.set(k,(c.tf.get(k)||0)+v);}
 }
 const idf=k=>Math.log(1+(docs.length-(df.get(k)||0)+.5)/((df.get(k)||0)+.5));
 const weight=tf=>new Map([...tf].map(([k,v])=>[k,(1+Math.log(v))*idf(k)]));
 for(const d of docs)d.w=weight(d.tf);
 return {docs,classes,vocab,idf,weight,avg:docs.reduce((s,d)=>s+d.len,0)/Math.max(1,docs.length)};
}
QA.hybridIntent=function(dataset,question){
 if(!dataset||typeof question!=='string'||question.length>160)return null;
 const q=norm(question),t=tokens(q);if(t.length<2||t.length>18)return null;
 if(/\b(?:khong|dung|chua|never|not|dont|why|what|how|tai sao|vi sao|la gi|va|and|or|hoac)\b/.test(q)||/[?;\n]/.test(question))return null;
 let entry=cache.get(dataset);if(!entry||entry.pack!==dataset.pack){entry={pack:dataset.pack,index:build(dataset)};cache.set(dataset,entry);}
 const x=entry.index,tf=counts(t),g=counts(grams(q)),w=x.weight(tf),nb=new Map();
 for(const [a,c] of x.classes){let s=Math.log(c.n/Math.max(1,x.docs.length));for(const k of t)if(x.vocab.has(k))s+=Math.log(((c.tf.get(k)||0)+1)/(c.total+x.vocab.size));nb.set(a,s);}
 const max=Math.max(...nb.values()),sum=[...nb.values()].reduce((s,v)=>s+Math.exp(v-max),0),best=new Map();
 for(const d of x.docs){
  let bm=0;for(const k of tf.keys()){const v=d.tf.get(k)||0;bm+=x.idf(k)*v*2.2/(v+1.2*(.25+.75*d.len/Math.max(1,x.avg)));}
  const lexical=cosine(w,d.w),char=cosine(g,d.g),ed=edit(q,d.q),bayes=Math.exp(nb.get(d.action)-max)/sum;
  const score=.32*lexical+.30*char+.23*ed+.10*(bm/(bm+2))+.05*bayes;
  if(!best.has(d.action)||best.get(d.action).score<score)best.set(d.action,{action:d.action,recordId:d.id,score,char,ed});
 }
 const ranked=[...best.values()].sort((a,b)=>b.score-a.score),a=ranked[0];if(!a)return null;
 // Fuzzy matches are suggestions only; never automatically mutate Workspace.
 return {...a,margin:a.score-(ranked[1]?.score||0),confidence:a.score,reason:'hybrid-suggestion',autoExecute:false,candidates:ranked.slice(0,3)};
};
})(globalThis);
