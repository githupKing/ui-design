import {useState} from 'react';
import {acceptsPaintStyle,paintStyleKeys,sameSceneValue,strokeLayers,type DesignDocument,type DesignStyle,type DesignNode,type Paint,type PaintStyleKind} from '@design/document';
import type {DesignerCommands} from '@design/editor-core';
import {resourceUsage} from '../../../packages/editor-core/src/design-system';
import {EffectControls} from './EffectControls';
import {StrokePaint} from './StrokePaint';
import styles from './designer.module.css';

interface Props {
 doc:DesignDocument;
 nodes:DesignNode[];
 kind:PaintStyleKind;
 commands:DesignerCommands;
 run:(task:()=>void)=>void;
}
export function PaintStylePicker({doc,nodes,kind,commands,run}:Props){
 const [name,setName]=useState('');
 const [open,setOpen]=useState(false);
 const [draft,setDraft]=useState<{key:string;original:DesignStyle;paint:Paint;name:string}>();
 if(!nodes.length)return null;
 const title=kind==='effect'?'特效样式':'描边样式',key=paintStyleKeys[kind],first=nodes[0];
 const mixed=nodes.some(n=>n[key]!==first[key]),id=mixed?'':first[key]||'',bound=id?doc.styles[id]:undefined;
 const value=(p:Paint)=>kind==='effect'?p.effects??[]:p.strokes??(p.strokeWidth?strokeLayers(p):[]);
 const initial=value(first.paint);
 const options=Object.entries(doc.styles).filter(([,s])=>s.kind===kind);
 if(!options.length&&!initial.length&&!mixed)return null;
 const different=open&&!bound&&!mixed&&nodes.some(n=>!sameSceneValue(initial,value(n.paint)));
 const ids=nodes.map(n=>n.id);
 const apply=(styleId?:string)=>run(()=>{commands.applyPaintStyle(ids,kind,styleId);setDraft(undefined);});
 const editing=!!bound&&!bound.library&&draft?.key===id;
 const save=()=>run(()=>{
   if(!draft||!editing)return;
   if(!sameSceneValue(commands.store.getSnapshot().styles[id],draft.original))throw new Error('样式已被更新，请取消后重新编辑');
   const name=draft.name.trim();
   if(kind==='effect')commands.editDesignStyle(id,{name,value:draft.paint.effects!});
   else commands.editDesignStyle(id,{name,value:strokeLayers(draft.paint)});
   setDraft(undefined);
 });
 const setPaint=(paint:Paint)=>setDraft(prev=>prev&&{...prev,paint});
 return <details className={styles.stylePicker} open={open} onToggle={e=>{if(e.target===e.currentTarget)setOpen(e.currentTarget.open);}}>
  <summary aria-label={title}><span>{title}</span><span>{mixed?'多值':bound?.name||'选择或创建'}</span></summary>
  {open&&<>
  <select aria-label={'应用'+title} disabled={editing} value={mixed?'mixed':id} onChange={e=>apply(e.target.value||undefined)}>
   {mixed&&<option disabled value="mixed">多值</option>}
   <option value="">无样式</option>
   {options.map(([key,s])=><option key={key} value={key} disabled={!nodes.every(n=>acceptsPaintStyle(n,s))}>{s.name}{s.library?' · 共享 v'+s.library.version:''}</option>)}
  </select>
  {bound&&<small>{resourceUsage(doc,'styles',id)} 个图层使用 · {bound.library?'共享库 v'+bound.library.version:bound.published?'已标记发布':'本地样式'}</small>}
  {editing&&draft?<div className={styles.styleDraft}>
   <input aria-label={title+'名称'} value={draft.name} maxLength={120} onChange={e=>setDraft({...draft,name:e.target.value})}/>
   {kind==='effect'?<EffectControls node={{...first,paint:draft.paint}} onChange={setPaint}/>:<StrokePaint node={{...first,paint:draft.paint}} onChange={setPaint}/>}
   <small>保存后更新本文件内引用此样式的全部图层。</small>
   <div className={styles.buttonRow}><button onClick={()=>setDraft(undefined)}>取消</button><button disabled={!draft.name.trim()||!value(draft.paint).length} onClick={save}>保存更改</button></div>
  </div>:bound?<>
   <div className={styles.buttonRow}>
    {bound.library?<button onClick={()=>run(()=>commands.detachResource('styles',id))}>转为本地样式</button>:<>
     <button onClick={()=>setDraft({key:id,paint:structuredClone(first.paint),name:bound.name,original:structuredClone(bound)})}>编辑样式</button>
     <button onClick={()=>run(()=>commands.publishResource('styles',id,!bound.published))}>{bound.published?'取消发布样式':'标记发布样式'}</button>
    </>}
    <button onClick={()=>apply()}>解除绑定</button>
   </div>
   {nodes.length===1&&<small>直接修改本层{kind==='effect'?'特效':'描边'}会解除绑定。</small>}
   {!bound.library&&<button onClick={()=>run(()=>commands.deleteDesignStyle(id))}>删除样式并保留图层外观</button>}
  </>:different?<small>所选图层的{title.slice(0,2)}不同，统一后可保存为样式。</small>:initial.length>0&&!mixed?<>
   <input aria-label={'新'+title+'名称'} placeholder={kind==='effect'?'卡片 / 轻投影':'边框 / 常规'} maxLength={120} value={name} onChange={e=>setName(e.target.value)}/>
   <button disabled={!name.trim()} onClick={()=>run(()=>{commands.savePaintStyle(ids,name,kind);setName('');})}>保存{title}</button>
  </>:null}
  </>}
 </details>;
}
