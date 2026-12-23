import {useEffect,useState} from 'react';
import {createApiClient,type DocumentResp,type FileInfo} from '@design/api-client';
import {assertDocument,type DesignDocument} from '../../../packages/document/src';
import {DraftRepository} from '@design/editor-core';
import {LocalAssets} from '../../editor/src/assets';
import {cloudAssets} from '../../editor/src/cloud-assets';
import {SourceFileDialog} from '../../editor/src/SourceFileDialog';
import {Modal} from '../../editor/src/Modal';
const bridge={apiBase:'/api/v1',getAccessToken:()=>sessionStorage.getItem('design.accessToken')};
export async function duplicateWorkspaceFile(file:FileInfo,userId:string){
 const api=createApiClient(bridge.apiBase,{kind:'owner',token:bridge.getAccessToken}),repository=new DraftRepository(),assets=new LocalAssets(repository,JSON.stringify([userId,'source-'+file.id]),cloudAssets(bridge,file.id));
 try{const {scene}=await api.request<DocumentResp>(`/files/${file.id}/document`),title=file.name.slice(0,115)+' 副本';assertDocument(scene);const blob=await assets.native(scene,title);const {importWorkspaceFile}=await import('./import-workspace');return await importWorkspaceFile(new File([blob],title+'.design',{type:blob.type}),userId,'','');}
 finally{assets.dispose();repository.close();}
}
export function WorkspaceSourceDialog({file,userId,close}:{file:FileInfo;userId:string;close:()=>void}){
 const [loaded,setLoaded]=useState<{doc:Omit<DocumentResp,'scene'>&{scene:DesignDocument};assets:LocalAssets}>(),[error,setError]=useState('');
 useEffect(()=>{const c=new AbortController(),repository=new DraftRepository(),assets=new LocalAssets(repository,JSON.stringify([userId,'source-'+file.id]),cloudAssets(bridge,file.id)),api=createApiClient(bridge.apiBase,{kind:'owner',token:bridge.getAccessToken});
  api.request<DocumentResp>(`/files/${file.id}/document`,{signal:c.signal}).then(doc=>{assertDocument(doc.scene);if(!c.signal.aborted)setLoaded({doc:{...doc,scene:doc.scene},assets});}).catch(e=>{if(!c.signal.aborted)setError(e.message);});return()=>{c.abort();assets.dispose();repository.close();};
 },[file.id,userId]);
 return loaded?<SourceFileDialog scene={loaded.doc.scene} title={file.name} assets={loaded.assets} close={close}/>:<Modal label="导出源文件" close={close}><h2>导出源文件</h2>{error?<p role="alert">{error}</p>:<p role="status">正在读取设计文件…</p>}<button onClick={close}>关闭</button></Modal>;
}
