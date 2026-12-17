'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),zlib=require('node:zlib');
const root=path.resolve(__dirname,'..'),version=fs.readFileSync(path.join(root,'VERSION'),'utf8').trim(),out=path.join(root,'bookmarklet');
assert(/^\d+\.\d+(?:\.\d+)?$/.test(version));
fs.mkdirSync(out,{recursive:true});
let html=fs.readFileSync(path.join(root,'index.html'),'utf8'),count=0;
html=html.replace(/<script\s+src="([^"]+)"\s*><\/script>/g,(_,src)=>{
 const file=path.resolve(root,src);assert(file.startsWith(root+path.sep));
 const code=fs.readFileSync(file,'utf8');count++;
 return '<script>\n'+code.replace(/<\/script/gi,'<\\/script')+'\n</script>';
});
assert(count>=15);assert(!/<script\b[^>]*\bsrc=/.test(html));
html=html.replace(/<a\b[^>]*href="(?:testcase-ai-v4\.zip|jsai-v[\d.]+\.zip|tests\/test-runner\.html)"[^>]*>[\s\S]*?<\/a>/g,'');
const name='jsai-v'+version,standalone=name+'-standalone.html';
const packed=zlib.gzipSync(Buffer.from(html),{level:9}).toString('base64');
// Download a separate file instead of executing application code inside the current website.
const js="void(async()=>{try{const b=Uint8Array.from(atob("+JSON.stringify(packed)+"),c=>c.charCodeAt(0));const h=await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).blob();const u=URL.createObjectURL(new Blob([h],{type:'text/html;charset=utf-8'}));const a=document.createElement('a');a.href=u;a.download="+JSON.stringify(standalone)+";a.click();setTimeout(()=>URL.revokeObjectURL(u),60000)}catch(e){alert('Không thể mở JSAI: '+e.message)}})()";
const bookmark='javascript:'+encodeURIComponent(js);
assert.equal(zlib.gunzipSync(Buffer.from(packed,'base64')).toString('utf8'),html);
new Function(js);
const escape=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const installer='<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>JSAI Bookmarklet</title><style>body{font:16px system-ui;max-width:760px;margin:40px auto;padding:20px;color:#172b4d}a{color:#2456c8}textarea{width:100%;height:120px}button{padding:10px}</style><h1>JSAI V'+version+' — Bookmarklet offline</h1><p>Kéo liên kết vào thanh dấu trang hoặc copy URL bên dưới vào bookmark. Khi bấm bookmark, file HTML đầy đủ được tải xuống. Mở file để chạy offline; ứng dụng không chạy trong origin của website đang xem.</p><p><a href="'+escape(bookmark)+'">JSAI Offline V'+version+'</a></p><textarea readonly id="code">'+escape(bookmark)+'</textarea><p><button id="copy">Copy bookmark script</button></p><p><a download href="'+standalone+'">Tải HTML standalone</a> · <a download href="'+name+'-bookmarklet.txt">Tải script TXT</a></p><p>Bookmark lớn có thể bị trình duyệt giới hạn hoặc CSP chặn; dùng HTML trực tiếp nếu cần. Cần DecompressionStream. Dữ liệu local phụ thuộc trình duyệt, hãy export định kỳ.</p><script>document.getElementById("copy").onclick=async()=>{const t=document.getElementById("code");t.select();try{await navigator.clipboard.writeText(t.value)}catch{document.execCommand("copy")}};</script></html>';
fs.writeFileSync(path.join(out,standalone),html);
fs.writeFileSync(path.join(out,name+'-bookmarklet.txt'),bookmark+'\n');
fs.writeFileSync(path.join(out,'index.html'),installer);
console.log(JSON.stringify({version,scripts:count,htmlBytes:Buffer.byteLength(html),bookmarkBytes:Buffer.byteLength(bookmark)}));
