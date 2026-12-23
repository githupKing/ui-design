import {useMemo,useState} from 'react';
import {createApiClient,type RecoveryCodeResp,type PhoneStatusResp} from '@design/api-client';
import {EmailSettings} from './EmailSettings';
import {PhoneSettings} from './SmsAccount';
import {AccountWorkspace} from './AccountWorkspace';
import {WorkspacePageHeader} from './WorkspaceLayout';
import page from './enterprise.module.css';
import security from './security.module.css';
import styles from './shell.module.css';
export function AccountSettings({signedOut,navigate}:{signedOut:(message?:string)=>void;navigate:(path:string)=>Promise<void>}){
 const [phoneStatus,setPhoneStatus]=useState<PhoneStatusResp>();
 const api=useMemo(()=>createApiClient('/api/v1',{kind:'owner',token:()=>sessionStorage.getItem('design.accessToken')}),[]),[password,setPassword]=useState(''),[next,setNext]=useState(''),[code,setCode]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function perform(work:()=>Promise<void>){if(busy)return;setBusy(true);setError('');try{await work();}catch(e){setError(e instanceof Error?e.message:'操作失败');}finally{setBusy(false);}}
 return <AccountWorkspace active="security" navigate={navigate}><div className={page.page+' '+page.workspacePage}><WorkspacePageHeader title="账号安全" description="管理登录方式、验证信息与账号安全。"/><div className={security.sections}><PhoneSettings className={security.card} onStatus={setPhoneStatus} signedOut={signedOut}/>{phoneStatus?.hasEmail&&<EmailSettings className={security.card}/>}{phoneStatus?.hasPassword&&<form className={styles.accountForm+' '+security.card} onSubmit={e=>{e.preventDefault();void perform(async()=>{await api.request('/auth/change-password',{method:'POST',body:JSON.stringify({currentPassword:password,newPassword:next})});setPassword('');setNext('');signedOut();});}}><h2>修改密码</h2><p>修改后，所有设备需要重新登录，旧恢复码也会失效。</p><label>当前密码<input aria-label="当前密码" type="password" required maxLength={128} autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)}/></label><label>新密码<input aria-label="新密码" type="password" required minLength={12} maxLength={128} autoComplete="new-password" value={next} onChange={e=>setNext(e.target.value)}/></label><button disabled={busy} type="submit">更新密码并退出登录</button><h2>一次性恢复码</h2><p>忘记密码时可凭邮箱和恢复码重设密码。请保存到密码管理器；重新生成会替换旧码。</p><button type="button" disabled={busy||!password} onClick={()=>void perform(async()=>{const r=await api.request<RecoveryCodeResp>('/auth/recovery-code',{method:'POST',body:JSON.stringify({password})});setCode(r.code);setPassword('');})}>验证当前密码并生成恢复码</button>{code&&<label>本次恢复码（离开后不再显示）<input aria-label="一次性恢复码" readOnly value={code} onFocus={e=>e.currentTarget.select()}/><small>选中并复制保存。此码使用一次后失效。</small></label>}{error&&<p role="alert">{error}</p>}</form>}</div></div></AccountWorkspace>;
}
