import {ComponentPropertyDefinitions} from './ExposedComponentProperties';
import {useEffect,useState} from 'react';
import {documentationURL} from '../../../packages/editor-core/src/component-handoff';
import type {DesignDocument,DesignNode} from '@design/document';
import {containingComponent,instanceRoot,type DesignerCommands} from '@design/editor-core';
import styles from './designer.module.css';
function DescriptionEditor({node,commands,run}:{node:DesignNode;commands:DesignerCommands;run:(task:()=>void)=>void}){
 const [description,setDescription]=useState(node.componentInfo?.description||''),[link,setLink]=useState(node.componentInfo?.url||'');
 useEffect(()=>{setDescription(node.componentInfo?.description||'');setLink(node.componentInfo?.url||'');},[node.id,node.componentInfo?.description,node.componentInfo?.url]);
 return <details><summary>组件说明与文档</summary>
  <label className={styles.selectField}>说明<textarea aria-label="组件说明" rows={3} maxLength={2000} value={description} onChange={e=>setDescription(e.target.value)}/></label>
  <label className={styles.selectField}>文档链接<input type="url" aria-label="组件文档链接" maxLength={2048} value={link} placeholder="https://" onChange={e=>setLink(e.target.value)}/></label>
  <button onClick={()=>run(()=>commands.setComponentInfo(node.id,description,link))}>保存组件说明</button>
 </details>;
}
function VariantEditor({node,commands,run}:{node:DesignNode;commands:DesignerCommands;run:(task:()=>void)=>void}){
 const [setId,setSetId]=useState(''),[values,setValues]=useState('');
 useEffect(()=>{setSetId(node.componentVariant?.setId||'');setValues(Object.entries(node.componentVariant?.values||{}).map(([k,v])=>k+'='+v).join('\n'));},[node.id,node.componentVariant]);
 return <details><summary>组件变体</summary><label className={styles.selectField}>变体集合<input aria-label="变体集合" value={setId} maxLength={120} placeholder="例如：按钮" onChange={e=>setSetId(e.target.value)}/></label><label className={styles.selectField}>属性（每行 名称=值）<textarea aria-label="变体属性" value={values} placeholder={'状态=默认\n尺寸=中'} onChange={e=>setValues(e.target.value)}/></label><div className={styles.buttonRow}><button onClick={()=>run(()=>{const entries=values.split('\n').filter(s=>s.trim()).map(row=>{const at=row.indexOf('=');if(at<1||!row.slice(at+1).trim())throw new Error('变体属性格式为：名称=值');return [row.slice(0,at).trim(),row.slice(at+1).trim()];});if(new Set(entries.map(e=>e[0])).size!==entries.length)throw new Error('变体属性名称不能重复');commands.setVariant(node.id,{setId:setId.trim(),values:Object.fromEntries(entries)});})}>保存变体</button>{node.componentVariant&&<button onClick={()=>run(()=>commands.setVariant(node.id,undefined))}>移出变体集合</button>}</div></details>;
}
export function ComponentProperties({doc,ids,pageId,commands,run,select,locate}:{doc:DesignDocument;ids:string[];pageId:string;commands:DesignerCommands;run:(task:()=>void)=>void;select:(ids:string[])=>void;locate:(id:string)=>void}){
 const selected=ids.length===1?doc.nodes[ids[0]]:undefined,root=selected?instanceRoot(doc,selected.id):undefined,main=selected?.component?selected:undefined;
 const definitionOwner=selected&&containingComponent(doc,selected.id);
 const library=Object.values(doc.nodes).filter(n=>n.component);
 const link=documentationURL(main?.componentInfo?.url);
 const parent=selected&&['frame','group'].includes(selected.type)&&!root?selected.id:pageId;
 return <section className={styles.propertySection}><h3>组件库 <small>{library.length}</small></h3>{link&&<a href={link} target="_blank" rel="noopener noreferrer">查看组件文档 ↗</a>}{main?.library&&main.componentInfo?.description&&<p className={styles.help}>{main.componentInfo.description}</p>}{definitionOwner&&<ComponentPropertyDefinitions doc={doc} main={definitionOwner} selectedId={selected?.id} commands={commands} run={run}/>}{root?null:main?<><p className={styles.help}>主组件 · 修改将更新嵌套引用和所有实例</p>{!main.library&&<DescriptionEditor node={main} commands={commands} run={run}/>}<VariantEditor node={main} commands={commands} run={run}/></>:<button disabled={!ids.length} onClick={()=>run(()=>select([commands.createComponent(ids)]))}>将选中图层创建为组件</button>}{library.map(n=><div className={styles.componentRow} key={n.id}><span title={n.name}>◇ {n.name}</span><button aria-label={'插入组件 '+n.name} onClick={()=>run(()=>select([commands.insertInstance(n.id,parent)]))}>插入</button></div>)}{library.length>0&&<p className={styles.help}>选中画板或主组件时，实例插入该容器。主组件可以嵌套其他组件实例。</p>}{!library.length&&<p className={styles.help}>从选中图层创建主组件，然后插入可复用实例。</p>}</section>;
}
