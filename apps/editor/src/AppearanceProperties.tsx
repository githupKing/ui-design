import type {ReactNode} from 'react';
import {fillLayers,type DesignNode,type Paint,type Fill} from '@design/document';
import {Field} from './controls';
import {InspectorButton,InspectorColor,InspectorSection} from './InspectorControls';
import {StrokePaint} from './StrokePaint';
import {convertFill} from '../../../packages/editor-core/src/batch-appearance';
import {EffectControls} from './EffectControls';
import styles from './designer.module.css';

export function AppearanceProperties({activeGradient,onGradient,node,onChange,onTextColor,image,onOutline,strokeTools,effectTools}:{strokeTools?:ReactNode;effectTools?:ReactNode;activeGradient?:number;onGradient?:(index?:number)=>void;node:DesignNode;onChange:(paint:Paint)=>void;onTextColor?:(color:string)=>void;image?:ReactNode;onOutline?:()=>void}){
 const paint=node.paint,fills=fillLayers(paint);
 const setFills=(next:Fill[])=>onChange({...paint,fills:next,fill:next[0]?.type==='solid'?next[0].color:paint.fill});
 const fill=(i:number,value:Fill)=>setFills(fills.map((v,j)=>j===i?value:v));
 const hasFill=!image&&!['line','group','text','image'].includes(node.type);
 return <>
  {(hasFill||(node.text&&onTextColor)||image)&&<InspectorSection title="填充" actions={hasFill?<InspectorButton label="添加填充" icon="plus" disabled={fills.length>=8} onClick={()=>setFills([...fills,{type:'solid',color:'#FFFFFF80',visible:true}])}/>:undefined}>
    {node.text&&onTextColor&&<InspectorColor label="文字颜色" value={node.text.color} onChange={onTextColor}/>}{image}
    {hasFill&&fills.map((value,index)=><div className={styles.paintItem} key={index}>
      <div className={styles.paintRow}>{value.type==='solid'?<InspectorColor label={`填充 ${index+1}`} value={value.color} onChange={color=>fill(index,{...value,color})}/>:<span className={styles.gradientLabel} style={{background:`linear-gradient(90deg,${value.stops.map(s=>`${s.color} ${s.offset*100}%`).join(',')})`}} aria-label={`填充 ${index+1} 渐变`}>{value.type==='linear'?'线性渐变':value.type==='angular'?'角度渐变':'径向渐变'}</span>}
      <InspectorButton label={`${value.visible?'隐藏':'显示'}填充 ${index+1}`} icon={value.visible?'eye':'hide'} pressed={!value.visible} onClick={()=>fill(index,{...value,visible:!value.visible})}/><InspectorButton label={`删除填充 ${index+1}`} icon="close" onClick={()=>setFills(fills.filter((_,i)=>i!==index))}/></div>
      <details className={styles.inspectorMore}><summary>{value.type==='solid'?'纯色':value.type==='linear'?'线性渐变':value.type==='angular'?'角度渐变':'径向渐变'}设置</summary>
        <label className={styles.selectField}><span>类型</span><select aria-label={`填充 ${index+1} 类型`} value={value.type} onChange={e=>fill(index,convertFill(value,e.target.value as Fill['type'],paint.fill))}><option value="solid">纯色</option><option value="linear">线性渐变</option><option value="radial">径向渐变</option><option value="angular">角度渐变</option></select></label>
        {value.type!=='solid'&&<>
          {onGradient&&<button type="button" disabled={!value.visible||!node.visible} aria-pressed={activeGradient===index} onClick={()=>onGradient(activeGradient===index?undefined:index)}>{activeGradient===index?'完成渐变编辑':'在画布上编辑渐变'}</button>}
          {value.type!=='radial'&&<Field label={`渐变 ${index+1} 角度`} value={value.angle} min={-360} max={360} onChange={angle=>fill(index,{...value,angle})}/>}<div className={styles.fieldGrid}><Field label="渐变中心 X %" value={value.center[0]*100} min={-200} max={300} onChange={v=>fill(index,{...value,center:[v/100,value.center[1]]})}/><Field label="渐变中心 Y %" value={value.center[1]*100} min={-200} max={300} onChange={v=>fill(index,{...value,center:[value.center[0],v/100]})}/>{value.type!=='angular'&&<Field label={value.type==='linear'?'渐变半长 %':'渐变半径 %'} value={value.radius*100} min={.1} max={1000} onChange={v=>fill(index,{...value,radius:v/100})}/>}</div>
          {value.stops.map((stop,i)=><div className={styles.gradientStop} key={i}><InspectorColor label={`色标 ${i+1}`} value={stop.color} onChange={color=>fill(index,{...value,stops:value.stops.map((s,j)=>j===i?{...s,color}:s)})}/><Field label={`色标 ${i+1} 位置 %`} value={stop.offset*100} min={0} max={100} onChange={offset=>fill(index,{...value,stops:value.stops.map((s,j)=>j===i?{...s,offset:offset/100}:s).sort((a,b)=>a.offset-b.offset)})}/><button disabled={value.stops.length<=2} onClick={()=>fill(index,{...value,stops:value.stops.filter((_,j)=>i!==j)})}>删除色标</button></div>)}
          <button disabled={value.stops.length>=16} onClick={()=>fill(index,{...value,stops:[...value.stops,{offset:.5,color:'#FFFFFFFF'}].sort((a,b)=>a.offset-b.offset)})}>添加色标</button>
        </>}
        <button disabled={index===fills.length-1} onClick={()=>{const next=[...fills];[next[index],next[index+1]]=[next[index+1],next[index]];setFills(next);}}>上移填充</button>
      </details>
    </div>)}
  </InspectorSection>}
  <StrokePaint node={node} onChange={onChange} onOutline={onOutline}>{strokeTools}</StrokePaint>
  <EffectControls node={node} onChange={onChange}>{effectTools}</EffectControls>
 </>;
}
