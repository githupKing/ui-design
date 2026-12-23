import {DecodedImages} from './decoded-images';
import {ImageRequests} from './image-requests';
export class ImageCache {
 private images:DecodedImages;private requests:ImageRequests;private disposed=false;
 constructor(fetchBlob:(id:string)=>Promise<Blob>){this.requests=new ImageRequests(fetchBlob);this.images=new DecodedImages(this.requests.load);}
 load=(id:string)=>this.images.load(id);
 dataURL=async(id:string):Promise<string>=>{if(this.disposed)throw Error('查看器已关闭');const blob=await this.requests.load(id);if(!['image/png','image/jpeg','image/webp'].includes(blob.type)||!blob.size||blob.size>5*1024*1024)throw Error('图片格式或大小无效');const result=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(Error('读取图片失败'));reader.readAsDataURL(blob);});if(this.disposed)throw Error('查看器已关闭');return result;};
 retain(ids:Set<string>){this.images.retain(ids);}
 dispose(){this.disposed=true;this.requests.dispose();this.images.dispose();}
}
