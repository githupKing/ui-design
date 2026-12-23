import {useEffect,useMemo,useState} from 'react';
import {createApiClient,type MembersResp,type HandoffResp} from '@design/api-client';
import type {EditorBridge,DeliveryContextValue} from '@design/shared-ui';
export function useDelivery(bridge:EditorBridge,fileId:string,version:number,enabled:boolean){
 const api=useMemo(()=>createApiClient(bridge.apiBase,{kind:'owner',token:bridge.getAccessToken}),[bridge]),[value,setValue]=useState<DeliveryContextValue>({});
 useEffect(()=>{
  if(!enabled)return;const abort=new AbortController();
  void Promise.all([api.request<MembersResp>(`/files/${fileId}/members`,{signal:abort.signal}),api.request<HandoffResp>(`/files/${fileId}/handoff`,{signal:abort.signal})]).then(([members,info])=>{
   if(abort.signal.aborted)return;setValue({members:members.items,userId:bridge.getUserId?.()||undefined,version:info.version,states:Object.fromEntries(info.items.map(item=>[item.nodeId,item]))});
  }).catch(error=>{if(!abort.signal.aborted)setValue(old=>({...old,error:'交付信息暂时无法读取，请刷新重试：'+error.message}));});
  return()=>abort.abort();
 },[api,bridge,fileId,version,enabled]);
 return value;
}
