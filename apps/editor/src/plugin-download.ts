// Runs in the opaque UI, never in the editor. Capture local blobs before the
// plugin revokes their URLs. The editor still requires a separate user click.
function captureDownload(){
 const blobs=new Map<string,Blob>();
 const create=URL.createObjectURL.bind(URL),revoke=URL.revokeObjectURL.bind(URL);
 URL.createObjectURL=value=>{
   const url=create(value);
   if(value instanceof Blob)blobs.set(url,value);
   return url;
 };
 URL.revokeObjectURL=url=>{blobs.delete(url);revoke(url);};
 document.addEventListener('click',e=>{
   const a=e.target instanceof Element?e.target.closest('a[download]'):null;
   if(!(a instanceof HTMLAnchorElement))return;
   const blob=blobs.get(a.href);
   if(!blob)return;
   e.preventDefault();
   parent.postMessage({__jiezhouDownload:{name:a.download,blob}},'*');
 },true);
}
export const downloadScript='<script>('+captureDownload.toString()+')()</script>';

export async function pluginDownload(value:unknown){
 const {name,blob}=value as {name?:unknown;blob?:unknown}||{};
 if(!(blob instanceof Blob)||!blob.size||blob.size>8*1024*1024)throw Error('仅支持下载 8 MB 以内的图片');
 const bytes=new Uint8Array(await blob.slice(0,12).arrayBuffer());
 const starts=(...prefix:number[])=>prefix.every((b,i)=>b===bytes[i]);
 const type=starts(0,0,1,0)&&bytes[4]&&blob.size>=22?'ico':
   starts(137,80,78,71,13,10,26,10)?'png':starts(255,216,255)?'jpg':
   starts(82,73,70,70)&&String.fromCharCode(...bytes.slice(8))==='WEBP'?'webp':null;
 if(!type)throw Error('仅支持下载 ICO、PNG、JPG 或 WebP 图片');
 const base=(typeof name==='string'?name:'').replace(/\.[^.]*$/,'').replace(/[^\p{L}\p{N}_ -]/gu,'').trim().slice(0,80);
 return {name:(base||'image')+'.'+type,blob:blob.slice(0,blob.size,'application/octet-stream')};
}
export function savePluginImage(file:{name:string;blob:Blob}){
 const url=URL.createObjectURL(file.blob);
 const a=document.createElement('a');
 a.download=file.name;a.href=url;document.body.append(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),30000);
}
