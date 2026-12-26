const db=new Promise((resolve,reject)=>{
 const req=indexedDB.open('folio-reading-room',1);
 req.onupgradeneeded=()=>{for(const name of ['books','files','marks'])req.result.createObjectStore(name,{keyPath:'id'})};
 req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
});
export async function read(store,id){
 const req=(await db).transaction(store).objectStore(store);
 const query=id===undefined?req.getAll():req.get(id);
 return new Promise((res,rej)=>{query.onsuccess=()=>res(query.result);query.onerror=()=>rej(query.error)});
}
export async function write(changes){
 const tx=(await db).transaction([...new Set(changes.map(x=>x[0]))],'readwrite');
 for(const [store,value,remove] of changes){const table=tx.objectStore(store);if(remove)table.delete(value);else table.put(value)}
 return new Promise((res,rej)=>{tx.oncomplete=res;tx.onabort=()=>rej(tx.error);tx.onerror=()=>rej(tx.error)});
}


// OCR pages share the files store. Delete only this PDF and its page cache
// in one transaction, keeping annotations for an eventual reimport.
export function removeFromLibrary(id){
 const prefix='ocr:'+id+':';
 return write([
   ['books',id,true],
   ['files',id,true],
   ['files',IDBKeyRange.bound(prefix,prefix+'\uffff'),true]
 ]);
}
