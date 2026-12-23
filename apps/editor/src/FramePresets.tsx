import {useState} from 'react';
import {framePresetGroups} from '../../../packages/editor-core/src/frame-presets';
import {Icon} from './controls';
import styles from './frame-presets.module.css';

export function FramePresets({create}:{create:(width:number,height:number,name?:string)=>void}){
 const [query,setQuery]=useState(''),[expanded,setExpanded]=useState(new Set(['phone'])),[width,setWidth]=useState('390'),[height,setHeight]=useState('844');
 const term=query.trim().toLowerCase(),w=Number(width),h=Number(height),valid=[w,h].every(v=>Number.isFinite(v)&&v>=1&&v<=100000);
 const groups=framePresetGroups.map(g=>({...g,items:g.items.filter(p=>!term||`${g.name} ${p.name} ${p.width} ${p.height}`.toLowerCase().includes(term))})).filter(g=>g.items.length);
 return <aside className={styles.panel} aria-label="容器尺寸">
  <header><strong>容器尺寸</strong><kbd>A / F</kbd></header>
  <div className={styles.intro}><p>选择预设，或在画布上拖出任意尺寸。</p><label className={styles.search}><Icon name="search" size={15}/><input type="search" aria-label="搜索容器尺寸" placeholder="搜索名称或尺寸" value={query} onChange={e=>setQuery(e.target.value)}/></label></div>
  <details className={styles.custom}><summary>自定义尺寸</summary><form onSubmit={e=>{e.preventDefault();if(valid)create(w,h);}}><div className={styles.dimensions}><label>宽<input aria-label="自定义画板宽度" type="number" required min="1" max="100000" step="any" value={width} onChange={e=>setWidth(e.target.value)}/></label><button type="button" aria-label="交换画板宽高" title="交换宽高" onClick={()=>{setWidth(height);setHeight(width);}}>⇄</button><label>高<input aria-label="自定义画板高度" type="number" required min="1" max="100000" step="any" value={height} onChange={e=>setHeight(e.target.value)}/></label></div><button className={styles.create} type="submit" disabled={!valid}>创建画板</button></form></details>
  <div>{groups.map(group=>{const open=!!term||expanded.has(group.id);return <section className={styles.category} key={group.id}><button className={styles.categoryTitle} aria-expanded={open} aria-controls={'frame-presets-'+group.id} onClick={()=>setExpanded(current=>{const next=new Set(current);if(next.has(group.id))next.delete(group.id);else next.add(group.id);return next;})}><span className={open?styles.arrowOpen:styles.arrow}>›</span>{group.name}<small>{group.items.length}</small></button><div id={'frame-presets-'+group.id} hidden={!open}>{group.note&&<p className={styles.note}>{group.note}</p>}{group.items.map(preset=><button className={styles.preset} key={preset.name} title={`${preset.name} · ${preset.width} × ${preset.height} px`} aria-label={`创建 ${preset.name}，${preset.width} × ${preset.height}`} onClick={()=>create(preset.width,preset.height,preset.name)}><span className={styles.device} style={{aspectRatio:preset.width/preset.height}}/><span className={styles.name}>{preset.name}</span><span className={styles.size}>{preset.width} × {preset.height}</span></button>)}</div></section>;})}{!groups.length&&<p className={styles.empty}>没有匹配的尺寸，可使用自定义尺寸。</p>}</div>
  <p className={styles.foot}>尺寸单位 px · Esc 返回选择工具</p>
 </aside>;
}
