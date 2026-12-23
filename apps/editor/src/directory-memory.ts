// Handles never enter a cloud document or a shared URL. Permission stays with the browser.
type Directory = FileSystemDirectoryHandle & {
 queryPermission?:(mode:{mode:'readwrite'})=>Promise<PermissionState>;
 requestPermission?:(mode:{mode:'readwrite'})=>Promise<PermissionState>;
};
export async function rememberedDirectory(key:string,change?:Directory|null):Promise<Directory|undefined>{
 const db=await new Promise<IDBDatabase>((resolve,reject)=>{
   const req=indexedDB.open('jiezhou-local-export',1);
   req.onupgradeneeded=()=>req.result.createObjectStore('directories');
   req.onsuccess=()=>resolve(req.result);
   req.onerror=()=>reject(req.error);
 });
 try{
  return await new Promise<Directory|undefined>((resolve,reject)=>{
   const tx=db.transaction('directories',change===undefined?'readonly':'readwrite');
   const store=tx.objectStore('directories');
   const req=change===undefined?store.get(key):change===null?store.delete(key):store.put(change,key);
   tx.oncomplete=()=>resolve(change===undefined?req.result:change||undefined);
   tx.onabort=()=>reject(tx.error);
  });
 }finally{db.close();}
}
export async function canWrite(handle:Directory,ask=false){
 const options={mode:'readwrite'} as const;
 return (await (ask?handle.requestPermission?.(options):handle.queryPermission?.(options)))==='granted';
}
