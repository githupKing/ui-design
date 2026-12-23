import {fileFontLoader} from '../../../packages/shared-ui/src/team-fonts';
import {useEffect,useState} from 'react';
import {Route,Routes,useParams} from 'react-router-dom';
import {assertDocument,createSampleDocument} from '@design/document';
import {DocumentStore,DraftRepository} from '@design/editor-core';
import {ApiError,createApiClient,type DocumentResp,type ManifestResp} from '@design/api-client';
import {WorkspaceLoading,ImageCache,type ViewerBridge} from '@design/shared-ui';
import {Viewer} from './Viewer';
import {readDesignFocus} from '../../../packages/editor-core/src/design-address';
import styles from './viewer.module.css';
interface Session{access?:ManifestResp;release?:ManifestResp;store:DocumentStore;images:ImageCache;refresh:()=>void}
function ViewFile({bridge}:{bridge:ViewerBridge}){
 const {shareId=''}=useParams(),[session,setSession]=useState<Session>(),[meta,setMeta]=useState({name:'设计文件',version:0}),[status,setStatus]=useState('正在读取分享'),[revision,retry]=useState(0);
 useEffect(()=>{
  let disposed=false,invalid=false,busy=false,version=0,timer:ReturnType<typeof setTimeout>|undefined,store:DocumentStore|undefined,images:ImageCache|undefined;const controller=new AbortController();setSession(undefined);setStatus('正在读取分享');
  const credential=bridge.getShareCredential();const signal=()=>AbortSignal.any([controller.signal,AbortSignal.timeout(12000)]);
  const failClosed=()=>{invalid=true;if(timer)clearTimeout(timer);images?.dispose();fonts?.dispose();controller.abort();if(!disposed){setSession(undefined);setStatus('分享链接已失效、已撤销或无权访问。');}};
  const api=createApiClient(bridge.apiBase,{kind:'share',shareId,token:()=>credential?.token||null});
  let fileId='',fonts:ReturnType<typeof fileFontLoader>|undefined;
  images=new ImageCache(async id=>{const response=await fetch(`${bridge.apiBase}/media/${fileId}/${id}/content`,{headers:{'X-Share-Id':shareId,'X-Share-Token':credential?.token||''},cache:'no-store',signal:signal()});if(!response.ok){if(response.status===401||response.status===404)failClosed();throw new ApiError(response.status,'IMAGE_UNAVAILABLE','无法读取分享图片');}return response.blob();});
  async function poll(force=false){
   if(disposed||invalid||busy)return;if(document.hidden&&!force)return;if(timer)clearTimeout(timer);timer=undefined;busy=true;let delay=2000;
   try{
    if(!credential||credential.shareId!==shareId){failClosed();return;}
    const manifest=await api.request<ManifestResp>(`/shares/${shareId}/manifest`,{signal:signal()});if(disposed||invalid)return;
    if((force&&!manifest.fixed)||manifest.version>version||!store){
     const response=await api.request<DocumentResp>(`/shares/${shareId}/document`,{signal:signal()});assertDocument(response.scene);if(disposed||invalid)return;
     if(response.version>=version){fileId=response.fileId;fonts??=fileFontLoader(api,fileId,()=>AbortSignal.any([controller.signal,AbortSignal.timeout(30000)]));await fonts.prepare(response.scene).catch(()=>{});if(disposed||invalid)return;version=response.version;images!.retain(new Set(Object.values(response.scene.nodes).flatMap(n=>n.assetId?[n.assetId]:[])));if(store)store.replaceSnapshot(response.scene);else{store=new DocumentStore(response.scene);setSession({store,images:images!,access:manifest,release:manifest.fixed?manifest:undefined,refresh:()=>void poll(true)});}setMeta({name:response.name,version});}
    }else setMeta(current=>current.name===manifest.name?current:{...current,name:manifest.name});
    setStatus(manifest.fixed?'固定交付':'已同步');
   }catch(error){if(disposed||invalid)return;if(error instanceof ApiError&&(error.status===401||error.status===404)){failClosed();return;}if(error instanceof ApiError&&error.status===429)delay=Math.max(2000,(error.retryAfterSeconds||60)*1000);setStatus('连接暂时中断，正在重试');}
   finally{busy=false;if(!disposed&&!invalid&&!document.hidden)timer=setTimeout(()=>void poll(),delay);}
  }
  function visibility(){if(timer)clearTimeout(timer);if(!document.hidden)void poll(true);}
  if(shareId==='demo'){
   const repository=new DraftRepository();void repository.read('demo-local','demo').then(draft=>{if(disposed)return;store=new DocumentStore(draft?.scene||createSampleDocument());setMeta({name:draft?.title||'本地架构示例',version:draft?.localSequence||0});setStatus('本地示例 · 只读');setSession({store,images:images!,refresh:()=>retry(n=>n+1)});}).catch(()=>{if(!disposed)setStatus('无法打开本机示例，请检查存储权限');}).finally(()=>repository.close().catch(()=>{}));
  }else void poll(true);
  document.addEventListener('visibilitychange',visibility);
  return()=>{disposed=true;if(timer)clearTimeout(timer);controller.abort();fonts?.dispose();images?.dispose();document.removeEventListener('visibilitychange',visibility);};
 },[shareId,bridge,revision]);
 return session?<Viewer access={session.access} release={session.release} localDraft={shareId==='demo'} initialFocus={readDesignFocus(session.store.getSnapshot(),location.search)} store={session.store} images={session.images} name={meta.name} version={meta.version} status={status} bridge={bridge} refresh={session.refresh}/>:<WorkspaceLoading title="正在打开分享设计" description={status==='连接暂时中断，正在重试'?'连接暂时中断，正在重新连接':'正在读取画板与资源'} error={status.includes('失效')||status.startsWith('无法')?status:undefined} onRetry={()=>retry(n=>n+1)} onBack={()=>void bridge.navigate('/files')}/>;
}
function ViewRoute({bridge}:{bridge:ViewerBridge}){const {shareId}=useParams();return <ViewFile key={shareId} bridge={bridge}/>;}
export function App({bridge}:{bridge:ViewerBridge}){return <Routes><Route path="/:shareId" element={<ViewRoute bridge={bridge}/>}/><Route path="*" element={<p>分享链接不完整</p>}/></Routes>;}
