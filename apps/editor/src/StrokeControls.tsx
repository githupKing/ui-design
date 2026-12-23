import {useEffect,useState} from 'react';
import {cornerRadii,setCornerRadius,type DesignNode,type Paint,type Stroke} from '@design/document';
import {Field} from './controls';
import styles from './designer.module.css';

function DashField({stroke,onChange,index}:{stroke:Stroke;onChange:(s:Stroke)=>void;index:number}){
 const value=(stroke.dash||[]).join(' '),[draft,setDraft]=useState(value),[error,setError]=useState('');useEffect(()=>{setDraft(value);setError('');},[value]);
 const commit=()=>{const values=draft.trim()?draft.trim().split(/[\s,，]+/).map(Number):[];
  if(values.length>16||values.some(v=>!Number.isFinite(v)||v<0||v>100000)||values.length&&!values.some(v=>v>0)){setError('请输入最多 16 个非负数，至少一个大于 0。');return;}
  setError('');onChange({...stroke,dash:values});
 };
 return <><label className={styles.textField}><span>虚线 / 间隔</span><input aria-label={`描边 ${index+1} 虚线间隔`} aria-invalid={!!error} value={draft} placeholder="例如 8 4 或 8 4 2 4" onChange={e=>setDraft(e.target.value)} onBlur={commit} onKeyDown={e=>{if(e.nativeEvent.isComposing)return;if(e.key==='Enter')e.currentTarget.blur();if(e.key==='Escape'){e.preventDefault();setDraft(value);setError('');}}}/></label>{error&&<p role="alert">{error}</p>}</>;
}
export function StrokeControls({node,stroke,index,onChange}:{node:DesignNode;stroke:Stroke;index:number;onChange:(stroke:Stroke)=>void}){
 const select=(label:string,value:string,options:[string,string][],change:(v:string)=>void)=><label className={styles.selectField}><span>{label}</span><select aria-label={`描边 ${index+1} ${label}`} value={value} onChange={e=>change(e.target.value)}>{options.map(([v,title])=><option key={v} value={v}>{title}</option>)}</select></label>;
 const arrows:[string,string][]=[['none','无'],['open','线形箭头'],['triangle','三角箭头'],['circle','圆形'],['square','方形'],['diamond','菱形']];
 return <>
  {select('线型',stroke.dash?.length?'dashed':'solid',[['solid','实线'],['dashed','虚线']],v=>onChange({...stroke,dash:v==='dashed'?[8,4]:[]}))}
  {!!stroke.dash?.length&&<><DashField stroke={stroke} onChange={onChange} index={index}/><Field label={`描边 ${index+1} 虚线偏移`} value={stroke.dashOffset||0} min={-100000} max={100000} onChange={dashOffset=>onChange({...stroke,dashOffset})}/></>}
  {select('端点',stroke.cap||'butt',[['butt','平头'],['round','圆头'],['square','方头']],v=>onChange({...stroke,cap:v as Stroke['cap']}))}
  {select('连接',stroke.join||'miter',[['miter','尖角'],['round','圆角'],['bevel','斜角']],v=>onChange({...stroke,join:v as Stroke['join']}))}
  {(!stroke.join||stroke.join==='miter')&&<Field label={`描边 ${index+1} 尖角限制`} value={stroke.miterLimit||10} min={1} max={100} onChange={miterLimit=>onChange({...stroke,miterLimit})}/>}
  {(node.type==='line'||node.ellipseArc?.mode==='arc'||node.path?.contours.some(c=>!c.closed))&&<>{select('起点箭头',stroke.startArrow||'none',arrows,v=>onChange({...stroke,startArrow:v as Stroke['startArrow']}))}{select('终点箭头',stroke.endArrow||'none',arrows,v=>onChange({...stroke,endArrow:v as Stroke['endArrow']}))}</>}
 </>;
}
export function CornerControls({paint,onChange,compact=false}:{paint:Paint;onChange:(paint:Paint)=>void;compact?:boolean}){
 const values=cornerRadii(paint);return <div className={compact?styles.compactCorners:undefined}>{!compact&&<h4>圆角</h4>}<label className={styles.checkField}><input type="checkbox" aria-label="四角独立" checked={!!paint.cornerRadii} onChange={e=>onChange(e.target.checked?{...paint,cornerRadii:[...values]}:setCornerRadius(paint,values[0]))}/>四角独立</label>
 {paint.cornerRadii?<div className={styles.fieldGrid}>{values.map((v,i)=><Field key={i} label={['左上圆角','右上圆角','右下圆角','左下圆角'][i]} value={v} min={0} max={100000} onChange={r=>onChange(setCornerRadius(paint,r,i))}/>)}</div>:<Field label="圆角" value={paint.radius} min={0} max={100000} onChange={r=>onChange(setCornerRadius(paint,r))}/>}
 {!compact&&<p className={styles.help}>拖动圆角控制点调整；Option / Alt 仅调整当前角。</p>}</div>;
}
