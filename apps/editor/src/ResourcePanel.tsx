import {useEffect,useMemo,useRef,useState} from 'react';
import type {DesignDocument} from '@design/document';
import {useResourceBatches} from './ResourceBatches';
import {resourceBatchJobs,exportPlan,exportPlacement,type ExportTarget} from '@design/renderer-konva';
import {ApiError} from '@design/api-client';
import {inspectNode} from '@design/inspector';
import {copyText,UiIcon,type ImageCache} from '@design/shared-ui';
import {boardResources,deliveryResources,matchesDevelopment,developmentLabels,type HandoffResource,type StatusFilter} from '../../../packages/editor-core/src/handoff';
import {exportResourceFiles,renderExportSVG} from './asset-export';
import type {RasterFormat} from '@design/document';
import {useContext} from 'react';
import {Destination,ExportDirectory} from './ExportDirectory';
import styles from './resources.module.css';
type Images=Pick<ImageCache,'load'|'dataURL'>;
export function ResourcePreview({doc,item,images}:{doc:DesignDocument;item:HandoffResource;images:Images}){
 const ref=useRef<HTMLDivElement>(null),[visible,setVisible]=useState(false),[url,setURL]=useState(''),[failed,setFailed]=useState(false);
 useEffect(()=>{const observer=new IntersectionObserver(([entry])=>{if(entry.isIntersecting){setVisible(true);observer.disconnect();}},{rootMargin:'80px'});observer.observe(ref.current!);return()=>observer.disconnect();},[]);
 useEffect(()=>{if(!visible||item.hidden)return;let cancelled=false,objectURL='';setURL('');setFailed(false);void renderExportSVG(doc,item.target,id=>images.dataURL(id),()=>{if(cancelled)throw Error('cancelled');}).then(svg=>{if(!cancelled){objectURL=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));setURL(objectURL);}}).catch(()=>{if(!cancelled)setFailed(true);});return()=>{cancelled=true;if(objectURL)URL.revokeObjectURL(objectURL);};},[visible,doc,item.key,item.hidden,images]);
 return <div ref={ref} className={styles.thumb}>{url?<img src={url} alt={item.name+' 资源缩略图'} onError={()=>{setURL('');setFailed(true);}}/>:<UiIcon name={item.source==='image'?'image':'frame'} size={20}/>} {failed&&<span title="预览失败，可定位图层后重试">!</span>}</div>;
}
// The document store survives an edit/developer mode switch. Retain keys only
// for its lifetime, without persisting file data in browser storage.
const checkedByFile=new WeakMap<object,Set<string>>();
const fileSelection=(owner:object)=>({owner,keys:checkedByFile.get(owner)??new Set<string>(),notice:''});
export function useResourceSelection(owner:object,resources:HandoffResource[]){
 const [state,setState]=useState(()=>fileSelection(owner));
 const chosen=useMemo(()=>owner===state.owner&&state.keys.size
   ?resources.filter(r=>state.keys.has(r.key)&&!r.hidden&&r.rules.length):[],[resources,state,owner]);
 useEffect(()=>{
   if(owner!==state.owner)setState(fileSelection(owner));
   else if(chosen.length!==state.keys.size)setState({owner,keys:new Set(chosen.map(r=>r.key)),
     notice:`已排除 ${state.keys.size-chosen.length} 项隐藏、失效或不可访问的资源`});
   else checkedByFile.set(owner,state.keys);
 },[chosen,owner,state]);
 function setSelected(update:React.SetStateAction<Set<string>>){
   setState(old=>({owner,keys:typeof update==='function'?update(old.owner===owner?old.keys:new Set()):update,notice:''}));
 }
 function exclude(item:HandoffResource){
   const notice='已排除「'+item.name+'」，资源已失效或不可访问。请确认后重新导出。';
   setState(old=>{
     if(old.owner!==owner)return old;
     const keys=new Set(old.keys);keys.delete(item.key);
     return {owner,keys,notice};
   });
   return notice;
 }
 return {chosen,selected:state.keys,setSelected,notice:state.notice,exclude};
}
export interface ResourceListState {
 scope:string;source:string;query:string;status:StatusFilter;includeHidden:boolean;page:number;
}
import {PdfPreflight} from './PdfPreflight';
export function ResourcePanel({canCopy=true,showParts,setShowParts,doc,boardId,pageId,images,exportPNG,pdf,locate,message,resources,basket,initial}:{canCopy?:boolean;showParts?:boolean;setShowParts?:(value:boolean)=>void;initial?:ResourceListState;basket:ReturnType<typeof useResourceSelection>;boardId?:string;resources:HandoffResource[];doc:DesignDocument;pageId:string;images:Images;exportPNG:(t:ExportTarget,scale:number,format:RasterFormat)=>Promise<string>;pdf:(t:ExportTarget,scale:number)=>Promise<Uint8Array>;locate:(item:HandoffResource,list:ResourceListState)=>void;message:(s:string)=>void}){
 const destination=useContext(Destination)!;
 const [scope,setScope]=useState(()=>initial?.scope??(boardId?'board':'all'));
 const [source,setSource]=useState(()=>initial?.source??'delivery');
 const [query,setQuery]=useState(initial?.query??''),[status,setStatus]=useState<StatusFilter>(initial?.status??'all');
 const [includeHidden,setIncludeHidden]=useState(initial?.includeHidden??false),[page,setPage]=useState(initial?.page??0);
 const {chosen,selected,setSelected,notice}=basket;
 const [busy,setBusy]=useState(false),[progress,setProgress]=useState(''),[download,setDownload]=useState<{url:string;name:string;doc:DesignDocument;count:number}>();
 const {batch,picker,total}=useResourceBatches(chosen,busy);
 const current=useRef(doc),alive=useRef(true),working=useRef(false);current.current=doc;
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 useEffect(()=>()=>{if(download)URL.revokeObjectURL(download.url);},[download]);
 useEffect(()=>{setDownload(undefined);setProgress('');},[doc,selected,batch]);
 const scoped=useMemo(()=>{
  if(scope==='board'&&boardId)return boardResources(doc,resources,boardId,pageId);
  return scope==='all'?resources:resources.filter(r=>r.pageId===(scope==='current'?pageId:scope.slice(5)));
 },[doc,resources,scope,pageId,boardId]);
 const visible=useMemo(()=>scoped.filter(r=>includeHidden||!r.hidden),[scoped,includeHidden]);
 const delivery=useMemo(()=>deliveryResources(visible,includeHidden),[visible,includeHidden]);
 const filtered=useMemo(()=>{
  const needle=query.trim().toLocaleLowerCase();
  const pool=source==='delivery'?delivery:visible;
  return pool.filter(r=>(source==='delivery'||source==='all'||r.source===source)&&matchesDevelopment(r.status,status)&&(r.path.toLocaleLowerCase().includes(needle)||r.name.toLocaleLowerCase().includes(needle)));
 },[visible,delivery,source,status,query]);
 function changeFilter(){
  setPage(0);setParams(undefined);request.current++;
 }
 const outside=chosen.length-filtered.filter(r=>selected.has(r.key)&&!r.hidden).length;
 const last=Math.max(0,Math.ceil(filtered.length/20)-1),currentPage=Math.min(page,last),shown=filtered.slice(currentPage*20,currentPage*20+20);
 const [showNames,setShowNames]=useState(false);
 const preview=useMemo(()=>{
   if(!showNames||!batch.count)return;
   try{return {names:resourceBatchJobs(doc,batch).map(j=>j.name)};}
   catch(error){return {error:(error as Error).message};}
 },[showNames,doc,batch]);
 const [params,setParams]=useState<{key:string;value:string;copied:boolean}>();
 useEffect(()=>setParams(undefined),[doc]);
 const request=useRef(0);
 async function copy(item:HandoffResource){if(!canCopy)return;
   const seq=++request.current;
   const placement='ids' in item.target&&!item.hidden?exportPlacement(doc,exportPlan(doc,item.target)):undefined;
   const value=JSON.stringify({name:item.name,path:item.path,source:item.source,parameters:item.nodeId?inspectNode(doc,item.nodeId):item.target,exportSettings:item.rules,...placement},null,2);
   const copied=await copyText(value);
   if(!alive.current||current.current!==doc||seq!==request.current)return;
   setParams({key:item.key,value,copied});
   message(copied?'资源参数已复制':'请在资源下方手动复制参数');
 }
 function toggle(key:string){setSelected(old=>{const next=new Set(old);next.has(key)?next.delete(key):next.add(key);return next;});}
 async function save(){
  if(working.current||!batch.count)return;working.current=true;setBusy(true);setDownload(undefined);setProgress('正在准备资源…');const snapshot=doc;
  const check=()=>{if(!alive.current||snapshot!==current.current)throw Error('文档已更新，请重新导出');};
  // Don't silently hand back a partial ZIP. Only remove a confirmed unavailable
  // item; a temporary network failure must preserve the entire selection.
  async function render<T>(target:ExportTarget,fn:()=>Promise<T>){
   try{return await fn();}
   catch(error){
    check();
    const item=chosen.find(r=>r.target===target);
    if(item&&((error instanceof ApiError&&[403,404,410].includes(error.status))||
       (error instanceof DOMException&&error.name==='NotFoundError')))throw Error(basket.exclude(item));
    throw error;
   }
  }
  try{const output=await exportResourceFiles(snapshot,batch,
    t=>render(t,()=>renderExportSVG(snapshot,t,id=>images.dataURL(id),check)),
    (t,s,f)=>render(t,()=>exportPNG(t,s,f)),(t,s)=>render(t,()=>pdf(t,s)),check,(done,count)=>{if(alive.current)setProgress(`正在生成 ${done} / ${count}`);});check();const url=URL.createObjectURL(output.blob);setDownload({url,name:output.name,doc:snapshot,count:output.count});const result=await destination.save(output.blob,output.name,url);setProgress(`已生成 ${output.count} 个文件`);message(result||`已按资源导出配置生成 ${output.count} 个文件`);}catch(e){if(alive.current){setProgress('');message((e as Error).message);}}finally{working.current=false;if(alive.current)setBusy(false);}
 }
 return <section className={styles.resources} aria-label="集中切图资源"><div className={styles.heading}><h3>{scope==='board'&&boardId?doc.nodes[boardId].name:'文件资源'} <small>{filtered.length}</small></h3><ExportDirectory busy={busy}/></div>{source==='delivery'&&visible.length>delivery.length&&<button className={styles.expand} disabled={busy} onClick={()=>{setSource('all');changeFilter();}}>显示自动识别项（{visible.length-delivery.length}）</button>}<input disabled={busy} type="search" aria-label="搜索切图资源" placeholder="搜索名称或图层路径" value={query} onChange={e=>{setQuery(e.target.value);changeFilter();}}/><div className={styles.filters}><select disabled={busy} aria-label="资源页面" value={scope} onChange={e=>{setScope(e.target.value);setSource(e.target.value==='board'?'delivery':'all');changeFilter();}}>{boardId&&<option value="board">当前画板</option>}<option value="all">全部文件</option><option value="current">当前页面</option>{doc.pages.map(p=><option key={p.id} value={'page:'+p.id}>{p.name}</option>)}</select><select disabled={busy} aria-label="资源来源" value={source} onChange={e=>{setSource(e.target.value);changeFilter();}}><option value="delivery">交付资源</option><option value="all">全部来源</option><option value="configured">已配置图层</option><option value="image">图片</option><option value="icon">自动识别图标</option><option value="slice">区域切图</option></select></div><select disabled={busy} aria-label="资源开发状态" value={status} onChange={e=>{setStatus(e.target.value as StatusFilter);changeFilter();}}><option value="all">全部开发状态</option>{Object.entries(developmentLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select><label className={styles.showHidden}><input disabled={busy} type="checkbox" checked={includeHidden} onChange={e=>{setIncludeHidden(e.target.checked);changeFilter();}}/>显示隐藏图层</label>
 {setShowParts&&(source==='all'||source==='icon'||source==='delivery'&&delivery.length===visible.length)&&<div className={styles.iconModes} role="group" aria-label="图标识别方式">
   <button disabled={busy} aria-pressed={!showParts} onClick={()=>{setShowParts(false);changeFilter();}}>完整图标</button>
   <button disabled={busy} aria-pressed={!!showParts} onClick={()=>{setShowParts(true);changeFilter();}}>内部路径</button>
 </div>}
 <div className={styles.selectBar}><button disabled={!filtered.some(r=>!r.hidden)||busy} onClick={()=>setSelected(old=>new Set([...old,...filtered.filter(r=>!r.hidden).map(r=>r.key)]))}>选择筛选结果</button><button disabled={!selected.size||busy} onClick={()=>setSelected(new Set())}>清空选择</button><span>{filtered.length} 项</span></div>
 <div className={styles.cards}>{shown.map(item=><article key={item.key} className={`${styles.card} ${item.hidden?styles.hidden:''}`}><input aria-label={'选择资源 '+item.name} type="checkbox" disabled={item.hidden||busy} checked={!item.hidden&&selected.has(item.key)} onChange={()=>toggle(item.key)}/><ResourcePreview doc={doc} item={item} images={images}/><div className={styles.info}><strong title={item.path}>{item.name}</strong><span>{item.source==='icon'?'图标 · ':''}{item.hidden?'图层已隐藏':item.rules.map(r=>r.format+(r.format==='PNG'?` ${r.scale}×`:'')).join(' · ')}</span><button aria-label={'预览资源 '+item.name} disabled={busy||item.hidden} onClick={()=>locate(item,{scope,source,query,status,includeHidden,page:currentPage})}>定位预览</button>{canCopy&&<button aria-label={'复制资源参数 '+item.name} onClick={()=>void copy(item)}>复制参数</button>}
 {params?.key===item.key&&<details className={styles.params} open={!params.copied}>
   <summary>{params.copied?'查看已复制参数':'手动复制参数'}</summary>
   <textarea readOnly aria-label="资源参数 JSON" value={params.value} onFocus={e=>e.currentTarget.select()}/>
 </details>}</div></article>)}</div>
 {!shown.length&&<div className={styles.empty}><UiIcon name="image" size={28}/><p>{resources.length?'没有匹配的资源':'还没有可交付的切图资源'}</p><small>设计者可在图层的导出面板保存倍率和格式。</small></div>}
 {last>0&&<div className={styles.pagination}><button disabled={currentPage===0} onClick={()=>setPage(currentPage-1)}>上一页</button><span>{currentPage+1} / {last+1}</span><button disabled={currentPage===last} onClick={()=>setPage(currentPage+1)}>下一页</button></div>}
 <div className={styles.footer}><PdfPreflight doc={doc} items={batch.groups}/><span>已选 {chosen.length} 项 · {total} 个文件</span>{outside>0&&<small role="status">含筛选范围外 {outside} 项</small>}{notice&&<small role="status">{notice}</small>}{picker}{total>0&&<details className={styles.filenameList} open={showNames} onToggle={e=>setShowNames(e.currentTarget.open)}>
  <summary>导出文件名（{batch.count}）</summary>
  {preview?.error?<small role="alert">{preview.error}</small>:<ol>{preview?.names?.map(name=><li key={name}>{name}</li>)}</ol>}
 </details>}<button className={styles.export} disabled={busy||!batch.count} onClick={()=>void save()}><UiIcon name="download" size={15}/>{busy?progress:`导出 ${batch.count} 个文件 · ZIP`}</button>{!busy&&progress&&<small role="status">{progress}</small>}{download?.doc===doc&&<a href={download.url} download={download.name}>下载已生成的 ZIP · {download.count} 个文件</a>}</div></section>;
}
