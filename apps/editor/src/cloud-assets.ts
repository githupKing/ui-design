import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex } from '@noble/hashes/utils';
import { ApiError, createApiClient,renewSession, type InitAssetResp } from '@design/api-client';
import type { EditorBridge } from '@design/shared-ui';
import type { RemoteAssets } from './assets';

export function cloudAssets(bridge:Pick<EditorBridge,'apiBase'|'getAccessToken'>,fileId:string):RemoteAssets{
  const controller=new AbortController(),api=createApiClient(bridge.apiBase,{kind:'owner',token:bridge.getAccessToken});
  const signal=()=>AbortSignal.any([controller.signal,AbortSignal.timeout(30000)]);
  return {
    async load(id){
      await renewSession();const response=await fetch(`${bridge.apiBase}/media/${fileId}/${id}/content`,{headers:{Authorization:'Bearer '+bridge.getAccessToken()},cache:'no-store',signal:signal()});
      if(!response.ok)throw new ApiError(response.status,'IMAGE_UNAVAILABLE','无法读取云端图片');return response.blob();
    },
    async upload(blob){
      const checksum=bytesToHex(sha256(new Uint8Array(await blob.arrayBuffer())));
      const init=await api.request<InitAssetResp>(`/files/${fileId}/assets`,{method:'POST',body:JSON.stringify({contentType:blob.type,size:blob.size,sha256:checksum}),signal:signal()});
      const uploaded=await fetch(init.uploadUrl,{method:'PUT',headers:init.headers,body:blob,credentials:'omit',signal:signal()});
      if(!uploaded.ok)throw new ApiError(uploaded.status,'UPLOAD_FAILED','图片上传失败，请重试');
      await api.request(`/files/${fileId}/assets/${init.assetId}/complete`,{method:'POST',signal:signal()});return init.assetId;
    },
    dispose(){controller.abort();},
  };
}
