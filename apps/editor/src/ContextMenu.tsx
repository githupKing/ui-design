import {shortcutLabel} from '../../../packages/editor-core/src/shortcuts';
import {useLayoutEffect,useRef,useState,type KeyboardEvent} from 'react';
import type {MenuItem} from '../../../packages/editor-core/src/context-menu';
import styles from './context-menu.module.css';

export function ContextMenu({x,y,items,execute,close,label='编辑菜单'}:{x:number;y:number;items:MenuItem[];execute:(id:string)=>void;close:()=>void;label?:string}){
 const root=useRef<HTMLDivElement>(null),sub=useRef<HTMLDivElement>(null),[opened,setOpened]=useState<{id:string;x:number;y:number}>();
 const [position,setPosition]=useState({left:x,top:y}),[subPosition,setSubPosition]=useState({left:0,top:0});
 const child=items.find(item=>item.id===opened?.id)?.children;
 useLayoutEffect(()=>{const menu=root.current!;setPosition({left:Math.max(8,Math.min(x,window.innerWidth-menu.offsetWidth-8)),top:Math.max(8,Math.min(y,window.innerHeight-menu.offsetHeight-8))});menu.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();},[x,y]);
 useLayoutEffect(()=>{if(opened&&sub.current){const menu=sub.current,left=opened.x+menu.offsetWidth+8>window.innerWidth?position.left-menu.offsetWidth-4:opened.x;setSubPosition({left:Math.max(8,left),top:Math.max(8,Math.min(opened.y,window.innerHeight-menu.offsetHeight-8))});}},[opened,position]);
 const displayKey=(s:string)=>shortcutLabel(s,navigator.platform);
 function open(item:MenuItem,button:HTMLButtonElement,focus=false){if(!item.children||item.disabled)return;const b=button.getBoundingClientRect();setOpened({id:item.id,x:b.right+5,y:b.top-5});if(focus)requestAnimationFrame(()=>sub.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus());}
 function key(e:KeyboardEvent<HTMLDivElement>,nested:boolean){e.stopPropagation();const buttons=Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')),at=buttons.indexOf(document.activeElement as HTMLButtonElement);
  if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();buttons[e.key==='Home'?0:e.key==='End'?buttons.length-1:(at+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus();}
  if(e.key==='Escape'){e.preventDefault();close();}
  if(e.key==='Tab'){e.preventDefault();close();}
  if(e.key==='ArrowLeft'&&nested){e.preventDefault();setOpened(undefined);root.current?.querySelector<HTMLButtonElement>(`[data-command="${opened?.id}"]`)?.focus();}
  if(e.key==='ArrowRight'&&!nested){e.preventDefault();const item=items.find(i=>i.id===buttons[at]?.dataset.command);if(item)open(item,buttons[at],true);}
 }
 const rows=(list:MenuItem[],nested=false)=>list.map((item,i)=>item.separator?<div role="separator" className={styles.separator} key={'separator'+i}/>:<button role="menuitem" data-command={item.id} aria-haspopup={item.children?'menu':undefined} aria-expanded={item.children?opened?.id===item.id:undefined} disabled={item.disabled} key={item.id} onPointerEnter={e=>{if(!nested){if(item.children)open(item,e.currentTarget);else setOpened(undefined);}}} onClick={e=>{if(item.children)open(item,e.currentTarget,true);else execute(item.id);}}><span>{item.label}</span>{item.shortcut&&<kbd>{displayKey(item.shortcut)}</kbd>}{item.children&&<span aria-hidden className={styles.arrow}>›</span>}</button>);
 return <><div data-layer-menu ref={root} role="menu" aria-label={label} className={styles.menu} style={position} onKeyDown={e=>key(e,false)} onContextMenu={e=>e.preventDefault()} onScroll={()=>setOpened(undefined)}>{rows(items)}</div>{child&&<div data-layer-menu ref={sub} role="menu" aria-label={items.find(i=>i.id===opened?.id)?.label} className={styles.menu} style={subPosition} onKeyDown={e=>key(e,true)}>{rows(child,true)}</div>}</>;
}
