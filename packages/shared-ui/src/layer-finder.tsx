import {useLayoutEffect,useMemo,useRef,useState,type RefObject} from 'react';
import type {DesignDocument,DesignNode} from '@design/document';
import {collapsePage,collapsedBranches,layerIdentity,layerSearchResult,layerStates,layerTypes,revealLayers,toggleLayerBranch,type LayerMatch} from '../../editor-core/src/layer-rows';
import {layerAncestors} from '../../editor-core/src/selection';
import {UiIcon} from './icons';
import styles from './layer-finder.module.css';

type Filters={type?:(keyof typeof layerTypes)[];state?:(keyof typeof layerStates)[]};
const origins:Record<LayerMatch,string>={name:'名称',content:'内容',both:'名称和内容'};

function highlighted(value:string,needle:string){
 const at=value.toLocaleLowerCase().indexOf(needle);
 if(at<0)return value;
 // Keep the match visible in deeply indented rows. Never split an emoji at the cut.
 const before=Array.from(value.slice(Math.max(0,at-6),at)).slice(-3).join('');
 const end=at+needle.length,tail=Array.from(value.slice(end,end+80)).slice(0,40).join('');
 return <>{at>before.length?'…':''}{before}<mark className={styles.highlight}>{value.slice(at,end)}</mark>{tail}{end+tail.length<value.length?'…':''}</>;
}

/** Keep the name and the editable string separate, including for imported documents. */
export function LayerHeading({node}:{node:DesignNode}){
 const {name,summary}=layerIdentity(node);
 return <div className={styles.heading} data-layer-heading={node.id}>
  <h3 title={name}>{name}</h3>
  {summary&&<div className={styles.headingSummary} title={summary}><span>内容</span>{summary}</div>}
 </div>;
}
interface View {x:number;y:number;zoom:number}
type SearchOrigin={ids:string[];top:number;view?:View;preview?:string};
type LayerSession={pageId:string;activeId?:string;query:string;filter:Filters;open:boolean;collapsed:ReadonlySet<string>;origin?:SearchOrigin;scroll:number};
// A mode switch remounts the sidebar. Keep its state with this file's store, never in the URL.
const sessions=new WeakMap<object,LayerSession>();
function sessionFor(owner:object,pageId:string){
 const session=sessions.get(owner);
 return session?.pageId===pageId?session:undefined;
}
export function initialLayerExpansion(owner:object,pageId:string,doc:DesignDocument){
 const saved=sessionFor(owner,pageId);
 return saved?new Set(saved.collapsed):collapsedBranches(doc);
}
interface FinderOptions {
 owner:object;
 doc:DesignDocument;pageId:string;collapsed:ReadonlySet<string>;selection:string[];
 setCollapsed:(change:(current:Set<string>)=>Set<string>)=>void;activeId?:string;
 tree:RefObject<HTMLDivElement>;canvas:RefObject<HTMLDivElement>;
 renderer:RefObject<{fit:(ids:string[])=>void;getViewport:()=>View;restoreViewport:(view:View)=>void}|undefined>;
 input:RefObject<HTMLInputElement>;select:(ids:string[])=>void;label:string;total?:number;
}

