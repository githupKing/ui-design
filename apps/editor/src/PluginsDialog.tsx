import {useEffect,useState,useRef} from 'react';
import {sha256} from '@noble/hashes/sha256';
import {bytesToHex} from '@noble/hashes/utils';
import {isLanhuLogin,isLanhuV37,lanhuStorageId,verifiedLanhu} from './lanhu';
import {createApiClient,type PluginsResp,type PluginDetailResp} from '@design/api-client';
import type {EditorBridge} from '@design/shared-ui';
import type {DesignerCommands} from '@design/editor-core';
import {pluginPermissions,pluginSession,type PluginExportFormat,type PluginPermission,type PluginNavigation} from '../../../packages/editor-core/src/plugin-host';
import {runPluginSandbox} from '../../../packages/editor-core/src/plugin-sandbox';
import {compatSnapshot,compatSource,type CompatContext} from '../../../packages/editor-core/src/plugin-compat';
import {packageSource,pluginOrigins,readPluginPackage,type NativeScript,type PluginInput,type PluginPackage} from '../../../packages/editor-core/src/plugin-package';
import {pluginStorage} from '../../../packages/editor-core/src/plugin-storage';
import {LocalPluginList,useLocalPlugins} from './LocalPlugins';
import {readLocalPlugin} from './local-plugins';
import {downloadScript,pluginDownload,savePluginImage} from './plugin-download';
import {PackageInfo,PackagePicker} from './PluginPackagePanel';
import {Modal} from './Modal';
import styles from './plugin-package.module.css';

