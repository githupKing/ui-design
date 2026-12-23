import {useEffect,useRef,type ReactNode} from 'react';
import {WorkbenchMark,UiIcon} from './icons';
import styles from './workspace-chrome.module.css';

export function WorkspaceHeader({name,status,mode,menu,tools,onHome,onRename,onShare,onPreview,onSwitchMode,canSwitch=true,busy=false,leadingActions,zoom}:{name:string;status:string;mode:'edit'|'dev';menu:ReactNode;tools:ReactNode;onHome:()=>void;onRename?:(name:string)=>void;onShare?:()=>void;onPreview:()=>void;onSwitchMode?:()=>void;canSwitch?:boolean;busy?:boolean;leadingActions?:ReactNode;zoom:ReactNode}){
 const fileMenu=useRef<HTMLDetailsElement>(null);
 useEffect(()=>{
  const close=(event:PointerEvent)=>{if(fileMenu.current?.open&&!fileMenu.current.contains(event.target as Node))fileMenu.current.open=false;};
  const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'&&fileMenu.current?.open){event.preventDefault();event.stopPropagation();fileMenu.current.open=false;fileMenu.current.querySelector('summary')?.focus();}};
  window.addEventListener('pointerdown',close);window.addEventListener('keydown',escape,true);
  return()=>{window.removeEventListener('pointerdown',close);window.removeEventListener('keydown',escape,true);};
 },[]);
 return <header className={styles.chrome} data-workspace-header data-mode={mode}>
  <div className={styles.fileHeading}>
   <details ref={fileMenu} className={styles.fileMenu}><summary aria-label="文件菜单"><span className={styles.menuGlyph}><i/><i/><i/></span></summary><div onClick={e=>{if((e.target as HTMLElement).closest('button')&&fileMenu.current)fileMenu.current.open=false;}}>{menu}</div></details>
   <button className={styles.brand} title="返回工作台" aria-label="返回工作台" onClick={onHome}><WorkbenchMark size={23}/></button>
   <input className={styles.name} aria-label="文件名称" readOnly={!onRename} value={name} maxLength={120} onChange={e=>onRename?.(e.target.value)} onBlur={()=>{if(!name.trim())onRename?.('未命名设计');}}/>
   <span className={styles.status} title={status} role="status"><i data-error={status.includes('失败')||status.includes('断开')}/><span className={styles.visuallyHidden}>{status}</span></span>
  </div>
  <div className={styles.tools}>{tools}</div>
  <div className={styles.actions}>
   {leadingActions}
   {onShare&&<button className={styles.primary} onClick={onShare}>分享</button>}
   <button className={styles.modeToggle} data-active={mode==='dev'} aria-label={mode==='dev'?'切换编辑模式':'切换研发模式'} aria-pressed={mode==='dev'} title={!canSwitch?'当前仅有查看权限':mode==='dev'?'研发模式 · 切换到编辑':'编辑模式 · 切换到研发'} disabled={!canSwitch||!onSwitchMode||busy} onClick={onSwitchMode}><UiIcon name="code" size={18}/></button>
   <button aria-label="预览" title="预览" onClick={onPreview}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m7 4 13 8-13 8Z"/></svg></button>
   <div className={styles.zoom}>{zoom}</div>
  </div>
 </header>;
}

export function WorkspaceBody({leftOpen,rightOpen,children}:{leftOpen:boolean;rightOpen:boolean;children:ReactNode}){
 return <main className={styles.workspace} data-workspace-body data-left-open={leftOpen} data-right-open={rightOpen}>{children}</main>;
}
