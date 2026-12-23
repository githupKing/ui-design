import {useEffect,useRef,useState} from 'react';
import {createApiClient,type MembersResp} from '@design/api-client';
import type {EditorBridge} from '@design/shared-ui';
import styles from './share.module.css';
import {Modal} from './Modal';
export function MembersDialog({bridge,fileId,close}:{bridge:EditorBridge;fileId:string;close:()=>void}){
 const api=useRef(createApiClient(bridge.apiBase,{kind:'owner',token:bridge.getAccessToken})).current,abort=useRef(new AbortController());
 const [teamId,setTeamId]=useState('');
 const [items,setItems]=useState<MembersResp['items']>([]),[email,setEmail]=useState(''),[role,setRole]=useState('editor'),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const load=async()=>{const r=await api.request<MembersResp>(`/files/${fileId}/members`,{signal:abort.current.signal});setItems(r.items);setTeamId(r.teamId||'');};
 useEffect(()=>{void load().catch(e=>{if(!abort.current.signal.aborted)setMessage(e.message);});return()=>abort.current.abort();},[]);
 async function action(work:()=>Promise<unknown>){setBusy(true);try{await work();await load();setMessage('成员权限已更新');}catch(e){if(!abort.current.signal.aborted)setMessage(e instanceof Error?e.message:'更新失败');}finally{setBusy(false);}}
 return <Modal label="协作成员" close={close}><header><div><h2>协作成员</h2><p>输入已注册账号的手机号或邮箱。成员可从自己的工作台打开文件。</p></div><button onClick={close} aria-label="关闭成员管理">×</button></header>{teamId?<p>此文件继承团队成员权限。<button onClick={()=>{close();void bridge.navigate('/teams');}}>前往团队管理</button></p>:<form className={styles.create} onSubmit={e=>{e.preventDefault();void action(()=>api.request(`/files/${fileId}/members`,{method:'POST',body:JSON.stringify({account:email,role}),signal:abort.current.signal}));}}><input aria-label="成员手机号或邮箱" type="text" required value={email} onChange={e=>setEmail(e.target.value)}/><select aria-label="成员权限" value={role} onChange={e=>setRole(e.target.value)}><option value="editor">可编辑</option><option value="viewer">可查看</option></select><button disabled={busy} type="submit">添加 / 更新</button></form>}<div className={styles.list}>{items.map(m=><div key={m.userId}><span>{m.displayName}<small>{m.email} · {{owner:'所有者',editor:'可编辑',viewer:'可查看'}[m.role]}</small></span>{!teamId&&m.role!=='owner'&&<button disabled={busy} onClick={()=>void action(()=>api.request(`/files/${fileId}/members/${m.userId}`,{method:'DELETE',signal:abort.current.signal}))}>移除</button>}</div>)}</div><p role="status" className={styles.message}>{message}</p></Modal>;
}
