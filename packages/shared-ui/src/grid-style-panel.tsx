import {useEffect,useRef,useState} from 'react';
import {effectiveGrids,type DesignDocument,type GridStyle,type LayoutGrid} from '@design/document';
import {defaultGrid} from '../../editor-core/src/layout-aids';
import {newId,type DesignerCommands} from '@design/editor-core';
import {GridFields} from './grid-fields';
import styles from './layout-aids.module.css';

function StyleEditor({initial,save,close}:{initial:GridStyle;save:(name:string,value:LayoutGrid[])=>void;close:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null),[name,setName]=useState(initial.name),[value,setValue]=useState(()=>structuredClone(initial.value)),[error,setError]=useState('');
 useEffect(()=>{dialog.current?.showModal();return()=>dialog.current?.close();},[]);
 return <dialog ref={dialog} role="dialog" aria-label="编辑网格样式" className={`${styles.styleDialog} ${styles.properties}`} onCancel={e=>{e.preventDefault();close();}}>
 <header><strong>编辑网格样式</strong><button aria-label="关闭网格样式编辑" onClick={close}>×</button></header><label className={styles.styleName}>样式名称<input autoFocus aria-label="网格样式名称" maxLength={120} placeholder="例如：桌面 / 12 列" value={name} onChange={e=>setName(e.target.value)}/></label><p>使用「/」组织样式分类。保存后会更新所有关联画板。</p>
 <div className={styles.styleEditorFields}>{value.map((g,i)=><GridFields key={g.id} grid={g} index={i} change={patch=>setValue(items=>items.map(item=>item.id===g.id?{...item,...patch}:item))} remove={value.length>1?()=>setValue(items=>items.filter(item=>item.id!==g.id)):undefined}/>)}</div>
 <button disabled={value.length>=8} onClick={()=>setValue(items=>[...items,defaultGrid(newId('grid'))])}>＋ 添加网格</button>{error&&<p role="alert">{error}</p>}<footer><button onClick={close}>取消</button><button disabled={!name.trim()||!value.length} onClick={()=>{try{save(name,value);close();}catch(e){setError(e instanceof Error?e.message:'保存失败');}}}>保存样式</button></footer></dialog>;
}
export function GridStylePanel({doc,frameId,commands,run,onOpenLibrary}:{doc:DesignDocument;frameId?:string;commands?:DesignerCommands;run?:(work:()=>void)=>void;onOpenLibrary?:()=>void}){
 const [query,setQuery]=useState(''),[menu,setMenu]=useState<string>(),[edit,setEdit]=useState<{id?:string;initial:GridStyle}>();
 const frame=frameId?doc.nodes[frameId]:undefined,bound=frame?.gridStyleId?doc.styles[frame.gridStyleId]:undefined;
 const items=Object.entries(doc.styles).filter((entry):entry is [string,GridStyle]=>entry[1].kind==='grid').filter(([,s])=>s.name.toLowerCase().includes(query.toLowerCase())).sort((a,b)=>a[1].name.localeCompare(b[1].name));
 const exec=(work:()=>void)=>{setMenu(undefined);if(run)run(work);else work();};
 const startEdit=(id:string)=>{const style=doc.styles[id];if(style.kind==='grid'){setMenu(undefined);setEdit({id,initial:structuredClone(style)});}};
 if(!commands)return bound?<p>网格样式 · {bound.name}</p>:null;
 return <div className={styles.stylePanel}>
 {bound&&<div className={styles.boundStyle}><span title={bound.name}>▦ {bound.name}</span>{bound.kind==='grid'&&!bound.library&&<button aria-label="编辑已关联的网格样式" onClick={()=>startEdit(frame!.gridStyleId!)}>编辑</button>}<button aria-label="解除网格样式关联" onClick={()=>exec(()=>commands.detachGridStyle(frameId!))}>解除</button></div>}
 <details className={styles.stylePicker} onToggle={()=>setMenu(undefined)}><summary aria-label="网格样式">▦ 网格样式 <span>{items.length}</span></summary><input aria-label="搜索网格样式" placeholder="搜索网格样式…" value={query} onChange={e=>setQuery(e.target.value)}/>
 <div className={styles.styleList}>{items.map(([id,s])=><div key={id} className={styles.styleItem} onContextMenu={e=>{e.preventDefault();setMenu(id);}}><div><button title={s.name} aria-label={'应用网格样式 '+s.name} disabled={!frameId} aria-pressed={frame?.gridStyleId===id} onClick={()=>exec(()=>commands.applyGridStyle(frameId!,id))}><span>▦</span><span>{s.name}<small>{s.library?'共享样式':s.published?'本地 · 已发布':'本地样式'}</small></span></button><button aria-label={'管理网格样式 '+s.name} onClick={()=>setMenu(menu===id?undefined:id)}>···</button></div>
 {menu===id&&<div role="menu" aria-label={'网格样式操作 '+s.name} className={styles.styleMenu} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();setMenu(undefined);}if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();const buttons=Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button')),index=buttons.indexOf(document.activeElement as HTMLButtonElement),next=e.key==='Home'?0:e.key==='End'?buttons.length-1:(index+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length;buttons[next]?.focus();}}}>{s.library?<><button role="menuitem" onClick={()=>exec(()=>commands.detachGridLibrary(id))}>转为本地样式</button>{onOpenLibrary&&<button role="menuitem" onClick={()=>{setMenu(undefined);onOpenLibrary();}}>检查共享库更新</button>}</>:<><button role="menuitem" onClick={()=>startEdit(id)}>编辑样式</button><button role="menuitem" onClick={()=>exec(()=>commands.publishGridStyle(id,!s.published))}>{s.published?'取消发布':'发布到共享库'}</button></>}<button role="menuitem" onClick={()=>exec(()=>commands.deleteGridStyle(id))}>删除样式，保留网格</button></div>}</div>)}</div>
 {!items.length&&<p>暂无匹配的网格样式。</p>}<div className={styles.styleActions}>{frameId&&<button disabled={!effectiveGrids(doc,frame!).length} onClick={()=>setEdit({initial:{name:'布局 / 新样式',kind:'grid',value:structuredClone(effectiveGrids(doc,frame!))}})}>＋ 创建样式</button>}{onOpenLibrary&&<button onClick={onOpenLibrary}>共享样式库</button>}</div></details>
 {edit&&<StyleEditor initial={edit.initial} close={()=>setEdit(undefined)} save={(name,value)=>{if(edit.id){const latest=commands.store.getSnapshot().styles[edit.id];if(JSON.stringify(latest)!==JSON.stringify(edit.initial))throw new Error('该样式已被其他操作更新，请关闭后重新编辑');commands.updateGridStyle(edit.id,{name,value});}else if(frameId)commands.saveGridStyle(frameId,name,value);}}/>}
 </div>;
}
