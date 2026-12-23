import {useEffect,useState} from 'react';
import type {CollaborativeSave} from '../../../packages/editor-core/src/collaborative-save';
import type {Choice} from '../../../packages/editor-core/src/conflict-plan';
import {Modal} from './Modal';
import styles from './conflict.module.css';

type Comparison=ReturnType<CollaborativeSave['compare']>;
function describe(value:unknown){
 if(value===undefined)return '已删除';
 if(typeof value==='boolean')return value?'是':'否';
 return typeof value==='string'?value||'空字符串':JSON.stringify(value,null,2);
}
export function ConflictDialog({comparison,close,refresh,confirm}:{comparison:Comparison;close:()=>void;refresh:()=>Promise<void>;confirm:(choices:Map<string,Choice>)=>Promise<void>}){
 const [choices,set]=useState(new Map<string,Choice>()),[busy,working]=useState(false),[error,warn]=useState('');
 const {rows,automatic,version}=comparison;
 useEffect(()=>{set(new Map());warn('');},[comparison]);
 const chooseAll=(side:Choice)=>set(new Map(rows.map(r=>[r.key,side])));
 async function run(task:()=>Promise<void>){
  working(true);warn('');try{await task();}catch(e){warn((e as Error).message);}finally{working(false);}
 }
 return <Modal label="逐项解决冲突" close={()=>{if(!busy)close();}}>
  <header><h2>逐项解决冲突</h2><button disabled={busy} onClick={close}>暂不处理</button></header>
  <p>云端 v{version} · 无冲突的修改将自动保留。{automatic>0?'本地有 '+automatic+' 项可自动合并。':''}请确认 {rows.length} 项冲突。</p>
  <div className={styles.tools}>{!!rows.length&&<><button disabled={busy} onClick={()=>chooseAll('local')}>全部用本地</button><button disabled={busy} onClick={()=>chooseAll('remote')}>全部用云端</button></>}
   <button disabled={busy} onClick={()=>void run(refresh)}>重新比较</button></div>
  {rows.map(r=><fieldset className={styles.item} key={r.key} disabled={busy}>
    <legend>{r.layer} · {r.field}</legend>
    <details><summary>共同版本</summary><pre>{describe(r.base)}</pre></details>
    <div>{(['local','remote'] as const).map(side=><label key={side}>
     <input type="radio" name={r.key} checked={choices.get(r.key)===side} onChange={()=>set(new Map(choices).set(r.key,side))}/>
     {side==='local'?'用本地':'用云端'}<pre>{describe(r[side])}</pre>
    </label>)}</div>
   </fieldset>)}
  {error&&<p role="alert">{error}</p>}
  <footer className={styles.actions}><span>已确认 {choices.size} / {rows.length}</span><button disabled={busy||choices.size!==rows.length} onClick={()=>void run(()=>confirm(choices))}>合并并保存</button></footer>
 </Modal>;
}
