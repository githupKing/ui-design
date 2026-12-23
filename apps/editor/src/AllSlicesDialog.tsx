import {useContext,useEffect,useMemo,useRef,useState} from 'react';
import type {DesignDocument,RasterFormat} from '@design/document';
import {useResourceBatches} from './ResourceBatches';
import {resourceBatchJobs,exportPlacement,exportPlan,type ExportTarget} from '@design/renderer-konva';
import {copyText,type ImageCache} from '@design/shared-ui';
import {boardResources,handoffIndex,isConfiguredResource,type HandoffResource} from '../../../packages/editor-core/src/handoff';
import {exportResourceFiles,renderExportPDF,renderExportSVG} from './asset-export';
import {Destination,ExportDirectory,namedResources} from './ExportDirectory';
import {ResourcePreview} from './ResourcePanel';
import {Modal} from './Modal';
import styles from './all-slices.module.css';

type Props={doc:DesignDocument;resources?:HandoffResource[];images:Pick<ImageCache,'load'|'dataURL'>;pageId:string;boardId?:string;
 exportPNG:(target:ExportTarget,scale:number,format:RasterFormat)=>Promise<string>;close:()=>void};

import {PdfPreflight} from './PdfPreflight';
export function AllSlicesDialog({doc,resources,images,pageId,boardId,exportPNG,close}:Props){
 const destination=useContext(Destination)!;
 const all=useMemo(()=>(resources??namedResources(doc,handoffIndex(doc).resources,destination.aliases)).filter(isConfiguredResource),[doc,resources,destination.aliases]);
 const [scope,setScope]=useState('all'),[query,setQuery]=useState(''),[page,setPage]=useState(0);
 const [omit,setOmit]=useState(new Set<string>()),[busy,setBusy]=useState(false),[status,setStatus]=useState(''),[manual,setManual]=useState('');
 const [file,setFile]=useState<{url:string;name:string}>();
 const request=useRef(0),snapshot=useRef(doc);snapshot.current=doc;
 useEffect(()=>()=>{request.current++;},[]);
 useEffect(()=>()=>{if(file)URL.revokeObjectURL(file.url);},[file]);
 const filtered=useMemo(()=>{
   const pool=scope==='board'&&boardId?boardResources(doc,all,boardId,pageId):scope==='all'?all:all.filter(r=>r.pageId===scope.slice(5));
   const needle=query.trim().toLowerCase();
   return pool.filter(r=>r.path.toLowerCase().includes(needle)||r.name.toLowerCase().includes(needle));
 },[doc,all,scope,boardId,pageId,query]);
 const enabled=useMemo(()=>filtered.filter(r=>!r.hidden),[filtered]);
 const chosen=useMemo(()=>enabled.filter(r=>!omit.has(r.key)),[enabled,omit]);
 const {batch,picker,total}=useResourceBatches(chosen,busy);
 useEffect(()=>{setFile(undefined);setManual('');setStatus('');},[doc,batch]);
 const last=Math.max(0,Math.ceil(filtered.length/16)-1),current=Math.min(page,last);
 const plan=useMemo(()=>{
   if(!batch.count)return;
   try{
     const jobs=resourceBatchJobs(doc,batch);
     // The exporter uses these same targets and resolves duplicate basenames in selection order.
     const byTarget=new Map<ExportTarget,HandoffResource>(batch.groups.map(r=>[r.target,r]));
     const names=new Map<string,string[]>();
     const placements=new Map<ExportTarget,ReturnType<typeof exportPlacement>>();
     const files=jobs.map(({target,rule,name})=>{
       const r=byTarget.get(target)!;
       const list=names.get(r.key)||[];list.push(name);names.set(r.key,list);
       if(r.nodeId&&!placements.has(target))placements.set(target,exportPlacement(doc,exportPlan(doc,target)));
       return {file:name,layer:r.path,pageId:r.pageId,nodeId:r.nodeId,sliceId:r.sliceId,format:rule.format,scale:rule.scale,...placements.get(target)};
     });
     return {files,names};
   }catch(e){return {error:(e as Error).message};}
 },[doc,batch]);
 function invalidate(){
   request.current++;setStatus('');setManual('');setFile(undefined);
 }
 function changeFilter(){invalidate();setPage(0);}
 function toggleFiltered(checked:boolean){
   invalidate();
   setOmit(previous=>{
     const next=new Set(previous);
     for(const item of enabled){
       if(checked)next.delete(item.key);else next.add(item.key);
     }
     return next;
   });
 }
 async function manifest(){
   if(!plan?.files)return;
   const token=++request.current,value=JSON.stringify(plan.files,null,2),ok=await copyText(value);
   if(token!==request.current||doc!==snapshot.current)return;
   setManual(ok?'':value);setStatus(ok?'已复制 '+batch.count+' 个文件的名称、图层路径与导出配置':'请选择清单手动复制');
 }
 async function download(){
   if(busy||!plan?.files)return;
   invalidate();const token=request.current;
   const check=()=>{if(token!==request.current||doc!==snapshot.current)throw Error('文档已更新，请重新核对切图');};
   const svg=(t:ExportTarget)=>renderExportSVG(doc,t,id=>images.dataURL(id),check);
   setBusy(true);setStatus('准备导出…');
   try{
     const result=await exportResourceFiles(doc,batch,svg,exportPNG,(t,s)=>renderExportPDF(doc,t,s,()=>svg(t)),check,
       (i,n)=>{check();setStatus('正在生成 '+i+' / '+n);});
     check();const url=URL.createObjectURL(result.blob);setFile({url,name:result.name});
     const message=await destination.save(result.blob,result.name,url);
     check();setStatus(message||'已生成 '+result.count+' 个文件');
   }catch(error){if(token===request.current)setStatus((error as Error).message);}
   finally{if(token===request.current)setBusy(false);}
 }
 return <Modal label="导出所有切图" close={close}>
  <div className={styles.batch}>
   <header><h2>导出所有切图</h2><ExportDirectory busy={busy}/><button aria-label="关闭批量导出" onClick={close}>×</button></header>
   <div className={styles.filter}>
    <select aria-label="批量导出范围" disabled={busy} value={scope} onChange={e=>{setScope(e.target.value);changeFilter();}}>
     <option value="all">全部文件</option>{boardId&&<option value="board">当前画板</option>}
     {doc.pages.map(p=><option key={p.id} value={'page:'+p.id}>{p.name}</option>)}
    </select>
    <input type="search" aria-label="筛选已配置切图" disabled={busy} placeholder="搜索已配置图层或区域切图" value={query} onChange={e=>{setQuery(e.target.value);changeFilter();}}/>
   </div>
   <div className={styles.selection}>
    <label><input type="checkbox" aria-label="全选当前筛选切图" ref={el=>{if(el)el.indeterminate=!!chosen.length&&chosen.length<enabled.length;}}
     checked={!!enabled.length&&chosen.length===enabled.length} disabled={busy||!enabled.length}
     onChange={e=>toggleFiltered(e.target.checked)}/>全选筛选结果</label>
    <span>{enabled.length} 项可导出{filtered.length>enabled.length?' · 已排除 '+(filtered.length-enabled.length)+' 项隐藏图层':''}</span>
   </div>
   <div className={styles.list} key={current+':'+scope+':'+query}>
    {filtered.slice(16*current,16*current+16).map(item=><label key={item.key} className={styles.row} aria-disabled={item.hidden}>
     <input type="checkbox" aria-label={'导出切图 '+item.name} disabled={busy||item.hidden} checked={!item.hidden&&!omit.has(item.key)}
      onChange={()=>{invalidate();const next=new Set(omit);if(!next.delete(item.key))next.add(item.key);setOmit(next);}}/>
     <ResourcePreview doc={doc} item={item} images={images}/>
     <span><strong title={item.path}>{item.name}</strong><small title={item.path}>{item.path}</small>
     <small>{item.hidden?'图层已隐藏':plan?.names?.get(item.key)?.join(' · ')||item.rules.map(r=>r.scale+'× '+r.format).join(' · ')}</small></span>
    </label>)}
    {!filtered.length&&<p>{all.length?'没有匹配的切图':'还没有切图。请先在图层上保存导出配置，或按 S 创建区域切图。'}</p>}
   </div>
   {last>0&&<div className={styles.pages}><button disabled={!current} onClick={()=>setPage(current-1)}>上一页</button>{current+1} / {last+1}<button disabled={current===last} onClick={()=>setPage(current+1)}>下一页</button></div>}
   {manual&&<textarea readOnly aria-label="切图交付清单" value={manual} onFocus={e=>e.target.select()}/>}
   <PdfPreflight doc={doc} items={batch.groups}/>
   {(status||plan?.error||file)&&<div role="status">{plan?.error||status} {file&&<a href={file.url} download={file.name}>再次下载 ZIP</a>}</div>}
   <div className={styles.actions}><span>{query.trim()||scope!=='all'?'当前筛选 · ':''}已选 {chosen.length} 项 · {total} 个文件</span>
    {picker}
    <button disabled={busy||!plan?.files} onClick={()=>void manifest()}>{picker?'复制本包清单':'复制清单'}</button>
    <button className={styles.save} disabled={busy||!plan?.files} onClick={()=>void download()}>{picker?'导出本包 ZIP':'导出 ZIP'}</button>
   </div>
  </div>
 </Modal>;
}
