import {useEffect,useState,useRef,type ReactNode} from 'react';
import {Field,Icon} from './controls';
import styles from './designer.module.css';

const paths:Record<string,ReactNode>={
 left:<path d="M4 3v18M7 7h12v3H7zM7 14h8v3H7z"/>,center:<path d="M12 3v18M4 7h16v3H4zM7 14h10v3H7z"/>,right:<path d="M20 3v18M5 7h12v3H5zM9 14h8v3H9z"/>,
 top:<path d="M3 4h18M7 7h3v12H7zM14 7h3v8h-3z"/>,middle:<path d="M3 12h18M7 4h3v16H7zM14 7h3v10h-3z"/>,bottom:<path d="M3 20h18M7 5h3v12H7zM14 9h3v8h-3z"/>,
 distributeX:<path d="M3 4v16M21 4v16M8 7h8v10H8z"/>,distributeY:<path d="M4 3h16M4 21h16M7 8h10v8H7z"/>,
 flipX:<><path d="M12 2v20" strokeDasharray="2 2"/><path d="M3 5h6v14H3zM15 5h6v14h-6z"/></>,flipY:<><path d="M2 12h20" strokeDasharray="2 2"/><path d="M5 3h14v6H5zM5 15h14v6H5z"/></>,
 rotate:<path d="M5 3v16h16M5 6a13 13 0 0 1 13 13"/>,link:<path d="M8 9V7a4 4 0 0 1 8 0v3M8 14v3a4 4 0 0 0 8 0v-2M12 8v8"/>,
 textLeft:<path d="M3 5h18M3 10h12M3 15h18M3 20h10"/>,textCenter:<path d="M3 5h18M6 10h12M3 15h18M7 20h10"/>,textRight:<path d="M3 5h18M9 10h12M3 15h18M11 20h10"/>,textJustify:<path d="M3 5h18M3 10h18M3 15h18M3 20h18"/>,
 autoWidth:<path d="m6 8-4 4 4 4M2 12h20m-4-4 4 4-4 4"/>,autoHeight:<path d="M4 6h16M4 11h16M4 16h10M4 21h10"/>,fixedSize:<rect x="4" y="4" width="16" height="16"/>,more:<><circle cx="4" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="20" cy="12" r="1"/></>,
};
export function InspectorIcon({name}:{name:string}){return paths[name]?<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>:<Icon name={name} size={16}/>;}
export function InspectorSection({title,actions,children}:{title:string;actions?:ReactNode;children?:ReactNode}){return <section className={`${styles.propertySection} ${styles.inspectorSection}`} aria-label={title}><h3>{title}{actions&&<span className={styles.sectionActions}>{actions}</span>}</h3>{children}</section>;}
export function InspectorButton({label,icon,pressed,disabled,onClick}:{label:string;icon:string;pressed?:boolean;disabled?:boolean;onClick:(event:React.MouseEvent<HTMLButtonElement>)=>void}){return <button type="button" className={styles.inspectorButton} aria-label={label} title={label} aria-pressed={pressed} disabled={disabled} onClick={onClick}><InspectorIcon name={icon}/></button>;}
/** Compact HEX and opacity editing without changing the underlying RGBA color representation. */
export function InspectorColor({label,value,onChange}:{label:string;value?:string;onChange:(color:string)=>void}){
 const base=value?.slice(1,7)??'',alpha=value?.slice(7)||'FF';
 const [hex,setHex]=useState(base),cancelled=useRef(false),swatch=useRef<HTMLInputElement>(null);
 useEffect(()=>{setHex(base);if(swatch.current)swatch.current.value=base?'#'+base:'#808080';},[base]);
 // Native change fires at commit. React onChange for color inputs also fires for every preview.
 useEffect(()=>{
   const el=swatch.current!;
   const commit=()=>{const color=el.value.toUpperCase()+alpha;if(color!==value?.toUpperCase())onChange(color);};
   el.addEventListener('change',commit);return ()=>el.removeEventListener('change',commit);
 },[alpha,value,onChange]);
 function commit(){
   const clean=hex.trim().replace(/^#/,'');
   if(!cancelled.current&&/^[\da-f]{6}$/i.test(clean)){
     const next='#'+clean.toUpperCase()+alpha;
     if(next!==value?.toUpperCase())onChange(next);
   }else setHex(base);
   cancelled.current=false;
 }
 return <div className={styles.inspectorColor}>
   <input ref={swatch} aria-label={label+'选择器'} title={label} className={!value?styles.mixedColor:undefined} type="color" defaultValue={value?.slice(0,7)??'#808080'}/>
   <input aria-label={label+'色值'} value={hex.toUpperCase()} placeholder="混合" maxLength={7} onChange={e=>setHex(e.target.value)} onBlur={commit} onKeyDown={e=>{if(e.nativeEvent.isComposing)return;if(e.key==='Enter')e.currentTarget.blur();if(e.key==='Escape'){cancelled.current=true;e.currentTarget.blur();}}}/>
   <Field label={label+'不透明度 %'} displayLabel="%" value={value?Math.round(parseInt(alpha,16)/255*100):undefined} disabled={!value} min={0} max={100} onChange={v=>value&&onChange(value.slice(0,7)+Math.round(v/100*255).toString(16).padStart(2,'0').toUpperCase())}/>
 </div>;
}
