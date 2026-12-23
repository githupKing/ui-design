/** Same-origin, account-scoped clipboard. The OS holds an opaque reference, never credentials. */
const DB='jiezhou-layer-clipboard',STORE='copies';
export const CLIPBOARD_TTL=24*60*60*1000,CLIPBOARD_LIMIT=50*1024*1024;
const MAX_TOTAL=100*1024*1024,MAX_COPIES=10;
export interface ClipboardEntry {
 id:string;owner:string;createdAt:number;sourceScope:string;kind:'layers'|'properties';status:'pending'|'ready'|'failed';
 data?:Blob;roots?:string[];dependencies?:string[];properties?:unknown;error?:string;
}
export const clipboardText=(id:string)=>'界舟图层剪贴板\njiezhou-clipboard:v1:'+id;
export function clipboardId(text:string){return /^界舟图层剪贴板\r?\njiezhou-clipboard:v1:([a-f0-9-]{36})$/.exec(text.trim())?.[1];}
const validId=(id:string)=>/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id);
const key=(owner:string,id:string)=>JSON.stringify([owner,id]);
function connect():Promise<IDBDatabase>{return new Promise((resolve,reject)=>{
 const request=indexedDB.open(DB,1);request.onupgradeneeded=()=>request.result.createObjectStore(STORE);
 request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(new Error('无法打开图层剪贴板，请检查浏览器存储权限'));
 request.onblocked=()=>reject(new Error('剪贴板被旧标签页占用，请关闭旧页后重试'));
});}
export async function saveClipboard(entry:ClipboardEntry){
 if(!validId(entry.id)||!entry.owner||entry.data&&entry.data.size>CLIPBOARD_LIMIT)throw new Error('复制内容不能超过 50 MB');
 const db=await connect();try{await new Promise<void>((resolve,reject)=>{
  const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE),request=store.getAll();
  request.onsuccess=()=>{
   const old=(request.result as ClipboardEntry[]).filter(item=>item.owner===entry.owner&&item.id!==entry.id).sort((a,b)=>b.createdAt-a.createdAt);
   let bytes=entry.data?.size||0,count=1;
   for(const item of old){bytes+=item.data?.size||0;count++;if(Date.now()-item.createdAt>CLIPBOARD_TTL||bytes>MAX_TOTAL||count>MAX_COPIES)store.delete(key(item.owner,item.id));}
   store.put(entry,key(entry.owner,entry.id));
  };
  tx.oncomplete=()=>resolve();tx.onabort=tx.onerror=()=>reject(new Error('图层剪贴板保存失败，请检查浏览器可用空间'));
 });}finally{db.close();}
}
export async function getClipboard(owner:string,id:string):Promise<ClipboardEntry|undefined>{
 if(!owner||!validId(id))throw new Error('无效的剪贴板引用');
 const db=await connect();try{return await new Promise((resolve,reject)=>{
  const request=db.transaction(STORE,'readonly').objectStore(STORE).get(key(owner,id));
  request.onsuccess=()=>{const item=request.result as ClipboardEntry|undefined;resolve(item?.owner===owner&&Date.now()-item.createdAt<=CLIPBOARD_TTL?item:undefined);};request.onerror=()=>reject(new Error('读取图层剪贴板失败'));
 });}finally{db.close();}
}
export async function latestClipboard(owner:string,kind:'layers'|'properties'='layers'):Promise<ClipboardEntry|undefined>{
 if(!owner)return;const db=await connect();try{return await new Promise((resolve,reject)=>{
  const request=db.transaction(STORE,'readonly').objectStore(STORE).getAll();
  request.onsuccess=()=>resolve((request.result as ClipboardEntry[]).filter(item=>item.owner===owner&&item.kind===kind&&item.status==='ready'&&Date.now()-item.createdAt<=CLIPBOARD_TTL).sort((a,b)=>b.createdAt-a.createdAt)[0]);
  request.onerror=()=>reject(new Error('读取最近复制的图层失败'));
 });}finally{db.close();}
}
export async function readyClipboard(owner:string,id:string,signal?:AbortSignal):Promise<ClipboardEntry>{
 const started=Date.now(),deadline=started+30000;
 while(true){signal?.throwIfAborted();const entry=await getClipboard(owner,id);
  if(!entry&&Date.now()-started>800)throw new Error('这份复制内容已过期或不属于当前账号，请在源文件重新复制');
  if(entry?.status==='ready')return entry;
  if(entry?.status==='failed')throw new Error(entry.error||'源文件复制失败，请重新复制');
  if(Date.now()>=deadline)throw new Error('源文件仍在准备图片，请等待复制完成后重试');
  await new Promise(resolve=>setTimeout(resolve,100));
 }
}
export async function clearClipboard(owner:string){
 if(!owner)return;const db=await connect();try{await new Promise<void>((resolve,reject)=>{
  const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE),cursor=store.openCursor();
  cursor.onsuccess=()=>{const item=cursor.result;if(item){if((item.value as ClipboardEntry).owner===owner)item.delete();item.continue();}};
  tx.oncomplete=()=>resolve();tx.onerror=tx.onabort=()=>reject(tx.error);
 });}finally{db.close();}
}
