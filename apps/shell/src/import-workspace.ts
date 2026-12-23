import {createApiClient,newRequestId,type FileInfo,type DocumentResp} from '@design/api-client';
import {DraftRepository,newUUID} from '@design/editor-core';
import {LocalAssets,type RemoteAssets} from '../../editor/src/assets';
import {cloudAssets} from '../../editor/src/cloud-assets';
import {importSource} from '../../editor/src/import-source';

// Validate and decode before creating the cloud file. Keep a recoverable local
// draft if the subsequent upload/save fails; never discard the imported design.
export async function importWorkspaceFile(file:File,userId:string,teamId:string,folderId:string){
 const repository=new DraftRepository(),localId='recovery_'+userId+'_'+newUUID(),scope=JSON.stringify([userId,localId]);
 const bridge={apiBase:'/api/v1',getAccessToken:()=>sessionStorage.getItem('design.accessToken')};
 const api=createApiClient(bridge.apiBase,{kind:'owner',token:bridge.getAccessToken});
 let remote:RemoteAssets|undefined,created:FileInfo|undefined;
 const assets=new LocalAssets(repository,scope,{load:id=>{if(!remote)throw new Error('尚未创建文件');return remote.load(id);},upload:blob=>{if(!remote)throw new Error('尚未创建文件');return remote.upload(blob);},dispose:()=>remote?.dispose()});
 try{
  const imported=await importSource(file,assets);
  await repository.write(userId,localId,{scene:imported.scene,title:imported.title,baseVersion:0,localSequence:1,savedAt:new Date().toISOString()});
  try{
   created=await api.request<FileInfo>('/files',{method:'POST',body:JSON.stringify({name:imported.title,teamId,clientRequestId:newRequestId()})});
   remote=cloudAssets(bridge,created.id);
   const scene=await assets.prepare(imported.scene),current=await api.request<DocumentResp>(`/files/${created.id}/document`);
   await api.request(`/files/${created.id}/document`,{method:'PUT',body:JSON.stringify({scene,baseVersion:current.version,mutationId:newRequestId()})});
   if(folderId)await api.request(`/files/${created.id}/folder`,{method:'PATCH',body:JSON.stringify({folderId})});
   return {id:created.id,warnings:imported.warnings};
  }catch(error){throw new Error((error instanceof Error?error.message:'导入失败')+`。已保留本地副本，可打开 /editor/${localId} 恢复`+(created?`；云端文件“${created.name}”也已保留。`:'。'));}
 }finally{assets.dispose();repository.close();}
}
