import {assertDocument,type DesignDocument} from '@design/document';

const MAX_FILE=50*1024*1024,MAX_IMAGE=5*1024*1024,MAX_ENTRIES=259;
const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
const crcTable=Uint32Array.from({length:256},(_,i)=>{let n=i;for(let bit=0;bit<8;bit++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
function crc32(bytes:Uint8Array){let crc=0xffffffff;for(const byte of bytes)crc=crcTable[(crc^byte)&255]^(crc>>>8);return (crc^0xffffffff)>>>0;}
function invalid(message='文件包已损坏或包含不支持的内容'):never{throw new Error(message);}
export interface NativeAsset{id:string;type:string;bytes:Uint8Array}
export interface NativeDesignFile{title:string;scene:DesignDocument;assets:NativeAsset[];preview?:Uint8Array;createdAt:string}
type Manifest={format:'design-workbench';version:1;title:string;createdAt:string;document:'document.json';preview?:'preview.png';assets:{id:string;path:string;type:string;size:number}[]};

// A deliberately bounded ZIP/STORE subset. Images are already compressed; no
// extraction to disk, arbitrary paths, ZIP64, encryption or inflation is needed.
export function writeNativeArchive(files:Map<string,Uint8Array>):Blob{
 if(!files.size||files.size>MAX_ENTRIES)invalid('源文件最多包含 256 张图片');
 const local:BlobPart[]=[],central:BlobPart[]=[];let offset=0,size=0;
 for(const [name,body] of files){
  if(!/^[A-Za-z0-9_.-]{1,100}$/.test(name)||name==='.'||name==='..')invalid('文件包条目名称无效');
  const filename=encoder.encode(name),crc=crc32(body),a=new Uint8Array(30),b=new Uint8Array(46),av=new DataView(a.buffer),bv=new DataView(b.buffer);
  av.setUint32(0,0x04034b50,true);av.setUint16(4,20,true);av.setUint16(6,0x800,true);av.setUint16(12,33,true);av.setUint32(14,crc,true);av.setUint32(18,body.length,true);av.setUint32(22,body.length,true);av.setUint16(26,filename.length,true);
  bv.setUint32(0,0x02014b50,true);bv.setUint16(4,20,true);bv.setUint16(6,20,true);bv.setUint16(8,0x800,true);bv.setUint16(14,33,true);bv.setUint32(16,crc,true);bv.setUint32(20,body.length,true);bv.setUint32(24,body.length,true);bv.setUint16(28,filename.length,true);bv.setUint32(42,offset,true);
  local.push(a,filename,body);central.push(b,filename);offset+=a.length+filename.length+body.length;size+=b.length+filename.length;
  if(offset+size+22>MAX_FILE)invalid('源文件不能超过 50 MB');
 }
 const end=new Uint8Array(22),v=new DataView(end.buffer);v.setUint32(0,0x06054b50,true);v.setUint16(8,files.size,true);v.setUint16(10,files.size,true);v.setUint32(12,size,true);v.setUint32(16,offset,true);
 return new Blob([...local,...central,end],{type:'application/vnd.design-workbench+zip'});
}
export function readNativeArchive(bytes:Uint8Array):Map<string,Uint8Array>{
 if(bytes.length<22||bytes.length>MAX_FILE)invalid('源文件为空或超过 50 MB');
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),end=bytes.length-22;
 if(view.getUint32(end,true)!==0x06054b50||view.getUint16(end+4,true)!==0||view.getUint16(end+6,true)!==0||view.getUint16(end+20,true)!==0)invalid();
 const count=view.getUint16(end+10,true),size=view.getUint32(end+12,true),offset=view.getUint32(end+16,true);
 if(!count||count>MAX_ENTRIES||view.getUint16(end+8,true)!==count||offset+size!==end)invalid();
 let central=offset,localEnd=0;const files=new Map<string,Uint8Array>();
 for(let i=0;i<count;i++){
  if(central+46>end||view.getUint32(central,true)!==0x02014b50)invalid();
  const flags=view.getUint16(central+8,true),method=view.getUint16(central+10,true),crc=view.getUint32(central+16,true),compressed=view.getUint32(central+20,true),length=view.getUint32(central+24,true),namesize=view.getUint16(central+28,true),start=view.getUint32(central+42,true);
  if(flags!==0x800||method!==0||compressed!==length||view.getUint16(central+30,true)!==0||view.getUint16(central+32,true)!==0||view.getUint16(central+34,true)!==0||view.getUint32(central+38,true)!==0||namesize<1||namesize>100||central+46+namesize>end||start!==localEnd||start+30+namesize+length>offset)invalid();
  const name=decoder.decode(bytes.subarray(central+46,central+46+namesize));
  if(!/^[A-Za-z0-9_.-]{1,100}$/.test(name)||name==='.'||name==='..'||files.has(name))invalid();
  if(view.getUint32(start,true)!==0x04034b50||view.getUint16(start+6,true)!==flags||view.getUint16(start+8,true)!==method||view.getUint32(start+14,true)!==crc||view.getUint32(start+18,true)!==length||view.getUint32(start+22,true)!==length||view.getUint16(start+26,true)!==namesize||view.getUint16(start+28,true)!==0||decoder.decode(bytes.subarray(start+30,start+30+namesize))!==name)invalid();
  const body=bytes.subarray(start+30+namesize,start+30+namesize+length);if(crc32(body)!==crc)invalid('源文件完整性校验失败，请重新导出或重新传输文件');
  files.set(name,body);central+=46+namesize;localEnd=start+30+namesize+length;
 }
 if(central!==end||localEnd!==offset)invalid();return files;
}
export function validateNativeImage(asset:NativeAsset){
 const b=asset.bytes;
 if(!b.length||b.length>MAX_IMAGE)invalid('单张图片不能超过 5 MB');
 const png=asset.type==='image/png'&&[137,80,78,71,13,10,26,10].every((n,i)=>b[i]===n);
 const jpeg=asset.type==='image/jpeg'&&b[0]===255&&b[1]===216&&b[2]===255;
 const webp=asset.type==='image/webp'&&String.fromCharCode(...b.slice(0,4))==='RIFF'&&String.fromCharCode(...b.slice(8,12))==='WEBP';
 if(!png&&!jpeg&&!webp)invalid('图片资源内容与格式不符，仅支持 PNG、JPEG 和 WebP');
}
function requiredAssets(scene:DesignDocument){return new Set(Object.values(scene.nodes).flatMap(n=>n.assetId?[n.assetId]:[]));}
export function packNativeFile(scene:DesignDocument,title:string,assets:NativeAsset[],preview?:Uint8Array):Blob{
 assertDocument(scene);title=title.trim()||'未命名设计';if(title.length>120||assets.length>256)invalid('文件名过长或图片超过 256 张');
 const required=requiredAssets(scene),ids=new Set<string>(),files=new Map<string,Uint8Array>();
 const manifest:Manifest={format:'design-workbench',version:1,title,createdAt:new Date().toISOString(),document:'document.json',assets:[]};
 files.set('document.json',encoder.encode(JSON.stringify(scene)));
 assets.forEach((asset,i)=>{if(!required.has(asset.id)||ids.has(asset.id))invalid('源文件包含多余或重复的图片');ids.add(asset.id);validateNativeImage(asset);const path=`asset-${String(i+1).padStart(4,'0')}.${asset.type==='image/jpeg'?'jpg':asset.type==='image/webp'?'webp':'png'}`;files.set(path,asset.bytes);manifest.assets.push({id:asset.id,path,type:asset.type,size:asset.bytes.length});});
 if(ids.size!==required.size)invalid('源文件缺少图片资源，无法生成完整副本');
 if(preview){validateNativeImage({id:'preview',type:'image/png',bytes:preview});if(preview.length>1024*1024)invalid('预览图过大');manifest.preview='preview.png';files.set('preview.png',preview);}
 files.set('manifest.json',encoder.encode(JSON.stringify(manifest)));return writeNativeArchive(files);
}
export function unpackNativeFile(bytes:Uint8Array):NativeDesignFile{
 const files=readNativeArchive(bytes),meta=files.get('manifest.json'),document=files.get('document.json');
 if(!meta||meta.length>128*1024||!document||document.length>5*1024*1024)invalid('文件包缺少有效的清单或设计文档');
 let value:unknown;try{value=JSON.parse(decoder.decode(meta));}catch{invalid('源文件清单无法读取');}
 if(!value||typeof value!=='object')invalid();const m=value as Manifest;
 if(m.format!=='design-workbench')invalid('请选择本软件导出的 .design 源文件');
 if(m.version!==1)invalid('此源文件版本暂不支持，请更新编辑器后重试');
 if(typeof m.title!=='string'||m.title.length>120||typeof m.createdAt!=='string'||!Number.isFinite(Date.parse(m.createdAt))||m.document!=='document.json'||m.preview!==undefined&&m.preview!=='preview.png'||!Array.isArray(m.assets)||m.assets.length>256)invalid();
 let scene:unknown;try{scene=JSON.parse(decoder.decode(document));}catch{invalid('设计文档无法读取');}assertDocument(scene);
 const required=requiredAssets(scene),ids=new Set<string>(),paths=new Set<string>(['manifest.json','document.json']),assets:NativeAsset[]=[];
 for(const a of m.assets){
  if(!a||typeof a.id!=='string'||!required.has(a.id)||ids.has(a.id)||typeof a.path!=='string'||!/^asset-\d{4}\.(png|jpg|webp)$/.test(a.path)||paths.has(a.path))invalid();
  const body=files.get(a.path);if(!body||!Number.isSafeInteger(a.size)||a.size!==body.length)invalid('文件包的图片资源不完整');
  const asset={id:a.id,type:a.type,bytes:body};validateNativeImage(asset);ids.add(a.id);paths.add(a.path);assets.push(asset);
 }
 if(ids.size!==required.size)invalid('源文件缺少引用的图片资源');
 const preview=m.preview?files.get(m.preview):undefined;if(m.preview){if(!preview||preview.length>1024*1024)invalid('源文件缺少有效预览图');validateNativeImage({id:'preview',type:'image/png',bytes:preview});paths.add(m.preview);}
 if(paths.size!==files.size)invalid('源文件包含清单之外的内容');
 return {title:m.title.trim()||'未命名设计',scene,assets,preview,createdAt:m.createdAt};
}
