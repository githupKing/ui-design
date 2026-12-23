import {useEffect,useState} from 'react';
import type {DesignDocument} from '@design/document';
import {createApiClient,type CheckLibrariesResp,type LibraryInfo} from '@design/api-client';
import type {EditorBridge} from '@design/shared-ui';
export function libraryVersions(doc:DesignDocument){const versions=new Map<string,number>();const add=(id:string,v:number)=>versions.set(id,Math.min(versions.get(id)??v,v));for(const n of Object.values(doc.nodes))if(n.library)add(n.library.fileId,n.library.version);for(const s of Object.values(doc.styles))if(s.library)add(s.library.fileId,s.library.version);for(const v of Object.values(doc.variables?.items||{}))if(v.library)add(v.library.fileId,v.library.version);return versions;}
export function useLibraryUpdates(doc:DesignDocument,bridge:EditorBridge){
 const key=JSON.stringify([...libraryVersions(doc)].sort()),[updates,setUpdates]=useState<LibraryInfo[]>([]);
 useEffect(()=>{const versions=new Map<string,number>(JSON.parse(key));if(!versions.size||!bridge.getAccessToken()){setUpdates([]);return;}
  const api=createApiClient(bridge.apiBase,{kind:'owner',token:bridge.getAccessToken}),controller=new AbortController();let running=false;
  const check=async()=>{if(running||document.hidden||controller.signal.aborted)return;running=true;try{const items:LibraryInfo[]=[];const ids=[...versions.keys()];for(let i=0;i<ids.length;i+=100){const r=await api.request<CheckLibrariesResp>('/libraries/check',{method:'POST',body:JSON.stringify({fileIds:ids.slice(i,i+100)}),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])});items.push(...r.items);}if(!controller.signal.aborted)setUpdates(items.filter(item=>item.version>versions.get(item.fileId)!));}catch{if(!controller.signal.aborted)setUpdates([]);}finally{running=false;}};
  void check();const timer=setInterval(()=>void check(),60000);window.addEventListener('focus',check);document.addEventListener('visibilitychange',check);return()=>{controller.abort();clearInterval(timer);window.removeEventListener('focus',check);document.removeEventListener('visibilitychange',check);};
 },[key,bridge]);return updates;
}