type Choice={localId?:string;script?:NativeScript;lanhu?:boolean;installed?:PluginDetailResp;pkg?:PluginPackage;permissions:string[]};
type Panel={html:string;width?:number;height:number;hidden:boolean;login:boolean};
function uiDoc(html:string,allowed:string[],login:boolean,downloads:boolean,dynamic:boolean){
 // This sandbox cannot open windows. Forward only an authorization request for host approval.
 const adapter=login?'<script>window.open=url=>{parent.postMessage({__jiezhouLanhuLogin:String(url)},"*");return null}</script>':'';
 const network=pluginOrigins(allowed).join(' ');
 // srcdoc router URLs resolve against the embedding document. Keep their
 // state in the frame instead of navigating it to the surrounding editor.
 const router=downloads?`<script>
 (()=>{
   const replace=history.replaceState.bind(history);
   history.pushState=history.replaceState=(state,title)=>replace(state,title);
 })();
 </script>`:'';
 const scripts=dynamic&&downloads&&!network?" 'unsafe-eval'":"";
 return '<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; base-uri \'none\'; form-action \'none\'; style-src \'unsafe-inline\'; script-src \'unsafe-inline\''+scripts+'; font-src data:; img-src data: blob: '+network+'; connect-src '+(network||"'none'")+'"><style>html,body{margin:0;padding:'+(login||downloads?0:8)+'px;font:13px system-ui,sans-serif;color:#222}button{font:inherit;cursor:pointer}</style>'+adapter+router+(downloads?downloadScript:'')+html;
}
async function localId(pkg:PluginPackage){
 const bytes=new TextEncoder().encode(packageSource(pkg));
 const digest=await crypto.subtle.digest('SHA-256',bytes);
 return 'local:'+Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
}
interface Props {
 navigate:(value:PluginNavigation)=>void;title:string;documentKey:string;getViewport:()=>CompatContext['viewport'];
 bridge:EditorBridge;commands:DesignerCommands;pageId:string;selection:string[];canEdit:boolean;close:()=>void;
 addImage:(file:Blob)=>Promise<string>;
 exportNode?:(id:string,format:PluginExportFormat,scale:number)=>Promise<string>;
}
export function PluginsDialog({navigate,title,documentKey,getViewport,bridge,commands,pageId,selection,canEdit,close,addImage,exportNode}:Props){
 const user=bridge.getUserId?.()||'',local=useLocalPlugins(user);
 const review=useRef<HTMLElement>(null);
 const api=createApiClient(bridge.apiBase,{kind:'owner',token:bridge.getAccessToken});
 const [items,setItems]=useState<PluginsResp>({items:[],total:0}),[page,setPage]=useState(1);
 const [selected,setChoice]=useState<Choice>(),[consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const [dynamic,setDynamic]=useState(false);
 const [network,setNetwork]=useState(false),[persist,setPersist]=useState(false),[panel,setPanel]=useState<Panel>();
 const cancel=useRef<AbortController>(),editable=useRef(canEdit);editable.current=canEdit;
 const uiFrame=useRef<HTMLIFrameElement>(null),uiSend=useRef<(data:unknown)=>void>();
 const loaded=useRef(false),queue=useRef<unknown[]>([]);
 const {pkg,installed,lanhu}=selected||{};
 const localName=selected?.localId?(pkg?.name??selected.script?.name):undefined;
 const finish=useRef<()=>void>();
 const [download,setDownload]=useState<Awaited<ReturnType<typeof pluginDownload>>>();
 const [downloadError,setDownloadError]=useState('');
 const [loginUrl,setLoginUrl]=useState('');
 const loginButton=useRef<HTMLButtonElement>(null);
 useEffect(()=>{
   if(!loginUrl)return;
   loginButton.current?.scrollIntoView({block:'nearest'});
   const timer=setTimeout(()=>setLoginUrl(''),300000);
   return()=>clearTimeout(timer);
 },[loginUrl]);
 const raw=pkg?.target==='mastergo';
 useEffect(()=>{
   const c=new AbortController();
   api.request<PluginsResp>('/plugins?installed=true&page='+page,{signal:c.signal}).then(setItems).catch(e=>{if(!c.signal.aborted)setMessage(e.message);});
   return()=>c.abort();
 },[page]);
 useEffect(()=>()=>cancel.current?.abort(),[]);
 useEffect(()=>{
   const frame=uiFrame.current,html=panel?.html;
   if(!frame||!html)return;
   // Some panels size a canvas once at startup. Lay out the empty iframe
   // first so their inline scripts see the actual viewport on first read.
   const id=requestAnimationFrame(()=>{
     if(frame!==uiFrame.current||frame.hasAttribute('srcdoc'))return;
     frame.getBoundingClientRect();
     frame.srcdoc=html;
   });
   return()=>cancelAnimationFrame(id);
 },[panel?.html]);
 useEffect(()=>{
   let count=0;
   const receive=(event:MessageEvent)=>{
     if(!uiFrame.current||event.source!==uiFrame.current.contentWindow||!uiSend.current)return;
     const data=event.data;
     if(data?.__jiezhouDownload!==undefined){
       const run=cancel.current;
       if(!run||!pkg||lanhu||event.origin!=='null'||++count>1500)return;
       void pluginDownload(data.__jiezhouDownload).then(file=>{
         if(cancel.current===run){setDownload(file);setDownloadError('');}
       },e=>{if(cancel.current===run){setDownload(undefined);setDownloadError(e.message);}});
       return;
     }
     if(data?.__jiezhouLanhuLogin!==undefined){
       if(panel?.login&&event.origin==='null'&&isLanhuLogin(data.__jiezhouLanhuLogin))setLoginUrl(data.__jiezhouLanhuLogin);
       return;
     }
     if(!raw&&(!data||typeof data!=='object'||!('pluginMessage' in data)))return;
     const body=raw?data:data.pluginMessage;
     if(++count>(pkg?1500:100))return;
     try{if(JSON.stringify(body??null).length>(pkg?1024:64)*1024)return;}catch{return;}
     uiSend.current(body);
   };
   window.addEventListener('message',receive);
   return()=>window.removeEventListener('message',receive);
 },[raw,pkg,busy,panel?.login]);
 useEffect(()=>{if(selected)review.current?.scrollIntoView({block:'nearest'});},[selected?.localId,selected?.installed]);
 function choose(next:Choice|undefined){
   setLoginUrl('');setChoice(next);setConsent(false);setNetwork(false);setDynamic(false);setPersist(false);setMessage('');
 }
 function chooseLocal(pkg:PluginInput,sample:boolean,localId?:string){
   if('source' in pkg){choose({localId,script:pkg,permissions:['selection.read']});return;}
   const lanhu=isLanhuV37(pkg);
   if(lanhu)pkg=verifiedLanhu(pkg);
   choose({localId,pkg,lanhu,permissions:sample||lanhu?['selection.read','document.read']:['selection.read']});
 }
 async function openLocal(id:string){
   setBusy(true);setMessage('');
   try{chooseLocal(await readLocalPlugin(user,id),false,id);}
   catch(e){setMessage((e as Error).message);local.refresh();}
   finally{setBusy(false);}
 }
 async function install(){
   const input=selected?.pkg??selected?.script;
   if(!input||busy)return;
   setBusy(true);
   try{
     const saved=await local.install(input);
     choose({...selected!,localId:saved.id});
     setMessage('「'+saved.name+'」已安装到本机。下次可从「已安装插件」打开。');
   }catch(e){setMessage((e as Error).message);}finally{setBusy(false);}
 }
 async function inspect(id:string,version:number){
   setBusy(true);setMessage('');
   try{
     const d=await api.request<PluginDetailResp>('/plugins/'+id+'?version='+version);
     choose({installed:d,pkg:readPluginPackage(d.source),permissions:d.permissions});
   }catch(e){setMessage((e as Error).message);}finally{setBusy(false);}
 }
 function post(data:unknown){
   if(!loaded.current){
     if(queue.current.length>=32){cancel.current?.abort();return;}
     queue.current.push(data);return;
   }
   uiFrame.current?.contentWindow?.postMessage(raw?data:{pluginMessage:data},'*');
 }
 async function run(){
   if(busy||cancel.current||!consent||!selected)return;
   const choice=selected;
   const {pkg,installed,lanhu}=choice;
   const controller=new AbortController(),{signal}=controller;
   cancel.current=controller;loaded.current=false;queue.current=[];
   setBusy(true);setMessage('插件运行中…');
   try{
     if(choice.localId)await readLocalPlugin(user,choice.localId);
     if(installed){
       const current=await api.request<PluginDetailResp>('/plugins/'+installed.plugin.id+'?version='+installed.version,{signal});
       if(current.hash!==installed.hash||current.source!==installed.source||JSON.stringify(current.permissions)!==JSON.stringify(installed.permissions))
         throw new Error('版本校验失败，请重新选择插件');
     }
     const store=pkg&&persist?pluginStorage(lanhu?sessionStorage:localStorage,user,
       lanhu?lanhuStorageId:choice.localId?'local:'+choice.localId:installed?.plugin.id??await localId(pkg)):undefined;
     if(signal.aborted)return;
     const snapshot=commands.store.getSnapshot();
     // Keep the same numeric ID across renames, without exposing the account or file key.
     const documentId=parseInt(bytesToHex(sha256('jiezhou:'+documentKey)).slice(0,12),16);
     // A package cannot request the layer metadata of a different program.
     // The digest is stable across local trials, installations and file renames.
     const namespace=pkg?.target==='mastergo'?bytesToHex(sha256(JSON.stringify([pkg.main,pkg.ui]))):undefined;
     const context={documentId,title,viewport:getViewport(),namespace};
     let initialized=false;
     function openUI(html:string,height=240,hidden=false,width?:number){
       if(typeof html!=='string'||!html.trim()||html.length>4*1024*1024)throw new Error('插件界面无效');
       const login=!!lanhu&&network&&html===pkg?.ui;
       setPanel(prev=>prev||{html:uiDoc(html,pkg&&network?pkg.origins:[],login,!!pkg&&!lanhu,dynamic),height,width,hidden,login});
     }
     const session=pluginSession(snapshot,selection,choice.permissions,canEdit,{pageId,onUI:openUI,exportNode,namespace});
     function request(method:string,arg:unknown){
       if(signal.aborted)throw new Error('插件已停止');
       if(pkg){
         if(method==='compatSnapshot'){
           if(initialized)throw new Error('已加载插件快照');
           initialized=true;
           return compatSnapshot(snapshot,pageId,selection,choice!.permissions,pkg,context);
         }
         if(method==='compatFinish'){
           if(finish.current)throw Error('已创建插件面板');
           return new Promise<null>(resolve=>{finish.current=()=>resolve(null);});
         }
         if(method==='compatFont'){
           const {family,style}=arg as {family:string;style:string};
           if(typeof family!=='string'||!family.trim()||family.length>120||typeof style!=='string'||style.length>80)throw Error('插件字体参数无效');
           const font=(/italic/i.test(style)?'italic ':'')+(/bold/i.test(style)?'700 ':'400 ')+'16px '+JSON.stringify(family);
           return document.fonts.load(font).then(()=>null);
         }
         if(method==='compatStorage'){
           if(!store)throw new Error('未授权本地存储');
           return store(arg);
         }
         if(method==='compatResize'){
           const {width,height}=arg as {width:number;height:number};
           if(!Number.isFinite(width)||!Number.isFinite(height))throw new Error('插件面板尺寸无效');
           setPanel(prev=>prev&&{...prev,width:Math.max(120,Math.min(508,width)),height:Math.max(100,Math.min(700,height))});
           return null;
         }
         if(method==='compatUI'){
           const {html,options}=arg as {html:string|null;options?:{width?:number;height?:number;visible?:boolean}};
           openUI(html===null?pkg.ui:html,Math.max(100,Math.min(lanhu?700:600,Number(options?.height)||360)),options?.visible===false,options?.width?Math.max(120,Math.min(508,Number(options.width)||508)):undefined);
           return null;
         }
         if(method==='compatVisibility'){setPanel(prev=>prev&&{...prev,hidden:!arg});return null;}
       }
       return session.request(method,arg);
     }
     await runPluginSandbox(pkg?compatSource(pkg):choice.script?.source??installed!.source,request,signal,lanhu?900000:pkg?300000:10000,
       {compat:!!pkg,classic:pkg?.target==='mastergo',onReady:send=>{uiSend.current=send;},onUIMessage:post});
     if(!editable.current&&choice.permissions.includes('document.write'))throw new Error('编辑权限已变更，未提交插件修改');
     await session.prepareImages(addImage);
     if(signal.aborted||!editable.current&&choice.permissions.includes('document.write'))throw Error('操作已取消');
     const result=session.finish(commands);
     if(result.navigation)navigate(result.navigation);
     setMessage('运行完成，修改 '+result.changed+' 项。\n'+result.messages.join('\n')+(result.output!==undefined?'\n'+JSON.stringify(result.output,null,2):''));
   }catch(e){
     const reason=(e as Error).message;
     setMessage(reason.includes('未提交修改')?reason:reason+'（未提交修改）');
   }
   finally{
     finish.current=undefined;setDownload(undefined);setDownloadError('');
     setBusy(false);cancel.current=undefined;setConsent(false);setNetwork(false);setDynamic(false);setPersist(false);
     setLoginUrl('');setPanel(undefined);uiSend.current=undefined;queue.current=[];loaded.current=false;
   }
 }
 return <Modal label="插件" close={close}>
   <header><div><h2>{localName||(busy&&pkg?pkg.name:'已安装插件')}</h2>{!busy&&!localName&&<p>选择已安装的插件，或导入文件试运行。安装到本机后可在其他设计稿中使用。</p>}</div>
     <button aria-label="关闭插件" onClick={close}>×</button></header>
   {!busy&&localName&&<button className={styles.back} onClick={()=>choose(undefined)}><span aria-hidden="true">‹ </span>返回已安装插件</button>}
   {!busy&&!localName&&<>
     {local.error&&<p role="alert">{local.error}</p>}
     <LocalPluginList items={local.items} open={id=>void openLocal(id)}/>
     {items.items.map(p=><p key={p.id}><button onClick={()=>void inspect(p.id,p.installedVersion)}>{p.name} · v{p.installedVersion}</button>{p.version>p.installedVersion&&<small> 有新版本，请在插件中心查看权限后更新</small>}</p>)}
     {items.total>30&&<p><button disabled={page===1} onClick={()=>setPage(page-1)}>上一页</button> {page} <button disabled={page*30>=items.total} onClick={()=>setPage(page+1)}>下一页</button></p>}
     <PackagePicker local onLoad={chooseLocal} onReset={()=>choose(undefined)}/>
     <button onClick={()=>void bridge.navigate('/plugins')}>浏览 / 开发插件 ↗</button>
   </>}
   {selected&&!busy&&<section ref={review}>
     {!localName&&<h3>{installed?installed.plugin.name+' · v'+installed.version:'本地试运行 · 不发布插件包'}</h3>}
     {selected.script&&<details className={styles.info}><summary>界舟脚本 · {selected.script.name} · 查看源码</summary><pre>{selected.script.source}</pre></details>}
     {pkg&&<PackageInfo pkg={pkg} lanhu={lanhu} change={installed||lanhu||selected.localId?undefined:p=>choose({...selected,pkg:p})}/>}
     {installed?<><p>{installed.plugin.description}</p><ul>{installed.permissions.map(p=><li key={p}>{pluginPermissions[p as PluginPermission]||p}</li>)}</ul>
       {!pkg&&<details><summary>查看版本源码</summary><pre style={{maxHeight:200,overflow:'auto',whiteSpace:'pre-wrap'}}>{installed.source}</pre></details>}</>:
       Object.entries(pluginPermissions).map(([key,name])=><label key={key} className={styles.check}>
         <input type="checkbox" disabled={lanhu||key==='document.write'&&!canEdit} checked={selected.permissions.includes(key)}
           onChange={e=>choose({...selected,permissions:e.target.checked?[...selected.permissions,key]:selected.permissions.filter(k=>k!==key)})}/>{name}</label>)}
     {pkg&&<>
       {!lanhu&&<small>插件可调整画布视图。允许读取当前选择后，也可更改当前页选区。操作后若面板仍打开，点击「完成并应用」提交修改，或「停止运行」放弃修改。</small>}
       {!selected.permissions.includes('document.read')&&<small>读取子图层和导出图片需要「读取当前设计文档」权限。</small>}
       {pkg.origins.length>0&&<label className={styles.check}><input type="checkbox" checked={network} onChange={e=>{setConsent(false);setDynamic(false);setNetwork(e.target.checked);}}/>允许面板访问上述域名，可能发送已授权的设计内容</label>}
       {!lanhu&&!network&&/\bnew\s+Function\s*\(/.test(pkg.ui)&&<label className={styles.check}>
         <input type="checkbox" checked={dynamic} onChange={e=>{setConsent(false);setDynamic(e.target.checked);}}/>允许离线面板动态编译脚本（仅本次，限可信插件）</label>}
       {!lanhu&&!persist&&/\b(?:mg|figma)\.clientStorage\b/.test(pkg.main)&&<small>此插件使用本机存储。如果不允许保存数据，部分功能可能无法运行。</small>}
       <label className={styles.check}><input type="checkbox" checked={persist} onChange={e=>{setConsent(false);setPersist(e.target.checked);}}/>允许此插件在本机保存数据（{lanhu?'仅当前标签页，':''}最多 256 KB）</label>
     </>}
     <label className={styles.check}><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>允许本次运行使用上述权限</label>
     <p className={styles.row}>
       {!installed&&!selected.localId&&<button className={styles.install} onClick={()=>void install()}>安装到本机</button>}
       <button className={localName?styles.install:undefined} disabled={!consent||(lanhu&&(!network||!persist))||(!canEdit&&selected.permissions.includes('document.write'))} onClick={()=>void run()}>{installed?'运行此版本':selected.localId?'运行插件':'本地试运行'}</button></p>
   </section>}
   {busy&&cancel.current&&<div className={styles.row}>
     {pkg&&!lanhu&&panel&&finish.current&&<button className={styles.install} onClick={()=>finish.current?.()}>完成并应用</button>}
     <button title="放弃待提交的修改" onClick={()=>cancel.current?.abort()}>停止运行</button>
     {download&&<button onClick={()=>{savePluginImage(download);setDownload(undefined);}}>下载 {download.name}</button>}
   </div>}
   {downloadError&&<p role="alert">{downloadError}</p>}
   {loginUrl&&panel?.login&&<div className={styles.login}>
     <button ref={loginButton} onClick={()=>{
       if(!cancel.current?.signal.aborted&&isLanhuLogin(loginUrl))window.open(loginUrl,'_blank','noopener,noreferrer');
       setLoginUrl('');
     }}>前往蓝湖授权</button>
     <span>将在 lanhuapp.com 打开新标签页。授权后请返回此页。</span>
   </div>}
   {panel&&<iframe title="插件界面" className={styles.panel} ref={uiFrame} sandbox="allow-scripts" referrerPolicy="no-referrer"
     style={{height:panel.height,maxWidth:panel.login?380:panel.width,margin:'0 auto',display:panel.hidden?'none':'block'}}
     onLoad={e=>{
       if(!e.currentTarget.hasAttribute('srcdoc'))return;
       if(loaded.current){cancel.current?.abort();return;}
       loaded.current=true;queue.current.splice(0).forEach(post);
     }}/>}
   <pre role="status" style={{display:!message?'none':panel&&!panel.hidden?'none':undefined,maxHeight:240,overflow:'auto',whiteSpace:'pre-wrap'}}>{message}</pre>
 </Modal>;
}
