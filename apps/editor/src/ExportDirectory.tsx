import {createContext,useContext,useEffect,useState} from 'react';
import {createPortal} from 'react-dom';
import {UiIcon} from '@design/shared-ui';
import {downloadURL,safeFilename} from './assets';
import type {DesignDocument} from '@design/document';
import type {HandoffResource} from '../../../packages/editor-core/src/handoff';
import {assetBaseName} from '@design/renderer-konva';
import {ExportFolder} from '../../../packages/editor-core/src/export-folder';
import {canWrite,rememberedDirectory} from './directory-memory';
import {Modal} from './Modal';
import styles from './export-directory.module.css';

// Like the resource basket, local aliases follow this file's store across modes.
// A read-only viewer must never rename a layer or persist a change to the document.
const fileAliases=new WeakMap<object,ReadonlyMap<string,string>>();
const emptyAliases:ReadonlyMap<string,string>=new Map();
export function namedResources(doc:DesignDocument,items:HandoffResource[],aliases:ReadonlyMap<string,string>){
 return items.map(item=>{
   if(!item.nodeId||!('ids' in item.target))return item;
   const alias=aliases.get(item.nodeId);
   const name=alias||assetBaseName(doc,item.nodeId);
   return name===item.name&&!alias?item:{...item,name,target:alias?{...item.target,name:alias}:item.target};
 });
}
const directories=new WeakMap<object,ExportFolder>();
export function cleanAssetAlias(input:string){
 const raw=input.trim().replace(/\.(?:svg|png|jpe?g|webp|pdf)$/i,'').trim().replace(/[. ]+$/,'');
 return raw?safeFilename(raw):'';
}
export function useExportDestination(owner:object,persistAlias?:(id:string,name:string)=>void,storageKey?:string){
 const [folder,updateFolder]=useState<ExportFolder|undefined>(()=>directories.get(owner));
 function setFolder(value?:ExportFolder){
  if(value)directories.set(owner,value);else directories.delete(owner);
  updateFolder(value);
 }
 const key=storageKey;
 const [remembered,remember]=useState<FileSystemDirectoryHandle>();
 useEffect(()=>{
   let cancelled=false;
   if(key&&window.isSecureContext&&'showDirectoryPicker' in window)void rememberedDirectory(key).then(async handle=>{
     if(!handle||cancelled)return;
     remember(handle);
     const granted=await canWrite(handle);
     if(!cancelled&&granted&&!directories.has(owner))setFolder(new ExportFolder(handle));
   }).catch(()=>{});
   return ()=>{cancelled=true;};
 },[key,owner]);
 async function persist(handle:FileSystemDirectoryHandle|null){
   if(!key)return;
   const result=await rememberedDirectory(key,handle);
   remember(result);
 }
 const [,refresh]=useState(0);
 const aliases=fileAliases.get(owner)??emptyAliases;
 function rename(id:string,input:string){
   const raw=cleanAssetAlias(input);
   const next=new Map(fileAliases.get(owner));
   if(!raw)next.delete(id);else next.set(id,raw);
   fileAliases.set(owner,next);refresh(n=>n+1);
 }
 async function save(blob:Blob,name:string,url:string){
  if(folder){
   try{const path=await folder.save(blob,name);return '已保存到 '+folder.name+'/'+path;}
   catch{setFolder(undefined);downloadURL(url,name);return '目录写入失败，已切换到浏览器下载，可从下载入口重试';}
  }
  downloadURL(url,name);
  return '';
 }
 return {folder,setFolder,save,aliases,rename,persistAlias,storageKey:key,remembered,persist};
}
export const Destination=createContext<ReturnType<typeof useExportDestination>|null>(null);
type PickerWindow=Window&{showDirectoryPicker?:(options:{mode:'readwrite';id:string})=>Promise<FileSystemDirectoryHandle>};
export function ExportDirectory({busy}:{busy:boolean}){
 const destination=useContext(Destination),[open,setOpen]=useState(false),[error,setError]=useState('');
 const [saveDirectory,setSaveDirectory]=useState(false);
 if(!destination)return null;
 const {folder,setFolder,storageKey,remembered,persist}=destination;
 async function useDirectory(handle?:FileSystemDirectoryHandle,save=false){
   try{
    if(save||remembered)await persist(save&&handle?handle:null);
    setFolder(handle?new ExportFolder(handle):undefined);close();
   }catch{setError('浏览器无法保存目录设置，请检查本站存储权限。');}
 }
 async function reuse(){
   if(!remembered)return;
   try{if(await canWrite(remembered,true)){setFolder(new ExportFolder(remembered));close();return;}}catch{}
   setError('目录不可用或未授权，请重新选择。');
 }
 const supported=window.isSecureContext&&!!(window as PickerWindow).showDirectoryPicker;
 const close=()=>{setOpen(false);setError('');};
 async function pick(){
  setError('');
  try{
   const handle=await (window as PickerWindow).showDirectoryPicker!({mode:'readwrite',id:'jiezhou-exports'});
   await useDirectory(handle,saveDirectory);
  }catch(e){if((e as Error).name!=='AbortError')setError('未获得文件夹写入权限，请重新选择或使用浏览器下载。');}
 }
 return <><button type="button" aria-label="设置导出目录" title={folder?'导出到 '+folder.name:'导出目录 · 浏览器下载'} className={styles.folder} aria-pressed={!!folder} disabled={busy} onClick={()=>{setSaveDirectory(!!remembered);setOpen(true);}}><UiIcon name="folder" size={16}/></button>
 {open&&createPortal(<Modal label="导出目录" close={close}><header><h2>导出目录</h2><button aria-label="关闭目录设置" onClick={close}>×</button></header>
 <p>当前使用{folder?'文件夹「'+folder.name+'」':'浏览器下载'}。同名文件自动编号。</p>
 {supported&&storageKey&&<><label><input type="checkbox" style={{width:16,height:16}} checked={saveDirectory} onChange={e=>setSaveDirectory(e.target.checked)}/> 记住此文件的目录</label>
 <p>选择文件夹时生效，仅保存在当前浏览器，权限到期后需重新授权。</p>
 {remembered&&!folder&&<button onClick={()=>void reuse()}>重新使用上次目录 · {remembered.name}</button>}</>}
 {!supported&&<p>请在支持目录授权的浏览器通过 HTTPS 打开。当前可使用浏览器下载。</p>}
 {error&&<p role="alert">{error}</p>}
 <footer><button disabled={!folder&&!remembered} onClick={()=>void useDirectory()}>恢复浏览器下载</button><button disabled={!supported} onClick={()=>void pick()}>选择文件夹</button></footer>
 </Modal>,document.body)}</>;
}
