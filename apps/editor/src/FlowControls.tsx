import {useState} from 'react';
import type {Layout} from '@design/document';
import {alignFlow,editInsets,flowPosition} from '../../../packages/editor-core/src/auto-layout-controls';
import {Field} from './controls';
import styles from './designer.module.css';
import ui from './precision.module.css';

const positions=['start','center','end'] as const;
const labels=['左上','上方居中','右上','左侧居中','水平垂直居中','右侧居中','左下','下方居中','右下'];
const options=[
 {title:'统一',groups:[{label:'四边内边距',sides:[0,1,2,3]}]},
 {title:'水平与垂直',groups:[{label:'水平内边距',sides:[1,3]},{label:'垂直内边距',sides:[0,2]}]},
 {title:'四边',groups:['上边距','右边距','下边距','左边距'].map((label,i)=>({label,sides:[i]}))}
];
export function FlowControls({layout,change}:{layout:Layout;change:(next:Layout)=>void}){
 const [mode,setMode]=useState(()=>layout.padding[0]===layout.padding[2]&&layout.padding[1]===layout.padding[3]?1:2);
 const pos=flowPosition(layout);
 return <>
   <div className={ui.flow}>
     <div className={ui.matrix} role="group" aria-label="内容对齐">
       {positions.flatMap((y,i)=>positions.map((x,j)=>{
         const title='内容'+labels[i*3+j];
         return <button key={title} aria-label={title} title={title} aria-pressed={pos.x===x&&pos.y===y}
           onClick={()=>change(alignFlow(layout,x,y))}><i/></button>;
       }))}
     </div>
     <div className={ui.gaps}>
       <Field label="间距" value={layout.gap} min={0} max={10000} onChange={gap=>change({...layout,gap})}/>
       {layout.wrap?<Field label="换行间距" displayLabel="换行" value={layout.lineGap??layout.gap} min={0} max={10000} onChange={lineGap=>change({...layout,lineGap})}/>
        :<span>{layout.justify==='space-between'?'两端分布 · 最小间距':layout.align==='stretch'?'交叉轴拉伸':'内容对齐'}</span>}
     </div>
   </div>
   <div className={ui.insetTitle}>内边距<div className={ui.segments} role="group" aria-label="内边距设置">
     {options.map(({title},i)=><button key={i} aria-label={title+'内边距模式'} aria-pressed={mode===i} onClick={()=>setMode(i)}>{title}</button>)}
   </div></div>
   <div className={mode===0?undefined:styles.fieldGrid}>
     {options[mode].groups.map(({label,sides})=>{
       const first=layout.padding[sides[0]],same=sides.every(i=>layout.padding[i]===first);
       return <Field key={label} label={label} displayLabel={label.replace('内边距','').replace('边距','')} min={0} max={10000}
         value={same?first:undefined} onChange={value=>change(editInsets(layout,sides,value))}/>;
     })}
   </div>
 </>;
}
