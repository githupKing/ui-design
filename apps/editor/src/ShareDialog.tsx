import {useEffect,useMemo,useRef,useState} from 'react';
import {createApiClient,type CreateShareResp,type ListSharesResp,type VersionsResp,type DocumentResp} from '@design/api-client';
import {assertDocument,type DesignDocument} from '@design/document';
import {copyText,type EditorBridge} from '@design/shared-ui';
import styles from './share.module.css';
import {Modal} from './Modal';

type Saved={version:number;doc:DesignDocument};
type Props={
 bridge:Pick<EditorBridge,'apiBase'|'getAccessToken'>;fileId:string;close:()=>void;
 settle?:()=>Promise<Saved>;
 compare?:(from:number,to:number,nodeId?:string)=>void;
};

function areas(doc:DesignDocument){
 const options:{key:string;label:string}[]=[];
 function visit(id:string,page:string,depth:number){
   const node=doc.nodes[id];
   if(!node?.visible)return;
   if(node.type==='frame'||node.type==='group'){
     options.push({key:id,label:page+' / '+'　'.repeat(Math.min(3,depth))+node.name});
   }
   for(const child of node.children)visit(child,page,depth+1);
 }
 for(const page of doc.pages)for(const id of page.children)visit(id,page.name,0);
 return options;
}

