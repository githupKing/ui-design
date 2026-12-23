import { useEffect, useId, useRef, useState } from 'react';
import {numericExpression} from '../../../packages/editor-core/src/numeric-expression';
import styles from './designer.module.css';
export function Field({label,displayLabel,value,onChange,min,max,step=1,disabled=false,mixedLabel='混合'}:{label:string;mixedLabel?:string;displayLabel?:React.ReactNode;value:number|undefined;onChange:(value:number)=>void;min?:number;max?:number;step?:number;disabled?:boolean}){
  const formatted=value===undefined?'':String(Math.round(value*100)/100);
  const errorId=useId(),[error,setError]=useState('');
  const [draft,setDraft]=useState(formatted),cancelled=useRef(false);
  const drag=useRef<{start:number;initial:number;next:number;id:number}>();
  useEffect(()=>{setDraft(formatted);setError('');drag.current=undefined;},[formatted]);
  function commit(){
    if(!cancelled.current&&draft!==formatted){
      const n=numericExpression(draft);
      if(n===undefined)setError('算式无效，已保留原值');
      else if(min!==undefined&&n<min)setError('不能小于 '+min);
      else if(max!==undefined&&n>max)setError('不能大于 '+max);
      else if(String(n)!==formatted)onChange(n);
    }
    cancelled.current=false;setDraft(formatted);
  }
  function reset(){drag.current=undefined;setDraft(formatted);}
  function start(e:React.PointerEvent<HTMLSpanElement>){
    if(e.button||disabled||value===undefined||e.currentTarget.closest('fieldset:disabled'))return;
    setError('');e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);
    drag.current={start:e.clientX,initial:value,next:value,id:e.pointerId};
  }
  return <label className={styles.field} title={label}>
    <span aria-hidden="true" onPointerDown={start} onGotPointerCapture={e=>{
      const el=e.currentTarget;
      const stop=()=>{if(drag.current)reset();window.removeEventListener('keydown',cancel,true);window.removeEventListener('blur',stop);};
      function cancel(event:KeyboardEvent){if(event.key==='Escape'){event.preventDefault();event.stopPropagation();stop();}}
      el.addEventListener('lostpointercapture',stop,{once:true});
      window.addEventListener('keydown',cancel,true);window.addEventListener('blur',stop);
    }} onPointerMove={e=>{
      const d=drag.current;if(!d||d.id!==e.pointerId)return;
      const delta=Math.round(e.clientX-d.start)*step*(e.shiftKey?10:1);
      d.next=Math.min(max??Infinity,Math.max(min??-Infinity,Math.round((d.initial+delta)*100)/100));
      setDraft(String(d.next));
    }} onPointerUp={e=>{
      const d=drag.current;if(!d||d.id!==e.pointerId)return;
      reset();if(d.initial!==d.next)onChange(d.next);
    }} onClick={e=>e.preventDefault()}>{displayLabel??label}</span>
    <input aria-label={label} type="text" inputMode="decimal" role="spinbutton" autoComplete="off" spellCheck={false}
      aria-invalid={!!error} aria-describedby={error?errorId:undefined} aria-valuenow={value} aria-valuemin={min} aria-valuemax={max}
      placeholder={value===undefined?mixedLabel:undefined} value={draft} disabled={disabled}
      onFocus={()=>setError('')} onChange={e=>{setError('');setDraft(e.target.value);}} onBlur={commit} onKeyDown={e=>{if(e.nativeEvent.isComposing||e.keyCode===229)return;
      if(e.key==='ArrowUp'||e.key==='ArrowDown'){
        e.preventDefault();const current=numericExpression(draft);
        if(current!==undefined)setDraft(String(Math.max(min??-Infinity,Math.min(max??Infinity,Math.round((current+(e.key==='ArrowUp'?1:-1)*(e.shiftKey?10:1)*step)*1e6)/1e6))));
      }
      if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}if(e.key==='Escape'){e.preventDefault();cancelled.current=true;e.currentTarget.blur();}}}/>
    {error&&<small role="alert" id={errorId} className={styles.fieldError}>{error}</small>}</label>;
}
export function TextField({label,value,onChange,multiline=false}:{label:string;value:string;onChange:(value:string)=>void;multiline?:boolean}){
  const [draft,setDraft]=useState(value),cancelled=useRef(false);useEffect(()=>setDraft(value),[value]);
  const props={'aria-label':label,value:draft,onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement>)=>setDraft(e.target.value),onBlur:()=>{if(!cancelled.current&&draft!==value)onChange(draft);cancelled.current=false;setDraft(value);},onKeyDown:(e:React.KeyboardEvent)=>{if(e.nativeEvent.isComposing)return;if(e.key==='Enter'&&!multiline)(e.target as HTMLInputElement).blur();if(e.key==='Escape'){e.preventDefault();cancelled.current=true;(e.target as HTMLInputElement).blur();}}};
  return <label className={styles.textField}><span>{label}</span>{multiline?<textarea {...props} rows={4}/>:<input {...props} maxLength={120}/>}</label>;
}
export function ColorField({label,value,onChange}:{label:string;value:string;onChange:(value:string)=>void}){
  const [draft,setDraft]=useState(value);useEffect(()=>setDraft(value),[value]);
  function commit(input:string){let next=input.startsWith('#')?input:'#'+input;if(/^#[0-9a-f]{6}$/i.test(next))next+='FF';if(/^#[0-9a-f]{8}$/i.test(next)){setDraft(next);if(next.toUpperCase()!==value.toUpperCase())onChange(next);}else setDraft(value);}
  return <label className={styles.colorField}><span>{label}</span><div><input aria-label={label+'选择器'} type="color" value={draft.slice(0,7)} onChange={e=>{const next=e.target.value+value.slice(7);setDraft(next);onChange(next);}}/><input aria-label={label+'色值'} value={draft.toUpperCase()} maxLength={9} onChange={e=>setDraft(e.target.value)} onBlur={()=>commit(draft)} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}/></div></label>;
}
const paths:Record<string,React.ReactNode>={search:<><circle cx="10" cy="10" r="6.5"/><path d="m15 15 5 5"/></>,slice:<><path d="M7 2v15h15M2 7h15v15"/><path d="M10 10h11M10 13h11" strokeDasharray="2 3"/></>,pen:<path d="m4 20 5-14 9-3 3 9-14 5m2-11 8 8M4 20l8-8"/>,path:<path d="M3 18C3 2 21 22 21 6M2 17h3v3H2zM19 3h3v3h-3z"/>,component:<path d="m12 2 4 4-4 4-4-4 4-4Zm0 12 4 4-4 4-4-4 4-4ZM2 12l4-4 4 4-4 4-4-4Zm12 0 4-4 4 4-4 4-4-4Z"/>,marquee:<rect x="3" y="3" width="18" height="18" strokeDasharray="3 3"/>,
  select:<path d="m5 3 14 9-7 1-3 7-4-17Z"/>,scale:<><rect x="4" y="4" width="16" height="16" rx="1"/><path d="M4 9V4h5M20 15v5h-5M4 4l6 6M20 20l-6-6"/></>,hand:<path d="M8 11V6a2 2 0 0 1 4 0v5-7a2 2 0 0 1 4 0v7-5a2 2 0 0 1 4 0v9c0 4-3 7-7 7h-1c-3 0-4-2-6-5l-3-5a2 2 0 0 1 3-2l2 2"/>,
  region:<rect x="3" y="4" width="18" height="16" rx="2" strokeDasharray="4 3"/>,connector:<path d="M4 20 20 4M10 4h10v10"/>,
  frame:<path d="M7 3v18M17 3v18M3 7h18M3 17h18"/>,triangle:<path d="M12 3 22 21H2Z"/>,polygon:<path d="m12 2 10 7-4 12H6L2 9Z"/>,star:<path d="m12 2 3 7 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1Z"/>,rect:<rect x="4" y="4" width="16" height="16" rx="1"/>,ellipse:<circle cx="12" cy="12" r="8"/>,line:<path d="m4 20 16-16"/>,text:<path d="M4 5h16M12 5v15M8 20h8M4 5v3M20 5v3"/>,image:<><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.5"/><path d="m4 18 5-5 4 3 4-6 4 6"/></>,
  undo:<path d="m8 5-5 5 5 5M3 10h11a6 6 0 0 1 0 12"/>,redo:<path d="m16 5 5 5-5 5M21 10H10a6 6 0 0 0 0 12"/>,layers:<><path d="m12 3 10 6-10 6L2 9l10-6ZM2 14l10 6 10-6"/></>,chevron:<path d="m9 5 7 7-7 7"/>,eye:<><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="2"/></>,hide:<><path d="m3 3 18 18M5 7c-2 2-3 5-3 5s4 7 10 7c2 0 4-1 5-2M10 5h2c6 0 10 7 10 7s-1 2-3 4"/></>,lock:<><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V6a4 4 0 0 1 8 0v4"/></>,unlock:<><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V6a4 4 0 0 1 8 0"/></>,group:<><rect x="3" y="3" width="18" height="18" rx="1" strokeDasharray="3 3"/><path d="M7 7h5v5H7zM12 12h5v5h-5z"/></>,plus:<path d="M12 5v14M5 12h14"/>,trash:<><path d="M4 6h16M9 3h6M7 6l1 15h8l1-15M10 10v7M14 10v7"/></>,download:<><path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/></>,upload:<><path d="M12 16V4m-5 5 5-5 5 5M4 16v5h16v-5"/></>,close:<path d="m6 6 12 12M18 6 6 18"/>,back:<path d="m14 5-7 7 7 7"/>,check:<path d="m5 12 4 4L19 6"/>,fit:<path d="M9 3H3v6M15 3h6v6M3 15v6h6M15 21h6v-6"/>,grid:<><rect x="4" y="4" width="16" height="16" rx="1"/><path d="M4 12h16M12 4v16"/></>
};
export function Icon({name,size=18}:{name:string;size?:number}){return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">{paths[name]||paths.rect}</svg>;}
