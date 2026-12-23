import {useMemo} from 'react';
import type {Constraints,DesignDocument,DesignNode} from '@design/document';
import type {DesignerCommands} from '@design/editor-core';
import {inspectorTargets,constraintChanges,type GeometryKey} from '../../../packages/editor-core/src/inspector-targets';
import {Field} from './controls';
import {InspectorSection} from './InspectorControls';
import {childTargets} from '../../../packages/editor-core/src/selection';
import {BatchTextProperties} from './TextProperties';
import styles from './designer.module.css';

function common<T>(values:T[]){
 return values.every(v=>v===values[0])?values[0]:undefined;
}

export function BatchProperties({doc,ids,commands,run,select}:{select:(ids:string[])=>void;doc:DesignDocument;ids:string[];commands:DesignerCommands;run:(fn:()=>void)=>void}){
 const group=useMemo(()=>childTargets(doc,ids),[doc,ids]);
 const {geometry,constraints,texts}=useMemo(()=>inspectorTargets(doc,ids),[doc,ids]);
 const summary=(nodes:DesignNode[])=>nodes.length+' / '+ids.length+' 层可编辑'+
   (nodes.length?' · '+nodes.slice(0,12).map(n=>n.name).join('、'):'');
 const field=(key:GeometryKey,label:string,short:string)=>{
   const nodes=geometry[key],position=key==='x'||key==='y';
   return <Field label={label} displayLabel={<span title={summary(nodes)}>{short}</span>}
     mixedLabel={nodes.length?'多值':'不可用'} disabled={!nodes.length}
     value={common(nodes.map(n=>n[key]))} min={position?-1000000:nodes.some(n=>n.type==='group')?.1:0}
     max={position?1000000:100000}
     onChange={value=>run(()=>commands.patchMany(nodes.filter(n=>n[key]!==value).map(n=>({id:n.id,changes:{[key]:value}}))))}/>;
 };
 const constraint=(axis:keyof Constraints)=>{
   const horizontal=axis==='horizontal',value=common(constraints.map(n=>n.constraints?.[axis]??'start'));
   return <select aria-label={horizontal?'水平约束':'垂直约束'} value={value??''}
     onChange={e=>run(()=>commands.patchMany(constraintChanges(constraints,axis,e.target.value as Constraints[typeof axis])))}>
     {value===undefined&&<option disabled value="">多值</option>}
     <option value="start">{horizontal?'靠左固定':'顶端固定'}</option>
     <option value="end">{horizontal?'靠右固定':'底端固定'}</option>
     <option value="center">居中</option><option value="stretch">两端拉伸</option><option value="scale">按比例缩放</option>
   </select>;
 };
 return <>
   {!!(group.children.length+group.skipped)&&<InspectorSection title="选择子图层" actions={<small>{group.children.length} 层{group.skipped?' · 跳过 '+group.skipped+' 层':''}</small>}>
     <div className={styles.childChoices} role="group" aria-label="选择子图层">
       <button disabled={!group.children.length} title="进入下一层 (Enter)，Shift + Enter 返回父级" onClick={()=>select(group.children)}>全部 {group.children.length}</button>
       <button disabled={!group.texts.length} onClick={()=>select(group.texts)}>仅文字 {group.texts.length}</button>
       <button disabled={!group.backgrounds.length} title="各组最底部的形状或容器，不含图片" onClick={()=>select(group.backgrounds)}>仅背景 {group.backgrounds.length}</button>
     </div>
   </InspectorSection>}
   <InspectorSection title="位置与尺寸" actions={<small>逐层设置</small>}>
     <div className={styles.fieldGrid}>{field('x','X','X')}{field('y','Y','Y')}{field('width','宽度','W')}{field('height','高度','H')}</div>
     <small className={styles.help}>可改位置 {geometry.x.length} · 宽 {geometry.width.length} · 高 {geometry.height.length} / 共 {ids.length} 层</small>
   </InspectorSection>
   {!!constraints.length&&<InspectorSection title="约束" actions={<small title={summary(constraints)}>可编辑 {constraints.length} / {ids.length} 层</small>}>
     <div className={styles.fieldGrid}>{constraint('horizontal')}{constraint('vertical')}</div>
   </InspectorSection>}
   {!!texts.length&&<BatchTextProperties ids={texts} total={ids.length} commands={commands} run={run}/>}
 </>;
}
