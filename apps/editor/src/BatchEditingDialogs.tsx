import {useState} from 'react';
import type {DesignDocument} from '@design/document';
import type {DesignerCommands} from '@design/editor-core';
import {defaultRenameOptions,renamePreview,loadNudgePreferences,saveNudgePreferences,defaultNudgePreferences,validNudgePreferences} from '../../../packages/editor-core/src/batch-editing';
import {Modal} from './Modal';
import styles from './batch-editing.module.css';

export function BatchRenameDialog({doc,ids,commands,close}:{doc:DesignDocument;ids:string[];commands:DesignerCommands;close:()=>void}){
  const [base]=useState(doc),[options,setOptions]=useState(defaultRenameOptions),[error,setError]=useState('');
  let preview:ReturnType<typeof renamePreview>=[],problem='';try{preview=renamePreview(base,ids,options);problem=preview.find(v=>v.error)?.error||'';}catch(e){problem=(e as Error).message;}
  const patch=(value:Partial<typeof options>)=>{setOptions({...options,...value});setError('');};
  return <Modal label="批量重命名" close={close}><header><div><h2>批量重命名</h2><p>按图层列表顺序命名 {ids.length} 个图层</p></div><button aria-label="关闭批量重命名" onClick={close}>×</button></header><div className={styles.form}>
    <label>操作<select aria-label="重命名方式" value={options.mode} onChange={e=>patch({mode:e.target.value as 'rename'|'replace'})}><option value="rename">重命名</option><option value="replace">查找并替换</option></select></label>
    {options.mode==='rename'?<><label>名称<input aria-label="批量名称" value={options.pattern} maxLength={240} onChange={e=>patch({pattern:e.target.value})}/></label><div className={styles.actions}><button onClick={()=>patch({pattern:options.pattern+'{name}'})}>插入当前名称</button><button onClick={()=>patch({pattern:options.pattern+'{n}'})}>插入序号</button></div><div className={styles.inline}><label>起始序号<input aria-label="起始序号" type="number" min={0} max={1000000} value={options.start} onChange={e=>patch({start:e.target.valueAsNumber})}/></label><label>序号位数<input aria-label="序号位数" type="number" min={1} max={8} value={options.padding} onChange={e=>patch({padding:e.target.valueAsNumber})}/></label><label>顺序<select aria-label="序号顺序" value={String(options.reverse)} onChange={e=>patch({reverse:e.target.value==='true'})}><option value="false">升序</option><option value="true">降序</option></select></label></div></>:<><label>查找<input aria-label="查找名称" value={options.find} onChange={e=>patch({find:e.target.value})}/></label><label>替换为<input aria-label="替换名称" value={options.replacement} onChange={e=>patch({replacement:e.target.value})}/></label></>}
    <div className={styles.preview} aria-label="重命名预览"><table><thead><tr><th>原名称</th><th>新名称</th></tr></thead><tbody>{preview.slice(0,100).map(v=><tr key={v.id}><td>{v.original}</td><td>{v.name||'（空）'}{v.error&&<small>{v.error}</small>}</td></tr>)}</tbody></table>{preview.length>100&&<p>预览前 100 项，应用时修改全部 {preview.length} 项。</p>}</div>
    {(error||problem)&&<p role="alert">{error||problem}</p>}<footer><button onClick={close}>取消</button><button className={styles.primary} disabled={!!problem||!preview.some(v=>v.name!==v.original)} onClick={()=>{try{commands.renameMany(ids,options,Object.fromEntries(preview.map(v=>[v.id,v.original])));close();}catch(e){setError((e as Error).message);}}}>应用名称</button></footer>
  </div></Modal>;
}

export function NudgeSettingsDialog({close}:{close:()=>void}){
  const [value,setValue]=useState(loadNudgePreferences),[error,setError]=useState('');
  return <Modal label="微调设置" close={close}><header><div><h2>微调设置</h2><p>方向键移动图层；⌘ / Ctrl + 方向键调整宽高。</p></div><button aria-label="关闭微调设置" onClick={close}>×</button></header><div className={styles.form}>
    <label>默认步长（px）<input aria-label="默认微调步长" type="number" min={.01} max={10000} step="any" value={value.small} onChange={e=>setValue({...value,small:e.target.valueAsNumber})}/></label><label>按住 Shift 的步长（px）<input aria-label="Shift 微调步长" type="number" min={.01} max={10000} step="any" value={value.large} onChange={e=>setValue({...value,large:e.target.valueAsNumber})}/></label><p>设置保存在当前浏览器，适用于后续打开的设计文件。</p>{error&&<p role="alert">{error}</p>}<footer><button onClick={()=>setValue({...defaultNudgePreferences})}>恢复默认</button><button onClick={close}>取消</button><button className={styles.primary} disabled={!validNudgePreferences(value)} onClick={()=>{try{saveNudgePreferences(value);close();}catch(e){setError((e as Error).message);}}}>保存设置</button></footer>
  </div></Modal>;
}
