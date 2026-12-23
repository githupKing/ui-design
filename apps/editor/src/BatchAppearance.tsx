import {useRef,type ReactNode} from 'react';
import {cornerRadii,fillLayers,type DesignNode,type Effect,type Fill} from '@design/document';
import {canAddEffect,canFill,canRound,effectGroups,type BatchPaintEdit,type Corner,type Gradient} from '../../../packages/editor-core/src/batch-appearance';
import {commonValue} from '../../../packages/editor-core/src/selection-appearance';
import {InspectorSection,InspectorColor,InspectorIcon} from './InspectorControls';
import {Field} from './controls';
import {effectNames,effectPresets} from './EffectControls';
import styles from './designer.module.css';

type Props={nodes:DesignNode[];edit:(update:BatchPaintEdit)=>void;total:number;children?:ReactNode};
const count=(n:number,total:number)=>n===total?n+' 层':n+' / '+total+' 层';

export function BatchCorners({nodes,total,edit}:Props){
 const radii=nodes.filter(canRound).map(n=>cornerRadii(n.paint));
 if(!radii.length)return null;
 return <InspectorSection title="圆角" actions={<small>{count(radii.length,total)}</small>}>
   <Field label="批量圆角" displayLabel="R" mixedLabel="多值" value={commonValue(radii.flat())} min={0} max={100000} onChange={value=>edit({kind:'radius',value})}/>
   <details className={styles.inspectorMore}><summary>四角独立</summary>
     <div className={styles.fieldGrid}>{['左上','右上','右下','左下'].map((label,i)=>
       <Field key={label} label={'批量'+label+'圆角'} displayLabel={label} mixedLabel="多值" value={commonValue(radii.map(r=>r[i]))} min={0} max={100000} onChange={value=>edit({kind:'radius',corner:i as Corner,value})}/>
     )}</div>
   </details>
 </InspectorSection>;
}

const fillNames={solid:'纯色',linear:'线性渐变',radial:'径向渐变',angular:'角度渐变'};
export function BatchFill({nodes,total,edit,children}:Props){
 const fills=nodes.filter(canFill).map(n=>fillLayers(n.paint)[0]);
 if(!fills.length)return null;
 const type=commonValue(fills.map(f=>f?.type));
 const items=fills.filter((f):f is Gradient=>!!f&&f.type!=='solid');
 const update=(change:(g:Gradient)=>void)=>edit({kind:'gradient',change});
 const get=(read:(g:Gradient)=>number)=>commonValue(items.map(read));
 const stopCount=commonValue(items.map(g=>g.stops.length));
 const sort=(g:Gradient)=>g.stops.sort((a,b)=>a.offset-b.offset);
 return <InspectorSection title="填充" actions={<small>{count(fills.length,total)}</small>}>
   <select className={styles.batchType} aria-label="批量填充类型" value={type||''} onChange={e=>edit({kind:'fillType',value:e.target.value as Fill['type']})}>
    {!type&&<option value="" disabled>多值或无填充</option>}
    {Object.entries(fillNames).map(([v,label])=><option key={v} value={v}>{label}</option>)}
   </select>
   {(!type||type==='solid')?children:<>
    <div className={styles.batchRamp} style={{background:'linear-gradient(90deg,'+items[0].stops.map(s=>s.color+' '+s.offset*100+'%').join(',')+')'}} title="首个图层的渐变"/>
    <div className={styles.fieldGrid}>
     {type!=='radial'&&<Field label="批量渐变角度" displayLabel="角度" mixedLabel="多值" min={-360} max={360} value={get(g=>g.angle)} onChange={angle=>update(g=>{g.angle=angle;})}/>}
     {type!=='angular'&&<Field label="批量渐变半径 %" displayLabel="R %" mixedLabel="多值" min={.1} max={1000} value={get(g=>g.radius*100)} onChange={r=>update(g=>{g.radius=r/100;})}/>}
     {(['X','Y'] as const).map((key,i)=><Field key={key} label={'批量渐变中心 '+key+' %'} displayLabel={key+' %'} min={-200} max={300} mixedLabel="多值" value={get(g=>g.center[i]*100)} onChange={v=>update(g=>{g.center[i]=v/100;})}/>)}
    </div>
    {stopCount?<>
      {items[0].stops.map((_,i)=><div key={i} className={styles.gradientStop+' '+styles.batchStop}>
        <InspectorColor label={'批量色标 '+(i+1)} value={commonValue(items.map(g=>g.stops[i].color))} onChange={color=>update(g=>{g.stops[i].color=color;})}/>
        <Field label={'批量色标 '+(i+1)+' 位置 %'} displayLabel="位置 %" mixedLabel="多值" min={0} max={100} value={get(g=>g.stops[i].offset*100)} onChange={offset=>update(g=>{g.stops[i].offset=offset/100;sort(g);})}/>
        <button aria-label={'删除色标 '+(i+1)} title="删除色标" disabled={stopCount<=2} onClick={()=>update(g=>{g.stops.splice(i,1);})}>−</button>
      </div>)}
      <button disabled={stopCount>=16} onClick={()=>update(g=>{g.stops.push({color:'#FFFFFFFF',offset:.5});sort(g);})}>添加色标</button>
    </>:<small>色标数量不同，分别选中后可编辑色标。</small>}
   </>}
 </InspectorSection>;
}

