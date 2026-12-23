import {sha256} from '@noble/hashes/sha256';
import {bytesToHex} from '@noble/hashes/utils';
import {nativeScript,packageSource,readPluginPackage,type PluginInput,type PluginTarget} from '../../../packages/editor-core/src/plugin-package';
import {isLanhuV37,verifiedLanhu} from './lanhu';

export interface LocalPlugin {
  id:string;
  name:string;
  target:PluginTarget|'jiezhou';
}

export function normalizeLocalPlugin(input:PluginInput):PluginInput{
  if('source' in input)return nativeScript(input.name,input.source);
  const pkg=readPluginPackage(packageSource(input))!;
  return isLanhuV37(pkg)?verifiedLanhu(pkg):pkg;
}
function record(input:PluginInput){
  const plugin=normalizeLocalPlugin(input);
  const target='source' in plugin?'jiezhou' as const:plugin.target;
  const id=bytesToHex(sha256(JSON.stringify(plugin)));
  return {info:{id,name:plugin.name,target},plugin};
}
const dbName='jiezhou-plugins',catalog='catalog',programs='programs';
function put(tx:IDBTransaction,user:string,input:PluginInput){
  const {info,plugin}=record(input),key=[user,info.id];
  tx.objectStore(catalog).put(info,key);
  tx.objectStore(programs).put(plugin,key);
  return info;
}
function connect():Promise<IDBDatabase>{
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open(dbName,2);
    let blocked=false;
    req.onupgradeneeded=()=>{
      const db=req.result,tx=req.transaction!;
      db.createObjectStore(catalog);
      db.createObjectStore(programs);
      // Version 1 stored one verified program per account. Move each valid entry
      // in the upgrade transaction, without migrating login data or permissions.
      if(!db.objectStoreNames.contains('lanhu'))return;
      const cursor=tx.objectStore('lanhu').openCursor();
      cursor.onsuccess=()=>{
        const row=cursor.result;
        if(!row)return;
        const pkg=row.value;
        if(typeof row.key==='string'&&typeof pkg?.main==='string'&&typeof pkg.ui==='string'&&isLanhuV37(pkg)){
          put(tx,row.key,verifiedLanhu(pkg));row.delete();
        }
        row.continue();
      };
    };
    req.onerror=()=>reject(new Error('无法打开本机插件库，请检查浏览器存储权限'));
    req.onblocked=()=>{blocked=true;reject(new Error('请关闭旧版界舟标签页后重试'));};
    req.onsuccess=()=>{
      const db=req.result;
      if(blocked){db.close();return;}
      db.onversionchange=()=>db.close();
      resolve(db);
    };
  });
}
async function access<T>(user:string,mode:IDBTransactionMode,operation:(tx:IDBTransaction)=>()=>T){
  if(!user)throw new Error('请先登录界舟');
  const db=await connect();
  try{
    return await new Promise<T>((resolve,reject)=>{
      const tx=db.transaction([catalog,programs],mode);
      tx.onabort=()=>reject(new Error('本机插件库操作失败，请检查浏览器存储空间'));
      try{
        const result=operation(tx);
        tx.oncomplete=()=>{try{resolve(result());}catch(e){reject(e);}};
      }catch(e){tx.abort();reject(e);}
    });
  }finally{db.close();}
}
export function listLocalPlugins(user:string){
  return access(user,'readonly',tx=>{
    // Only load the small index until the user selects a plugin.
    const req=tx.objectStore(catalog).getAll(IDBKeyRange.bound([user],[user,[]]));
    return ()=>(req.result as LocalPlugin[]).sort((a,b)=>a.name.localeCompare(b.name,'zh-CN'));
  });
}
export function installLocalPlugin(user:string,input:PluginInput){
  return access(user,'readwrite',tx=>{
    const info=put(tx,user,input);
    return ()=>info;
  });
}
export function readLocalPlugin(user:string,id:string){
  return access(user,'readonly',tx=>{
    const req=tx.objectStore(programs).get([user,id]);
    return ()=>{
      if(!req.result)throw new Error('本机插件已移除，请重新安装');
      const saved=record(req.result);
      if(saved.info.id!==id)throw new Error('插件内容已变化，请重新安装');
      return saved.plugin;
    };
  });
}
export function removeLocalPlugin(user:string,id:string){
  return access(user,'readwrite',tx=>{
    const key=[user,id];
    tx.objectStore(programs).delete(key);tx.objectStore(catalog).delete(key);
    return ()=>undefined;
  });
}
