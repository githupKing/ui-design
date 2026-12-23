import {DecodedImages} from '../../../packages/shared-ui/src/decoded-images';
import {ImageRequests} from '../../../packages/shared-ui/src/image-requests';
import { assertDocument, type DesignDocument } from '@design/document';
import { DraftRepository, newUUID } from '@design/editor-core';
import {packNativeFile,unpackNativeFile} from '../../../packages/editor-core/src/native-file';

const MAX_IMAGE=5*1024*1024,MAX_FILE=50*1024*1024;
const imageTypes=new Set(['image/png','image/jpeg','image/webp']);
export interface RemoteAssets {load(id:string):Promise<Blob>;upload(blob:Blob):Promise<string>;dispose():void}
export async function checkImage(blob:Blob){
  if(!imageTypes.has(blob.type)||blob.size>MAX_IMAGE||blob.size===0)throw new Error('请选择不超过 5 MB 的 PNG、JPEG 或 WebP 图片');
  const h=new Uint8Array(await blob.slice(0,12).arrayBuffer());
  const valid=blob.type==='image/png'?h[0]===137&&h[1]===80&&h[2]===78&&h[3]===71:blob.type==='image/jpeg'?h[0]===255&&h[1]===216&&h[2]===255:String.fromCharCode(...h.slice(0,4))==='RIFF'&&String.fromCharCode(...h.slice(8,12))==='WEBP';
  if(!valid)throw new Error('图片内容与文件格式不一致');
}
export class LocalAssets {
  private requests=new ImageRequests(id=>this.readBlob(id));
  private cache=new DecodedImages(id=>this.blob(id));
  private disposed=false;
  constructor(private repository:DraftRepository,private scope:string,private remote?:RemoteAssets,private knownRemote=new Set<string>()){}
  get clipboardScope(){return this.scope;}
  private blob=(id:string)=>this.requests.load(id);
  private async readBlob(id:string){let blob=await this.repository.getAsset(this.scope,id);if(this.disposed)throw new Error('图片资源已关闭');if(!blob&&this.remote){blob=await this.remote.load(id);await checkImage(blob);if(this.disposed)throw new Error('图片资源已关闭');await this.repository.putAsset(this.scope,id,blob);}if(!blob)throw new DOMException('找不到图片资源','NotFoundError');return blob;}
  async prepare(scene:DesignDocument){
    if(!this.remote)return scene;
    const remap=new Map<string,string>();
    for(const node of Object.values(scene.nodes)){if(!node.assetId||remap.has(node.assetId)||this.knownRemote.has(node.assetId))continue;const id=node.assetId;
      let remoteId=await this.repository.assetLink(this.scope,id);
      if(!remoteId){const blob=await this.blob(id);remoteId=await this.remote.upload(blob);await this.repository.putAsset(this.scope,remoteId,blob);await this.repository.linkAsset(this.scope,id,remoteId);}
      this.knownRemote.add(remoteId);remap.set(id,remoteId);
    }
    if(!remap.size)return scene;
    // Published assets dominate normal saves. Copy only layers whose local ids changed.
    const nodes={...scene.nodes};
    for(const node of Object.values(scene.nodes)){
      const remoteId=node.assetId&&remap.get(node.assetId);
      if(remoteId&&remoteId!==node.assetId)nodes[node.id]={...node,assetId:remoteId};
    }
    return {...scene,nodes};
  }
  private async decode(blob:Blob){await checkImage(blob);return this.cache.validate(blob);}
  async original(id:string){const blob=await this.blob(id);await checkImage(blob);return blob;}
  load=(id:string)=>this.cache.load(id);
  async add(blob:Blob){const image=await this.decode(blob),id=newUUID();await this.repository.putAsset(this.scope,id,blob);this.cache.remember(id,image);return {id,width:image.naturalWidth,height:image.naturalHeight};}
  async dataURL(id:string):Promise<string>{
    const blob=await this.blob(id);
    await checkImage(blob);
    return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob);});
  }
  async portable(scene:DesignDocument,title:string):Promise<Blob>{
    const ids=[...new Set(Object.values(scene.nodes).flatMap(n=>n.assetId?[n.assetId]:[]))];
    const assets=[];
    for(const id of ids){const blob=await this.blob(id);
      const data=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob);});
      assets.push({id,type:blob.type,data});
    }
    const output=new Blob([JSON.stringify({format:'design-workbench-local',version:1,title,scene,assets})],{type:'application/json'});
    if(output.size>MAX_FILE)throw new Error('源文件超过 50 MB，请减少图片后导出');return output;
  }
  async native(scene:DesignDocument,title:string,preview?:Uint8Array):Promise<Blob>{
    const ids=[...new Set(Object.values(scene.nodes).flatMap(n=>n.assetId?[n.assetId]:[]))],items=[];let total=0;
    for(const id of ids){const blob=await this.blob(id);await checkImage(blob);total+=blob.size;if(total>MAX_FILE)throw new Error('源文件不能超过 50 MB');items.push({id,type:blob.type,bytes:new Uint8Array(await blob.arrayBuffer())});}
    return packNativeFile(scene,title,items,preview);
  }
  async importNative(file:File){
    if(file.size>MAX_FILE)throw new Error('源文件不能超过 50 MB');
    const imported=unpackNativeFile(new Uint8Array(await file.arrayBuffer()));
    const blobs=new Map(imported.assets.map(a=>[a.id,new Blob([new Uint8Array(a.bytes)],{type:a.type})]));
    return this.hydrateImported(imported.title,imported.scene,blobs);
  }
  async import(file:File){
    if(file.size>MAX_FILE)throw new Error('源文件不能超过 50 MB');
    const parsed:unknown=JSON.parse(await file.text());
    if(!parsed||typeof parsed!=='object')throw new Error('无效的设计源文件');
    const value=parsed as Record<string,unknown>;
    if(value.format!=='design-workbench-local'||value.version!==1||typeof value.title!=='string'||value.title.length>120||!Array.isArray(value.assets)||value.assets.length>256)throw new Error('请选择当前编辑器导出的 .design.json 文件');
    assertDocument(value.scene);const scene=structuredClone(value.scene);
    const blobs=new Map<string,Blob>();
    for(const item of value.assets){if(!item||typeof item.id!=='string'||typeof item.data!=='string'||typeof item.type!=='string'||item.data.length>MAX_IMAGE*1.34+8||blobs.has(item.id))throw new Error('图片资源格式错误');
      const bytes=Uint8Array.from(atob(item.data),(char:string)=>char.charCodeAt(0));const blob=new Blob([bytes],{type:item.type});await checkImage(blob);blobs.set(item.id,blob);
    }
    return this.hydrateImported(value.title,scene,blobs);
  }
  private async hydrateImported(title:string,scene:DesignDocument,blobs:Map<string,Blob>){
    for(const node of Object.values(scene.nodes)){delete node.developmentAssignee;delete node.developmentRevision;}
    const required=[...new Set(Object.values(scene.nodes).flatMap(n=>n.assetId?[n.assetId]:[]))];
    if(required.some(id=>!blobs.has(id)))throw new Error('源文件缺少图片资源');
    // Validate/store sequentially; do not retain every decoded bitmap during imports.
    // The document is changed only after every resource has been accepted.
    const remap=new Map<string,string>();for(const old of required){const blob=blobs.get(old)!,image=await this.decode(blob),id=newUUID();await this.repository.putAsset(this.scope,id,blob);this.cache.remember(id,image);remap.set(old,id);}
    Object.values(scene.nodes).forEach(n=>{if(n.assetId)n.assetId=remap.get(n.assetId)!;});
    return {title:title.trim()||'未命名设计',scene};
  }
  dispose(){this.disposed=true;this.remote?.dispose();this.requests.dispose();this.cache.dispose();}
}
export function download(value:Blob|string,name:string){
  const blob=typeof value==='string'?new Blob([Uint8Array.from(atob(value.split(',')[1]),c=>c.charCodeAt(0))],{type:'image/png'}):value;
  const url=URL.createObjectURL(blob);downloadURL(url,name);setTimeout(()=>URL.revokeObjectURL(url),60000);
}
export const safeFilename=(name:string)=>name.replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').slice(0,80)||'未命名设计';

export function downloadURL(url:string,name:string){const a=document.createElement('a');a.href=url;a.download=name;a.hidden=true;document.body.appendChild(a);a.click();a.remove();}
