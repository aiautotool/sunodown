(function(root){
'use strict';
class LocalDatabase {
 constructor(name='testcase-ai-local-v2'){this.name=name;this.pending=Promise.resolve();}
 async open(){
  if(this.db)return this.db;
  if(!root.indexedDB)throw Error('IndexedDB không khả dụng.');
  this.db=await new Promise((resolve,reject)=>{
   const request=root.indexedDB.open(this.name,1);
   request.onupgradeneeded=()=>{
    for(const store of ['knowledge','learning','feedback','testcases'])request.result.createObjectStore(store);
   };
   request.onsuccess=()=>resolve(request.result);
   request.onerror=()=>reject(request.error);
   request.onblocked=()=>reject(Error('Tab khác đang giữ database.'));
  });
  this.db.onversionchange=()=>{this.db.close();this.db=null;};
  return this.db;
 }
 async load(){
  const db=await this.open();
  return new Promise((resolve,reject)=>{
   const tx=db.transaction(['knowledge','learning','feedback','testcases']);
   const names=['knowledge','learning','feedback','testcases'];
   const reads=names.map(name=>tx.objectStore(name).get('current'));
   tx.oncomplete=()=>resolve(Object.fromEntries(reads.map((request,i)=>[names[i],request.result])));
   tx.onerror=()=>reject(tx.error);
   tx.onabort=()=>reject(tx.error??Error('Giao dịch IndexedDB bị hủy.'));
  });
 }
 save(state){
  const operation=this.pending.catch(()=>{}).then(async()=>{
   const db=await this.open();
   return new Promise((resolve,reject)=>{
    const tx=db.transaction(['knowledge','learning','feedback','testcases'],'readwrite');
    for(const name of ['knowledge','learning','feedback','testcases'])tx.objectStore(name).put(state[name]??null,'current');
    tx.oncomplete=resolve;
    tx.onerror=()=>reject(tx.error);
    tx.onabort=()=>reject(tx.error??Error('Giao dịch IndexedDB bị hủy.'));
   });
  });
  this.pending=operation;
  return operation;
 }
}
root.QA5.LocalDatabase=LocalDatabase;
})(globalThis);
