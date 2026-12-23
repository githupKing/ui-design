import {useEffect,useRef,useState} from 'react';
import {imageFilter,coverCrop,zoomCrop,zoomCropAt,type DesignNode,type ImageCrop} from '@design/document';
import type {LocalAssets} from './assets';
import {Modal} from './Modal';
import styles from './image-crop.module.css';

export function ImageCropDialog({node,assets,close,apply}:{node:DesignNode;assets:LocalAssets;close:()=>void;apply:(crop:ImageCrop)=>void}){
 const [image,setImage]=useState<HTMLImageElement>(),[crop,setCrop]=useState<ImageCrop>(),[error,setError]=useState('');
 const [viewport,setViewport]=useState(()=>({width:window.innerWidth,height:window.innerHeight}));
 const canvas=useRef<HTMLCanvasElement>(null),drag=useRef<{id:number;x:number;y:number;crop:ImageCrop}>();
 const ratio=Math.min(Math.max(40,Math.min(560,viewport.width-160))/Math.max(1,node.width),Math.max(80,Math.min(280,viewport.height-440))/Math.max(1,node.height)),width=Math.max(1,node.width*ratio),height=Math.max(1,node.height*ratio);
 useEffect(()=>{const resize=()=>setViewport({width:window.innerWidth,height:window.innerHeight});window.addEventListener('resize',resize);return()=>window.removeEventListener('resize',resize);},[]);
 useEffect(()=>{let active=true;void assets.load(node.assetId!).then(img=>{if(active){setImage(img);setCrop(node.imageCrop||coverCrop(img.naturalWidth,img.naturalHeight,node.width,node.height));}}).catch(()=>{if(active)setError('图片加载失败，请关闭后重试');});return()=>{active=false;};},[node,assets]);
 useEffect(()=>{if(!image||!crop||!canvas.current)return;const c=canvas.current,dpr=Math.min(2,window.devicePixelRatio||1);c.width=Math.max(1,Math.round(width*dpr));c.height=Math.max(1,Math.round(height*dpr));const ctx=c.getContext('2d')!;ctx.clearRect(0,0,c.width,c.height);ctx.filter=imageFilter(node);ctx.drawImage(image,crop.x*image.naturalWidth,crop.y*image.naturalHeight,crop.width*image.naturalWidth,crop.height*image.naturalHeight,0,0,c.width,c.height);},[image,crop,width,height]);
 const base=image?coverCrop(image.naturalWidth,image.naturalHeight,node.width,node.height):undefined,zoom=base&&crop?base.width/crop.width:1;
 useEffect(()=>{
  const el=canvas.current;if(!el||!image)return;
  const initial=coverCrop(image.naturalWidth,image.naturalHeight,node.width,node.height);
  function wheel(e:WheelEvent){
   e.preventDefault();
   const box=el!.getBoundingClientRect();
   const factor=Math.exp(-e.deltaY*(e.deltaMode===0?.002:.04));
   setCrop(from=>from&&zoomCropAt(initial,from,initial.width/from.width*factor,
    {x:(e.clientX-box.left)/box.width,y:(e.clientY-box.top)/box.height}));
  }
  el.focus({preventScroll:true});el.addEventListener('wheel',wheel,{passive:false});
  return()=>el.removeEventListener('wheel',wheel);
 },[image,node]);
 function confirm(){
  if(!crop)return;
  try{apply(crop);}catch(e){setError(e instanceof Error?e.message:'裁剪失败');}
 }
 const pan=(dx:number,dy:number,from=crop)=>{if(from)setCrop({...from,x:Math.max(0,Math.min(1-from.width,from.x-dx*from.width/width)),y:Math.max(0,Math.min(1-from.height,from.y-dy*from.height/height))});};
 return <Modal label="自由裁剪图片" close={close}>
  <header><div><h2>自由裁剪</h2><p>拖动调整位置，滚轮缩放。按 Enter 应用，Esc 取消。</p></div><button aria-label="关闭图片裁剪" onClick={close}>×</button></header>
  <div className={styles.stage}>
   <div className={styles.window} style={{width,height,borderRadius:Math.min(node.paint.radius,node.width/2,node.height/2)*ratio}}>
    <canvas ref={canvas} role="img" aria-label="裁剪预览，可拖动或使用方向键调整" tabIndex={0} style={{width,height}} onPointerDown={e=>{if(!crop||e.button!==0)return;e.currentTarget.focus();e.currentTarget.setPointerCapture(e.pointerId);drag.current={id:e.pointerId,x:e.clientX,y:e.clientY,crop};e.preventDefault();}} onPointerMove={e=>{const d=drag.current;if(d?.id===e.pointerId)pan(e.clientX-d.x,e.clientY-d.y,d.crop);}} onPointerUp={e=>{if(drag.current?.id===e.pointerId)drag.current=undefined;}} onPointerCancel={()=>{drag.current=undefined;}} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();confirm();return;}const step=e.shiftKey?10:1;if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();pan(e.key==='ArrowLeft'?-step:e.key==='ArrowRight'?step:0,e.key==='ArrowUp'?-step:e.key==='ArrowDown'?step:0);}}}/>
    {image?<div className={styles.grid} aria-hidden="true"/>:<span className={styles.loading}>正在加载原图…</span>}
   </div>
  </div>
  <div className={styles.controls}><label htmlFor="crop-zoom">图片缩放</label><input id="crop-zoom" aria-label="图片缩放" type="range" min={100} max={2000} step={1} value={Math.round(zoom*100)} disabled={!crop} onChange={e=>{if(base&&crop)setCrop(zoomCrop(base,Number(e.target.value)/100,{x:crop.x+crop.width/2,y:crop.y+crop.height/2}));}}/><output>{Math.round(zoom*100)}%</output></div>
  <p className={styles.note}>{image?`原图 ${image.naturalWidth} × ${image.naturalHeight} · 图层 ${Math.round(node.width)} × ${Math.round(node.height)}`:'原图加载后即可裁剪'}。裁剪保留原图，应用后可撤销。</p>
  {error&&<p role="alert" className={styles.error}>{error}</p>}
  <footer className={styles.actions}><button disabled={!base} onClick={()=>{if(base)setCrop(base);}}>重置居中</button><span/><button onClick={close}>取消</button><button className={styles.primary} disabled={!crop} onClick={confirm}>应用裁剪</button></footer>
 </Modal>;
}
