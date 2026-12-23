import {rgbaPNG} from './effect-pixels';
import type {Fill} from '@design/document';
type Gradient=Exclude<Fill,{type:'solid'}>;
const cache=new Map<string,AngularRaster>();
export interface AngularRaster {width:number;height:number;pixels:Uint8ClampedArray;url?:string;canvas?:HTMLCanvasElement}
/** One bounded, premultiplied-alpha texture is shared by Canvas and standalone SVG. */
export function angularRaster(width:number,height:number,fill:Gradient):AngularRaster {
 const ratio=Math.min(2,2048/Math.max(1,width,height),Math.sqrt(1_048_576/Math.max(1,width*height))),w=Math.max(1,Math.ceil(width*ratio)),h=Math.max(1,Math.ceil(height*ratio)),key=JSON.stringify([w,h,fill]);
 const old=cache.get(key);if(old){cache.delete(key);cache.set(key,old);return old;}
 const stops=fill.stops.map(s=>({offset:s.offset,rgba:[1,3,5,7].map(i=>parseInt(s.color.slice(i,i+2),16))})),pixels=new Uint8ClampedArray(w*h*4),radians=fill.angle*Math.PI/180;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const a=Math.atan2((y+.5)/h*height-fill.center[1]*height,(x+.5)/w*width-fill.center[0]*width)-radians,t=((a/(Math.PI*2))%1+1)%1;
  let j=stops.findIndex(s=>s.offset>t);if(j<0)j=stops.length;
  const lo=stops[Math.max(0,j-1)],hi=stops[Math.min(stops.length-1,j)],f=hi.offset>lo.offset?Math.max(0,Math.min(1,(t-lo.offset)/(hi.offset-lo.offset))):0,alpha=lo.rgba[3]*(1-f)+hi.rgba[3]*f,i=(y*w+x)*4;
  for(let c=0;c<3;c++)pixels[i+c]=alpha?(lo.rgba[c]*lo.rgba[3]*(1-f)+hi.rgba[c]*hi.rgba[3]*f)/alpha:0;pixels[i+3]=alpha;
 }
 const result={width:w,height:h,pixels};cache.set(key,result);while(cache.size>8||cache.size>1&&[...cache.values()].reduce((s,r)=>s+r.width*r.height,0)>2_097_152)cache.delete(cache.keys().next().value!);return result;
}
export function angularCanvas(width:number,height:number,fill:Gradient){const raster=angularRaster(width,height,fill);if(!raster.canvas){const c=document.createElement('canvas');c.width=raster.width;c.height=raster.height;c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(raster.pixels),c.width,c.height),0,0);raster.canvas=c;}return raster.canvas;}
export function angularDataURL(width:number,height:number,fill:Gradient){const r=angularRaster(width,height,fill);return r.url??=rgbaPNG(r.width,r.height,r.pixels);}
