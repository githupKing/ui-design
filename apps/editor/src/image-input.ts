import {clipboardImageLimit,rasterImageType} from '../../../packages/editor-core/src/clipboard-images';
import {checkImage} from './assets';

/** Normalize pasted bitmap formats to the existing portable/cloud asset formats. */
export async function normalizeImage(file:File):Promise<File>{
 if(!file.size||file.size>clipboardImageLimit)throw new Error('请选择不超过 5 MB 的图片');
 const type=rasterImageType(new Uint8Array(await file.slice(0,64).arrayBuffer()));
 if(!type)throw new Error('无法识别图片，请复制图片本身，或转换为 PNG、JPEG、WebP 后插入');
 if(['image/png','image/jpeg','image/webp'].includes(type))return new File([file],file.name,{type});
 const url=URL.createObjectURL(new Blob([file],{type})),image=new Image();
 try{
  image.src=url;await image.decode();
  if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth*image.naturalHeight>20_000_000)throw new Error('图片不能超过 2000 万像素');
  const canvas=document.createElement('canvas');canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;
  const context=canvas.getContext('2d');if(!context)throw new Error('无法处理这张图片');
  context.drawImage(image,0,0);
  const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error('图片转换失败')),'image/png'));
  canvas.width=canvas.height=0;await checkImage(blob);
  return new File([blob],file.name.replace(/\.[^.]+$/,'')+'.png',{type:'image/png'});
 }finally{URL.revokeObjectURL(url);}
}
