import {useEffect,useMemo,useRef,useState,type PointerEvent} from 'react';
import type {DesignDocument} from '@design/document';
import {UiIcon} from '@design/shared-ui';
import {Icon} from './controls';
import styles from './designer.module.css';

export type PlaceComponent=(id:string,point?:{x:number;y:number},commit?:boolean)=>void;
export function EditorAssets({search,doc,canCreate,canInsert,create,insert,openLibrary,place}:{search:React.Ref<HTMLInputElement>;place:PlaceComponent;doc:DesignDocument;canCreate:boolean;canInsert:boolean;create:()=>void;insert:(id:string)=>void;openLibrary:()=>void}){
 const [query,setQuery]=useState('');
 const drag=useRef<{id:string;x:number;y:number;pointer:number;started:boolean}>(),suppress=useRef(false);
 const finish=useRef(place);finish.current=place;
 const cancel=()=>{
  const d=drag.current;drag.current=undefined;
  if(d){suppress.current=true;finish.current(d.id);}
 };
 useEffect(()=>{
  const key=(e:KeyboardEvent)=>{if(e.key==='Escape'&&drag.current){e.preventDefault();e.stopPropagation();cancel();}};
  window.addEventListener('keydown',key,true);window.addEventListener('blur',cancel);
  return ()=>{window.removeEventListener('keydown',key,true);window.removeEventListener('blur',cancel);cancel();};
 },[doc,canInsert]);
 function track(e:PointerEvent,drop=false){
  const d=drag.current;
  if(!d||d.pointer!==e.pointerId)return;
  if(drop)drag.current=undefined;
  if(!d.started&&Math.hypot(e.clientX-d.x,e.clientY-d.y)<5)return;
  d.started=suppress.current=true;
  place(d.id,{x:e.clientX,y:e.clientY},drop);
 }
 const components=useMemo(()=>Object.values(doc.nodes).filter(n=>n.component&&n.name.toLocaleLowerCase().includes(query.toLocaleLowerCase())),[doc,query]);
 return <section className={styles.assetsPanel} aria-label="设计资源">
  <label className={styles.layerSearchBox}><UiIcon name="search" size={15}/><input ref={search} aria-label="搜索本地组件" placeholder="搜索组件…" value={query} onChange={e=>setQuery(e.target.value)}/></label>
  <button className={styles.libraryEntry} onClick={openLibrary}><Icon name="component" size={16}/><span>共享组件与样式</span><UiIcon name="chevron" size={13}/></button>
  <div className={styles.panelTitle}><strong>本地组件</strong><span>{components.length}</span><button aria-label="将选中图层创建为组件" title="将选中图层创建为组件" disabled={!canCreate} onClick={create}><Icon name="plus" size={15}/></button></div>
  {components.map(n=><button className={styles.assetItem} key={n.id} title={'拖入画布或单击插入 · '+n.name} aria-label={'插入组件 '+n.name} disabled={!canInsert}
    onPointerDown={e=>{if(e.button!==0||!e.isPrimary)return;suppress.current=false;e.currentTarget.setPointerCapture(e.pointerId);drag.current={id:n.id,x:e.clientX,y:e.clientY,pointer:e.pointerId,started:false};}}
    onPointerMove={e=>track(e)} onPointerUp={e=>track(e,true)} onPointerCancel={cancel} onLostPointerCapture={cancel}
    onClick={e=>{if(!suppress.current||e.detail===0)insert(n.id);suppress.current=false;}}><Icon name="component" size={18}/><span>{n.name}</span><Icon name="plus" size={13}/></button>)}
  {!components.length&&<div className={styles.assetsEmpty}><Icon name="component" size={28}/><p>{query?'没有匹配的组件':'还没有本地组件'}</p><span>{query?'试试其他名称。':'选中图层创建组件，或从共享资源库中添加。'}</span></div>}
 </section>;
}
