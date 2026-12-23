import {useEffect,useRef,useState} from 'react';
import {validTextLink} from '@design/document';
import styles from './designer.module.css';

export function TextLinkControl({value,hasLink,whole,openRequest=0,change,restore}:{value?:string;hasLink:boolean;whole?:boolean;openRequest?:number;change:(url?:string)=>void;restore?:()=>void}){
 const [open,setOpen]=useState(false),[input,setInput]=useState(''),[error,setError]=useState(false);
 const ref=useRef<HTMLInputElement>(null);
 const show=()=>{setInput(value||'');setError(false);setOpen(true);};
 useEffect(()=>{if(openRequest)show();},[openRequest]);
 useEffect(()=>{if(open){ref.current?.focus();ref.current?.select();}},[open,openRequest]);
 const close=()=>{setOpen(false);restore?.();};
 const save=()=>{
   const url=input.trim();
   if(!validTextLink(url)){setError(true);return;}
   change(url);close();
 };
 if(!open)return <button type="button" aria-label={whole?'整层文字链接':'选中文字链接'} title={value||'文字链接 (⌘ / Ctrl + K)'} onClick={show}>{whole?(hasLink?'编辑整层链接':'添加整层链接'):hasLink?'编辑链接':'链接'}</button>;
 return <div className={styles.textLinkEditor} onKeyDown={e=>{
  e.stopPropagation();if(e.nativeEvent.isComposing)return;
  if(e.key==='Escape'){e.preventDefault();close();}
  if(e.key==='Enter'&&e.target===ref.current){e.preventDefault();save();}
 }}>
  {whole&&hasLink&&<span>操作将应用到整层文字</span>}
  <input ref={ref} type="url" aria-label="文字链接地址" placeholder="https://" maxLength={2048} value={input} onChange={e=>{setError(false);setInput(e.target.value);}}/>
  {error&&<small role="alert">请输入完整的 https:// 或 http:// 网页地址</small>}
  <div><button type="button" onClick={save}>应用链接</button>
  {hasLink&&<button type="button" onClick={()=>{change();close();}}>移除链接</button>}
  <button type="button" onClick={close}>取消</button></div>
 </div>;
}
