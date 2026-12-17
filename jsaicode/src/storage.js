(function(root){
'use strict';
class LocalDatabase {
 constructor(name='testcase-ai-local-v2'){this.name=name;this.pending=Promise.resolve();}
 async open(){
  if(this.db)return this.db;
  if(!root.indexedDB)throw Error('IndexedDB không khả dụng.');
  this.db=await new Promise((resolve,reject)=>{
   const request=root.indexedDB.open(this.name,2);
   request.onupgradeneeded=()=>{
    for(const store of ['knowledge','learning','feedback','testcases','memory','checkpoints'])if(!request.result.objectStoreNames.contains(store))request.result.createObjectStore(store);
   };
   request.onsuccess=()=>resolve(request.result);
   request.onerror=()=>reject(request.error);
   request.onblocked=()=>reject(Error('Tab khác đang giữ database.'));
  });
  this.db.onversionchange=()=>{this.db.close();this.db=null;};
  return this.db;
 }
 async memoryTransaction(stores,mode,work){
  const db=await this.open();
  return new Promise((resolve,reject)=>{
   const tx=db.transaction(stores,mode);let result;
   tx.oncomplete=()=>resolve(result);
   tx.onabort=()=>reject(tx.error??Error('Memory transaction aborted'));
   tx.onerror=()=>reject(tx.error);
   try{work(tx,value=>{result=value;});}catch(error){tx.abort();reject(error);}
  });
 }
 memoryKey(project,id){
  if(typeof project!=='string'||!project.trim()||typeof id!=='string'||!id.trim())throw Error('Project and id required');
  return [project,id];
 }
 async reviewMemory(project,id,status){
  const key=this.memoryKey(project,id);
  const transitions={pending:['approved','reference','rejected'],reference:['approved','rejected','deprecated'],approved:['deprecated','rejected'],rejected:['pending'],deprecated:['pending']};
  return this.memoryTransaction(['memory'],'readwrite',(tx,done)=>{
   const store=tx.objectStore('memory'),req=store.get(key);
   req.onsuccess=()=>{
    const record=req.result;
    if(!record||!Object.prototype.hasOwnProperty.call(transitions,record.status)||!transitions[record.status].includes(status)){done(false);return;}
    store.put({...record,status,reviewedAt:new Date().toISOString()},key);done(true);
   };
  });
 }
 async putMemory(project,record){
  const key=this.memoryKey(project,record.id);
  if(!['working','episodic','semantic','procedural','long-term'].includes(record.kind))throw Error('Invalid memory kind');
  if(!['pending','approved','rejected','reference','deprecated'].includes(record.status))throw Error('Invalid memory status');
  if(typeof record.sourceId!=='string'||!record.sourceId.trim()||typeof record.sourceVersion!=='string'||!record.sourceVersion.trim())throw Error('Source version required');
  return this.memoryTransaction(['memory'],'readwrite',(tx)=>tx.objectStore('memory').put({...record,project},key));
 }
 async readMemory(project,versions){
  this.memoryKey(project,'scope');
  if(!versions||typeof versions!=='object')throw Error('Active source versions required');
  return this.memoryTransaction(['memory'],'readonly',(tx,done)=>{
   const req=tx.objectStore('memory').getAll(root.IDBKeyRange.bound([project],[project,[]],false,true));
   req.onsuccess=()=>done(req.result.filter(r=>r.project===project&&r.status==='approved'&&Object.prototype.hasOwnProperty.call(versions,r.sourceId)&&versions[r.sourceId]===r.sourceVersion));
  });
 }
 async checkpoint(project,id){
  const key=this.memoryKey(project,id);
  return this.memoryTransaction(['memory','checkpoints'],'readwrite',(tx)=>{
   const req=tx.objectStore('memory').getAll(root.IDBKeyRange.bound([project],[project,[]],false,true));
   req.onsuccess=()=>tx.objectStore('checkpoints').add(req.result,key);
  });
 }
 async rollback(project,id){
  const key=this.memoryKey(project,id);
  return this.memoryTransaction(['memory','checkpoints'],'readwrite',(tx)=>{
   const req=tx.objectStore('checkpoints').get(key);
   req.onsuccess=()=>{
    if(!Array.isArray(req.result)){tx.abort();return;}
    const store=tx.objectStore('memory');
    store.delete(root.IDBKeyRange.bound([project],[project,[]],false,true));
    for(const record of req.result)store.put(record,this.memoryKey(project,record.id));
   };
  });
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