export function BatchEffects({nodes,total,edit,children}:Props){
 const menu=useRef<HTMLDetailsElement>(null);
 const editable=nodes.filter(n=>!n.effectStyleId),groups=effectGroups(editable);
 if(!nodes.length)return null;
 return <InspectorSection title="特效" actions={<>
   <small>{editable.length===nodes.length?count(nodes.length,total):editable.length?'可直接编辑 '+count(editable.length,total):nodes.length+' 层已绑定'}</small>
   {!!editable.length&&<details ref={menu} className={styles.panelAddMenu}><summary aria-label="批量添加特效" title="批量添加特效"><InspectorIcon name="plus"/></summary>
    <div className={styles.buttonRow}>{effectPresets.map(effect=>{
      const allowed=editable.filter(n=>canAddEffect(n,effect)).length;
      return <button key={effect.type} disabled={!allowed} title={'可添加到 '+count(allowed,total)} onClick={()=>{
       edit({kind:'addEffect',effect});if(menu.current)menu.current.open=false;
      }}>{effectNames[effect.type]}{allowed!==total?' · '+allowed:''}</button>;
    })}</div>
   </details>}
  </>}>
   {children}
   {groups.map(({type,ordinal,items})=>{
    const key=type+':'+ordinal,title=effectNames[type]+' '+(ordinal+1);
    const update=(change?:(effect:Effect)=>void)=>edit({kind:'effect',type,ordinal,change});
    const field=(key:string,label:string,min:number,max:number,factor=1)=>{
      const values=items.map(e=>Number(Reflect.get(e,key)??(key==='saturation'?1:0))*factor);
      return <Field label={'批量'+title+' '+label} displayLabel={label} value={commonValue(values)} min={min} max={max} mixedLabel="多值" onChange={v=>update(e=>{Reflect.set(e,key,v/factor);})}/>;
    };
    const visible=items.every(e=>e.visible),shadow=type==='shadow'||type==='innerShadow';
    return <details key={key} className={styles.appearanceItem} open>
     <summary>{title} · {count(items.length,total)}</summary>
     {shadow&&<InspectorColor label={'批量'+title} value={commonValue(items.map(e=>'color' in e?e.color:undefined))} onChange={color=>update(e=>{if('color' in e)e.color=color;})}/>}
     <div className={styles.fieldGrid}>
      {shadow&&<>{field('x','X',-2000,2000)}{field('y','Y',-2000,2000)}{field('spread','扩散',-200,200)}</>}
      {field('blur','模糊',0,200)}
      {type==='motionBlur'&&field('angle','角度',-360,360)}
      {(type==='backgroundBlur'||type==='glass')&&field('saturation','饱和度 %',0,400,100)}
      {type==='glass'&&<>{field('refraction','折射',0,100)}{field('depth','厚度',1,200)}{field('dispersion','色散 %',0,100,100)}{field('lightAngle','光照角度',-360,360)}{field('lightIntensity','强度 %',0,100,100)}</>}
     </div>
     <div className={styles.buttonRow}>
      <button onClick={()=>update(e=>{e.visible=!visible;})}>{visible?'隐藏':'显示'}{title}</button>
      <button onClick={()=>update()}>删除{title}</button>
     </div>
    </details>;
   })}
 </InspectorSection>;
}
