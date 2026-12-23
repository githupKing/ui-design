// An already decoded canvas image keeps working after its decode URL is revoked.
// SVG <image> performs a new fetch, so the preview needs its own lifetime.
const sources=new WeakMap<HTMLImageElement,Blob>();

export class PreviewImageURLs {
 private urls=new Map<Blob,{url:string;revision:number}>();
 private revision=0;
 // Release only after React replaces the SVG. A newer snapshot can already
 // have requested URLs while an older snapshot is still waiting to commit.
 beginSnapshot(){
  const revision=++this.revision;
  return ()=>{
   for(const [blob,entry] of this.urls)if(entry.revision<revision){
    URL.revokeObjectURL(entry.url);
    this.urls.delete(blob);
   }
  };
 }
 source=(image:HTMLImageElement):string=>{
  const blob=sources.get(image);
  if(!blob)return image.src;
  let entry=this.urls.get(blob);
  if(!entry){
   entry={url:URL.createObjectURL(blob),revision:this.revision};
   this.urls.set(blob,entry);
  }else entry.revision=this.revision;
  return entry.url;
 };
 dispose(){
  for(const {url} of this.urls.values())URL.revokeObjectURL(url);
  this.urls.clear();
 }
}

/** LRU owns only cached references. Eviction never clears an image still used by a live canvas. */
export class DecodedImages {
 private ready=new Map<string,{image:HTMLImageElement;bytes:number}>();private pending=new Map<string,Promise<HTMLImageElement>>();private bytes=0;private disposed=false;
 constructor(private fetchBlob:(id:string)=>Promise<Blob>,private budget=64*1024*1024){}
 private async decode(blob:Blob){
  if(this.disposed)throw Error('图片缓存已关闭');if(!['image/png','image/jpeg','image/webp'].includes(blob.type)||!blob.size||blob.size>5*1024*1024)throw Error('图片格式或大小无效');
  const url=URL.createObjectURL(blob),image=new Image();image.src=url;
  try{
   await image.decode();
   if(this.disposed)throw Error('图片缓存已关闭');
   if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth*image.naturalHeight>20_000_000)throw Error('图片不能超过 2000 万像素');
   sources.set(image,blob);
   return image;
  }finally{URL.revokeObjectURL(url);}
 }
 async validate(blob:Blob){return this.decode(blob);}
 remember(id:string,image:HTMLImageElement){if(this.disposed)return;this.remove(id);const bytes=image.naturalWidth*image.naturalHeight*4;if(bytes>this.budget)return;while(this.bytes+bytes>this.budget&&this.ready.size)this.remove(this.ready.keys().next().value!);this.ready.set(id,{image,bytes});this.bytes+=bytes;}
 private remove(id:string){const old=this.ready.get(id);if(old)this.bytes-=old.bytes;this.ready.delete(id);}
 load=(id:string):Promise<HTMLImageElement>=>{if(this.disposed)return Promise.reject(Error('图片缓存已关闭'));const cached=this.ready.get(id);if(cached){this.ready.delete(id);this.ready.set(id,cached);return Promise.resolve(cached.image);}let loading=this.pending.get(id);if(!loading){loading=this.fetchBlob(id).then(blob=>this.decode(blob)).then(image=>{if(this.pending.get(id)===loading)this.remember(id,image);return image;}).finally(()=>{if(this.pending.get(id)===loading)this.pending.delete(id);});this.pending.set(id,loading);}return loading;};
 retain(ids:Set<string>){
  for(const id of this.ready.keys())if(!ids.has(id))this.remove(id);
  for(const id of this.pending.keys())if(!ids.has(id))this.pending.delete(id);
 }
 get stats(){return {bytes:this.bytes,entries:this.ready.size,pending:this.pending.size};}
 dispose(){this.disposed=true;this.ready.clear();this.pending.clear();this.bytes=0;}
}
