import {releaseChanges} from '../../../packages/editor-core/src/library-review';
import {LibraryReplacement} from './LibraryReplacement';
import {publishedResources} from '../../../packages/editor-core/src/design-system';
import {DesignSystemResources,styleLabels} from './DesignSystemResources';
import {useEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {assertDocument,componentReferences,sameSceneValue,type DesignDocument} from '@design/document';
import {createApiClient,type ListFilesResp,type DocumentResp,type LibraryInfo,type LibraryResp,type CheckLibrariesResp,type LibraryHistoryResp,type LibraryAudienceResp} from '@design/api-client';
import type {EditorBridge} from '@design/shared-ui';
import type {DesignerCommands} from '@design/editor-core';
import {libraryDependencies} from '../../../packages/editor-core/src/libraries';
import {cloudAssets} from './cloud-assets';
import type {LocalAssets} from './assets';
import {Modal} from './Modal';
import styles from './share.module.css';
type Review={scene:DesignDocument;library:LibraryInfo};
export function LibraryDialog({bridge,commands,assets,pageId,fileId,close,select,beforePublish,initialTab='components'}:{bridge:EditorBridge;commands:DesignerCommands;assets:LocalAssets;pageId:string;fileId?:string;initialTab?:'components'|'grids';close:()=>void;select:(ids:string[])=>void;beforePublish?:()=>Promise<void>}){
 const [catalog,setCatalog]=useState<LibraryInfo[]>([]),[audience,setAudience]=useState<LibraryAudienceResp>(),[shareOrg,setShareOrg]=useState(false);
 const [tab,setTab]=useState<'components'|'grids'|'styles'|'variables'>(initialTab),[review,setReview]=useState<Review>(),[selected,setSelected]=useState<string[]>([]),[notes,setNotes]=useState(''),[history,setHistory]=useState<LibraryInfo[]>([]);
 const api=useMemo(()=>createApiClient(bridge.apiBase,{kind:'owner',token:bridge.getAccessToken}),[bridge]);
 const [result,setResult]=useState<ListFilesResp>({items:[],total:0}),[releases,setReleases]=useState<LibraryInfo[]>([]),[page,setPage]=useState(1),[error,setError]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const alive=useRef(true),abort=useRef(new AbortController());useEffect(()=>()=>{alive.current=false;abort.current.abort();},[]);
 useEffect(()=>{const controller=new AbortController();if(!bridge.getAccessToken()){setError('登录后可使用共享库。');return;}
  api.request<ListFilesResp>(`/files?page=${page}&pageSize=20`,{signal:controller.signal}).then(async value=>{setResult(value);const r=await api.request<CheckLibrariesResp>('/libraries/check',{method:'POST',body:JSON.stringify({fileIds:value.items.map(f=>f.id)}),signal:controller.signal});setReleases(r.items);}).catch(e=>{if(!controller.signal.aborted)setError(e.message);});return()=>controller.abort();},[page,api,bridge]);
 useEffect(()=>{const c=new AbortController();api.request<CheckLibrariesResp>('/libraries/catalog',{signal:c.signal}).then(r=>setCatalog(r.items)).catch(e=>{if(!c.signal.aborted)setError(e.message)});if(fileId)api.request<LibraryAudienceResp>(`/files/${fileId}/library/audience`,{signal:c.signal}).then(r=>{setAudience(r);setShareOrg(r.enabled)}).catch(()=>{});return()=>c.abort()},[api,fileId]);
 async function saveAudience(){if(!fileId||!audience?.canManage)return;setBusy(true);setError('');try{await api.request(`/files/${fileId}/library/audience`,{method:'PUT',body:JSON.stringify({enabled:shareOrg})});setAudience({...audience,enabled:shareOrg});setMessage(shareOrg?'已向组织成员分发已发布设计资源':'已停止组织分发')}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 const local=useSyncExternalStore(commands.store.subscribe,commands.store.getSnapshot),existing=tab==='components'?Object.values(local.nodes).filter(n=>n.library).map(n=>({name:n.name,...n.library!})):Object.values(tab==='variables'?local.variables?.items||{}:local.styles).filter(s=>s.library&&(tab==='variables'||'kind' in s&&(tab==='grids'?s.kind==='grid':s.kind!=='grid'))).map(s=>{if(!s.library)throw new Error('无效样式');return {name:s.name,...s.library};});
 const previous=review?existing.filter(v=>v.fileId===review.library.fileId):[];
 const available=review?(tab==='components'?Object.values(review.scene.nodes).filter(n=>n.component).map(n=>({id:n.id,name:n.name})):publishedResources(review.scene,tab)):[];
 const [filter,setFilter]=useState(''),[changedOnly,setChangedOnly]=useState(false);
 const versions=new Map(previous.map(p=>[p.sourceId,p.version])),published=new Set(available.map(item=>item.id));
 const rows=review?[...available.map(item=>({...item,removed:false,version:versions.get(item.id)})),...previous.filter(p=>!published.has(p.sourceId)).map(p=>({id:p.sourceId,name:p.name,removed:true,version:p.version}))]:[];
 const matching=rows.filter(row=>row.name.toLowerCase().includes(filter.trim().toLowerCase())&&
   (!changedOnly||row.removed||row.version!==review?.library.version));
 const [limit,setLimit]=useState(50);
 const chosen=new Set(selected);
 const dependencies=review&&tab==='components'?libraryDependencies(review.scene,selected):new Set<string>();
 const [comparison,setComparison]=useState<{base:number;items:ReturnType<typeof releaseChanges>}>();
 async function compare(base:number){
  setComparison(undefined);if(!base||!review)return;
  setBusy(true);setError('');
  try{
   const source=await api.request<LibraryResp>(`/files/${review.library.fileId}/library?version=${base}`,{signal:AbortSignal.any([abort.current.signal,AbortSignal.timeout(15000)])});
   assertDocument(source.scene);
   if(alive.current)setComparison({base,items:releaseChanges(source.scene,review.scene,tab)});
  }catch(e){if(alive.current)setError((e as Error).message);}
  finally{if(alive.current)setBusy(false);}
 }
 const impacted=useMemo(()=>{
   if(!review||tab!=='components')return 0;
   const nodes=Object.values(local.nodes),linked=new Set(nodes.filter(n=>n.library?.fileId===review.library.fileId&&dependencies.has(n.library.sourceId)).map(n=>n.id));
   return nodes.filter(n=>n.instance&&componentReferences(n.instance).some(ref=>linked.has(ref.componentId))).length;
 },[local,review,tab,dependencies]);
 const rollback=!!review&&previous.some(p=>p.version>review.library.version&&(selected.includes(p.sourceId)||dependencies.has(p.sourceId)));
  async function openLibrary(id:string,version?:number){setFilter('');setChangedOnly(false);setLimit(50);setComparison(undefined);setBusy(true);setError('');setMessage('');try{const v=await api.request<LibraryResp>(`/files/${id}/library${version?`?version=${version}`:''}`,{signal:AbortSignal.any([abort.current.signal,AbortSignal.timeout(15000)])});assertDocument(v.scene);if(!alive.current)return;setReview({scene:v.scene,library:v.library});if(!version){setHistory([]);const versions=await api.request<LibraryHistoryResp>(`/files/${id}/library/history`,{signal:abort.current.signal});if(!alive.current)return;setHistory(versions.items);}const items=tab==='components'?Object.values(v.scene.nodes).filter(n=>n.component).map(n=>n.id):publishedResources(v.scene,tab).map(v=>v.id);const old=existing.filter(p=>p.fileId===id);setSelected(old.some(p=>p.version>v.library.version)?[]:[...new Set([...items.filter(key=>!old.some(p=>p.sourceId===key&&p.version===v.library.version)),...old.filter(p=>!items.includes(p.sourceId)).map(p=>p.sourceId)])]);}catch(e){if(alive.current)setError((e as Error).message);}finally{if(alive.current)setBusy(false);}}
 async function apply(){if(!review||!selected.length)return;if(rollback&&!window.confirm('将所选资源与必要依赖回退至 v'+review.library.version+'，未匹配的资源保留为本地内容。继续吗？'))return;
  setBusy(true);setError('');setMessage('');const base=commands.store.getSnapshot();const {library}=review,remote=cloudAssets(bridge,library.fileId);
  try{if(tab!=='components'){const update=commands.importDesignResources(review.scene,library.fileId,library.version,tab,selected);setMessage(`已更新 ${update.ids.length} 个设计资源${update.detached?`，${update.detached} 个取消发布的样式已保留为本地样式`:''}`);}else{
   const scene=structuredClone(review.scene),ids=new Set<string>();const scan=(key:string)=>{const n=scene.nodes[key];if(n.assetId)ids.add(n.assetId);n.children.forEach(scan);};dependencies.forEach(scan);if(ids.size>256)throw new Error('组件图片超过 256 张，请分批引入');let bytes=0;const mapping=new Map<string,string>();for(const key of ids){const blob=await remote.load(key);bytes+=blob.size;if(bytes>50*1024*1024)throw new Error('本次组件图片超过 50 MB，请分批引入');if(!alive.current)return;mapping.set(key,(await assets.add(blob)).id);}if(!alive.current)return;for(const n of Object.values(scene.nodes))if(n.assetId&&mapping.has(n.assetId))n.assetId=mapping.get(n.assetId)!;
   if(commands.store.getSnapshot()!==base)throw new Error('文件已发生变化，请重新检查更新');
   const roots=commands.importLibrary(scene,library.fileId,library.version,pageId,selected);select(roots);setMessage(`已更新 ${roots.length} 个主组件及必要依赖。取消发布的组件保留为本地主组件。`);
  }setReview(undefined);setSelected([]);
  }catch(e){if(alive.current)setError((e as Error).message);}finally{remote.dispose();if(alive.current)setBusy(false);}
 }
 async function replace(from:string,choices:Record<string,string>){if(!review)return;setBusy(true);setError('');setMessage('');const base=commands.store.getSnapshot(),remote=cloudAssets(bridge,review.library.fileId);
  try{const scene=structuredClone(review.scene),selected=Object.values(choices).filter(id=>scene.nodes[id]?.component),dependencies=libraryDependencies(scene,selected),ids=new Set<string>();const collect=(id:string)=>{const n=scene.nodes[id];if(n.assetId)ids.add(n.assetId);n.children.forEach(collect);};dependencies.forEach(collect);if(ids.size>256)throw new Error('组件图片超过 256 张，请分批替换');const mapping=new Map<string,string>();let bytes=0;
   for(const id of ids){const blob=await remote.load(id);bytes+=blob.size;if(bytes>50*1024*1024)throw new Error('本次组件图片超过 50 MB，请分批替换');if(!alive.current)return;mapping.set(id,(await assets.add(blob)).id);}if(!alive.current)return;
   if(commands.store.getSnapshot()!==base)throw new Error('文件已发生变化，请重新检查替换预览');for(const n of Object.values(scene.nodes))if(n.assetId&&mapping.has(n.assetId))n.assetId=mapping.get(n.assetId)!;
   const result=commands.replaceLibrary(scene,from,review.library.fileId,review.library.version,pageId,choices);setMessage(`已替换 ${result.replaced} 项资源，保留 ${result.kept} 项未匹配资源。可撤销恢复。`);setReview(undefined);setSelected([]);
  }catch(e){if(alive.current)setError((e as Error).message);}finally{remote.dispose();if(alive.current)setBusy(false);}
 }
 async function publish(){if(!fileId||!beforePublish)return;setBusy(true);setError('');setMessage('');try{await beforePublish();const expected=await assets.prepare(commands.store.getSnapshot());const d=await api.request<DocumentResp>(`/files/${fileId}/document`,{signal:abort.current.signal});if(!sameSceneValue(d.scene,JSON.parse(JSON.stringify(expected))))throw new Error('云端仍有待同步修改，请同步完成后重试发布');const value=await api.request<LibraryInfo>(`/files/${fileId}/library`,{method:'POST',body:JSON.stringify({baseVersion:d.version,notes}),signal:abort.current.signal});if(alive.current){setMessage(`已发布 v${value.version}：${value.componentCount} 个组件、${value.gridCount} 个网格样式、${value.styleCount} 个样式、${value.variableCount} 个变量`);setNotes('');setReleases(old=>[...old.filter(r=>r.fileId!==fileId),value]);}}catch(e){if(alive.current)setError((e as Error).message);}finally{if(alive.current)setBusy(false);}}
 return <Modal label="共享组件与样式库" close={()=>{if(!busy)close();}}><header><div><h2>共享组件与样式库</h2><p>发布后，协作者可查看说明并选择需要的更新。</p></div><button disabled={busy} aria-label="关闭共享库" onClick={close}>×</button></header>
 <div role="tablist" aria-label="共享库类型" className={styles.libraryTabs}>{(['components','styles','variables','grids'] as const).map((kind,i)=><button key={kind} role="tab" aria-selected={tab===kind} disabled={busy} onClick={()=>{setTab(kind);setReview(undefined);setMessage('');setError('');}}>{['组件','设计样式','变量','网格样式'][i]}</button>)}</div>
 {review?<><button disabled={busy} onClick={()=>setReview(undefined)}>返回共享库列表</button><h3>{review.library.name} · v{review.library.version}</h3><LibraryReplacement key={review.library.fileId+review.library.version} doc={local} source={review.scene} targetId={review.library.fileId} names={Object.fromEntries([...releases,...catalog].map(v=>[v.fileId,v.name]))} busy={busy} apply={(from,choices)=>void replace(from,choices)}/><label>发布版本 <select aria-label="共享库历史版本" value={review.library.version} disabled={busy} onChange={e=>void openLibrary(review.library.fileId,Number(e.target.value))}>{history.map(v=><option key={v.version} value={v.version}>v{v.version} · {new Date(v.publishedAt).toLocaleDateString()}</option>)}</select></label>{history.length>1&&<section>
  <label>对比版本 <select aria-label="对比发布版本" value={comparison?.base||''} disabled={busy} onChange={e=>void compare(Number(e.target.value))}><option value="">选择基准版本</option>
    {history.filter(v=>v.version!==review.library.version).map(v=><option key={v.version} value={v.version}>v{v.version}</option>)}</select></label>
  {comparison&&<div role="status">v{comparison.base} → v{review.library.version} · {comparison.items.length} 项定义变更
    <ul>{comparison.items.map(c=><li key={c.id}>{c.kind} · {c.name}</li>)}</ul></div>}
 </section>}<p style={{whiteSpace:'pre-wrap'}}>{review.library.notes||'此版本未填写发布说明'}</p><small>{new Date(review.library.publishedAt).toLocaleString()}</small>
 <div className={styles.libraryTabs}>
   <input type="search" aria-label="搜索共享资源" placeholder="搜索资源名称" value={filter} onChange={e=>{setFilter(e.target.value);setLimit(50);}}/>
   <label><input type="checkbox" checked={changedOnly} onChange={e=>{setChangedOnly(e.target.checked);setLimit(50);}}/>仅看版本不同的资源</label>
   <button disabled={busy||!matching.length} onClick={()=>setSelected(matching.map(r=>r.id))}>仅选搜索结果</button>
   <button disabled={busy||!selected.length} onClick={()=>setSelected([])}>清空选择</button>
 </div>
 <p>匹配 {matching.length} 项，已选 {selected.length} 项{tab==='components'&&<>，关联 {impacted} 个实例</>}</p>
 <div className={styles.list}>{matching.slice(0,limit).map(row=>{const dependency=dependencies.has(row.id)&&!chosen.has(row.id);return <label key={row.id} style={{display:'flex',gap:12,padding:'12px 0'}}><input type="checkbox" checked={chosen.has(row.id)||dependency} disabled={busy||dependency} onChange={e=>setSelected(s=>e.target.checked?[...s,row.id]:s.filter(id=>id!==row.id))}/><span>{row.name}<small>{tab==='styles'&&review.scene.styles[row.id]?styleLabels[review.scene.styles[row.id].kind]+' · ':''}{row.removed?'已取消发布 · 保留为本地内容':dependency?'必要依赖':!row.version?'新增':row.version>review.library.version?`已引入 v${row.version} · 可回退至 v${review.library.version}`:row.version!==review.library.version?`已引入 v${row.version} · 有新版本`:'已是此版本'}</small></span></label>;})}</div>{matching.length>limit&&<button onClick={()=>setLimit(n=>n+50)}>显示更多资源</button>}{!rows.length&&<p>这个版本没有可引入的{{grids:'网格样式',styles:'颜色、文字、描边或特效样式',variables:'变量',components:'组件'}[tab]}。</p>}<button disabled={busy||!selected.length} onClick={()=>void apply()}>{rollback?'回退所选资源':'应用所选更新'}</button></>:<>
 <DesignSystemResources doc={local} commands={commands}/>{fileId&&beforePublish&&<details><summary>发布当前文件</summary><p>发布当前已保存的主组件与已标记发布的样式、变量。后续编辑需再次发布，才会提供给其他文件更新。</p><textarea aria-label="共享库发布说明" maxLength={2000} value={notes} disabled={busy} placeholder="说明本次更新了什么" onChange={e=>setNotes(e.target.value)} style={{width:'100%',minHeight:72,boxSizing:'border-box'}}/><button disabled={busy} onClick={()=>void publish()}>发布新版本</button></details>}
 {audience?.canManage&&<section><h3>资源分发</h3><label><input type="checkbox" checked={shareOrg} disabled={busy} onChange={e=>setShareOrg(e.target.checked)}/>向「{audience.organizationName}」全体成员共享已发布资源</label><p>成员可引入已发布的组件、样式、变量及它们的依赖。文件中的其他设计页面仍使用原有权限。</p><button disabled={busy||shareOrg===audience.enabled} onClick={()=>void saveAudience()}>保存分发范围</button></section>}
 {catalog.some(r=>r.fileId!==fileId)&&<section><h3>组织设计系统</h3><div className={styles.list}>{catalog.filter(r=>r.fileId!==fileId).map(r=><div key={r.fileId}><span>{r.name}<small>v{r.version} · {r.componentCount} 个组件 · {r.gridCount} 个网格样式 · {r.styleCount} 个样式 · {r.variableCount} 个变量</small></span><button disabled={busy} onClick={()=>void openLibrary(r.fileId)}>查看并引入</button></div>)}</div></section>}
 <div className={styles.list}>{result.items.filter(f=>f.id!==fileId).map(f=>{const release=releases.find(r=>r.fileId===f.id),old=existing.filter(v=>v.fileId===f.id),version=old.length?Math.min(...old.map(v=>v.version)):0;return <div key={f.id}><span>{f.name}<small>{release?.version?`已发布 v${release.version}${version?` · 已引入 v${version}`:''}`:'尚未发布共享库'}</small></span><button disabled={busy||!release?.version} onClick={()=>void openLibrary(f.id)}>{version?'查看更新':'查看并引入'}</button></div>;})}</div><div><button disabled={busy||page<=1} onClick={()=>setPage(p=>p-1)}>上一页</button><span> {page} </span><button disabled={busy||page*20>=result.total} onClick={()=>setPage(p=>p+1)}>下一页</button></div></>}
 {busy&&<p role="status">正在处理共享库…</p>}{message&&<p role="status">{message}</p>}{error&&<p role="alert">{error}</p>}</Modal>;
}
