import {useEffect,useRef,useState} from 'react';
import type {DesignDocument} from '@design/document';
import type {DesignerCommands} from '@design/editor-core';
import {arrangementSelection,arrangementGaps,minimumArrangementGap,tidyDefaults,type SmartArrangement,type ArrangementAxis,type ArrangementAction} from '../../../packages/editor-core/src/smart-arrangement';
import styles from './designer.module.css';

function GapField({axis,values,minimum,onChange}:{axis:ArrangementAxis;values:number[];minimum:number;onChange:(value:number)=>void}){
  const first=values[0],mixed=values.some(v=>Math.abs(v-first)>.001),value=mixed?'':String(Math.round(first*100)/100);
  const [draft,setDraft]=useState(value),[error,setError]=useState(''),cancelled=useRef(false);
  useEffect(()=>{setDraft(value);setError('');},[value]);
  function commit(){const n=Number(draft);if(cancelled.current){cancelled.current=false;setDraft(value);setError('');return;}if(!draft.trim()){setDraft(value);return;}
    if(!Number.isFinite(n)||n<minimum||n>100000){setError(`请输入 ${minimum} 到 100000 之间的间距`);return;}
    setError('');if(mixed||n!==first)onChange(n);setDraft(value);
  }
  const label=axis==='x'?'水平间距':'垂直间距';
  return <label className={styles.field}><span>{label}</span><input aria-label={'智能排列'+label} aria-invalid={!!error} type="number" min={minimum} max={100000} step={1} placeholder="混合" value={draft} onChange={e=>setDraft(e.target.value)} onBlur={commit} onKeyDown={e=>{if(e.nativeEvent.isComposing)return;if(e.key==='Enter')e.currentTarget.blur();if(e.key==='Escape'){cancelled.current=true;e.preventDefault();e.currentTarget.blur();}}}/>{error&&<small role="alert">{error}</small>}</label>;
}

function TidyControls({plan,apply}:{plan:SmartArrangement;apply:(action:ArrangementAction)=>void}){
  const defaults=tidyDefaults(plan),[columns,setColumns]=useState(String(defaults.columns)),[x,setX]=useState(String(defaults.horizontalGap)),[y,setY]=useState(String(defaults.verticalGap)),[error,setError]=useState('');
  useEffect(()=>{setColumns(String(defaults.columns));setX(String(defaults.horizontalGap));setY(String(defaults.verticalGap));setError('');},[defaults.columns,defaults.horizontalGap,defaults.verticalGap]);
  function tidy(){const c=Number(columns),h=Number(x),v=Number(y);if(!columns.trim()||!x.trim()||!y.trim()||!Number.isInteger(c)||c<1||c>plan.ids.length||!Number.isFinite(h)||!Number.isFinite(v)||Math.abs(h)>100000||Math.abs(v)>100000){setError('请填写有效的每行数量和间距');return;}setError('');apply({kind:'tidy',columns:c,horizontalGap:h,verticalGap:v});}
  return <><div className={styles.buttonRow}><button onClick={tidy} title="按空间顺序整理选中图层，保留尺寸和层级">整理</button></div><details><summary>整理选项</summary><div className={styles.fieldGrid}>
    <label className={styles.field}><span>每行数量</span><input aria-label="整理每行数量" type="number" min={1} max={plan.ids.length} value={columns} onChange={e=>setColumns(e.target.value)}/></label>
    <label className={styles.field}><span>水平间距</span><input aria-label="整理水平间距" type="number" min={-100000} max={100000} value={x} onChange={e=>setX(e.target.value)}/></label>
    <label className={styles.field}><span>垂直间距</span><input aria-label="整理垂直间距" type="number" min={-100000} max={100000} value={y} onChange={e=>setY(e.target.value)}/></label>
  </div></details>{error&&<p role="alert">{error}</p>}</>;
}

export function SmartArrangementProperties({doc,ids,commands,run}:{doc:DesignDocument;ids:string[];commands:DesignerCommands;run:(task:()=>void)=>void}){
  const plan=arrangementSelection(doc,ids);if(!plan)return null;
  const apply=(action:ArrangementAction)=>run(()=>commands.arrange(ids,action));
  const gaps=(['x','y'] as const).map(axis=>({axis,values:arrangementGaps(plan,axis)}));
  return <section className={styles.propertySection}><h3>智能排列</h3><TidyControls key={ids.join(',')} plan={plan} apply={apply}/><div className={styles.fieldGrid}>{gaps.map(({axis,values})=>values.length?<GapField key={axis+ids.join(',')} axis={axis} values={values} minimum={minimumArrangementGap(plan,axis)} onChange={value=>apply({kind:'gap',axis,value})}/>:null)}</div><p className={styles.help}>{gaps.some(g=>g.values.length)?'拖动粉色短线调整间距，负数表示重叠；拖动中心圆点交换位置。':'点击整理，将选中图层按行排列。'}</p></section>;
}
