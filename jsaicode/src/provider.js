(function(root){
'use strict';
class JsonAgentProvider {
 #token;
 constructor({id,endpoint,token,timeoutMs=10000}){
  const url=new URL(endpoint);
  if(url.protocol!=='https:'||url.username||url.password)throw Error('Endpoint phải là HTTPS và không chứa credential.');
  if(!id)throw Error('Provider cần ID.');
  this.id=id;this.endpoint=url.href;this.#token=token;
  this.timeoutMs=Math.max(1000,Math.min(30000,Number(timeoutMs)||10000));
 }
 async execute(task,data,consent){
  if(consent?.allowExternalCalls!==true)throw Error('Cần chấp thuận dữ liệu gửi cho lần gọi này.');
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),this.timeoutMs);
  try{
   const response=await fetch(this.endpoint,{method:'POST',redirect:'error',credentials:'omit',signal:controller.signal,
    headers:{'Content-Type':'application/json',...(this.#token?{Authorization:'Bearer '+this.#token}:{})},
    body:JSON.stringify({task,data})});
   if(!response.ok)throw Error('Provider trả HTTP '+response.status+'.');
   return await response.json();
  }catch(error){
   if(error.name==='AbortError')throw Error('Provider quá thời gian chờ.');
   if(error instanceof TypeError)throw Error('Không kết nối được provider. Kiểm tra mạng và chính sách CORS của file://.');
   throw error;
  }finally{clearTimeout(timer);}
 }
 validateResponse(result){return Boolean(result&&typeof result==='object'&&!Array.isArray(result));}
 dispose(){this.#token=undefined;}
}
root.QA5.JsonAgentProvider=JsonAgentProvider;
})(globalThis);
