import type {ReactNode} from 'react';
import {strokeLayers,type DesignNode,type Paint,type Stroke} from '@design/document';
import {Field} from './controls';
import {InspectorButton,InspectorColor,InspectorSection} from './InspectorControls';
import {StrokeControls} from './StrokeControls';
import styles from './designer.module.css';

export function StrokePaint({node,onChange,onOutline,children}:{node:DesignNode;onChange:(paint:Paint)=>void;onOutline?:()=>void;children?:ReactNode}){
 const paint=node.paint,strokes=paint.strokes??(paint.strokeWidth>0?strokeLayers(paint):[]);
 const setStrokes=(next:Stroke[])=>onChange({...paint,strokes:next,stroke:next[0]?.color??paint.stroke,strokeWidth:next[0]?.width??0});
 const stroke=(i:number,value:Stroke)=>setStrokes(strokes.map((s,j)=>i===j?value:s));
 return <>{node.type!=='group'&&<InspectorSection title="描边" actions={<InspectorButton label="添加描边" icon="plus" disabled={strokes.length>=8} onClick={()=>setStrokes([...strokes,{color:'#333333FF',width:1,visible:true}])}/>}>
    {children}
    {strokes.map((s,index)=><div className={styles.paintItem} key={index}><div className={styles.paintRow}><InspectorColor label={`描边 ${index+1}`} value={s.color} onChange={color=>stroke(index,{...s,color})}/><InspectorButton label={`${s.visible?'隐藏':'显示'}描边 ${index+1}`} icon={s.visible?'eye':'hide'} pressed={!s.visible} onClick={()=>stroke(index,{...s,visible:!s.visible})}/><InspectorButton label={`删除描边 ${index+1}`} icon="close" onClick={()=>setStrokes(strokes.filter((_,i)=>i!==index))}/></div>
      <div className={styles.fieldGrid}><Field label={`描边 ${index+1} 宽度`} displayLabel="W" value={s.width} min={0} max={1000} onChange={width=>stroke(index,{...s,width,...(s.sides?{sides:[width,width,width,width]}:{})})}/>{['rect','frame','image'].includes(node.type)&&<select aria-label={`描边 ${index+1} 位置`} value={s.align||'center'} onChange={e=>stroke(index,{...s,align:e.target.value as Stroke['align']})}><option value="inside">内部</option><option value="center">居中</option><option value="outside">外部</option></select>}</div>
      <details className={styles.inspectorMore}><summary>描边设置</summary>{['rect','frame','image'].includes(node.type)&&<><label className={styles.checkField}><input type="checkbox" aria-label={`描边 ${index+1} 独立边`} checked={!!s.sides} onChange={e=>{const next={...s};if(e.target.checked)next.sides=[s.width,s.width,s.width,s.width];else delete next.sides;stroke(index,next);}}/>四边独立</label>{s.sides&&<div className={styles.fieldGrid}>{s.sides.map((value,i)=><Field key={i} label={`描边 ${index+1} ${['上','右','下','左'][i]}`} value={value} min={0} max={1000} onChange={v=>stroke(index,{...s,sides:s.sides!.map((n,j)=>j===i?v:n) as [number,number,number,number]})}/>)}</div>}</>}<StrokeControls node={node} stroke={s} index={index} onChange={value=>stroke(index,value)}/></details>
    </div>)}
    {strokes.length>0&&onOutline&&<button className={styles.outlineButton} onClick={onOutline}>轮廓化描边</button>}
  </InspectorSection>}</>;
}
