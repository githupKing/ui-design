import {fileFontLoader,TeamFontContext} from '../../../packages/shared-ui/src/team-fonts';
import { useEffect, useRef, useState } from 'react';
import { assertDocument } from '@design/document';
import { CloudSave, CollaborativeSave, DocumentStore, DraftRepository, newUUID, isDirtyDraft, type RecoverableDraft, type Draft, type SaveState } from '@design/editor-core';
import { ApiError, createApiClient, mergePeer, syncPeers, type DocumentResp, type ApplyOperationsResp, type SyncFileResp, type Presence, type SaveDocumentResp, type UserInfo } from '@design/api-client';
import {WorkspaceLoading,DeliveryContext,type EditorBridge } from '@design/shared-ui';
import { DesignWorkspace } from './DesignWorkspace';
import {MembersDialog} from './MembersDialog';
import {ConflictDialog} from './ConflictDialog';
import {Modal} from './Modal';
import {useCommentPins} from './CommentPins';
import {ReviewProvider} from './ReviewArea';
import {CommentsDialog,type CommentAnchor} from './CommentsDialog';
import {useDelivery} from './useDelivery';
import {VersionCompareDialog,type CompareSelection} from './VersionCompareDialog';
import {HistoryDialog} from './HistoryDialog';
import dialogStyles from './share.module.css';
import {tabIdentity} from './collaboration';
import { ShareDialog } from './ShareDialog';
import { LocalAssets } from './assets';
import { cloudAssets } from './cloud-assets';
import styles from './cloud.module.css';
interface Session {fonts:ReturnType<typeof fileFontLoader>;store:DocumentStore;assets:LocalAssets;saver:CloudSave|CollaborativeSave;role:string;rename(name:string):void;copy():Promise<void>;recover(key:string):Promise<void>;loadRemote():Promise<void>}
function cleanDraft(remote:DocumentResp):Draft{assertDocument(remote.scene);return {scene:remote.scene,baseVersion:remote.version,localSequence:0,confirmedSequence:0,savedAt:remote.savedAt,title:remote.name,serverTitle:remote.name};}
const dirty=isDirtyDraft;
const labels:Record<SaveState['phase'],string>={clean:'已保存到云端',dirty:'等待自动保存',saving:'正在保存到云端…',offline:'连接中断 · 本地草稿已保留',conflict:'版本冲突 · 已暂停云端保存',auth:'登录已过期 · 本地草稿已保留',error:'云端保存失败 · 本地草稿已保留','local-error':'本地保存失败，请导出备份'};
export function CloudEditor({bridge,fileId}:{bridge:EditorBridge;fileId:string}){
  const [conflict,setConflict]=useState<ReturnType<CollaborativeSave['compare']>>();
  const [loadingStage,setLoadingStage]=useState('正在连接你的工作空间');
  const [session,setSession]=useState<Session>(),[title,setTitle]=useState('未命名设计'),[state,setState]=useState<SaveState>(),[error,setError]=useState(''),[nonce,reload]=useState(0),[action,setAction]=useState(false),[sharing,setSharing]=useState(false),[members,setMembers]=useState(false),[peers,setPeers]=useState<Presence[]>([]),[accessBlocked,setAccessBlocked]=useState(false);
  const [comparison,setComparison]=useState<CompareSelection|undefined>(()=>{const p=new URLSearchParams(location.search);return p.has('compare')?{from:Number(p.get('fromVersion'))||undefined,to:Number(p.get('toVersion'))||undefined,nodeId:p.get('node')||undefined}:undefined;});
  const delivery=useDelivery(bridge,fileId,state?.version||0,!!session&&!accessBlocked);
  const pins=useCommentPins(bridge,fileId,!!session&&!accessBlocked);
  const [initialThread]=useState(()=>new URLSearchParams(location.search).get('thread')||undefined);
  const [viewerThread,setViewerThread]=useState(initialThread),[viewerAnchor,setViewerAnchor]=useState<CommentAnchor>(),[viewerLocation,setViewerLocation]=useState<CommentAnchor>();
  const [initialComments]=useState(()=>new URLSearchParams(location.search).has('comments'));
  useEffect(()=>{const url=new URL(location.href);if(url.searchParams.has('comments')){url.searchParams.delete('comments');url.searchParams.delete('thread');window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);}},[]);
  const [history,setHistory]=useState(false),[viewerComments,setViewerComments]=useState(()=>new URLSearchParams(location.search).has('comments'));
  const [recoveries,setRecoveries]=useState<RecoverableDraft[]>([]),[showRecovery,setShowRecovery]=useState(false);
  const cursor=useRef({pageId:'',x:0,y:0,active:false,selection:[] as string[]});
  const sendPresence=useRef<((value:{pageId:string;x:number;y:number;active:boolean;selection:string[]})=>void)>(),requestSync=useRef<()=>void>();
  const login=()=>void bridge.navigate('/login?next='+encodeURIComponent('/editor/'+fileId+location.search));
  useEffect(()=>{
    let disposed=false,saver:CloudSave|CollaborativeSave|undefined,assets:LocalAssets|undefined,unregister=()=>{},skipGuard=false;
    let tail:ReturnType<typeof setTimeout>|undefined;
    let syncTimer:ReturnType<typeof setTimeout>|undefined,identity:Awaited<ReturnType<typeof tabIdentity>>|undefined,forceFullSync=false;
    let socket:WebSocket|undefined,reconnect:ReturnType<typeof setTimeout>|undefined,closed=false,wsConnected=false,syncing=false;
    const repository=new DraftRepository(),abort=new AbortController(),api=createApiClient(bridge.apiBase,{kind:'owner',token:bridge.getAccessToken});
    let fontUnsubscribe=()=>{},fontTimer:ReturnType<typeof setTimeout>|undefined;const fonts=fileFontLoader(api,fileId,()=>AbortSignal.any([abort.signal,AbortSignal.timeout(30000)]));
    const signal=()=>AbortSignal.any([abort.signal,AbortSignal.timeout(15000)]);
    setConflict(undefined);setSession(undefined);setError('');setLoadingStage('正在连接你的工作空间');setState(undefined);setAccessBlocked(false);setPeers([]);setRecoveries([]);setShowRecovery(false);
    const beforeUnload=(event:BeforeUnloadEvent)=>{if(saver&&(saver.dirty||saver.state.localSaving||saver.state.localFailed)){event.preventDefault();event.returnValue='';}};
    const online=()=>{if(saver?.state.phase==='offline')void saver.retry();};
    window.addEventListener('beforeunload',beforeUnload);window.addEventListener('online',online);
    async function open(){
      if(!bridge.getAccessToken())throw new ApiError(401,'AUTH_REQUIRED','请先登录，再打开云端文件');
      let userId=bridge.getUserId?.()||'';
      try{const user=await api.request<UserInfo>('/me',{signal:signal()});userId=user.id;}
      catch(error){if(error instanceof ApiError&&error.status<500||!userId)throw error;}
      if(disposed)return;
      identity=await tabIdentity(userId+':'+fileId);if(disposed){identity.close();return;}const draftKey=fileId+'::'+identity.id;
      const found=await repository.recoverable(userId,fileId,draftKey);if(!disposed)setRecoveries(found);
      if(!disposed)setLoadingStage('正在读取画板与图层');
      const saved=await repository.read(userId,draftKey)||await repository.read(userId,identity.previous?fileId+'::'+identity.previous:fileId);let remote:DocumentResp|undefined;
      try{remote=await api.request<DocumentResp>(`/files/${fileId}/document`,{signal:signal()});assertDocument(remote.scene);}
      catch(error){if(error instanceof ApiError&&error.status<500||!saved)throw error;}
      if(disposed)return;
      const draft=saved&&dirty(saved)?saved:remote?cleanDraft(remote):saved!;
      await fonts.prepare(draft.scene).catch(()=>{});if(disposed)return;
      const store=new DocumentStore(draft.scene,{validateEdits:false});fontUnsubscribe=store.subscribe(()=>{if(!fontTimer)fontTimer=setTimeout(()=>{fontTimer=undefined;void fonts.prepare(store.getSnapshot()).catch(()=>{});},200);});const scope=JSON.stringify([userId,fileId]);
      // Only IDs observed in this file's authorized response are assumed to be ready.
      const known=new Set(Object.values(remote?.scene.nodes||{}).flatMap((n:any)=>n.assetId?[String(n.assetId)]:[]));
      assets=new LocalAssets(repository,scope,cloudAssets(bridge,fileId),known);
      const role=remote?.role||'owner';
      const collaborative=!!draft.collaboration||!dirty(draft);
      const options={store,draft,readOnly:role==='viewer',automatic:role!=='viewer',remoteVersion:remote?.version,conflict:!!remote&&dirty(draft)&&draft.baseVersion!==remote.version,
        persist:(value:Draft)=>repository.write(userId,draftKey,value),prepare:(value:Draft['scene'])=>assets!.prepare(value),
        rename:(name:string,saveSignal:AbortSignal)=>api.request<void>(`/files/${fileId}`,{method:'PATCH',body:JSON.stringify({name}),signal:AbortSignal.any([saveSignal,signal()])}),
        onState:(value:SaveState)=>{if(!disposed)setState(value);},
      };
      saver=collaborative?new CollaborativeSave({...options,automatic:role!=='viewer',onName:name=>{if(!disposed)setTitle(name);},
        save:async(request,saveSignal,preferDelta=true)=>{const r=await api.request<ApplyOperationsResp>(`/files/${fileId}/operations`,{method:'POST',body:JSON.stringify({baseVersion:request.baseVersion,mutationId:request.mutationId,changes:request.changes,delta:preferDelta}),signal:AbortSignal.any([saveSignal,signal()])});if(r.delta)return {version:r.version,committedVersion:r.committedVersion,delta:true as const,baseVersion:r.baseVersion,changes:r.changes};assertDocument(r.scene);return {...r,delta:false as const,scene:r.scene};},
      }):new CloudSave({...options,save:(request,saveSignal)=>api.request<SaveDocumentResp>(`/files/${fileId}/document`,{method:'PUT',body:JSON.stringify({baseVersion:request.baseVersion,mutationId:request.mutationId,scene:request.scene}),signal:AbortSignal.any([saveSignal,signal()])})});
      const currentSaver=saver,currentAssets=assets;
      unregister=bridge.registerLeaveGuard(async()=>{
        if(skipGuard)return true;
        try{await currentSaver.localSettled();await currentSaver.flush();}catch{}
        return !currentSaver.dirty&&!currentSaver.state.localFailed||window.confirm(currentSaver.state.localFailed?'本地保存失败，离开可能丢失修改。建议先导出源文件。仍要离开吗？':'修改尚未保存到云端，本机草稿已保留。下次用同一账号在此浏览器打开可继续处理。仍要离开吗？');
      });
      async function preserveCopy(savedDraft?:Draft){
        const id='recovery_'+userId+'_'+newUUID(),localAssets=new LocalAssets(repository,JSON.stringify([userId,id]));
        try{const snapshot=savedDraft||currentSaver.snapshot(),blob=await currentAssets.portable(snapshot.scene,snapshot.title||title),copy=await localAssets.import(new File([blob],'recovery.design.json',{type:'application/json'}));await repository.write(userId,id,{scene:copy.scene,title:copy.title.slice(0,110)+' · 本地副本',baseVersion:0,localSequence:1,savedAt:new Date().toISOString()});return id;}
        finally{localAssets.dispose();}
      }
      setTitle(draft.title||'未命名设计');setSession({fonts,store,assets:currentAssets,saver:currentSaver,role,
        rename:name=>{setTitle(name);currentSaver.rename(name);},
        copy:async()=>{const id=await preserveCopy();skipGuard=true;await bridge.navigate('/editor/'+id);},
        recover:async key=>{if(!found.some(item=>item.key===key))throw new Error('无法找到该草稿');const latest=await repository.read(userId,key);if(!latest)throw new Error('草稿已不存在');const id=await preserveCopy(latest);skipGuard=true;await bridge.navigate('/editor/'+id);},
        loadRemote:async()=>{
          const latest=await api.request<DocumentResp>(`/files/${fileId}/document`,{signal:signal()});const clean=cleanDraft(latest);
          const copyId=await preserveCopy();await currentSaver.stop();await repository.write(userId,draftKey,clean);
          bridge.notify('已将冲突草稿保留为本地副本。地址：/editor/'+copyId,'info');if(!disposed)reload(value=>value+1);
        },
      });
      await currentSaver.start().catch(()=>{});
      if(role==='viewer'&&dirty(draft)){setAccessBlocked(true);setError('当前仅有查看权限，本机仍有未提交的修改。请先保留副本，再查看云端版本。');return;}
      if(currentSaver instanceof CollaborativeSave&&remote){assertDocument(remote.scene);currentSaver.receiveRemote(remote.scene,remote.version,remote.name);}
      async function sync(){
        if(disposed||syncing)return;syncing=true;
        const started=performance.now();
        try{const wait=document.hidden||wsConnected?0:700;const result=await api.request<SyncFileResp>(`/files/${fileId}/sync?wait=${wait}`,{method:'POST',body:JSON.stringify({clientId:identity!.id,version:currentSaver.state.version,delta:!forceFullSync,...cursor.current,active:cursor.current.active&&!document.hidden}),signal:signal()});if(disposed){syncing=false;return;}
          if(result.role!==role){if(currentSaver instanceof CollaborativeSave)currentSaver.failAccess('你的文件权限已改变，请重新打开文件');setAccessBlocked(true);setError('你的文件权限已改变。未提交的本地修改仍可另存副本。');syncing=false;return;}
          setPeers(current=>syncPeers(current,result.peers,userId));
          if(result.changed&&currentSaver instanceof CollaborativeSave){
            if(result.delta)forceFullSync=!currentSaver.receiveRemoteDelta(result.changes,result.baseVersion,result.version,result.name);
            else{assertDocument(result.scene);currentSaver.receiveRemote(result.scene,result.version,result.name);forceFullSync=false;}
          }
          if(!result.changed&&!currentSaver.dirty)setTitle(result.name);
        }catch(error){if(disposed)return;if(error instanceof ApiError&&[401,403,404].includes(error.status)){if(currentSaver instanceof CollaborativeSave)currentSaver.failAccess(error.message);setAccessBlocked(true);setError(error.message);syncing=false;return;}}
        const elapsed=performance.now()-started;syncing=false;
        // A server without the wait parameter answers immediately; keep the old cadence there.
        if(!disposed)syncTimer=setTimeout(()=>void sync(),document.hidden?2500:wsConnected?1200:elapsed<200?700:80);
      }
      if(collaborative)void sync();
      // WebSocket presence is an enhancement; the long-poll loop above remains
      // the authoritative fallback for synchronization and permissions.
      let wsReady=false,lastPresence=0;
      function sendWS(value:{pageId:string;x:number;y:number;active:boolean;selection:string[]}){
        if(!socket||!wsReady||socket.readyState!==WebSocket.OPEN)return;
        const now=performance.now();if(now-lastPresence<80){
          tail??=setTimeout(()=>{tail=undefined;sendWS(cursor.current);},Math.ceil(80+lastPresence-now));return;
        }
        if(tail)clearTimeout(tail);tail=undefined;lastPresence=now;
        try{socket.send(JSON.stringify({type:'presence',...value,active:value.active&&!document.hidden}));}catch{}
      }
      sendPresence.current=sendWS;requestSync.current=()=>{if(syncTimer)clearTimeout(syncTimer);syncTimer=undefined;void sync();};
      function connect(){
        if(disposed||closed||typeof WebSocket==='undefined')return;
        const token=bridge.getAccessToken();if(!token)return;
        try{
          const base=new URL(bridge.apiBase,location.href);
          const protocol=base.protocol==='https:'?'wss:':'ws:';
          const connection=socket=new WebSocket(`${protocol}//${base.host}${base.pathname.replace(/\/$/,'')}/files/${fileId}/events`);
          connection.onopen=()=>{if(!disposed&&connection===socket)connection.send(JSON.stringify({type:'auth',token,clientId:identity!.id}));};
          connection.onmessage=event=>{
            if(disposed||connection!==socket)return;
            let message:{type?:string;peer?:Presence};try{message=JSON.parse(String(event.data));}catch{return;}
            if(message.type==='ready'){wsReady=true;wsConnected=true;sendWS(cursor.current);requestSync.current?.();return;}
            if(message.type==='changed'){requestSync.current?.();return;}
            if(message.type==='presence'&&message.peer){
              const peer=message.peer;
              if(peer.userId!==userId)setPeers(current=>mergePeer(current,peer,userId));
              return;
            }
            if(message.type==='ping')sendWS(cursor.current);
          };
          connection.onclose=()=>{
            if(disposed||connection!==socket)return;
            wsReady=false;wsConnected=false;socket=undefined;
            if(!closed)reconnect=setTimeout(connect,1500);
          };
          connection.onerror=()=>connection.close();
        }catch{reconnect=setTimeout(connect,3000);}
      }
      connect();
    }
    void open().catch(error=>{if(!disposed)setError(error instanceof Error?error.message:'无法打开云端文件');});
    return()=>{disposed=true;closed=true;if(tail)clearTimeout(tail);fontUnsubscribe();if(fontTimer)clearTimeout(fontTimer);if(reconnect)clearTimeout(reconnect);socket?.close();socket=undefined;sendPresence.current=undefined;requestSync.current=undefined;fonts.dispose();if(syncTimer)clearTimeout(syncTimer);identity?.close();abort.abort();unregister();window.removeEventListener('beforeunload',beforeUnload);window.removeEventListener('online',online);assets?.dispose();void (saver?.stop()||Promise.resolve()).finally(()=>repository.close());};
  },[bridge,fileId,nonce]);
  async function perform(task:()=>Promise<void>){setAction(true);setError('');try{await task();}catch(error){setError(error instanceof Error?error.message:'操作失败，请重试');}finally{setAction(false);}}
  if(!session)return <WorkspaceLoading title="正在打开设计文件" description={loadingStage} error={error||undefined} onRetry={()=>reload(n=>n+1)} onBack={()=>void bridge.navigate('/files')} actions={error?<button onClick={login}>切换账号</button>:undefined}/>;
  if(accessBlocked)return <WorkspaceLoading error={error||'文件权限已改变，请重新打开'} onRetry={()=>reload(n=>n+1)} onBack={()=>void bridge.navigate('/files')} actions={<><button disabled={action} onClick={()=>void perform(session.copy)}>另存本地副本</button><button disabled={action} onClick={()=>void perform(session.loadRemote)}>保留副本并查看云端</button></>}/>;
  const latestConflict=async()=>{
    const remote=await createApiClient(bridge.apiBase,{kind:'owner',token:bridge.getAccessToken}).request<DocumentResp>('/files/'+fileId+'/document',{signal:AbortSignal.timeout(15000)});
    if(remote.role==='viewer')throw new Error('当前已没有编辑权限');
    assertDocument(remote.scene);
    return {...remote,scene:remote.scene};
  };
  const compareConflict=async()=>{
    if(session.saver instanceof CollaborativeSave)setConflict(session.saver.compare(await latestConflict()));
  };
  const recoveryUI=<>{conflict&&state?.phase==='conflict'&&<ConflictDialog key={conflict.version} comparison={conflict} refresh={compareConflict} close={()=>setConflict(undefined)} confirm={async choices=>{
    const latest=await latestConflict();
    await conflict.confirm(choices,latest.version);
    setConflict(undefined);
  }}/>} {comparison&&<VersionCompareDialog bridge={bridge} fileId={fileId} assets={session.assets} initial={comparison} close={()=>{setComparison(undefined);const url=new URL(location.href);for(const key of ['compare','fromVersion','toVersion'])url.searchParams.delete(key);window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);}}/>}{viewerComments&&<CommentsDialog threadId={viewerThread} locate={setViewerLocation} changed={pins.refresh} bridge={bridge} fileId={fileId} scene={session.store.getSnapshot()} role={session.role==='owner'?'owner':session.role==='editor'?'editor':'viewer'} anchor={viewerAnchor||{pageId:session.store.getSnapshot().pages[0].id,nodeId:'',x:0,y:0}} close={()=>setViewerComments(false)}/>}{history&&<HistoryDialog compare={(from,to)=>{setHistory(false);setComparison({from,to});}} bridge={bridge} fileId={fileId} assets={session.assets} canEdit={session.role!=='viewer'} settle={async()=>{await session.saver.flush();if(session.saver.dirty)throw new Error('当前修改尚未保存，请先处理保存问题');}} restored={()=>{setHistory(false);reload(n=>n+1);}} close={()=>setHistory(false)}/>}{recoveries.length>0&&<div className={styles.banner}><span>本机还有 {recoveries.length} 份其他标签页未提交的草稿</span><button onClick={()=>setShowRecovery(true)}>找回本机草稿</button></div>}{showRecovery&&<Modal label="找回本机草稿" close={()=>setShowRecovery(false)}><header><div><h2>找回本机草稿</h2><p>包含其他标签页及已关闭标签页的修改，恢复后会打开独立的本地副本。</p></div><button aria-label="关闭草稿列表" onClick={()=>setShowRecovery(false)}>×</button></header><div className={dialogStyles.list}>{recoveries.map(item=><div key={item.key}><span>{item.draft.title||'未命名设计'}<small>{new Date(item.draft.savedAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})}</small></span><button disabled={action} onClick={()=>void perform(()=>session.recover(item.key))}>恢复为本地副本</button></div>)}</div>{error&&<p role="alert">{error}</p>}</Modal>}</>;
  const phase=state?.phase||'dirty',blocked=['conflict','auth','offline','error','local-error'].includes(phase);
  const offlineHint=state?.localFailed?labels['local-error']:
    (state?.localSaving?'正在保存本地草稿':'修改已保存在本机')+'，网络恢复后将自动重试同步。';
  const notice=phase==='offline'&&!error?offlineHint:error||state?.message||labels[phase];
  return <ReviewProvider><div className={styles.cloud}>{recoveryUI}{(blocked||error)&&<div className={styles.banner} role="status"><span>{notice}</span><div>{phase==='conflict'?<>{session.saver instanceof CollaborativeSave&&<button disabled={action} onClick={()=>void perform(compareConflict)}>逐项解决冲突</button>}<button disabled={action} onClick={()=>void perform(session.loadRemote)}>保留副本并加载云端</button></>:phase==='auth'?<button onClick={login}>重新登录</button>:<button disabled={action} onClick={()=>void perform(()=>session.saver.retry())}>重试保存</button>}<button disabled={action} onClick={()=>void perform(session.copy)}>另存本地副本</button></div></div>}<div className={styles.design}><DeliveryContext.Provider value={{...delivery,compare:(from,to,nodeId)=>setComparison({from,to,nodeId})}}><TeamFontContext.Provider value={{families:session.fonts.families(),ensure:session.fonts.ensure,failed:session.fonts.failed}}><DesignWorkspace readOnly={session.role==='viewer'} version={state?.version||0} refresh={()=>void perform(async()=>{await session.saver.flush();if(session.saver.dirty)throw new Error('当前修改尚未保存，请先处理保存问题');reload(n=>n+1);})} viewer={{commentLocation:viewerLocation,onCommentPin:id=>{setViewerAnchor(undefined);setViewerThread(id);setViewerComments(true);},onComments:anchor=>{setViewerAnchor(anchor);setViewerThread(undefined);setViewerComments(true);}}} store={session.store} assets={session.assets} title={title} onTitle={session.rename} onSave={async()=>{await session.saver.flush();if(session.saver.dirty)throw new Error('修改尚未提交到云端，请检查网络及保存状态');}} status={state?.localFailed?labels['local-error']:labels[phase]} bridge={bridge} cloud fileId={fileId} initialComments={initialComments&&nonce===0} initialThread={nonce===0?initialThread:undefined} commentPins={pins.items} commentsChanged={pins.refresh} commentError={pins.error} onHistory={()=>setHistory(true)} thumbnailVersion={state?.version} onThumbnail={async(data,version)=>{await createApiClient(bridge.apiBase,{kind:'owner',token:bridge.getAccessToken}).request(`/files/${fileId}/thumbnail`,{method:'PUT',body:JSON.stringify({data,version}),signal:AbortSignal.timeout(15000)});}} canRename={session.role==='owner'} peers={peers} onPresence={value=>{cursor.current=value;sendPresence.current?.(value);}} onMembers={session.role==='owner'?()=>setMembers(true):undefined} onShare={session.role==='owner'?()=>setSharing(true):undefined}/></TeamFontContext.Provider></DeliveryContext.Provider></div>{members&&<MembersDialog bridge={bridge} fileId={fileId} close={()=>setMembers(false)}/>} {sharing&&<ShareDialog bridge={bridge} fileId={fileId} settle={async()=>{await session.saver.flush();if(session.saver.dirty)throw new Error('请先保存当前修改再发布');return {version:session.saver.state.version,doc:session.store.getSnapshot()};}} compare={(from,to,nodeId)=>{setSharing(false);setComparison({from,to,nodeId});}} close={()=>setSharing(false)}/>}</div></ReviewProvider>;
}
