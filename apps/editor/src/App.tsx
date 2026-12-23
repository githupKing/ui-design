import {prepareBundledFonts} from '../../../packages/shared-ui/src/font-loading';
import {DraftWriteQueue} from '../../../packages/editor-core/src/draft-write-queue';
import { useEffect, useState } from 'react';
import { Navigate, Route, Routes, useParams } from 'react-router-dom';
import { createSampleDocument } from '@design/document';
import { DocumentStore, DraftRepository, designerSample, isLocalDraftId } from '@design/editor-core';
import { WorkspaceLoading,type EditorBridge } from '@design/shared-ui';
import { DesignWorkspace } from './DesignWorkspace';
import { CloudEditor } from './CloudEditor';
import { LocalAssets } from './assets';
interface Session {store:DocumentStore;assets:LocalAssets;rename:(name:string)=>void;save:()=>Promise<void>}
function EditorFile({bridge}:{bridge:EditorBridge}){
  const {fileId='local'}=useParams();const [revision,retry]=useState(0);const [session,setSession]=useState<Session>(),[status,setStatus]=useState('正在打开本地草稿'),[title,setTitle]=useState('未命名设计');
  useEffect(()=>{
    setSession(undefined);setStatus('正在打开本地草稿');
    if(!isLocalDraftId(fileId)){setStatus('草稿地址无效。');return;}
    const recoveryOwner=fileId.match(/^recovery_([a-f\d-]{36})_/)?.[1];
    if(recoveryOwner&&recoveryOwner!==bridge.getUserId?.()){setStatus('此本地副本属于其他账号，请登录原账号后再打开。');return;}
    const userId=bridge.getUserId?.();if(!userId){setStatus('请先登录，再打开草稿。');return;}
    const repository=new DraftRepository(),assets=new LocalAssets(repository,JSON.stringify([userId,fileId]));
    let disposed=false,unsubscribe=()=>{},unregister=()=>{},sequence=0;
    const writer=new DraftWriteQueue(draft=>repository.write(userId,fileId,draft),()=>{
      if(!disposed)setStatus(writer.busy?'正在保存…':writer.failed?'保存失败，请导出备份':'已保存到本机');
    });
    const beforeUnload=(event:BeforeUnloadEvent)=>{if(writer.busy||writer.failed){event.preventDefault();event.returnValue='';}};window.addEventListener('beforeunload',beforeUnload);
    repository.read(userId,fileId).then(async saved=>{
      if(saved?.scene&&!saved.trashedAt)await prepareBundledFonts(saved.scene).catch(()=>{});
      if(disposed)return;if(saved?.trashedAt){setStatus('此草稿已移入本机回收站，请先在草稿箱恢复。');return;}if(!saved&&fileId!=='local'&&fileId!=='demo'){setStatus('此账号在当前浏览器中没有这份草稿。');return;}const store=new DocumentStore(saved?.scene||(fileId==='demo'?createSampleDocument():designerSample()),{validateEdits:false});let name=saved?.title||(fileId==='demo'?'登录页 · 示例':'我的第一个设计');sequence=saved?.localSequence||0;setTitle(name);
      const save=()=>{
        const draft={scene:store.getSnapshot(),baseVersion:0,localSequence:++sequence,savedAt:new Date().toISOString(),title:name};
        if(!disposed)setStatus('正在保存…');
        void writer.enqueue(()=>draft).catch(()=>{});
      };
      unsubscribe=store.subscribe(save);
      unregister=bridge.registerLeaveGuard(async()=>{
        try{await writer.settled();return true;}
        catch{return window.confirm('本地保存失败，仍要离开吗？建议先导出源文件。');}
      });
      setSession({store,assets,save:async()=>{if(writer.failed)save();await writer.settled();},rename:value=>{name=value;setTitle(value);save();}});save();
    }).catch(error=>{if(!disposed)setStatus(error instanceof Error?error.message:'无法打开草稿，请检查浏览器的存储权限。');});
    return()=>{disposed=true;unsubscribe();unregister();window.removeEventListener('beforeunload',beforeUnload);assets.dispose();void writer.settled().finally(()=>repository.close()).catch(()=>{});};
  },[fileId,bridge,revision]);
  return session?<DesignWorkspace localDraftId={fileId} store={session.store} assets={session.assets} title={title} onTitle={session.rename} onSave={session.save} status={status} bridge={bridge}/>:<WorkspaceLoading title="正在打开本机草稿" description="正在读取画板与本机保存的修改" error={status==='正在打开本地草稿'?undefined:status} onRetry={()=>retry(n=>n+1)} onBack={()=>void bridge.navigate('/files?scope=drafts&storage=local')}/>;
}
function EditorRoute({bridge}:{bridge:EditorBridge}){const {fileId}=useParams();return fileId&&/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(fileId)?<CloudEditor key={fileId} fileId={fileId} bridge={bridge}/>:<EditorFile key={fileId} bridge={bridge}/>;}
export function App({bridge}:{bridge:EditorBridge}){return <Routes><Route path="/:fileId" element={<EditorRoute bridge={bridge}/>}/><Route path="*" element={<Navigate to="/local" replace/>}/></Routes>;}
