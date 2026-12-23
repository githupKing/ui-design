import {useEffect,useRef,type ReactNode} from 'react';
import styles from './share.module.css';
export function Modal({label,close,children,expanded=false}:{expanded?:boolean;label:string;close:()=>void;children:ReactNode}){
 const element=useRef<HTMLElement>(null),onClose=useRef(close);onClose.current=close;
 useEffect(()=>{const before=document.activeElement as HTMLElement|null;const root=element.current!;
  const controls=()=>Array.from(root.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],[tabindex="0"]')).filter(n=>n.getClientRects().length);
  (controls()[0]||root).focus();
  const key=(e:KeyboardEvent)=>{if((e.target as HTMLElement).closest('[role="dialog"]')!==root||e.defaultPrevented)return;if(e.key==='Escape'){e.preventDefault();e.stopPropagation();onClose.current();}if(e.key==='Tab'){const items=controls(),first=items[0],last=items.at(-1);if(!first){e.preventDefault();root.focus();}else if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}};
  root.addEventListener('keydown',key);return()=>{root.removeEventListener('keydown',key);if(before?.isConnected)before.focus();};
 },[]);
 return <div className={styles.overlay} onKeyDown={e=>e.stopPropagation()} onPaste={e=>e.stopPropagation()}><section ref={element} tabIndex={-1} role="dialog" aria-modal="true" aria-label={label} className={styles.dialog} style={expanded?{position:'absolute',inset:0,width:'auto',maxHeight:'none',borderRadius:0,padding:0}:label==='官方工具'?{width:'min(842px, calc(100vw - 48px))',maxHeight:'none',padding:0,overflow:'hidden'}:label==='文件字体'?{width:'min(780px, calc(100vw - 48px))'}:label==='自由裁剪图片'?{width:'min(680px, calc(100vw - 48px))'}:label==='版本差异'?{width:'min(1120px, calc(100vw - 48px))'}:['原型预览','编辑布尔源图形'].includes(label)?{width:'auto'}:undefined}>{children}</section></div>;
}
