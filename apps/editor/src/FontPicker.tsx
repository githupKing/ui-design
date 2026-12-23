import {useContext,useEffect,useMemo,useRef,useState} from 'react';
import type {DesignerCommands} from '@design/editor-core';
import {TeamFontContext} from '../../../packages/shared-ui/src/team-fonts';
import {availableFont,bundledFontFailed,commonFonts,documentFonts,loadedFontFamilies} from '../../../packages/editor-core/src/fonts';
import styles from './font-picker.module.css';

import {ensureBundledFont} from '../../../packages/shared-ui/src/font-loading';
import {bundledFamilies,isBundledFont,familyAliases,fontFamilyCSS} from '@design/document';
import {localFamilies,canListFonts,loadSessionFont,removeSessionFont,temporaryFonts} from './session-fonts';
const sources=['全部','文档内','内置','本地','团队','可变','缺失'] as const;
export function FontPicker({value,change,commands,ids}:{ids:string[];value?:string;change:(family:string)=>void;commands:DesignerCommands}){
 const fonts=useContext(TeamFontContext);
 const doc=commands.store.getSnapshot(),request=useRef(0),button=useRef<HTMLButtonElement>(null);
 const [open,setOpen]=useState(false),[query,setQuery]=useState(''),[source,setSource]=useState<typeof sources[number]>('全部');
 const [local,setLocal]=useState<Map<string,string>>(),[error,setError]=useState(''),[limit,setLimit]=useState(30);
 const [revision,setRevision]=useState(0);
 useEffect(()=>{
   const refresh=()=>setRevision(v=>v+1);
   window.addEventListener('design-fonts-changed',refresh);
   return ()=>{request.current++;window.removeEventListener('design-fonts-changed',refresh);};
 },[]);
 useEffect(()=>{
   if(!open){setLocal(undefined);return;}
   let canceled=false;
   void localFamilies(commands.store).then(list=>{if(!canceled)setLocal(list);},()=>{if(!canceled)setLocal(undefined);});
   return ()=>{canceled=true;};
 },[open,commands.store]);
 const temporary=temporaryFonts(commands.store);
 const failed=useMemo(()=>value&&(fonts.failed(value)||bundledFontFailed(value)),[value,fonts,revision]);
 const missing=useMemo(()=>value&&!availableFont(value),[value,revision]);
 const choices=useMemo(()=>{
   if(!open)return [];
   const used=documentFonts(doc),loaded=loadedFontFamilies(),installed=new Set([...(local?.keys()||[]),...temporaryFonts(commands.store).map(f=>f.family)]);
   const variable=new Set([...document.fonts].filter(f=>f.status==='loaded'&&/^\d+\s+\d+$/.test(f.weight)).map(f=>f.family.replace(/^["']|["']$/g,'')));
   const families=new Set([...used.keys(),...bundledFamilies,...fonts.families,...loaded,...commonFonts,...installed]);
   return [...families].map(name=>{
     const team=fonts.families.includes(name),available=isBundledFont(name)||installed.has(name)||loaded.includes(name)||availableFont(name);
     const count=used.get(name)?.size||0;
     const builtin=isBundledFont(name);
     return {name,team,count,available,builtin,variable:builtin||variable.has(name),local:installed.has(name)||!builtin&&available&&!team&&!loaded.includes(name)};
   });
 },[open,doc,fonts,local,revision]);
 const phrase=query.trim().toLowerCase();
 const filtered=choices.filter(f=>(!phrase||familyAliases(f.name).some(n=>n.toLowerCase().includes(phrase))||local?.get(f.name)?.includes(phrase))&&
   ({'全部':true,'内置':f.builtin,'文档内':f.count>0,'本地':f.local,'团队':f.team,'可变':f.variable,'缺失':!!f.count&&!f.available&&!f.team})[source]);
 async function choose(family:string){
   const seq=++request.current;
   setError('');
   try{
     if(isBundledFont(family)){
       const texts=ids.map(id=>doc.nodes[id]?.text);
       const sample=texts.map(t=>t?.content||'').join('');
       await ensureBundledFont(family,sample);
       if(texts.some(t=>t?.italic||t?.runs?.some(r=>r.style.italic)))await ensureBundledFont(family,sample,true);
     }else await fonts.ensure(family);
     if(seq!==request.current)return;
     if(commands.store.getSnapshot()!==doc)throw new Error('文字已变化，请重新选择字体');
     change(family);setOpen(false);button.current?.focus({preventScroll:true});
   }catch(e){if(seq===request.current)setError((e as Error).message);}
 }
 return <div className={styles.picker} onKeyDown={e=>{
   if(!open||e.nativeEvent.isComposing)return;
   if(e.key==='Escape'){e.preventDefault();e.stopPropagation();request.current++;setOpen(false);button.current?.focus();}
 }}>
   <button ref={button} className={styles.trigger} aria-label="字体" aria-expanded={open} onClick={()=>{request.current++;setOpen(!open);setError('');setQuery('');setLimit(30);setSource('全部');}}><span>{value??'多值'}</span>⌄</button>
   {failed?<p>部分字体加载失败，请检查连接或更换字体</p>:missing&&<p>未找到此字体，当前使用替代字体</p>}
   {open&&<div className={styles.panel}>
     <input autoFocus type="search" aria-label="搜索字体" placeholder="搜索字体" value={query} onChange={e=>{setQuery(e.target.value);setLimit(30);}}
       onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();const first=filtered.find(f=>f.available||f.team);if(first)void choose(first.name);}}}/>
     <div className={styles.tabs}>{sources.map(s=><button key={s} aria-pressed={source===s} onClick={()=>{setSource(s);setLimit(30);}}>{s}</button>)}</div>
     {source==='内置'&&<p>随应用提供，支持 100–900 字重。协作者无需安装。</p>}
     {source==='本地'&&canListFonts&&!local&&<button onClick={async()=>{
       try{setLocal(await localFamilies(commands.store,true));setError('');}
       catch{setError('未获本地字体权限，仍可使用已检测字体');}
     }}>读取更多本地字体</button>}
     {source==='本地'&&<>
       <label className={styles.importFont}>加载本机字体文件
         <input type="file" accept=".ttf,.otf,.woff,.woff2" aria-label="加载本机字体文件" onChange={async e=>{
           const file=e.target.files?.[0];e.target.value='';if(!file)return;
           try{const name=await loadSessionFont(commands.store,file,[...fonts.families,...bundledFamilies]);setQuery(name);setError('');}
           catch(e){setError(e instanceof Error?e.message:'无法加载此字体');}
         }}/>
       </label>
       <p>仅在当前文件打开期间可用，字体文件不会上传。</p>
       {temporary.map(f=><button key={f.id} title={f.label} aria-label={'移除临时字体 '+f.family} onClick={()=>removeSessionFont(commands.store,f.id)}>移除 {f.family} ×</button>)}
     </>}
     <div className={styles.choices} key={source+query}>
     {filtered.slice(0,limit).map(f=><button key={f.name} aria-label={'应用字体 '+f.name} disabled={!f.available&&!f.team} aria-pressed={value===f.name} onClick={()=>void choose(f.name)}>
       <span>{f.name} {f.count>0&&<small>· {f.count} 层</small>}</span>
       <small style={{fontFamily:fontFamilyCSS(f.name)}}>{f.builtin?'内置 · 设计 Aa 123':f.available?'林间一日 Aa 123':f.team?'应用时加载团队字体':'缺失 · 使用替代字体'}</small>
     </button>)}
     {filtered.length>limit&&<button onClick={()=>setLimit(n=>n+30)}>显示更多</button>}
     {!filtered.length&&<p>{source==='可变'?'未检测到已加载的可变字重字体':'未找到匹配字体'}</p>}
     </div>
   </div>}
   {error&&<p role="alert">{error}</p>}
 </div>;
}
