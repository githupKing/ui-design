import {useEffect,useMemo,useRef,useState} from 'react';
import {targetLabel,type PluginInput} from '../../../packages/editor-core/src/plugin-package';
import {clearPluginStorage} from '../../../packages/editor-core/src/plugin-storage';
import {isLanhuV37,lanhuStorageId} from './lanhu';
import {installLocalPlugin,listLocalPlugins,normalizeLocalPlugin,readLocalPlugin,removeLocalPlugin,type LocalPlugin} from './local-plugins';
import {PackageInfo,PackagePicker} from './PluginPackagePanel';
import {Modal} from './Modal';
import styles from './plugin-package.module.css';

export function useLocalPlugins(user:string){
 const [items,setItems]=useState<LocalPlugin[]>([]),[error,setError]=useState(''),[revision,reload]=useState(0);
 const refresh=()=>reload(n=>n+1);
 useEffect(()=>{
   setItems([]);
   if(!user)return;
   let active=true;
   const load=()=>listLocalPlugins(user).then(list=>{if(active){setItems(list);setError('');}})
     .catch(e=>{if(active)setError(e.message);});
   void load();
   window.addEventListener('focus',load);
   return()=>{active=false;window.removeEventListener('focus',load);};
 },[user,revision]);
 async function install(input:PluginInput){
   const info=await installLocalPlugin(user,input);
   refresh();return info;
 }
 async function remove(id:string){
   try{
     const input=await readLocalPlugin(user,id).catch(()=>undefined);
     await removeLocalPlugin(user,id);
     refresh();
     if(input&&'target' in input&&isLanhuV37(input))clearPluginStorage(sessionStorage,user,lanhuStorageId);
     else clearPluginStorage(localStorage,user,'local:'+id);
   }catch(e){setError((e as Error).message);}
 }
 return {items,error,install,remove,refresh};
}

export function LocalPluginList({items,open,remove}:{items:LocalPlugin[];open?:(id:string)=>void;remove?:(id:string)=>Promise<void>}){
 const [confirm,setConfirm]=useState('');
 if(!items.length)return null;
 const counts=new Map<string,number>();
 for(const p of items)counts.set(p.name,(counts.get(p.name)??0)+1);
 return <section aria-label="本机插件" className={styles.locals}>
   <strong>本机插件</strong>
   {!open&&<span>打开设计文件，在「插件 → 已安装插件」中选择使用。</span>}
   {items.map(p=><div key={p.id}>
     {open?<button type="button" onClick={()=>open(p.id)}>{p.name}</button>:<b>{p.name}</b>}
     <span>{p.target==='jiezhou'?'界舟脚本':targetLabel[p.target]+' 兼容'}{counts.get(p.name)!>1?' · '+p.id.slice(0,8):''}</span>
     {remove&&(confirm===p.id?<><span>移除插件和本机数据？</span>
       <button onClick={()=>setConfirm('')}>取消</button>
       <button onClick={()=>{setConfirm('');void remove(p.id);}}>确认移除</button></>:
       <button onClick={()=>setConfirm(p.id)} aria-label={'移除 '+p.name}>移除</button>)}
   </div>)}
 </section>;
}

type InstallProps={install:(input:PluginInput)=>Promise<LocalPlugin>;close:()=>void;done:(name:string)=>void};
export function LocalInstallDialog({install,close,done}:InstallProps){
 const [input,setInput]=useState<PluginInput>(),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const review=useRef<HTMLDivElement>(null);
 const verified=useMemo(()=>!!input&&'target' in input&&isLanhuV37(input),[input]);
 function select(next:PluginInput){
   setInput(normalizeLocalPlugin(next));setError('');
 }
 async function save(){
   if(!input||busy)return;
   setBusy(true);
   try{const saved=await install(input);done(saved.name);}
   catch(e){setError((e as Error).message);setBusy(false);}
 }
 useEffect(()=>{if(input)review.current?.scrollIntoView({block:'nearest'});},[input]);
 return <Modal label="安装本机插件" close={()=>!busy&&close()}>
   <header><div><h2>安装本机插件</h2><p>导入已有插件，保存在当前账号的浏览器里。安装时不运行代码，也不会上传或发布文件。</p></div>
     <button type="button" disabled={busy} aria-label="关闭安装" onClick={close}>×</button></header>
   <PackagePicker local disabled={busy} onLoad={select} onReset={()=>setInput(undefined)}/>
   {input&&<div ref={review}>
     {'source' in input?<details className={styles.info}><summary>界舟脚本 · {input.name} · 查看源码</summary><pre>{input.source}</pre></details>:
       <PackageInfo pkg={input} lanhu={verified} change={verified?undefined:select}/>}
     <p>请确认插件来源可信。使用时可逐次选择文档、联网和存储权限。</p>
     <button className={styles.install} type="button" disabled={busy} onClick={()=>void save()}>安装到本机</button>
   </div>}
   {error&&<p role="alert">{error}</p>}
 </Modal>;
}
