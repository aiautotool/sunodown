import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
const html = readFileSync(new URL('./public/index.html', import.meta.url), 'utf8');
const script = html.match(/<script type="module">([\s\S]*?)<\/script>/);
if (!script) throw new Error('Missing app module');
const dir = mkdtempSync(join(tmpdir(), 'rubic-'));
try {
  const path = join(dir, 'app.mjs');
  writeFileSync(path, script[1]);
  execFileSync(process.execPath, ['--check', path], { stdio: 'inherit' });
} finally { rmSync(dir, { recursive: true, force: true }); }
console.log('Rubic HTML module syntax OK');

const source=script[1];
const core=source.slice(0,source.indexOf('const $=s=>document.querySelector(s)'));
const suite=`
const assert=(x,m)=>{if(!x)throw Error(m)};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
for(const q of cornerQuads){assert(same(projectQuad(q,0,0),q[0]),'quad start');assert(projectQuad(q,1,1).every((v,i)=>Math.abs(v-q[2][i])<1e-8),'quad end');}
const rgb=f=>COLORS[f].slice(1).match(/../g).map(x=>parseInt(x,16));
for(let i=0;i<100;i++){
 const c=apply(solved(),scramble()),s=toFacelets(c);
 const face=f=>s.slice(FACES.indexOf(f)*9,FACES.indexOf(f)*9+9).split('').map(rgb);
 const d=face('D'),l=face('L'),b=face('B');
 const views=[[face('U'),face('F'),face('R')],[range(9).map(n=>d[(n%3)*3+2-Math.floor(n/3)]),l.reverse(),b.reverse()]];
 assert(classify(cornerToScans(views)).facelets===s,'corner orientation reconstruction');
 assert(same(fromFacelets(classify(cornerToScans(views)).facelets),c),'cubie validation');
}
console.log('Quick scan: 100 synthetic cube orientations passed');
`;
const testDir=mkdtempSync(join(tmpdir(),'rubic-test-'));
try{const file=join(testDir,'test.mjs');writeFileSync(file,core+'\\n'+suite);execFileSync(process.execPath,[file],{stdio:'inherit'});}finally{rmSync(testDir,{recursive:true,force:true});}
