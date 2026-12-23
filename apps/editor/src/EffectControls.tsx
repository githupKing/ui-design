import type {DesignNode,Effect,Paint} from '@design/document';
import {ColorField,Field} from './controls';
import {useRef,type ReactNode} from 'react';
import {InspectorSection,InspectorIcon} from './InspectorControls';
import styles from './designer.module.css';
export const effectNames={shadow:'投影',innerShadow:'内阴影',blur:'图层模糊',backgroundBlur:'背景模糊',motionBlur:'动感模糊',glass:'液态玻璃'};
export const effectPresets:Effect[]=[
 {type:'shadow',x:0,y:6,blur:12,spread:0,color:'#00000033',visible:true},
 {type:'innerShadow',x:0,y:3,blur:6,spread:0,color:'#00000066',visible:true},
 {type:'blur',blur:4,visible:true},
 {type:'motionBlur',blur:16,angle:0,visible:true},
 {type:'backgroundBlur',blur:8,saturation:1,visible:true},
 {type:'glass',blur:2,saturation:1.1,refraction:16,depth:24,dispersion:.1,lightAngle:-45,lightIntensity:.5,visible:true}
];
export function EffectControls({node,onChange,children}:{children?:ReactNode;node:DesignNode;onChange:(paint:Paint)=>void}){
 const menu=useRef<HTMLDetailsElement>(null);
 const effects=node.paint.effects||[],save=(items:Effect[])=>onChange({...node.paint,effects:items}),update=(i:number,e:Effect)=>save(effects.map((v,j)=>i===j?e:v));
 const add=(effect:Effect)=>{save([...effects,effect]);if(menu.current)menu.current.open=false;};return <InspectorSection title="特效" actions={<details ref={menu} className={styles.panelAddMenu}><summary aria-label="添加特效" title="添加特效"><InspectorIcon name="plus"/></summary><div className={styles.buttonRow}><button disabled={effects.length>=8} onClick={()=>add(structuredClone(effectPresets[0]))}>添加阴影</button><button disabled={effects.length>=8} onClick={()=>add(structuredClone(effectPresets[1]))}>添加内阴影</button><button disabled={effects.length>=8} onClick={()=>add(structuredClone(effectPresets[2]))}>添加模糊</button><button disabled={effects.length>=8} onClick={()=>add(structuredClone(effectPresets[3]))}>添加动感模糊</button>{!['group','text','line'].includes(node.type)&&<button disabled={effects.length>=8} onClick={()=>add(structuredClone(effectPresets[4]))}>添加背景模糊</button>}{['rect','frame','ellipse','image'].includes(node.type)&&<button disabled={effects.length>=8} onClick={()=>add(structuredClone(effectPresets[5]))}>添加液态玻璃</button>}</div></details>}>{children}{effects.map((e,i)=><details className={styles.appearanceItem} key={i} open><summary>{effectNames[e.type]} {i+1}</summary><div className={styles.buttonRow}><label><input aria-label={`显示效果 ${i+1}`} type="checkbox" checked={e.visible} onChange={v=>update(i,{...e,visible:v.target.checked})}/>显示</label><button disabled={!i} onClick={()=>{const items=[...effects];[items[i],items[i-1]]=[items[i-1],items[i]];save(items);}}>上移效果</button><button disabled={i===effects.length-1} onClick={()=>{const items=[...effects];[items[i],items[i+1]]=[items[i+1],items[i]];save(items);}}>下移效果</button></div>
 {'color' in e&&<><ColorField label={`阴影 ${i+1}`} value={e.color} onChange={color=>update(i,{...e,color})}/><div className={styles.fieldGrid}><Field label="阴影 X" displayLabel="X" value={e.x} min={-2000} max={2000} onChange={x=>update(i,{...e,x})}/><Field label="阴影 Y" displayLabel="Y" value={e.y} min={-2000} max={2000} onChange={y=>update(i,{...e,y})}/><Field label="扩散" value={e.spread||0} min={-200} max={200} onChange={spread=>update(i,{...e,spread})}/></div></>}
 <Field label={`效果 ${i+1} 模糊半径`} displayLabel="模糊" value={e.blur} min={0} max={200} onChange={blur=>update(i,{...e,blur})}/>{e.type==='motionBlur'&&<Field label="动感角度" value={e.angle} min={-360} max={360} onChange={angle=>update(i,{...e,angle})}/>}
 {(e.type==='backgroundBlur'||e.type==='glass')&&<Field label="饱和度 %" value={(e.saturation??1)*100} min={0} max={400} onChange={v=>update(i,{...e,saturation:v/100})}/>}
 {e.type==='glass'&&<><Field label="折射" value={e.refraction} min={0} max={100} onChange={refraction=>update(i,{...e,refraction})}/><Field label="玻璃厚度" value={e.depth} min={1} max={200} onChange={depth=>update(i,{...e,depth})}/><Field label="色散 %" value={e.dispersion*100} min={0} max={100} onChange={v=>update(i,{...e,dispersion:v/100})}/><Field label="光照角度" value={e.lightAngle} min={-360} max={360} onChange={lightAngle=>update(i,{...e,lightAngle})}/><Field label="光照强度 %" value={e.lightIntensity*100} min={0} max={100} onChange={v=>update(i,{...e,lightIntensity:v/100})}/><p className={styles.help}>玻璃采样下方内容。减小填充不透明度可显示折射；支持矩形、圆角、椭圆与图片轮廓。</p></>}
 <button onClick={()=>save(effects.filter((_,j)=>i!==j))}>删除效果</button></details>)}</InspectorSection>;
}
