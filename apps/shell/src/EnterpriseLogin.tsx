import {useEffect,useRef,useState} from 'react';
import {createApiClient,type LoginResp,type SSOStartResp} from '@design/api-client';
import styles from './shell.module.css';
const encode=(bytes:Uint8Array)=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
export function EnterpriseLogin({back}:{back:()=>void}){
 const [provider,setProvider]=useState(()=>new URLSearchParams(window.location.search).get('provider')||''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function start(e:React.FormEvent){
  e.preventDefault();if(busy)return;
  const providerId=provider.trim();
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(providerId)){
   setError('企业登录 ID 格式不正确，请复制完整的身份源 ID');return;
  }
  setBusy(true);setError('');let proofKey='';
  try{
   const verifier=encode(crypto.getRandomValues(new Uint8Array(32))),challenge=encode(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
   proofKey='design.sso.'+challenge;
   sessionStorage.setItem(proofKey,JSON.stringify({verifier,at:Date.now()}));
   const result=await createApiClient('/api/v1').request<SSOStartResp>('/auth/sso/start',{method:'POST',body:JSON.stringify({providerId,challenge})});
   const url=new URL(result.url);if(!['https:','http:'].includes(url.protocol))throw Error('身份服务地址无效');
   window.location.assign(url.href);
  }catch(e){
   if(proofKey){try{sessionStorage.removeItem(proofKey);}catch{}}
   setError(e instanceof Error?e.message:'企业登录未完成，请稍后重试');setBusy(false);
  }
 }
 return <main className={styles.account}><div className={styles.accountIntro}><span className={styles.eyebrow}>界舟设计 · 企业工作空间</span><h1>连接你的组织。</h1><p>使用组织配置的身份服务登录，继续团队设计。</p></div><form className={styles.accountForm} onSubmit={e=>void start(e)}><h2>企业单点登录</h2><p>输入组织管理员提供的企业登录 ID。管理员需先配置并启用身份服务，只有 ID 还不能登录。</p><label>企业登录 ID<input aria-label="企业登录 ID" required value={provider} onChange={e=>{setProvider(e.target.value);setError('')}} maxLength={80} autoCapitalize="none" autoCorrect="off" spellCheck={false}/></label>{error&&<p role="alert">{error}</p>}<button className={styles.primaryButton} disabled={busy}>{busy?'正在连接身份服务…':'前往企业登录'}</button><button type="button" className={styles.textButton} onClick={back}>返回手机号登录</button></form></main>;
}
export function EnterpriseCallback({onLogin,back}:{onLogin:(r:LoginResp)=>void;back:()=>void}){const run=useRef(false),[error,setError]=useState('');useEffect(()=>{if(run.current)return;run.current=true;const query=new URLSearchParams(window.location.hash.slice(1)),ticket=query.get('ticket'),challenge=query.get('challenge'),key='design.sso.'+challenge;window.history.replaceState(null,'','/login/sso');let proof:{verifier:string;at:number}|undefined;try{proof=JSON.parse(sessionStorage.getItem(key)||'null');}catch{}sessionStorage.removeItem(key);if(!ticket||!proof||Date.now()-proof.at>600000){setError('企业登录未通过或已过期，请从当前浏览器重新发起登录。');return;}createApiClient('/api/v1').request<LoginResp>('/auth/sso/exchange',{method:'POST',body:JSON.stringify({ticket,verifier:proof.verifier})}).then(onLogin).catch(e=>setError(e.message));},[]);return <main className={styles.home}><section className={styles.accountForm}><h2>{error?'企业登录未完成':'正在进入企业工作空间'}</h2>{error?<><p role="alert">{error}</p><button onClick={back}>重新登录</button></>:<p role="status">正在确认身份与组织权限…</p>}</section></main>;}
