const IMAGE_EXT=/\.(?:png|jpe?g|webp|gif|bmp|avif|svg)(?:[?#]|$)/i;
export const clipboardImageLimit=5*1024*1024;

function decodeAttribute(value:string){return value.replace(/&(?:amp|quot|apos|lt|gt|#\d+|#x[\da-f]+);/gi,entity=>{
 const named:Record<string,string>={'&amp;':'&','&quot;':'"','&apos;':"'",'&lt;':'<','&gt;':'>'};
 if(named[entity.toLowerCase()])return named[entity.toLowerCase()];
 const n=entity[2].toLowerCase()==='x'?parseInt(entity.slice(3,-1),16):parseInt(entity.slice(2,-1),10);
 return n>0&&n<=0x10ffff?String.fromCodePoint(n):'';
});}

/** Read image references, never execute clipboard markup or fetch ordinary copied links. */
export function clipboardImageSources(plain:string,html='',uriList=''):string[]{
 if(html.length>8*1024*1024||plain.length>8*1024*1024)throw new Error('剪贴板图片不能超过 5 MB');
 const sources:string[]=[];
 const add=(raw:string,explicit=false)=>{
  const value=raw.trim();
  if(/^data:image\/(?:png|jpe?g|webp|gif|bmp|avif|svg\+xml)(?:;[^,]*)?,/i.test(value)){sources.push(value);return;}
  try{const url=new URL(value);if(['http:','https:','blob:'].includes(url.protocol)&&!url.username&&!url.password&&(explicit||IMAGE_EXT.test(url.pathname)))sources.push(url.href);}catch{/* Not an absolute image reference. */}
 };
 for(const tag of html.matchAll(/<img\b[^>]*>/gi)){
  const match=tag[0].match(/(?:^|\s)src\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
  if(match)add(decodeAttribute(match[1]??match[2]??match[3]),true);
 }
 if(!sources.length){add(plain);for(const line of uriList.split(/\r?\n/))if(line&&!line.startsWith('#'))add(line);}
 const unique=[...new Set(sources)];if(unique.length>20)throw new Error('一次最多粘贴 20 张图片');return unique;
}

/** Content signatures cover file-manager items that have no MIME type. */
export function rasterImageType(bytes:Uint8Array):string|undefined{
 if(bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71)return 'image/png';
 if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'image/jpeg';
 const text=String.fromCharCode(...bytes);
 if(text.slice(0,4)==='RIFF'&&text.slice(8,12)==='WEBP')return 'image/webp';
 if(/^GIF8[79]a/.test(text))return 'image/gif';
 if(text.startsWith('BM'))return 'image/bmp';
 if(text.slice(4,8)==='ftyp'&&/avif|avis/.test(text.slice(8)))return 'image/avif';
}

export function isClipboardImage(file:Pick<File,'name'|'type'>){return file.type.startsWith('image/')||IMAGE_EXT.test(file.name);}

export async function clipboardImageFile(source:string,fetcher:typeof fetch=fetch):Promise<File>{
 const url=new URL(source);if(!['http:','https:','data:','blob:'].includes(url.protocol)||url.username||url.password)throw new Error('图片地址不受支持');
 let response:Response;
 try{response=await fetcher(source,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(12000)});}catch{throw new Error('无法读取这张网页图片，请使用“复制图片”或截图后粘贴');}
 if(!response.ok)throw new Error('图片读取失败，请复制图片本身或截图后粘贴');
 if(Number(response.headers.get('content-length'))>clipboardImageLimit){await response.body?.cancel();throw new Error('图片不能超过 5 MB');}
 const reader=response.body?.getReader(),chunks:Uint8Array<ArrayBuffer>[]=[];let size=0;
 if(reader)try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>clipboardImageLimit){await reader.cancel();throw new Error('图片不能超过 5 MB');}chunks.push(new Uint8Array(value));}}finally{reader.releaseLock();}
 if(!size)throw new Error('剪贴板图片为空');
 const type=(response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase(),blob=new Blob(chunks,{type});
 const name=/^https?:$/.test(url.protocol)?decodeURIComponent(url.pathname.split('/').pop()||'粘贴的图片'):'粘贴的图片';
 return new File([blob],name.slice(0,120),{type});
}
