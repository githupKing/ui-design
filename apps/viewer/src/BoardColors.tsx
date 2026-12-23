import {useMemo,useState} from 'react';
import type {DesignDocument} from '@design/document';
import {boardColors,colorFormats,paletteValue,type PaletteEntry} from '@design/inspector';
import styles from './board-colors.module.css';

type Props={doc:DesignDocument;boardId:string;copy:(value:string,label:string)=>Promise<void>;locate:(id:string)=>void};
function References({uses,locate}:{uses:PaletteEntry['uses'];locate:Props['locate']}){
 const [limit,setLimit]=useState(12),[open,setOpen]=useState(false);
 return <details onToggle={e=>setOpen(e.currentTarget.open)}>
   <summary>引用图层 · {uses.length}</summary>
   {open&&uses.slice(0,limit).map(u=><button key={u.id} aria-label={'定位 '+u.name} onClick={()=>locate(u.id)}>
     {u.name} · 合成透明度 {Number((u.opacity*100).toFixed(2))}%
   </button>)}
   {open&&limit<uses.length&&<button onClick={()=>setLimit(n=>n+30)}>更多引用</button>}
 </details>;
}
export function BoardColors({doc,boardId,copy,locate}:Props){
 const [open,setOpen]=useState(false),[limit,setLimit]=useState(20);
 const [format,setFormat]=useState<typeof colorFormats[number]>('HEX'),[query,setQuery]=useState('');
 const colors=useMemo(()=>open?boardColors(doc,boardId):[],[doc,boardId,open]);
 const filtered=useMemo(()=>{
   const needle=query.trim().toLowerCase();
   return colors.flatMap((entry,i)=>{
     const value=paletteValue(entry,format,i);
     const matches=!needle||[entry.label,value,paletteValue(entry,'HEX',i)].some(v=>v.toLowerCase().includes(needle));
     return matches?[{entry,value}]:[];
   });
 },[colors,query,format]);
 return <details className={styles.colors} onToggle={e=>{if(e.target===e.currentTarget)setOpen(e.currentTarget.open);}}>
   <summary>画板颜色{open&&' · '+colors.length}</summary>
   {open&&<>
    <div className={styles.filters}>
      <input type="search" aria-label="搜索画板颜色" value={query} placeholder="色值或样式名" onChange={e=>{setQuery(e.target.value);setLimit(20);}}/>
      <select aria-label="颜色格式" value={format} onChange={e=>setFormat(e.target.value as typeof format)}>{colorFormats.map(f=><option key={f}>{f}</option>)}</select>
    </div>
    {filtered.slice(0,limit).map(({entry,value})=><div className={styles.item} key={entry.key}>
      <button title="复制色值" aria-label={'复制颜色 '+value} onClick={()=>void copy(value,'颜色')}>
        <i style={{background:paletteValue(entry,'HEX',0)}}/>
        <span>{entry.label&&<strong>{entry.label}</strong>}{value}</span>
      </button>
      <References uses={entry.uses} locate={locate}/>
    </div>)}
    {filtered.length>limit&&<button onClick={()=>setLimit(n=>n+20)}>更多颜色</button>}
    {!filtered.length&&<p>未找到颜色</p>}
   </>}
 </details>;
}