export function ShareDialog({bridge,fileId,close,settle,compare}:Props){
 const api=useMemo(()=>createApiClient(bridge.apiBase,{kind:'owner',token:bridge.getAccessToken}),[bridge.apiBase,bridge.getAccessToken]);
 const [items,setItems]=useState<ListSharesResp['items']>([]),[hours,setHours]=useState(168),[created,setCreated]=useState<CreateShareResp>(),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[mcp,setMcp]=useState(false),[bridgePath,setBridgePath]=useState('/absolute/path/design-mcp.cjs');
 const [copy,setCopy]=useState(true),[download,setDownload]=useState(true);
 const [fixed,setFixed]=useState(false),[version,setVersion]=useState(0),[versions,setVersions]=useState<VersionsResp['items']>([]);
 const [snapshot,setSnapshot]=useState<Saved>(),[scope,setScope]=useState(''),[note,setNote]=useState('');
 const current=useRef<Saved>(),abort=useRef(new AbortController()),operation=useRef(false);
 const choices=useMemo(()=>snapshot?areas(snapshot.doc):[],[snapshot]);
 const newest=versions[0]?.version??0;
 const invalidArea=!!scope&&!choices.some(row=>row.key===scope);
 const base='/files/'+fileId;
 async function load(){
   const signal=abort.current.signal;
   try{
     const list=await api.request<ListSharesResp>(base+'/shares',{signal});
     if(!signal.aborted)setItems(list.items);
   }catch(error){if(!signal.aborted)setMessage(error instanceof Error?error.message:'无法读取分享列表');}
 }
 useEffect(()=>{
   const controller=new AbortController();
   abort.current=controller;
   void load();
   return ()=>controller.abort();
 },[fileId]);
 async function perform(action:()=>Promise<void>){
   if(operation.current)return;
   operation.current=true;
   setBusy(true);setMessage('');
   try{await action();}
   catch(error){if(!abort.current.signal.aborted)setMessage(error instanceof Error?error.message:'操作失败，请重试');}
   finally{operation.current=false;setBusy(false);}
 }
 async function readVersion(id:number,initial=false){
   setVersion(id);setSnapshot(undefined);
   const cached=current.current;
   let doc:DesignDocument;
   if(cached?.version===id)doc=cached.doc;
   else{
     const res=await api.request<DocumentResp>(base+'/versions/'+id,{signal:abort.current.signal});
     assertDocument(res.scene);
     if(res.version!==id)throw new Error('版本已经变化，请重新选择');
     doc=res.scene;
   }
   if(initial&&settle){
     const selection=new URLSearchParams(location.search).getAll('node');
     let target=selection.length===1?doc.nodes[selection[0]]:undefined;
     while(target&&target.type!=='frame'&&target.type!=='group')target=doc.nodes[target.parentId];
     setScope(target?.id??'');
   }
   setSnapshot({doc,version:id});
 }
 function showRelease(){
   setFixed(true);setCreated(undefined);
   void perform(async()=>{
     setSnapshot(undefined);setVersions([]);
     current.current=await settle?.();
     const result=await api.request<VersionsResp>(base+'/versions',{signal:abort.current.signal});
     if(!result.items.length)throw new Error('当前文件没有已保存版本');
     setVersions(result.items);
     await readVersion(result.items[0].version,true);
   });
 }
 function create(){
   if(fixed&&(!snapshot||invalidArea||snapshot.version!==version))return;
   void perform(async()=>{
     setCreated(undefined);
     const data={expiresInHours:hours,disableCopy:!copy,disableDownload:!download,...(fixed?{releaseVersion:version,rootId:scope,note:note.trim()}:{})};
     const result=await api.request<CreateShareResp>(base+'/shares',{method:'POST',body:JSON.stringify(data),signal:abort.current.signal});
     setCreated(result);await load();
   });
 }
 function revoke(id:string){
   void perform(async()=>{
     await api.request(base+'/shares/'+id,{method:'DELETE',signal:abort.current.signal});
     if(created?.id===id)setCreated(undefined);
     await load();setMessage('链接已撤销');
   });
 }
 const exit=()=>{if(!busy)close();};
 return <Modal label="分享设计" close={exit}>
  <header><div><h2>分享设计</h2><p>每条链接单独设置权限。如需限定画板，请选择「发布给研发」。</p></div><button disabled={busy} onClick={exit} aria-label="关闭分享">×</button></header>
  <div className={styles.libraryTabs} role="tablist" aria-label="分享方式">
   <button role="tab" aria-selected={!fixed} disabled={busy} onClick={()=>{if(fixed){setFixed(false);setMessage('');setCreated(undefined);}}}>实时分享</button>
   <button role="tab" aria-selected={fixed} disabled={busy} onClick={()=>{if(!fixed||!snapshot)showRelease();}}>发布给研发</button>
  </div>
  {fixed?<fieldset className={styles.release} disabled={busy} onChange={()=>setCreated(undefined)}>
   <label>交付版本<select aria-label="交付版本" value={version} onChange={e=>{const id=Number(e.target.value);void perform(()=>readVersion(id));}}>
    {versions.map(v=><option key={v.version} value={v.version}>v{v.version}{v.version===newest?' · 最新':''}{v.label?' · '+v.label:''} · {new Date(v.createdAt).toLocaleString('zh-CN')}</option>)}
   </select></label>
   <label>交付范围<select aria-label="交付范围" value={scope} onChange={e=>setScope(e.target.value)}>
    <option value="">整个文件（全部页面）</option>
    {invalidArea&&<option disabled value={scope}>该版本无此区域，请重新选择</option>}
    {choices.map(v=><option key={v.key} value={v.key}>{v.label}</option>)}
   </select></label>
   <label className={styles.wide}>交付说明<input aria-label="交付说明" maxLength={120} value={note} placeholder="选填，持有链接的人可见" onChange={e=>setNote(e.target.value)}/></label>
   <small className={styles.wide}>{!snapshot?(busy?'正在读取已保存版本…':'暂时无法读取版本'):invalidArea?'请重新选择交付范围':scope?'仅分享该区域及全部子图层，含隐藏内容。外部组件按当前外观展示。':'将发布全部页面，包含隐藏图层。'}{snapshot&&!invalidArea&&' 后续修改不会更新此链接。'}</small>
  </fieldset>:<p className={styles.linkHint}>分享整个文件，自动同步最新保存的内容。</p>}
  {fixed&&!snapshot&&!busy&&<button onClick={showRelease}>重新读取版本</button>}
  <fieldset disabled={busy} onChange={()=>{setCreated(undefined);setMessage('');}} style={{border:0,margin:0,padding:'8px 0',display:'flex',gap:16,fontSize:13}}>
   <label><input type="checkbox" style={{width:15,height:15,verticalAlign:'middle'}} checked={copy} onChange={e=>setCopy(e.target.checked)}/> 允许复制参数</label>
   <label><input type="checkbox" style={{width:15,height:15,verticalAlign:'middle'}} checked={download} onChange={e=>setDownload(e.target.checked)}/> 允许下载切图</label>
  </fieldset>
  {(!copy||!download)&&<p className={styles.linkHint}>{!copy&&'仍可查看字体、颜色和尺寸等标注，不能一键复制参数或代码。'}{!download&&'切图和下载入口将隐藏。'}请只分享允许查看的范围。</p>}
  <div className={styles.create}>
   <label>有效期<select disabled={busy} aria-label="分享有效期" value={hours} onChange={e=>{setCreated(undefined);setHours(Number(e.target.value));}}>
    <option value={1}>1 小时</option><option value={24}>1 天</option><option value={168}>7 天</option><option value={720}>30 天</option>
   </select></label>
   <button disabled={busy||(fixed&&(!snapshot||invalidArea))} onClick={create}>{fixed?'发布并生成链接':'创建只读链接'}</button>
  </div>
  {created&&<div className={styles.newLink}><label>{fixed?'已发布 v'+version:'新建分享链接'}<input aria-label="新建分享链接" readOnly value={created.url} onFocus={e=>e.currentTarget.select()}/></label><button onClick={async()=>setMessage(await copyText(created.url)?'分享链接已复制':'请选中链接后手动复制')}>复制链接</button><small>关闭后不会再次显示完整链接，请及时复制。</small></div>}
  <p role="status" className={styles.message}>{message}</p>
  {copy&&download&&<details open={mcp} onToggle={e=>setMcp(e.currentTarget.open)}><summary>MCP · 连接开发工具</summary><p>让支持 stdio 的 MCP 客户端读取分享范围内的页面、图层、代码与原始图片。使用上方只读链接授权，到期或撤销后停止访问。</p><p><a href="/shell/downloads/design-mcp.cjs" download="design-mcp.cjs">下载 MCP 桥接程序</a> · 本机需 Node.js 18.18 或更高版本。</p><label>下载后的程序绝对路径<input aria-label="MCP 程序路径" value={bridgePath} onChange={e=>setBridgePath(e.target.value)}/></label>{created?<><label>客户端配置<textarea aria-label="MCP 客户端配置" readOnly rows={10} value={JSON.stringify({mcpServers:{design:{command:'node',args:[bridgePath],env:{DESIGN_SHARE_URL:created.url}}}},null,2)}/></label><button onClick={async()=>setMessage(await copyText(JSON.stringify({mcpServers:{design:{command:'node',args:[bridgePath],env:{DESIGN_SHARE_URL:created.url}}}},null,2))?'MCP 配置已复制':'请选中配置手动复制')}>复制 MCP 配置</button><small>配置含当前文件的只读凭据，请只添加到可信客户端。页面不会自动建立 MCP 连接。</small></>:<p>先创建只读链接，即可生成本次授权的客户端配置。</p>}</details>}
  <h3>分享记录</h3>
  <div className={styles.list}>{items.length?items.map(item=>{
    const expired=Date.parse(item.expiresAt)<=Date.now(),from=item.releaseVersion;
    return <div key={item.id} className={styles.linkRecord}>
     <span>{from?'固定 v'+from+' · '+(item.rootName||'整个文件'):'实时分享'} · {item.revoked?'已撤销':expired?'已过期':'有效链接'}
      <small>{item.disableCopy?'禁止复制参数':'允许复制参数'} · {item.disableDownload?'禁止下载切图':'允许下载切图'}</small>
      {item.note&&<small>{item.note}</small>}
      <small>{new Date(item.expiresAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})} 到期</small>
     </span>
     {fixed&&compare&&!!from&&from<newest&&versions.some(v=>v.version===from)&&<button disabled={busy} onClick={()=>compare(from,newest,item.rootId||undefined)}>对比最新</button>}
     <button disabled={busy||item.revoked||expired} onClick={()=>revoke(item.id)}>撤销链接</button>
    </div>;
  }):<p>还没有分享链接。</p>}</div>
 </Modal>;
}