/** Enter previews matches. Escape cancels a preview, while clicking a row commits the selection. */
export function useLayerFinder({owner,doc,pageId,collapsed,setCollapsed,selection,activeId,tree,canvas,renderer,input,select,label,total}:FinderOptions){
 const initial=useRef(sessionFor(owner,pageId));
 const [query,setQuery]=useState(initial.current?.query||''),[filter,setFilter]=useState<Filters>(initial.current?.filter||{}),[open,setOpen]=useState(initial.current?.open||false);
 const origin=useRef<SearchOrigin|undefined>(initial.current?.origin),currentPage=useRef(pageId);
 const result=useMemo(()=>layerSearchResult(doc,pageId,collapsed,query,filter),[doc,pageId,collapsed,query,filter]);
 const {active,results,matchCount,sources}=result;
 const previewing=!!origin.current?.preview&&selection.length===1&&selection[0]===origin.current.preview;
 const [revealRequest,reveal]=useState(0);
 const previous=useRef(initial.current&&initial.current.activeId===activeId?selection:undefined);
 useLayoutEffect(()=>{
  if(previewing||previous.current===selection)return;
  previous.current=selection;
  if(selection.length)setCollapsed(old=>revealLayers(doc,old,selection));
 },[selection,previewing,pageId]);
 const path=activeId?layerAncestors(doc,activeId).map(id=>doc.nodes[id].name).join(' / '):'';
 function showSelection(){
  clear();
  setCollapsed(old=>revealLayers(doc,old,selection));
  reveal(n=>n+1);
 }
 function toggle(id:string,recursive:boolean){
  setCollapsed(old=>toggleLayerBranch(doc,old,id,recursive));
 }
 const clear=()=>{setQuery('');setFilter({});setOpen(false);origin.current=undefined;};
 useLayoutEffect(()=>{
  if(currentPage.current!==pageId){clear();currentPage.current=pageId;initial.current=undefined;}
 },[pageId]);
 useLayoutEffect(()=>{
  const element=tree.current;
  if(!element||!initial.current||initial.current.activeId!==activeId)return;
  const top=initial.current.scroll;
  const frame=requestAnimationFrame(()=>{if(tree.current===element)element.scrollTop=top;});
  return ()=>cancelAnimationFrame(frame);
 },[tree,pageId]);
 // React renders the incoming mode before unmounting the old sidebar. Publish
 // on commit, so the incoming mode sees even the most recent filter change.
 useLayoutEffect(()=>{
  sessions.set(owner,{pageId,activeId,query,filter,open,collapsed,origin:origin.current,scroll:tree.current?.scrollTop||0});
 },[owner,pageId,activeId,query,filter,open,collapsed,tree,previewing]);
 useLayoutEffect(()=>{
  const element=tree.current;
  if(!element)return;
  const rememberScroll=()=>{
   const current=sessionFor(owner,pageId);
   if(current)current.scroll=element.scrollTop;
  };
  element.addEventListener('scroll',rememberScroll,{passive:true});
  return ()=>element.removeEventListener('scroll',rememberScroll);
 },[owner,pageId,tree]);
 function remember(){
  origin.current??={ids:selection,top:tree.current?.scrollTop||0,view:renderer.current?.getViewport()};
  if(tree.current)tree.current.scrollTop=0;
 }
 function close(cancel:boolean){
  const from=origin.current;
  clear();
  if(cancel&&from){
   if(from.preview&&selection.length===1&&selection[0]===from.preview){
    select(from.ids.filter(id=>doc.nodes[id]));
    if(from.view)renderer.current?.restoreViewport(from.view);
   }
   requestAnimationFrame(()=>{if(tree.current)tree.current.scrollTop=from.top;});
  }
  canvas.current?.focus({preventScroll:true});
 }
 function next(step:number){
  if(!results.length)return;
  const index=results.indexOf(selection.at(-1)||'');
  const id=results[((index<0&&step<0?0:index)+step+results.length)%results.length];
  if(origin.current)origin.current.preview=id;
  select([id]);if(doc.nodes[id].visible)renderer.current?.fit([id]);input.current?.focus({preventScroll:true});
 }
 const needle=query.trim().toLocaleLowerCase();
 function rowLabel(n:DesignNode){
  const {name,summary}=layerIdentity(n),source=sources.get(n.id);
  const bodyHit=source==='content'||source==='both';
  const detail=summary||(source==='content'?n.text?.content:undefined);
  const description=[source?'命中'+origins[source]:'',detail?'当前内容 '+detail:''].filter(Boolean).join(' · ');
  const line=(value:string,tag?:string)=><span className={styles.line}>
   {tag&&<span className={styles.origin}>{tag}</span>}
   <span>{tag?highlighted(value,needle):value}</span>
  </span>;
  const nameTag=source==='both'&&!detail?'名称和内容':source==='name'||source==='both'?'名称':undefined;
  const caption=<span className={styles.caption} data-match={source} title={description?name+'\n'+description:name}>
   {line(name,nameTag)}
   {detail&&<span className={styles.summaryLine}>{line(bodyHit?n.text!.content:detail,bodyHit?'内容':undefined)}</span>}
  </span>;
  return {name,caption,description:description||undefined};
 }
 const count=(filter.type?.length||0)+(filter.state?.length||0);
 function group<K extends keyof Filters>(key:K,options:Record<string,string>,title:string){
  const chosen:readonly string[]=filter[key]||[];
  return <div role="group" aria-label={title} className={styles.options}>
   {Object.entries(options).map(([id,name])=>{
    const checked=id==='all'?!chosen.length:chosen.includes(id);
    return <label key={id} data-checked={checked}>
     <input type="checkbox" checked={checked} onChange={()=>{
      remember();
      const next=id==='all'?[]:checked?chosen.filter(v=>v!==id):[...chosen,id];
      setFilter({...filter,[key]:next.length?next:undefined});
     }}/>{name}
    </label>;
   })}
  </div>;
 }
 const controls=<div className={styles.finder} onKeyDown={e=>{
  if(e.nativeEvent.isComposing||e.keyCode===229)return;
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(true);}
 }}>
  <div className={styles.bar}>
   <button type="button" title="按类型和状态筛选" aria-label="筛选图层" aria-expanded={open} aria-pressed={count>0} onClick={()=>setOpen(!open)}>
    <UiIcon name="search" size={14}/><UiIcon name="down" size={11}/>
   </button>
   <label><input aria-label={label} ref={input} placeholder="搜索图层或文字…" value={query}
    onChange={e=>{remember();setQuery(e.target.value);}}
    onKeyDown={e=>{
     if(e.nativeEvent.isComposing||e.keyCode===229)return;
     if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='f'){e.preventDefault();input.current?.select();return;}
     if(!active)return;
     if(e.key==='Enter'||e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault();next(e.shiftKey||e.key==='ArrowUp'?-1:1);
     }
    }}/><span aria-live="polite" title={active?'匹配图层数量':'图层数量'}>{active?matchCount:total??matchCount}</span></label>
   {active&&<button type="button" aria-label="清除图层筛选" title="清除筛选并保留选区" onClick={()=>close(false)}>×</button>}
   {!active&&<button type="button" title="全部收拢" aria-label="全部收拢" onClick={()=>{
    setCollapsed(old=>collapsePage(doc,pageId,old));
    if(tree.current)tree.current.scrollTop=0;
   }}><UiIcon name="foldLayers" size={16}/></button>}
  </div>
  {!active&&<button type="button" className={styles.reveal} aria-label="展开到选中" onClick={showSelection} disabled={!activeId}
    title={activeId?(path?path+' / ':'')+(doc.nodes[activeId]?.name||'')+' · 展开到选中':'选择图层后可定位到所在容器'}>
    <UiIcon name="locateLayer" size={14}/><span>{path||(activeId?'展开到选中':'当前页面 · '+doc.pages.find(p=>p.id===pageId)?.name)}</span>
  </button>}
  {open?<div className={styles.filters}>
    {group('type',layerTypes,'图层类型')}
    {group('state',layerStates,'图层状态')}
  </div>:count>0&&<button className={styles.summary} onClick={()=>setOpen(true)}>
    <span>{[filter.type?.map(v=>layerTypes[v]).join('、'),filter.state?.map(v=>layerStates[v]).join('、')].filter(Boolean).join(' · ')}</span>
    <UiIcon name="down" size={11}/>
  </button>}
  {active&&(results.length?<div className={styles.actions}>
   <button aria-label="上一个匹配图层" onClick={()=>next(-1)} title="上一个（Shift + Enter）">↑</button>
   <button aria-label="下一个匹配图层" onClick={()=>next(1)} title="下一个（Enter）">↓</button>
   <button onClick={()=>{select(results);close(false);}}>选中全部匹配项</button>
  </div>:<p role="status">没有匹配的图层</p>)}
 </div>;
 return {...result,toggle,revealRequest,previewing,committed:previewing?origin.current!.ids:selection,open,cancel:()=>close(true),clear,controls,label:rowLabel,commit:()=>{origin.current=undefined;}};
}
