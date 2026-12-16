
(function(root){
const QA=root.QA5;
const norm=q=>QA.normalize(String(q??'')).replace(/[^a-z0-9]+/g,' ').trim();
const aliases=[[/\b(?:test cast|testcast|test cases?|ca test|ca kiem thu|bo kiem thu|bo test|test suite)\b/g,'testcase'],[/\b(?:gen|tao|lap|soan|viet|thiet ke)\b/g,'sinh'],[/\b(?:request body|request payload)\b/g,'payload']];
const canonical=q=>aliases.reduce((s,[re,v])=>s.replace(re,v),norm(q));
QA.trainingRoute=function(dataset,question){
 if(!dataset)return null;
 const q=norm(question);
 if(!q)return null;
 // Never turn a negated, explanatory or compound request into a write action.
 if(/^(?:khong|dung|chua|do not|dont|never|why|what|how|tai sao|vi sao|the nao|co nen)\b/.test(q)||/\b(?:la gi|nghia la gi|nhu the nao|khong duoc|va sau do|and then)\b/.test(q))return {action:'answer',confidence:1,reason:'question-or-negation'};
 if(/[;\n]/.test(question)||/\b(?:va|and)\b/.test(q))return null;
 const exact=dataset.match(question);
 if(exact)return {action:exact.action,confidence:1,recordId:exact.id,reason:'exact'};
 const key=canonical(question),hits=new Map();
 for(const m of dataset.pack.modules)for(const r of m.records){
  if(!['reference','approved'].includes(r.reviewStatus))continue;
  if(r.negativeUtterances.some(x=>canonical(x)===key))return {action:'answer',confidence:1,reason:'counterexample'};
  if(r.utterances.some(x=>canonical(x)===key))hits.set(r.action,r.id);
 }
 if(hits.size===1){const [action,recordId]=[...hits][0];return {action,recordId,confidence:.95,reason:'canonical'};}
 const candidate=QA.hybridIntent?.(dataset,question);
 if(candidate&&candidate.score>=.42&&candidate.margin>=.06)return {action:'answer',confidence:candidate.score,reason:'hybrid-suggestion',suggestedAction:candidate.action};
 return null;
};
})(globalThis);
