import {newUUID} from '@design/editor-core';
/** A duplicated tab must fork its pending draft instead of writing into the source tab's queue. */
export async function tabIdentity(fileId:string){
 const key='design.tab-client:'+fileId,existing=sessionStorage.getItem(key);let id=existing||newUUID();const nonce=newUUID();
 const channel=typeof BroadcastChannel!=='undefined'?new BroadcastChannel('design.clients:'+fileId):undefined;
 let collision=false;
 const receive=(event:MessageEvent)=>{const m=event.data;if(m?.id!==id||m?.nonce===nonce)return;if(m.type==='probe')channel?.postMessage({type:'occupied',id,nonce});if(m.type==='occupied')collision=true;};
 channel?.addEventListener('message',receive);channel?.postMessage({type:'probe',id,nonce});
 if(existing&&channel)await new Promise(resolve=>setTimeout(resolve,300));
 const previous=id;if(collision)id=newUUID();sessionStorage.setItem(key,id);
 return {id,previous:collision?previous:undefined,close:()=>channel?.close()};
}
