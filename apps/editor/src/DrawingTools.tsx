import {useEffect,useRef,useState} from 'react';
import type {DesignerTool} from '@design/renderer-konva';
import {useToolPreferences} from './tool-preferences';
import {Icon} from './controls';
import {UiIcon} from '@design/shared-ui';
import styles from './drawing-tools.module.css';

type ToolChoice=[DesignerTool,string,string];
const selection:ToolChoice[]=[['select','选择','V'],['scale','等比缩放','K'],['marquee','框选','M'],['hand','平移','H']];
const containers:ToolChoice[]=[['frame','容器 / 画板','A / F'],['region','区域（不裁剪）','Q'],['slice','切图','S']];
const shapes:ToolChoice[]=[['rect','矩形','R'],['ellipse','椭圆','O'],['line','直线','L'],['connector','连接线（自动折线）','X'],['triangle','三角形',''],['polygon','多边形',''],['star','星形','']];
export const drawingToolChoices:ToolChoice[]=[...selection,...containers,...shapes,['text','文字','T'],['pen','钢笔','P']];

function ToolGroup({items,tool,choose,disabled=false}:{items:ToolChoice[];tool:DesignerTool;choose:(tool:DesignerTool)=>void;disabled?:boolean}){
 const {compatible}=useToolPreferences();
 const hint=(value:DesignerTool,key:string)=>compatible?(value==='marquee'?'Shift+M':key):value==='region'||value==='connector'?'':key;
 const [last,setLast]=useState(items[0][0]),[open,setOpen]=useState(false),root=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null);
 const active=items.find(item=>item[0]===tool),current=active||items.find(item=>item[0]===last)||items[0];
 useEffect(()=>{if(active)setLast(active[0]);},[active?.[0]]);
 useEffect(()=>{
  if(!open)return;
  root.current?.querySelector<HTMLButtonElement>('[role=menuitem]')?.focus();
  const outside=(e:PointerEvent)=>{if(!root.current?.contains(e.target as Node))setOpen(false);};
  window.addEventListener('pointerdown',outside);return()=>window.removeEventListener('pointerdown',outside);
 },[open]);
 const pick=(value:DesignerTool)=>{setLast(value);setOpen(false);choose(value);trigger.current?.focus();};
 return <div ref={root} className={`${styles.group} ${active?styles.active:''}`}>
  <button className={styles.tool} title={current[1]+(hint(current[0],current[2])?` (${hint(current[0],current[2])})`:'')} aria-label={current[1]+'工具'} aria-pressed={!!active} disabled={disabled} onClick={()=>{setOpen(false);choose(current[0]);}}><Icon name={current[0]} size={20}/></button>
  <button ref={trigger} className={styles.arrow} aria-label={items[0][1]+'工具选项'} aria-haspopup="menu" aria-expanded={open} disabled={disabled} onClick={()=>setOpen(v=>!v)}><UiIcon name="down" size={9}/></button>
  {open&&<div className={styles.menu} role="menu" aria-label={items[0][1]+'工具选项'} onKeyDown={e=>{
   e.stopPropagation();const buttons=Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button'));const index=buttons.indexOf(document.activeElement as HTMLButtonElement);
   if(e.key==='Escape'){e.preventDefault();setOpen(false);trigger.current?.focus();}
   if(['ArrowUp','ArrowDown','Home','End'].includes(e.key)){e.preventDefault();buttons[e.key==='Home'?0:e.key==='End'?buttons.length-1:(index+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus();}
  }}>{items.map(([value,label,key])=><button role="menuitem" key={value} onClick={()=>pick(value)}><Icon name={value} size={16}/><span>{label}</span><kbd>{hint(value,key)}</kbd></button>)}</div>}
 </div>;
}

export function DrawingTools({tool,choose,canEdit,busy,insertImage,plugins,createComponent,canComponent,undo,redo,canUndo,canRedo}:{tool:DesignerTool;choose:(tool:DesignerTool)=>void;canEdit:boolean;busy:boolean;insertImage:()=>void;plugins:()=>void;createComponent:()=>void;canComponent:boolean;undo:()=>void;redo:()=>void;canUndo:boolean;canRedo:boolean}){
 const disabled=!canEdit||busy;
 return <nav className={styles.tools} aria-label="设计工具">
  <ToolGroup items={canEdit?selection:selection.filter(([value])=>value!=='scale')} tool={tool} choose={choose}/>
  <ToolGroup items={containers} tool={tool} choose={choose} disabled={disabled}/>
  <ToolGroup items={shapes} tool={tool} choose={choose} disabled={disabled}/>
  <button className={tool==='text'?styles.selected:undefined} aria-label="文字工具" title="文字 (T)" aria-pressed={tool==='text'} disabled={disabled} onClick={()=>choose('text')}><Icon name="text" size={20}/></button>
  <button className={tool==='pen'?styles.selected:undefined} aria-label="钢笔工具" title="钢笔 (P)" aria-pressed={tool==='pen'} disabled={disabled} onClick={()=>choose('pen')}><Icon name="pen" size={20}/></button>
  <button aria-label="插入图片" title="插入图片" disabled={disabled} onClick={insertImage}><Icon name="image" size={20}/></button>
  <span className={styles.extra}><i/><button aria-label="创建组件" title="创建组件" disabled={disabled||!canComponent} onClick={createComponent}><Icon name="component" size={20}/></button><button aria-label="插件" title="插件 · 官方工具和已安装插件" onClick={plugins}><UiIcon name="settings" size={19}/></button></span>
  <span className={styles.history}><i/><button aria-label="撤销" title="撤销 ⌘ / Ctrl Z" disabled={!canUndo||disabled} onClick={undo}><Icon name="undo"/></button><button aria-label="重做" title="重做 ⇧⌘ / Ctrl Y" disabled={!canRedo||disabled} onClick={redo}><Icon name="redo"/></button></span>
 </nav>;
}
