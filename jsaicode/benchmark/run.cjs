const fs=require('node:fs');
const path=require('node:path');
for(const file of ['src/document','src/knowledge','src/reasoning','knowledge/default','src/chat','src/catalog','src/business-logic','src/query','src/intelligence','src/engine'])require('../'+file);
const TestcaseAI=globalThis.TestcaseAI;
const dataset=require('./holdout.json'),probe=require('./learning-probe.json');
const training=require('./training-increment.json');
const ai=new TestcaseAI();
const ruleOnly=new TestcaseAI([]);
const started=performance.now();
const before=ai.benchmark(dataset), beforeProbe=ai.benchmark(probe);
const ruleOnlyReport=ruleOnly.benchmark(dataset);
const initialStats=ai.getStatistics();
const checkpoint=ai.saveCheckpoint();
const imported=ai.importKnowledge(training);
const pendingProbe=ai.benchmark(probe);
const reviewStart=performance.now();
ai.reviewKnowledge(training.entries[0].id,'approved',{benchmark:dataset});
const reviewMs=performance.now()-reviewStart;
const after=ai.benchmark(dataset),afterProbe=ai.benchmark(probe);
const result={
 schemaVersion:1,environment:{node:process.version,platform:process.platform,arch:process.arch},
 evaluation:{
  heldOut:dataset.examples.length,
  description:'Independent documents. Pending and approved training contain only the separately labeled exact-match learning probe.',
 },
 initialStats,imported,reviewMs,ruleOnly:ruleOnlyReport,before,after,
 exactMatchProbe:{before:beforeProbe,pending:pendingProbe,approved:afterProbe},
 totalElapsedMs:performance.now()-started,
};
const repo=path.resolve(__dirname,'..');
const transfer=fs.readFileSync(path.join(repo,'transfer-regression.md'),'utf8');
const example=ai.generate(transfer);
if(process.argv.includes('--write')){
 fs.writeFileSync(path.join(__dirname,'report.json'),JSON.stringify(result,null,2)+'\n');
 fs.writeFileSync(path.join(repo,'models/checkpoint.json'),JSON.stringify(checkpoint,null,2)+'\n');
 fs.mkdirSync(path.join(repo,'examples'),{recursive:true});
 fs.writeFileSync(path.join(repo,'examples/transfer-testcases.json'),ai.exportTestcases('json',example)+'\n');
 fs.writeFileSync(path.join(repo,'examples/transfer-testcases.csv'),ai.exportTestcases('csv',example)+'\n');
}
console.log(JSON.stringify({before,after,probe:[beforeProbe.coverage,pendingProbe.coverage,afterProbe.coverage],
 transfer:example.stats},null,2));
