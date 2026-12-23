import {useMemo} from 'react';
import type {DesignDocument} from '@design/document';
import styles from './designer.module.css';
export function SavedSlices({doc,pageId,selected,onSelect,onRename,onDelete}:{doc:DesignDocument;pageId:string;selected?:string;onSelect:(id:string)=>void;onRename?:(id:string,name:string)=>void;onDelete?:(id:string)=>void}){
 const slices=Object.values(doc.slices||{}).filter(s=>s.pageId===pageId);
 const configured=useMemo(()=>{
   const pending=[...(doc.pages.find(p=>p.id===pageId)?.children||[])];
   let count=0;
   while(pending.length){
     const node=doc.nodes[pending.pop()!];
     if(!node)continue;
     if(node.exportSettings?.length)count++;
     for(const child of node.children)pending.push(child);
   }
   return count;
 },[doc,pageId]);
 return <section className={styles.propertySection}><h3>区域切图 <small>{slices.length}</small></h3>
 <p className={styles.help}>当前页已配置导出的图层 {configured} 个{!slices.length&&'，尚未划定切图区域'}。</p>{slices.map(s=><div className={styles.savedSliceRow} key={s.id}><button aria-pressed={s.id===selected} onClick={()=>onSelect(s.id)}>{s.id===selected?'▣':'▢'} {s.name}</button>{s.id===selected&&onRename&&<input aria-label="切图名称" key={s.id+s.name} defaultValue={s.name} maxLength={120} onBlur={e=>{const name=e.target.value.trim();if(name&&name!==s.name)onRename(s.id,name);else e.target.value=s.name;}} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}/>}{s.id===selected&&onDelete&&<button aria-label={'删除切图 '+s.name} onClick={()=>onDelete(s.id)}>删除</button>}</div>)}</section>;
}
