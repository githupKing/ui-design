import {useLayoutEffect,useRef,useState} from 'react';
import type {GeneratedCode} from '@design/inspector';
import type {ImageCache} from '@design/shared-ui';
import {exportArchive} from '@design/renderer-konva';
import {download,safeFilename} from '../../editor/src/assets';
import styles from './snippet-download.module.css';

async function imagePNG(images:Pick<ImageCache,'load'>,id:string){
 const image=await images.load(id);
 if(!image)throw Error('图片已不可用');
 const canvas=document.createElement('canvas');
 try{
  canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;
  const ctx=canvas.getContext('2d');
  if(!ctx)throw Error('浏览器无法解码图片');
  ctx.drawImage(image,0,0);
  const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(Error('图片转码失败')),'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
 }finally{canvas.width=canvas.height=0;}
}

interface Props {
 snippet:GeneratedCode;
 platform:'Flutter'|'React';
 images:Pick<ImageCache,'load'>;
 render:(id:string)=>Promise<string>;
 current:()=>boolean;
 name:string;
}

export function SnippetDownload({snippet,platform,images,render,current,name}:Props){
 const [progress,setProgress]=useState<number>(),[message,setMessage]=useState('');
 const job=useRef<AbortController>();
 const count=snippet.assets.length;
 useLayoutEffect(()=>{
  setProgress(undefined);setMessage('');
  return ()=>{job.current?.abort();job.current=undefined;};
 },[snippet]);
 async function start(){
  if(job.current)return;
  const controller=new AbortController();job.current=controller;
  setProgress(0);setMessage('');
  const check=()=>{
   controller.signal.throwIfAborted();
   if(!current())throw Error('文档已变化，请重新打包');
  };
  try{
   check();
   if(count>254)throw Error('一次最多打包 254 个资源，请选择更小的容器');
   const flutter=platform==='Flutter',encoder=new TextEncoder();
   const files=[
    {name:flutter?'design_view.dart':'DesignView.tsx',body:encoder.encode(snippet.code)},
    {name:'README.txt',body:encoder.encode((flutter?
     '将 design_view.dart 放入 lib/，assets/ 放入项目根目录，在 pubspec.yaml 的 flutter 下声明资源。\n\nflutter:\n  assets:\n    - assets/\n':
     '将 DesignView.tsx 放入 src/，将 assets/ 放入 public/。片段使用相对路径，请根据页面路径调整资源前缀。\n')+
     '\n此包只含选中图层的静态片段和引用图片。字体与交互由接入项目提供。\n'+snippet.warnings.join('\n'))}
   ];
   let bytes=files.reduce((sum,file)=>sum+file.body.length,0);
   for(const asset of snippet.assets){
    check();
    try{
     const body=asset.source==='image'?await imagePNG(images,asset.id):
      Uint8Array.from(atob((await render(asset.id)).split(',')[1]),c=>c.charCodeAt(0));
     check();
     if(body.length<24||body[0]!==137||body[1]!==80||body[2]!==78||body[3]!==71)throw Error('未生成有效 PNG');
     if(body.length>50*1024*1024||(bytes+=body.length)>100*1024*1024)throw Error('单张上限 50 MB，总大小上限 100 MB');
     files.push({name:asset.path,body});setProgress(files.length-2);
    }catch(error){throw Error(asset.path+' · '+(error instanceof Error?error.message:'资源不可用'));}
    // Yield between raster jobs so large selections remain cancelable.
    if(files.length%4===0)await new Promise(resolve=>setTimeout(resolve,0));
   }
   check();
   download(exportArchive(files),safeFilename(name)+'-'+platform+'-片段依赖.zip');
   setMessage('已打包 '+count+' 个资源');
  }catch(error){
   if(!controller.signal.aborted)setMessage(error instanceof Error?error.message:'打包失败，请重试');
  }finally{
   if(job.current===controller){job.current=undefined;setProgress(undefined);}
  }
 }
 return <div className={styles.box}>
  <details><summary>引用资源 · {count}</summary>
   <div className={styles.files}>{snippet.assets.map(a=><div key={a.path}>{a.path}</div>)}</div>
  </details>
  <p>按 {platform} 片段的引用路径打包。整图切图请使用「导出」。</p>
  {progress===undefined?<button className={styles.action} onClick={start}>下载片段与资源 ZIP</button>:
   <button className={styles.action} onClick={()=>{job.current?.abort();setMessage('已取消打包');}}>取消打包 · {progress}/{count}</button>}
  {message&&<div role="status">{message}</div>}
 </div>;
}
