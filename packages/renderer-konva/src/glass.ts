import {glassMap,type DesignNode,type GlassEffect} from '@design/document';
import {sampleChannel} from './effect-pixels';
/** Samples the backdrop in node-local coordinates; the shared map also drives SVG. */
export function renderGlass(n:DesignNode,e:GlassEffect,source:HTMLCanvasElement,localToSource:DOMMatrix,budget:number){
 const margin=e.blur*3+e.refraction*(1+e.dispersion)+2,ratio=Math.min(1,Math.sqrt(Math.min(budget,1_000_000)/Math.max(1,(n.width+2*margin)*(n.height+2*margin))),2048/Math.max(1,n.width+2*margin,n.height+2*margin)),input=document.createElement('canvas'),output=document.createElement('canvas');input.width=Math.max(1,Math.ceil((n.width+2*margin)*ratio));input.height=Math.max(1,Math.ceil((n.height+2*margin)*ratio));output.width=Math.max(1,Math.ceil(n.width*ratio));output.height=Math.max(1,Math.ceil(n.height*ratio));
 try{const ctx=input.getContext('2d')!,transform=new DOMMatrix().scale(ratio).translate(margin,margin).multiply(localToSource.inverse());ctx.filter=`blur(${e.blur*ratio}px) saturate(${e.saturation})`;ctx.setTransform(transform);ctx.drawImage(source,0,0);const original=ctx.getImageData(0,0,input.width,input.height).data,dest=output.getContext('2d')!,pixels=dest.createImageData(output.width,output.height),map=glassMap(n,e);
  for(let y=0;y<output.height;y++)for(let x=0;x<output.width;x++){
   const i=(y*output.width+x)*4,mx=(x+.5)/output.width*map.width-.5,my=(y+.5)/output.height*map.height-.5,dx=(sampleChannel(map.data,map.width,map.height,mx,my,0)/255-.5)*2*e.refraction*ratio,dy=(sampleChannel(map.data,map.width,map.height,mx,my,1)/255-.5)*2*e.refraction*ratio,light=sampleChannel(map.light,map.width,map.height,mx,my,3)/255;
   const alpha=sampleChannel(original,input.width,input.height,x+margin*ratio+dx,y+margin*ratio+dy,3)/255,combined=alpha*(1-light)+light;for(let c=0;c<4;c++){const dispersion=c===0?1+e.dispersion:c===2?1-e.dispersion:1,value=sampleChannel(original,input.width,input.height,x+margin*ratio+dx*dispersion,y+margin*ratio+dy*dispersion,c);pixels.data[i+c]=c===3?combined*255:combined?(value*alpha*(1-light)+255*light)/combined:0;}
  }dest.putImageData(pixels,0,0);return output;
 }catch(error){output.width=output.height=0;throw error;}finally{input.width=input.height=0;}
}
