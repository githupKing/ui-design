import {useEffect,useRef,useState} from 'react';
import {useLocation,useSearchParams} from 'react-router-dom';
import type {UserInfo} from '@design/api-client';
import {BRAND_NAME,UiIcon,WorkbenchMark} from '@design/shared-ui';
import {Notifications} from './Notifications';
import {MonitoringNav} from './Monitoring';
import styles from './workspace.module.css';
export function WorkspaceHeader({user,billingAdmin,navigate,logout}:{user:UserInfo|null;billingAdmin:boolean;navigate:(path:string)=>Promise<void>;logout:()=>Promise<void>}){
 const location=useLocation(),[params,setParams]=useSearchParams(),[open,setOpen]=useState(false),menu=useRef<HTMLDivElement>(null);
 const [search,setSearch]=useState(params.get('search')||'');
 useEffect(()=>{setSearch(params.get('search')||'');setOpen(false);},[location.pathname,location.search]);
 useEffect(()=>{if(!open)return;const close=(e:PointerEvent)=>{if(!menu.current?.contains(e.target as Node))setOpen(false);};const key=(e:KeyboardEvent)=>{if(e.key==='Escape')setOpen(false);};window.addEventListener('pointerdown',close);window.addEventListener('keydown',key);return()=>{window.removeEventListener('pointerdown',close);window.removeEventListener('keydown',key);};},[open]);
 function find(e:React.FormEvent){e.preventDefault();const next=new URLSearchParams(location.pathname==='/files'?params:undefined);if(search.trim())next.set('search',search.trim());else next.delete('search');if(location.pathname==='/files')setParams(next);else void navigate('/files?'+next);}
 return <header className={styles.header}>
  <button className={styles.brand} aria-label="界舟设计工作台" onClick={()=>void navigate('/files')}><WorkbenchMark/><span>{BRAND_NAME}</span></button>
  <form className={styles.search} role="search" onSubmit={find}><UiIcon name="search" size={18}/><input type="search" aria-label="搜索设计文件" placeholder="搜索文件，找到你的设计" maxLength={120} value={search} onChange={e=>setSearch(e.target.value)}/><button type="submit" aria-label="开始搜索">↵</button></form>
  <div className={styles.headerRight}>{user?<>
   <button className={styles.planButton} onClick={()=>void navigate('/billing')}><span>✧</span> 升级套餐</button>
   <Notifications userId={user.id} navigate={navigate} compact/>
   <div className={styles.accountMenu} ref={menu}><button className={styles.avatar} aria-label="账号菜单" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{user.displayName.slice(0,1).toUpperCase()}</button>{open&&<div className={styles.menu} aria-label="账号选项"><div className={styles.accountInfo}><strong>{user.displayName}</strong><small>我的工作空间</small></div><button onClick={()=>void navigate('/teams')}><UiIcon name="users" size={16}/>团队管理</button><button onClick={()=>void navigate('/organizations')}>企业组织</button><button onClick={()=>void navigate('/billing')}>套餐与账单</button><button onClick={()=>void navigate('/settings')}><UiIcon name="settings" size={16}/>账号安全</button>{billingAdmin&&<><hr/><MonitoringNav key={user.id} navigate={navigate}/></>}<hr/><button onClick={()=>void logout()}><UiIcon name="logout" size={16}/>退出登录</button></div>}</div>
  </>:<button className={styles.primary} onClick={()=>void navigate('/login')}>登录 / 注册</button>}</div>
 </header>;
}
