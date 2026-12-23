import {useEffect,useMemo,useRef,useState} from 'react';
import {createApiClient,type NotificationsResp,type NotificationInfo} from '@design/api-client';
import styles from './shell.module.css';
import {UiIcon} from '@design/shared-ui';
const noticeTitle=(kind:string)=>({mention:'有人在设计评论中提及你',reply:'设计话题收到新回复',design_changed:'交付设计有变更',handoff_ready:'有新的交付版本',handoff_assigned:'你收到新的交付任务'})[kind]||'设计通知';
const noticePath=(item:NotificationInfo)=>{const p=new URLSearchParams();if(item.kind==='mention'||item.kind==='reply'){p.set('comments','1');p.set('thread',item.threadId);}else{p.set('mode','dev');if(item.nodeId)p.set('node',item.nodeId);if(item.pageId)p.set('page',item.pageId);if(item.kind==='design_changed'){p.set('compare','1');p.set('fromVersion',String(item.fromVersion));p.set('toVersion',String(item.toVersion));}}return '/editor/'+item.fileId+'?'+p;};
export function Notifications({navigate,userId,compact=false}:{userId:string;navigate:(path:string)=>Promise<void>;compact?:boolean}){
 const supported=typeof Notification!=='undefined'&&window.isSecureContext,preference='design.desktopNotifications.'+userId;
 const [desktop,setDesktop]=useState(()=>{try{return localStorage.getItem(preference)==='yes';}catch{return false;}}),seen=useRef(new Set<string>()),started=useRef(Date.now()),active=useRef(new Set<Notification>());
 useEffect(()=>()=>{for(const n of active.current)n.close();},[]);
 async function toggleDesktop(){if(!supported)return;try{const enabled=!desktop;if(enabled&&await Notification.requestPermission()!=='granted'){setError('桌面通知未获授权，可在浏览器设置中调整');return;}localStorage.setItem(preference,enabled?'yes':'no');setDesktop(enabled);if(!enabled){for(const n of active.current)n.close();active.current.clear();}}catch{setError('当前浏览器无法启用桌面通知');}}
 const api=useMemo(()=>createApiClient('/api/v1',{kind:'owner',token:()=>sessionStorage.getItem('design.accessToken')}),[]),[data,setData]=useState<NotificationsResp>({items:[],total:0,unread:0}),[open,setOpen]=useState(false),[page,setPage]=useState(1),[error,setError]=useState(''),[revision,reload]=useState(0);
 useEffect(()=>{
  const abort=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined,inFlight=false;
  const shouldPoll=()=>document.visibilityState==='visible'||(desktop&&supported&&Notification.permission==='granted');
  async function read(){
   if(inFlight||abort.signal.aborted||!shouldPoll())return;inFlight=true;
   try{const value=await api.request<NotificationsResp>('/notifications?page='+page,{signal:abort.signal});if(!abort.signal.aborted){setData(previous=>JSON.stringify(previous)===JSON.stringify(value)?previous:value);setError('');}}
   catch(e){if(!abort.signal.aborted)setError(e instanceof Error?e.message:'读取通知失败');}
   finally{inFlight=false;if(!abort.signal.aborted&&shouldPoll())timer=setTimeout(()=>void read(),20000);}
  }
  const visibility=()=>{clearTimeout(timer);if(shouldPoll())void read();};
  void read();document.addEventListener('visibilitychange',visibility);
  return()=>{abort.abort();clearTimeout(timer);document.removeEventListener('visibilitychange',visibility);};
 },[api,page,revision,desktop,supported]);
 useEffect(()=>{if(!desktop||!supported||Notification.permission!=='granted')return;for(const item of data.items){if(item.read||seen.current.has(item.id)||Date.parse(item.createdAt)<started.current)continue;seen.current.add(item.id);try{const note=new Notification(noticeTitle(item.kind),{body:item.author+' · '+item.fileName,tag:item.id});active.current.add(note);note.onclose=()=>active.current.delete(note);note.onclick=()=>{note.close();window.focus();void navigate(noticePath(item));};}catch{setError('浏览器无法显示桌面通知');}}if(seen.current.size>1000)seen.current=new Set(data.items.map(i=>i.id));},[data,desktop,supported,navigate]);
 async function mark(ids:string[]){await api.request('/notifications/read',{method:'POST',body:JSON.stringify({ids})});reload(v=>v+1);}
 return <div className={styles.notifications}><button onClick={()=>setOpen(v=>!v)} aria-label={'通知'+(data.unread?'，'+data.unread+' 条未读':'')} aria-expanded={open}>{compact?<UiIcon name="bell"/>:'通知'}{data.unread>0&&<sup>{data.unread}</sup>}</button>{open&&<section aria-label="站内通知"><h2>站内通知</h2>{supported?<button aria-pressed={desktop} onClick={()=>void toggleDesktop()}>{desktop?'关闭桌面通知':'启用桌面通知'}</button>:<small>桌面通知在 HTTPS 站点或本地开发环境可用。</small>}{error&&<p role="alert">{error}</p>}<button onClick={()=>void mark(data.items.map(n=>n.id)).catch(e=>setError(e.message))}>本页标为已读</button>{data.items.map(n=><button className={styles.notificationItem} key={n.id} onClick={()=>{void (async()=>{await mark([n.id]);setOpen(false);await navigate(noticePath(n));})().catch(e=>setError(e.message));}}><strong>{!n.read&&'● '}{noticeTitle(n.kind)} · {n.author}</strong><span>{n.fileName} · {n.content}</span><small>{new Date(n.createdAt).toLocaleString()}</small></button>)}{!data.items.length&&<p>暂无通知。</p>}<div><button disabled={page<=1} onClick={()=>setPage(p=>p-1)}>上一页</button><span> {page} </span><button disabled={page*20>=data.total} onClick={()=>setPage(p=>p+1)}>下一页</button></div></section>}</div>;
}
