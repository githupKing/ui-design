import {useMemo,useState} from 'react';
import type {DesignDocument} from '@design/document';
import {libraryReplacementPlan} from '../../../packages/editor-core/src/library-replacement';
import styles from './share.module.css';
export function LibraryReplacement({doc,source,targetId,names,busy,apply}:{doc:DesignDocument;source:DesignDocument;targetId:string;names:Record<string,string>;busy:boolean;apply:(from:string,choices:Record<string,string>)=>void}){
 const libraries=[...new Set([...Object.values(doc.nodes),...Object.values(doc.styles),...Object.values(doc.variables?.items||{})].flatMap(v=>v.library&&v.library.fileId!==targetId?[v.library.fileId]:[]))];
 const [from,setFrom]=useState(''),[changes,setChanges]=useState<Record<string,string>>({}),[page,setPage]=useState(0),[resources,setResources]=useState(true);
 const plan=useMemo(()=>from?libraryReplacementPlan(doc,source,from):[],[doc,source,from]),choices=Object.fromEntries(plan.map(r=>[r.id,r.kind!=='component'&&!resources?'':changes[r.id]??r.targetId??''])),count=Object.values(choices).filter(Boolean).length,last=Math.max(0,Math.ceil(plan.length/15)-1),current=Math.min(last,page);
 if(!libraries.length)return null;
 return <details><summary>替换文件中的共享库</summary><p>按名称、类型和变体属性匹配。先检查替换结果；未匹配的资源保持原状，实例中名称与类型相符的图层覆盖会保留。整次替换可以一次撤销。</p>
 <label>原共享库 <select aria-label="原共享库" value={from} disabled={busy} onChange={e=>{setFrom(e.target.value);setChanges({});setPage(0);}}><option value="">选择要替换的共享库</option>{libraries.map(id=><option key={id} value={id}>{names[id]||'已引入的共享库'}</option>)}</select></label>
 {from&&<><label><input type="checkbox" checked={resources} disabled={busy} onChange={e=>setResources(e.target.checked)}/>同时替换匹配的样式、网格和变量</label><div className={styles.list}>{plan.slice(current*15,current*15+15).map(r=><label key={r.id} style={{display:'flex',gap:12,padding:'8px 0',alignItems:'center'}}><span style={{flex:1}}>{r.name}<small>{{component:'组件',style:'样式',variable:'变量'}[r.kind]} · {r.candidates.length===0?'未匹配':r.candidates.length>1?'有重名资源，请选择':'已匹配'}</small></span><select aria-label={'替换资源 '+r.name} value={choices[r.id]} disabled={busy||!r.candidates.length||r.kind!=='component'&&!resources} onChange={e=>setChanges(v=>({...v,[r.id]:e.target.value}))}><option value="">保留原资源</option>{r.candidates.map((v,i)=><option key={v.id} value={v.id}>{v.name}{r.candidates.length>1?`（${i+1}）`:''}</option>)}</select></label>)}</div>{last>0&&<div><button disabled={!current||busy} onClick={()=>setPage(current-1)}>上一页</button> {current+1} / {last+1} <button disabled={current===last||busy} onClick={()=>setPage(current+1)}>下一页</button></div>}<p>替换 {count} 项，保留 {plan.length-count} 项。</p><button disabled={busy||!count} onClick={()=>apply(from,choices)}>确认替换 {count} 项资源</button></>}
 </details>;
}
