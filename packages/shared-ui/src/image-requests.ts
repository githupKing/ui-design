/** Share pending downloads across canvas decoding and SVG/export previews.
 * Instances belong to one authorized asset scope; settled blobs are not retained. */
export class ImageRequests {
 private pending=new Map<string,Promise<Blob>>();private disposed=false;
 constructor(private fetchBlob:(id:string)=>Promise<Blob>){}
 load=(id:string):Promise<Blob>=>{
  if(this.disposed)return Promise.reject(new Error('图片资源已关闭'));
  const existing=this.pending.get(id);if(existing)return existing;
  const request=Promise.resolve().then(()=>{if(this.disposed)throw new Error('图片资源已关闭');return this.fetchBlob(id);}).then(blob=>{if(this.disposed)throw new Error('图片资源已关闭');return blob;});
  this.pending.set(id,request);const clear=()=>{if(this.pending.get(id)===request)this.pending.delete(id);};void request.then(clear,clear);return request;
 };
 dispose(){this.disposed=true;this.pending.clear();}
}
