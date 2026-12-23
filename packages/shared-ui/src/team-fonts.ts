import {prepareBundledFonts} from './font-loading';
import {createContext} from 'react';
import {sha256} from '@noble/hashes/sha256';
import {bytesToHex} from '@noble/hashes/utils';
import {createApiClient,type TeamFontInfo,type TeamFontsResp,type FontContentResp} from '@design/api-client';
import type {DesignDocument} from '@design/document';
import {documentFonts} from '../../editor-core/src/fonts';
// Local to the open file. Keep a loader, not a second permanent copy of the font.
const outlineSources=new WeakMap<FontFace,()=>Promise<Uint8Array>>();
export function registerOutlineSource(face:FontFace,read:()=>Promise<Uint8Array>){outlineSources.set(face,read);}
export function outlineSource(face:FontFace){return outlineSources.get(face)?.();}
export const TeamFontContext=createContext<{families:string[];ensure:(family:string)=>Promise<void>;failed:(family:string)=>boolean}>({families:[],ensure:async()=>{},failed:()=>false});
/** A loader belongs to one file session; disposing it removes its private FontFaces. */
export function fileFontLoader(api:ReturnType<typeof createApiClient>,fileId:string,signal:()=>AbortSignal){
 const loaded=new Map<string,FontFace>(),failed=new Set<string>(),pending=new Map<string,Promise<void>>();let catalog:TeamFontInfo[]|undefined,disposed=false;
 async function load(wanted:Set<string>){
   if(disposed)return;catalog??=(await api.request<TeamFontsResp>(`/font-media/${fileId}`,{signal:signal()})).items;
   if(!catalog.length)return;let changed=false;
   const faces=new Map<string,TeamFontInfo>();for(const f of [...catalog].sort((a,b)=>Number(a.archived)-Number(b.archived))){const key=JSON.stringify([f.family,f.style,f.weight]);if(wanted.has(f.family)&&!faces.has(key))faces.set(key,f);}
   const queue=[...faces.values()];let at=0;
   await Promise.all(Array.from({length:Math.min(2,queue.length)},async()=>{while(at<queue.length&&!disposed){const f=queue[at++];if(loaded.has(f.id)||failed.has(f.id))continue;
    if(pending.has(f.id)){await pending.get(f.id);continue;}const request=(async()=>{try{const read=async()=>{const result=await api.request<FontContentResp>(`/font-media/${fileId}/${f.id}`,{signal:signal()});if(disposed)throw new Error('字体会话已关闭');const raw=atob(result.data),bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));if(bytes.length!==f.size||bytes.length>20*1024*1024)throw new Error('字体大小不一致');const digest=bytesToHex(sha256(bytes));if(digest!==f.sha256||digest!==result.sha256)throw new Error('字体校验失败');return bytes;};
     const bytes=await read();
     const face=new FontFace(f.family,bytes,{style:f.style,weight:String(f.weight)});await face.load();if(disposed)return;document.fonts.add(face);outlineSources.set(face,read);loaded.set(f.id,face);changed=true;
    }catch(error){if(signal().aborted)throw error;failed.add(f.id);changed=true;}})();pending.set(f.id,request);try{await request;}finally{pending.delete(f.id);}
   }}));if(!disposed&&changed&&typeof window!=='undefined')window.dispatchEvent(new Event('design-fonts-changed'));
 }
 return {
  failed:(family:string)=>!!catalog?.some(f=>f.family===family&&failed.has(f.id)),
  families:()=>[...new Set((catalog||[]).filter(f=>!f.archived).map(f=>f.family))],
  prepare:async(doc:DesignDocument)=>{await Promise.all([prepareBundledFonts(doc),catalog?.length===0?Promise.resolve():load(new Set(documentFonts(doc).keys()))]);},
  async ensure(family:string){for(const f of catalog||[])if(f.family===family)failed.delete(f.id);await load(new Set([family]));if((catalog||[]).some(f=>f.family===family&&failed.has(f.id)))throw new Error('团队字体加载失败，请重试');},
  dispose(){disposed=true;for(const face of loaded.values())document.fonts.delete(face);loaded.clear();}
 };
}
