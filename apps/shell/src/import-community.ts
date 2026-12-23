import {createApiClient,type CommunityDetailResp} from '@design/api-client';
import {assertDocument} from '../../../packages/document/src';
import {DraftRepository,makeNode,newId} from '@design/editor-core';
import {LocalAssets} from '../../editor/src/assets';
import {cloudAssets} from '../../editor/src/cloud-assets';
import {importWorkspaceFile} from './import-workspace';
export async function importCommunity(id:string,userId:string){
 const bridge={apiBase:'/api/v1',getAccessToken:()=>sessionStorage.getItem('design.accessToken')},api=createApiClient(bridge.apiBase,{kind:'owner',token:bridge.getAccessToken});
 const {scene,resource}=await api.request<CommunityDetailResp>('/community/'+id);assertDocument(scene);
 const repository=new DraftRepository(),assets=new LocalAssets(repository,JSON.stringify([userId,'community-'+id]),cloudAssets(bridge,resource.fileId));
 try{
  const pageId=newId('page'),credit=makeNode('text',pageId,{x:40,y:40,width:640,height:320});credit.name='资源来源与许可';credit.text!.content=`${resource.title}\n作者：${resource.author||resource.ownerId}\n许可：${resource.license}\n来源：${location.origin}/community?resource=${id}\n发布快照：v${resource.version}\n\n请按上述许可使用和分发资源，保留作者及来源说明。`;scene.pages.push({id:pageId,name:'资源许可',children:[credit.id]});scene.nodes[credit.id]=credit;
  const blob=await assets.native(scene,resource.title);return await importWorkspaceFile(new File([blob],resource.title+'.design',{type:blob.type}),userId,'','');
 }finally{assets.dispose();repository.close();}
}
