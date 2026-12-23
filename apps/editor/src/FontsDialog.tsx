import {useMemo,useState,useContext,useEffect} from 'react';
import {TeamFontContext} from '../../../packages/shared-ui/src/team-fonts';
import {fontNotices} from '../../../packages/shared-ui/src/bundled-fonts';
import {prepareBundledFonts} from '../../../packages/shared-ui/src/font-loading';
import {clearFontProbes,availableFont,bundledFontFailed,commonFonts,fontInventory,fontOrigin,loadedFontFamilies} from '../../../packages/editor-core/src/fonts';
import {bundledFamilies,fontFallbacks,fontFamilyCSS,isBundledFont,type DesignDocument} from '@design/document';
import type {DesignerCommands} from '@design/editor-core';
import {localFamilies,temporaryFonts,canListFonts} from './session-fonts';
import {Modal} from './Modal';
import styles from './batch-editing.module.css';

export function FontsDialog({doc,commands,close,locate}:{doc:DesignDocument;commands:DesignerCommands;close:()=>void;locate:(id:string)=>void}){
 const team=useContext(TeamFontContext);
 const [busy,setBusy]=useState(false),[query,setQuery]=useState(''),[risk,setRisk]=useState(false);
 const [revision,refresh]=useState(0),[replacement,setReplacement]=useState(new Map<string,string>()),[error,setError]=useState('');
 const [local,setLocal]=useState<Map<string,string>>();
 const owner=commands.store;
 useEffect(()=>{
   let active=true;
   void localFamilies(owner).then(list=>{if(active)setLocal(list);},()=>{if(active)setLocal(undefined);});
   const changed=()=>refresh(v=>v+1);
   window.addEventListener('design-fonts-changed',changed);
   return ()=>{active=false;window.removeEventListener('design-fonts-changed',changed);};
 },[owner]);
 const inventory=useMemo(()=>fontInventory(doc),[doc]);
 const fonts=useMemo(()=>{
   const temporary=temporaryFonts(owner).map(f=>f.family);
   return [...inventory].map(([name,usage])=>{
     const origin=fontOrigin(name,team.families,temporary,!!local?.has(name)||availableFont(name));
     const failed=bundledFontFailed(name)||team.failed(name);
     const portable=!failed&&(origin==='内置'||origin==='团队');
     const fallback=origin==='缺失'?fontFallbacks(name).find(availableFont):undefined;
     return {name,origin,portable,fallback,failed,...usage};
   }).sort((a,b)=>Number(a.portable)-Number(b.portable)||b.ids.size-a.ids.size);
 },[inventory,owner,team,local,revision]);
 const choices=useMemo(()=>[...new Set([...bundledFamilies,...team.families,...temporaryFonts(owner).map(f=>f.family),
   ...loadedFontFamilies(),...commonFonts.filter(availableFont),...fonts.filter(f=>f.origin!=='缺失').map(f=>f.name),...local?.keys()||[]])],
   [fonts,team,local,owner]);
 const affected=new Set(fonts.filter(f=>replacement.has(f.name)).flatMap(f=>[...f.ids]));
 const shown=fonts.filter(f=>(!risk||!f.portable)&&f.name.toLowerCase().includes(query.trim().toLowerCase()));
 const portableCount=fonts.filter(f=>f.portable).length;
 const [page,setPage]=useState(0);
 const pages=Math.max(1,Math.ceil(shown.length/12)),current=Math.min(page,pages-1);
 async function retryTeamFont(name:string){
   setBusy(true);setError('');
   try{await team.ensure(name);}
   catch(e){setError((e as Error).message);}
   finally{refresh(n=>n+1);setBusy(false);}
 }
 async function apply(){
   setBusy(true);setError('');
   try{
     await Promise.all([...new Set(replacement.values())].filter(n=>team.families.includes(n)).map(team.ensure));
     await prepareBundledFonts(doc,replacement);
     if(owner.getSnapshot()!==doc)throw new Error('文件已变化，请重新打开字体窗口');
     commands.replaceFonts(Object.fromEntries(replacement));close();
   }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 return <Modal label="文件字体" close={()=>{if(!busy)close();}}>
   <header><div><h2>文件字体</h2><p>共 {fonts.length} 种字体，{fonts.length-portableCount} 种需检查跨设备显示。临时字体仅在本次打开期间有效。</p></div>
     <button aria-label="关闭文件字体" disabled={busy} onClick={close}>×</button></header>
   <div className={styles.fontBar}>
     <input type="search" aria-label="搜索文件字体" placeholder="搜索文件字体" value={query} onChange={e=>{setQuery(e.target.value);setPage(0);}}/>
     <label><input type="checkbox" checked={risk} onChange={e=>{setRisk(e.target.checked);setPage(0);}}/>仅看需检查的字体</label>
     {canListFonts&&!local&&<button disabled={busy} onClick={async()=>{try{setLocal(await localFamilies(owner,true));setError('');}catch{setError('未获本地字体权限，可使用内置或团队字体');}}}>读取本地字体</button>}
   </div>
   <div className={styles.preview+' '+styles.fontTable}><table>
     <thead><tr><th>字体及字重</th><th>来源</th><th>使用图层</th><th>替换为</th></tr></thead>
     <tbody>{shown.slice(current*12,current*12+12).map(f=><tr key={f.name}>
       <td>{f.name}<small>{[...f.weights].sort((a,b)=>a-b).join(' / ')}{f.italic?' · 含斜体':''}</small></td>
       <td data-risk={!f.portable}>{f.origin}{f.failed&&<small>部分字体加载失败 {team.failed(f.name)&&<button disabled={busy} onClick={()=>void retryTeamFont(f.name)}>重试</button>}</small>}{f.origin==='缺失'&&<small>回退到 {f.fallback||'系统默认字体'}</small>}</td>
       <td><button disabled={busy} title="在画布中定位首个图层" aria-label={'定位字体 '+f.name} onClick={()=>{close();locate([...f.ids][0]);}}>{f.ids.size} 层</button></td>
       <td><select disabled={busy} aria-label={'替换字体 '+f.name} value={replacement.get(f.name)??''}
          onChange={e=>{const next=new Map(replacement);if(e.target.value)next.set(f.name,e.target.value);else next.delete(f.name);setReplacement(next);setError('');}}>
         <option value="">保留</option>
         {choices.filter(n=>n!==f.name).map(n=><option key={n} value={n}>{isBundledFont(n)?'内置 · ':team.families.includes(n)?'团队 · ':''}{n}</option>)}
       </select>{replacement.has(f.name)&&<small style={{fontFamily:fontFamilyCSS(replacement.get(f.name)!)}}>预览 Aa 123</small>}</td>
     </tr>)}</tbody></table>
     {!shown.length&&<p>{fonts.length?'没有匹配字体':'当前文件没有文字图层。'}</p>}
   </div>
   {pages>1&&<div className={styles.fontBar}><button disabled={!current} onClick={()=>setPage(current-1)}>上一页</button>{current+1} / {pages}<button disabled={current+1>=pages} onClick={()=>setPage(current+1)}>下一页</button></div>}
   <div className={styles.fontBar}>
     <button disabled={busy||!fonts.some(f=>f.origin==='缺失')} onClick={()=>{
       const next=new Map(replacement);
       for(const f of fonts)if(f.origin==='缺失'&&!next.has(f.name))next.set(f.name,bundledFamilies[0]);
       setReplacement(next);
     }}>为缺失字体选用内置黑体</button>
     <span role="status">将更新 {affected.size} 个图层，含局部格式和本地文字样式</span>
   </div>
   <small>更换字体可能改变换行。内置字体许可 {fontNotices.map(f=><a key={f.name} href={f.url} target="_blank" rel="noreferrer"> {f.name} </a>)}</small>
   {error&&<p role="alert">{error}</p>}
   <footer><button disabled={busy} onClick={()=>{clearFontProbes();refresh(n=>n+1);}}>重新检查</button>
     <button disabled={busy} onClick={close}>取消</button>
     <button disabled={busy||!affected.size} onClick={()=>void apply()}>{busy?'正在加载字体…':'替换字体'}</button>
   </footer>
 </Modal>;
}
