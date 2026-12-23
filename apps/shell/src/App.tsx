import {clearPluginStorage} from '../../../packages/editor-core/src/plugin-storage';
import {lanhuStorageId} from '../../editor/src/lanhu';
import {Plugins} from './Plugins';
import {Community} from './Community';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { ApiError, createApiClient, type LoginResp, type UserInfo, type OperationsAccessResp } from '@design/api-client';
import { startMicroApps,type DesignMicroApp,type MicroLoadingState } from './micro-apps';
import {AccountSettings} from './AccountSettings';
import {installSessionRenewal,saveSession} from './session';
import {loginDestination} from '../../../packages/shared-ui/src/login-destination';
import {WorkspaceLoading,BRAND_NAME} from '@design/shared-ui';
import {clearClipboard} from '../../../packages/editor-core/src/shared-clipboard';
import {Landing,MarketingHeader} from './Landing';
import { Account } from './Account';
import {WorkspaceHeader} from './WorkspaceHeader';
import {WorkspaceLayout} from './WorkspaceLayout';
import { Files } from './Files';
import {Organizations} from './Organizations';
import {EnterpriseCallback} from './EnterpriseLogin';
import {Teams} from './Teams';
import {Billing} from './Billing';
import {Monitoring} from './Monitoring';
import styles from './shell.module.css';
export function App() {
  const routerNavigate=useNavigate(),location=useLocation(),guards=useRef(new Set<()=>Promise<boolean>>());
  const [notice,setNotice]=useState(''),[user,setUser]=useState<UserInfo|null>(null),[billingAdmin,setBillingAdmin]=useState(false);
  const [sessionReady,setSessionReady]=useState(false),[sessionError,setSessionError]=useState(''),[sessionAttempt,retrySession]=useState(0);
  const [microLoading,setMicroLoading]=useState<Partial<Record<DesignMicroApp,MicroLoadingState>>>({});
  const authEpoch=useRef(0),editorAccess=useRef(false);editorAccess.current=sessionReady&&!!user;
  useEffect(()=>{setBillingAdmin(false);if(!user)return;const c=new AbortController();createApiClient('/api/v1',{kind:'owner',token:()=>sessionStorage.getItem('design.accessToken')}).request<OperationsAccessResp>('/operations/access',{signal:c.signal}).then(r=>setBillingAdmin(r.canManageOperations)).catch(()=>{});return()=>c.abort();},[user?.id]);
  const navigate=useCallback(async(path:string)=>{
    if(!path.startsWith('/')||path.startsWith('//'))throw new Error('Only in-app routes are supported');
    for(const guard of guards.current)if(!(await guard()))return;routerNavigate(path);
  },[routerNavigate]);
  const navigateRef=useRef(navigate);navigateRef.current=navigate;
  const clearSession=()=>{let owner:string|undefined;try{owner=JSON.parse(sessionStorage.getItem('design.user')||'null')?.id;}catch{}if(owner){void clearClipboard(owner).catch(()=>{});clearPluginStorage(sessionStorage,owner,lanhuStorageId);}authEpoch.current++;editorAccess.current=false;sessionStorage.removeItem('design.refreshToken');sessionStorage.removeItem('design.accessToken');sessionStorage.removeItem('design.user');sessionStorage.removeItem('design.expiresAt');setUser(null);};
  useEffect(()=>{
    setSessionError('');
    const stopRenewal=installSessionRenewal();
    const abort=new AbortController(),epoch=authEpoch.current;
    if(sessionStorage.getItem('design.accessToken')||sessionStorage.getItem('design.refreshToken'))createApiClient('/api/v1',{kind:'owner',token:()=>sessionStorage.getItem('design.accessToken')}).request<UserInfo>('/me',{signal:AbortSignal.any([abort.signal,AbortSignal.timeout(15000)])}).then(value=>{if(abort.signal.aborted||epoch!==authEpoch.current)return;setUser(value);sessionStorage.setItem('design.user',JSON.stringify(value));setSessionReady(true);}).catch(error=>{if(abort.signal.aborted||epoch!==authEpoch.current)return;if(error instanceof ApiError&&error.status===401){clearSession();setSessionReady(true);}else setSessionError('暂时无法确认登录状态，请检查网络后重试。');});
    else {clearSession();setSessionReady(true);}
    return()=>{abort.abort();stopRenewal();};
  },[sessionAttempt]);
  useEffect(()=>{if(sessionReady||location.pathname.startsWith('/view/'))startMicroApps({navigate:path=>navigateRef.current(path),registerLeaveGuard:guard=>{guards.current.add(guard);return()=>{guards.current.delete(guard);};},notify:message=>setNotice(message)},()=>editorAccess.current,(name,state)=>setMicroLoading(current=>current[name]===state?current:{...current,[name]:state}));},[sessionReady,location.pathname]);
  const inMicro=/^\/view(?:\/|$)/.test(location.pathname)||(sessionReady&&!!user&&/^\/editor(?:\/|$)/.test(location.pathname));
  const publicPage=location.pathname==='/'||location.pathname.startsWith('/login');
  useEffect(()=>{document.getElementById('micro-container')!.hidden=!inMicro;},[inMicro]);
  useEffect(()=>{const title=location.pathname==='/'?'在线设计与协作平台':location.pathname==='/login'?'登录 / 注册':location.pathname.startsWith('/editor')?'设计编辑器':location.pathname.startsWith('/view')?'研发查看':location.pathname==='/billing'?'套餐与账单':location.pathname==='/teams'?'团队协作':location.pathname==='/community'?'资源社区':location.pathname==='/plugins'?'插件中心':location.pathname==='/organizations'?'企业组织':location.pathname==='/settings'?'账号安全':'工作台';document.title=`${BRAND_NAME} · ${title}`;if(location.pathname==='/'&&location.hash){const target=document.getElementById(location.hash.slice(1));target?.scrollIntoView();}else if(publicPage)window.scrollTo(0,0);},[location.pathname,location.hash]);
  function loggedIn(result:LoginResp){authEpoch.current++;saveSession(result);editorAccess.current=true;setUser(result.user);setSessionReady(true);setSessionError('');const next=new URLSearchParams(location.search).get('next');void navigate(loginDestination(next));}
  async function logout(){for(const guard of guards.current)if(!(await guard()))return;try{await createApiClient('/api/v1',{kind:'owner',token:()=>sessionStorage.getItem('design.accessToken')}).request('/auth/logout',{method:'POST'});}catch(e){if(!(e instanceof ApiError&&e.status===401)){setNotice('退出失败，请重试：'+(e instanceof Error?e.message:''));return;}}clearSession();routerNavigate('/login');}
  const checking=<WorkspaceLoading title="正在进入工作空间" description="正在确认你的登录状态" variant={location.pathname.startsWith('/editor')?'editor':'workspace'} error={sessionError||undefined} onRetry={()=>retrySession(v=>v+1)} actions={sessionError?<button onClick={()=>{clearSession();setSessionError('');setSessionReady(true);routerNavigate('/login?next='+encodeURIComponent(loginDestination(location.pathname+location.search)));}}>重新登录</button>:undefined}/>;
  const activeMicro:DesignMicroApp=location.pathname.startsWith('/view/')?'design-viewer':'design-editor';
  const microState=microLoading[activeMicro];
  const protectedPage=(page:React.ReactNode)=>!sessionReady?checking:user?page:<Navigate to={'/login?next='+encodeURIComponent(loginDestination(location.pathname+location.search))} replace/>;
  const inConsole=sessionReady&&!!user&&['/files','/teams','/plugins','/community','/organizations','/billing','/settings'].includes(location.pathname);
  const routes=<Routes>
    <Route path="/" element={<Landing signedIn={!!user}/>}/>
    <Route path="/files" element={protectedPage(<Files user={user} navigate={navigate} expired={()=>{clearSession();void navigate('/login');}}/>)}/>
    <Route path="/teams" element={protectedPage(user&&<Teams key={user.id} user={user} navigate={navigate}/>)}/>
    <Route path="/plugins" element={protectedPage(<Plugins navigate={navigate}/>)}/>
    <Route path="/community" element={protectedPage(user&&<Community userId={user.id} navigate={navigate}/>)}/>
    <Route path="/organizations" element={protectedPage(user&&<Organizations key={user.id} navigate={navigate}/>)}/>
    <Route path="/login/sso" element={<EnterpriseCallback onLogin={loggedIn} back={()=>void navigate('/login?enterprise=1')}/>}/>
    <Route path="/billing" element={protectedPage(user&&<Billing key={user.id} navigate={navigate}/>)}/>
    <Route path="/operations/monitoring" element={protectedPage(user&&<Monitoring key={user.id}/>)}/>
    <Route path="/operations/orders" element={<Navigate to="/billing" replace/>}/>
    <Route path="/settings" element={protectedPage(<AccountSettings navigate={navigate} signedOut={message=>{clearSession();routerNavigate('/login');setNotice(message||'密码已更新，请重新登录');}}/>)}/>
    <Route path="/login" element={user?<Navigate to={loginDestination(new URLSearchParams(location.search).get('next'))} replace/>:<Account onLogin={loggedIn} onHome={()=>void navigate('/')}/>}/>
    <Route path="/editor/*" element={protectedPage(null)}/><Route path="/view/*" element={null}/>
    <Route path="*" element={<main className={styles.home}><h1>页面不存在</h1><button onClick={()=>void navigate('/files')}>返回工作台</button></main>}/>
  </Routes>;
  return <div className={styles.shell+' dw-shell'}>{publicPage?<MarketingHeader signedIn={!!user}/>:!inMicro&&user&&<WorkspaceHeader user={user} billingAdmin={billingAdmin} navigate={navigate} logout={logout}/>}{notice&&<div role="alert" className={styles.notice}>{notice}<button onClick={()=>setNotice('')}>关闭</button></div>}{inMicro&&microState!=='ready'&&<div className={styles.microLoading}><WorkspaceLoading title={activeMicro==='design-viewer'?'正在打开分享设计':'正在打开设计文件'} description="正在准备工作空间" error={microState==='error'?'设计页面未能加载，请检查网络后重试。':undefined} onRetry={()=>window.location.reload()} onBack={()=>void navigate('/files')}/></div>}{inConsole?<WorkspaceLayout key={user!.id} navigate={navigate}>{routes}</WorkspaceLayout>:routes}</div>;
}
