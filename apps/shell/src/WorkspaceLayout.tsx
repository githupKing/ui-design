import {createContext,useCallback,useContext,useEffect,useMemo,useRef,useState,type ComponentProps,type ReactNode} from 'react';
import {useLocation} from 'react-router-dom';
import {createApiClient,type FolderInfo,type ListFoldersResp,type TeamInfo,type TeamsResp} from '@design/api-client';
import {UiIcon} from '@design/shared-ui';
import {ContextMenu} from '../../editor/src/ContextMenu';
import {Modal} from '../../editor/src/Modal';
import {projectMenu} from '../../../packages/editor-core/src/workspace-menu';
import base from './workspace.module.css';
import styles from './workspace-layout.module.css';
import {ProjectLinks} from './ProjectLinks';

type NavigationData={folders:FolderInfo[];teams:TeamInfo[];loading:boolean;error:string;refresh:(section?:'folders'|'teams')=>void};
const NavigationContext=createContext<NavigationData|undefined>(undefined);
export function useWorkspaceNavigation(){const value=useContext(NavigationContext);if(!value)throw new Error('Workspace navigation requires WorkspaceLayout');return value;}

export function WorkspaceLayout({children,navigate}:{children:ReactNode;navigate:(path:string)=>Promise<void>}){
 const location=useLocation(),params=new URLSearchParams(location.search),isFiles=location.pathname==='/files';
 const scope=params.get('scope')||'all',folder=params.get('folder')||'',team=params.get('team')||'',local=scope==='drafts'&&params.get('storage')==='local';
 const [folders,setFolders]=useState<FolderInfo[]>([]),[teams,setTeams]=useState<TeamInfo[]>([]),[folderLoading,setFolderLoading]=useState(true),[teamLoading,setTeamLoading]=useState(true),[folderError,setFolderError]=useState(''),[teamError,setTeamError]=useState(''),[folderRevision,reloadFolders]=useState(0),[teamRevision,reloadTeams]=useState(0),[open,setOpen]=useState(false);
 const loading=folderLoading||teamLoading,error=folderError||teamError;
 const [menu,setMenu]=useState<{x:number;y:number;project:FolderInfo}>(),[link,setLink]=useState('');
 const menuReturn=useRef<HTMLElement|null>(null),toggle=useRef<HTMLButtonElement>(null),sidebar=useRef<HTMLElement>(null);
 const api=useMemo(()=>createApiClient('/api/v1',{kind:'owner',token:()=>sessionStorage.getItem('design.accessToken')}),[]);
 // The layout survives route changes. Invalidate only the navigation data a mutation changes.
 const refresh=useCallback((section?:'folders'|'teams')=>{if(section!=='teams')reloadFolders(v=>v+1);if(section!=='folders')reloadTeams(v=>v+1);},[]);
 useEffect(()=>{const c=new AbortController();setFolderLoading(true);setFolderError('');api.request<ListFoldersResp>('/folders',{signal:c.signal}).then(f=>{if(!c.signal.aborted)setFolders(f.items);}).catch(e=>{if(!c.signal.aborted)setFolderError(e.message);}).finally(()=>{if(!c.signal.aborted)setFolderLoading(false);});return()=>c.abort();},[api,folderRevision]);
 useEffect(()=>{const c=new AbortController();setTeamLoading(true);setTeamError('');api.request<TeamsResp>('/teams',{signal:c.signal}).then(t=>{if(!c.signal.aborted)setTeams(t.items);}).catch(e=>{if(!c.signal.aborted)setTeamError(e.message);}).finally(()=>{if(!c.signal.aborted)setTeamLoading(false);});return()=>c.abort();},[api,teamRevision]);
 useEffect(()=>{setOpen(false);setMenu(undefined);},[location.pathname,location.search]);
 useEffect(()=>{if(!open)return;
  const buttons=()=>Array.from(sidebar.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')||[]);
  (sidebar.current?.querySelector<HTMLButtonElement>('[aria-current=page]')||buttons()[0])?.focus();
  const close=(e:KeyboardEvent)=>{
   if(e.key==='Escape'){e.preventDefault();setOpen(false);toggle.current?.focus();}
   if(e.key==='Tab'&&window.matchMedia('(max-width:760px)').matches){const items=buttons(),first=items[0],last=items[items.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey&&(document.activeElement===last||!sidebar.current?.contains(document.activeElement))){e.preventDefault();first?.focus();}}
  };
  window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close);
 },[open]);
 useEffect(()=>{if(!menu)return;const close=(e:Event)=>{if(!(e.target as Element)?.closest('[data-layer-menu]'))setMenu(undefined);};document.addEventListener('pointerdown',close);window.addEventListener('resize',close);return()=>{document.removeEventListener('pointerdown',close);window.removeEventListener('resize',close);};},[menu]);
 const go=(path:string)=>{setOpen(false);void navigate(path);};
 function openMenu(e:React.MouseEvent<HTMLElement>|React.KeyboardEvent<HTMLElement>,project:FolderInfo){e.preventDefault();e.stopPropagation();const bounds=e.currentTarget.getBoundingClientRect();menuReturn.current=e.currentTarget;setMenu({project,x:'clientX' in e?e.clientX:bounds.left+12,y:'clientY' in e?e.clientY:bounds.bottom});}
 function closeMenu(){setMenu(undefined);menuReturn.current?.focus({preventScroll:true});}
 async function projectAction(action:string){const project=menu?.project;if(!project)return;closeMenu();const path='/files?folder='+encodeURIComponent(project.id);if(action==='newTab'){window.open(path,'_blank','noopener');return;}if(action==='copyLink'){const url=new URL(path,window.location.origin).href;try{await navigator.clipboard.writeText(url);}catch{setLink(url);}return;}go(path+(action==='open'?'':'&projectAction='+encodeURIComponent(action)));}
 const tree=(parent='',depth=0):ReactNode=>depth<8?folders.filter(f=>f.parentId===parent).map(f=><div key={f.id}><button className={styles.item} style={{paddingLeft:12+depth*16}} aria-current={isFiles&&!team&&folder===f.id?'page':undefined} onClick={()=>go('/files?folder='+encodeURIComponent(f.id))} onContextMenu={e=>openMenu(e,f)} onKeyDown={e=>{if(e.key==='ContextMenu'||e.shiftKey&&e.key==='F10')openMenu(e,f);}}><UiIcon name="folder" size={18}/><span>{f.name}</span></button>{tree(f.id,depth+1)}</div>):null;
 const nav=(path:string,label:string,icon:ComponentProps<typeof UiIcon>['name'],active:boolean)=> <button className={styles.item} aria-current={active?'page':undefined} onClick={()=>go(path)}><UiIcon name={icon} size={20}/><span>{label}</span></button>;
 const value=useMemo(()=>({folders,teams,loading,error,refresh}),[folders,teams,loading,error,refresh]);
 return <NavigationContext.Provider value={value}><main className={base.workspace+' '+styles.layout}>
  {open&&<button tabIndex={-1} className={styles.backdrop} aria-label="关闭工作空间导航" onClick={()=>{setOpen(false);toggle.current?.focus();}}/>}
  <aside ref={sidebar} id="workspace-navigation" className={styles.sidebar+' '+(open?styles.open:'')} aria-label="工作空间导航">
   <nav aria-label="设计文件">{nav('/files','主页','home',isFiles&&!team&&!folder&&scope==='all')}{nav('/files?scope=drafts','草稿箱','file',isFiles&&!team&&!folder&&(scope==='drafts'||scope==='personal')&&!local)}{nav('/files?scope=shared','分享给我的','users',isFiles&&scope==='shared'&&!team&&!folder)}</nav>
   <section className={styles.group}><div className={styles.groupHeading}><span>我的项目</span><button aria-label="新建项目" title="新建项目" onClick={()=>go('/files?create=project')}><UiIcon name="plus" size={16}/></button></div>{tree()}{!loading&&!folders.length&&!error&&<p className={styles.hint}>按项目整理设计文件</p>}</section>
   <section className={styles.group}><div className={styles.groupHeading}><span>团队空间</span><button aria-label="管理团队" title="管理团队" onClick={()=>go('/teams')}><UiIcon name="settings" size={16}/></button></div>{teams.map((t,i)=><button key={t.id} className={styles.item} aria-current={isFiles&&team===t.id?'page':undefined} onClick={()=>go('/files?team='+encodeURIComponent(t.id))}><span className={styles.teamDot} style={{background:['#3768ed','#12a37c','#8964d8','#de8d40'][i%4]}}>{t.name.slice(0,1)}</span><span>{t.name}</span><UiIcon name="chevron" size={14}/></button>)}{nav('/teams?create=1','新建团队','plus',false)}</section>
   {loading&&!folders.length&&!teams.length&&<p className={styles.hint} role="status">正在读取空间…</p>}{error&&<div className={styles.navError} role="alert">部分项目或团队暂时无法加载<button onClick={()=>{if(folderError)refresh('folders');if(teamError)refresh('teams');}}>重新加载</button></div>}
   <nav className={styles.group} aria-label="资源与插件">{nav('/community','资源社区','layers',location.pathname==='/community')}{nav('/plugins','插件中心','settings',location.pathname==='/plugins')}</nav>
   <nav className={styles.group} aria-label="空间管理"><div className={styles.groupHeading}><span>空间管理</span></div>{nav('/teams','团队协作','users',location.pathname==='/teams')}{nav('/organizations','企业组织','users',location.pathname==='/organizations')}{nav('/billing','套餐与账单','layers',location.pathname==='/billing')}{nav('/settings','账号安全','settings',location.pathname==='/settings')}</nav>
   <nav className={styles.group} aria-label="文件恢复">{nav('/files?scope=trash','回收站','trash',isFiles&&scope==='trash')}{nav('/files?scope=drafts&storage=local','本机草稿','edit',isFiles&&local)}</nav>
   <small className={styles.footer}>界舟设计 · 让设计有序发生<ProjectLinks sidebar/></small>
  </aside>
  <section className={styles.content}><div className={styles.mobileBar}><button ref={toggle} aria-expanded={open} aria-controls="workspace-navigation" onClick={()=>setOpen(v=>!v)}><UiIcon name="list" size={18}/>工作空间</button></div>{children}</section>
  {menu&&<ContextMenu x={menu.x} y={menu.y} items={projectMenu()} label="项目菜单" execute={id=>void projectAction(id)} close={closeMenu}/>}
  {link&&<Modal label="复制项目链接" close={()=>setLink('')}><h2>复制项目链接</h2><input aria-label="项目链接地址" readOnly value={link} onFocus={e=>e.target.select()}/><p>使用 ⌘ / Ctrl + C 复制。</p><button onClick={()=>setLink('')}>完成</button></Modal>}
 </main></NavigationContext.Provider>;
}

export function WorkspacePageHeader({title,description,actions}:{title:string;description?:ReactNode;actions?:ReactNode}){return <header className={styles.pageHeader}><div><h1>{title}</h1>{description&&<div className={styles.description}>{description}</div>}</div>{actions&&<div className={styles.headerActions}>{actions}</div>}</header>;}

export function WorkspaceEmptyState({title,description,icon='folder',actions,note,role}:{title:string;description?:ReactNode;icon?:ComponentProps<typeof UiIcon>['name'];actions?:ReactNode;note?:ReactNode;role?:'status'|'alert'}){return <div className={styles.empty} role={role}><div className={styles.emptyIcon}><UiIcon name={icon} size={30}/></div><h2>{title}</h2>{description&&<p>{description}</p>}{actions&&<div className={styles.emptyActions}>{actions}</div>}{note&&<small>{note}</small>}</div>;}
