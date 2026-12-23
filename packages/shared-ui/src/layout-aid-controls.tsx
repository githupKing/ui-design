import {useEffect,useRef,useState} from 'react';
import {isShortcutInput,resolveShortcut} from '../../editor-core/src/shortcuts';
import styles from './layout-aids.module.css';
export interface AidVisibility {rulers:boolean;guides:boolean;grids:boolean;locked:boolean}
const defaults:AidVisibility={rulers:false,guides:true,grids:true,locked:false};
function readVisibility():AidVisibility{
  try{
    const saved=JSON.parse(localStorage.getItem('jiezhou-layout-aids')||'{}');
    if(!saved||typeof saved!=='object'||Array.isArray(saved))return {...defaults};
    const value=Object.fromEntries(Object.entries(defaults).map(([key,v])=>[key,typeof saved[key]==='boolean'?saved[key]:v])) as unknown as AidVisibility;
    // Older builds saved their initial defaults without a user action. Migrate that
    // exact record once; versioned choices and customized legacy settings survive.
    if(saved.version===undefined&&saved.rulers===true&&saved.guides===true&&saved.grids===true&&saved.locked===false)value.rulers=false;
    return value;
  }catch{return {...defaults};}
}
export function useLayoutAidVisibility(){
  const [value,setValue]=useState<AidVisibility>(readVisibility);
  useEffect(()=>{try{localStorage.setItem('jiezhou-layout-aids',JSON.stringify({version:2,...value}));}catch{}},[value]);
  useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.defaultPrevented||isShortcutInput(e.target)||document.querySelector('[role="dialog"]'))return;const action=resolveShortcut(e);const field=({rulers:'rulers',layoutGrids:'grids',referenceGuides:'guides'} as const)[action as 'rulers'];if(!field)return;e.preventDefault();setValue(v=>field==='rulers'?{...v,rulers:!v.rulers,guides:!v.rulers}:{...v,[field]:!v[field]});};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[]);
  return [value,setValue] as const;
}
export function LayoutAidControls({value,change,readonly=false,label='视图',zoomTo,fit}:{value:AidVisibility;change:(value:AidVisibility)=>void;readonly?:boolean;label?:string;zoomTo?:(scale:number)=>void;fit?:()=>void}){
 const root=useRef<HTMLDetailsElement>(null);
 useEffect(()=>{
  const outside=(e:PointerEvent)=>{if(root.current?.open&&!root.current.contains(e.target as Node))root.current.open=false;};
  const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'&&root.current?.open){e.preventDefault();e.stopPropagation();root.current.open=false;root.current.querySelector('summary')?.focus();}};
  window.addEventListener('pointerdown',outside);window.addEventListener('keydown',escape,true);
  return()=>{window.removeEventListener('pointerdown',outside);window.removeEventListener('keydown',escape,true);};
 },[]);
 return <details ref={root} className={styles.controls}><summary aria-label="视图设置">{label}</summary><div>{zoomTo&&<div className={styles.gridRow} style={{flexWrap:'wrap'}}>{[[.5,'50%'],[1,'100%'],[2,'200%'],[8,'800%'],[200,'20000%']].map(([s,text])=><button key={String(s)} onClick={()=>{zoomTo(s as number);if(root.current)root.current.open=false;}}>{text as string}</button>)}{fit&&<button onClick={()=>{fit();if(root.current)root.current.open=false;}}>适应</button>}</div>}{([['rulers','标尺','Shift R'],['guides','参考线',''],['grids','布局网格','Shift G'],...(!readonly?[['locked','锁定参考线','']]:[])] as [keyof AidVisibility,string,string][]).map(([key,label,shortcut])=><label key={key}><input type="checkbox" checked={value[key]} onChange={()=>change(key==='rulers'?{...value,rulers:!value.rulers,guides:!value.rulers}:{...value,[key]:!value[key]})}/>{label}<kbd>{shortcut}</kbd></label>)}<p>{readonly?'仅查看，不会修改设计文件':'从标尺拖出参考线，拖回标尺删除'}</p></div></details>;
}
