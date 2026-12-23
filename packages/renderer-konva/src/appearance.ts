import {ellipseGeometry,isOpenEllipseArc} from '@design/document';
import {angularCanvas} from './angular-gradient';
import {backdropEffect,effectMargin,motionSamples} from '@design/document';
import {spreadAlpha} from './effect-pixels';
import Konva from 'konva';
import {fillLayers,strokeLayers,strokeMaxWidth,effectiveCorners,strokeGeometry,gradientGeometry,pathData,pathFillData,regionPath,type DesignNode,type Effect,type Fill} from '@design/document';
import {deferBackdropEffects} from './backdrop';
import type {Filter,FilterFunction} from 'konva/lib/Node';

function fillConfig(fill:Fill,n:DesignNode):Konva.ShapeConfig{
  if(fill.type==='solid')return {fill:fill.color};
  if(fill.type==='angular'){const image=angularCanvas(n.width,n.height,fill);return {fillPriority:'pattern',fillPatternImage:image as unknown as HTMLImageElement,fillPatternRepeat:'no-repeat',fillPatternScaleX:n.width/image.width,fillPatternScaleY:n.height/image.height,fillPatternX:n.type==='ellipse'&&!n.path?-n.width/2:0,fillPatternY:n.type==='ellipse'&&!n.path?-n.height/2:0};}
  const g=gradientGeometry(fill,n.width,n.height),stops=fill.stops.flatMap(stop=>[stop.offset,stop.color]);
  if(n.type==='ellipse'&&!n.path)for(const p of [g.start,g.end,g.center]){p.x-=n.width/2;p.y-=n.height/2;}
  return fill.type==='linear'?{fillPriority:'linear-gradient',fillLinearGradientStartPoint:g.start,fillLinearGradientEndPoint:g.end,fillLinearGradientColorStops:stops}:{fillPriority:'radial-gradient',fillRadialGradientStartPoint:g.center,fillRadialGradientEndPoint:g.center,fillRadialGradientStartRadius:0,fillRadialGradientEndRadius:g.radius,fillRadialGradientColorStops:stops};
}
function shape(n:DesignNode,config:Konva.ShapeConfig):Konva.Shape{
  if(n.path)return new Konva.Path({...config,data:config.fillEnabled===false?pathData(n.path):pathFillData(n.path),fillRule:n.path.fillRule,hitStrokeWidth:10});
  if(n.type==='ellipse'&&!n.path)return new Konva.Ellipse({...config,x:n.width/2,y:n.height/2,radiusX:n.width/2,radiusY:n.height/2});
  if(n.type==='line')return new Konva.Line({...config,points:[0,0,n.width,0],hitStrokeWidth:12});
  return new Konva.Rect({...config,width:n.width,height:n.height,cornerRadius:effectiveCorners(n)});
}
export function paintShape(group:Konva.Group,n:DesignNode){
  n=ellipseGeometry(n);
  if(n.ellipseArc)group.add(new Konva.Rect({name:'ellipse-bounds',width:n.width,height:n.height,fill:'#00000000',listening:false}));
  let count=0;
  if(n.path?.regions){for(const region of n.path.regions){const data=pathData(regionPath(n.path,region));if(!data)continue;for(const fill of region.fills){if(!fill.visible)continue;group.add(new Konva.Path({...fillConfig(fill,n),data,fillRule:'evenodd',strokeEnabled:false}));count++;}}}
  else if(n.type!=='line'&&!isOpenEllipseArc(n))for(const fill of fillLayers(n.paint)){if(!fill.visible)continue;group.add(shape(n,{...fillConfig(fill,n),strokeEnabled:false}));count++;}
  for(const stroke of strokeLayers(n.paint)){if(!stroke.visible||!strokeMaxWidth(stroke))continue;
    for(const part of strokeGeometry(n,stroke)){
      const target=part.clip?new Konva.Group({clipFunc:()=>[new Path2D(part.clip!),'evenodd']}):group;if(target!==group)group.add(target);
      target.add(new Konva.Path({data:part.data,fill:part.filled?stroke.color:undefined,fillEnabled:!!part.filled,fillRule:part.evenOdd?'evenodd':'nonzero',stroke:stroke.color,strokeEnabled:!part.filled,strokeWidth:part.width,lineCap:stroke.cap||'butt',lineJoin:stroke.join||'miter',dash:part.solid?[]:stroke.dash||[],dashOffset:part.solid?0:(stroke.dashOffset||0)+(part.dashOffset||0),hitStrokeWidth:Math.max(10,part.width),miterLimit:stroke.miterLimit||10}));
    }count++;
  }
  if(!count&&!isOpenEllipseArc(n))group.add(shape(n,{fill:'#00000000',strokeEnabled:false}));
}
const filtersFor=(effects:Effect[]):Filter[]=>effects.filter(e=>e.visible&&!backdropEffect(e)).map(effect=>function(imageData,pixelRatio=1){
 const source=document.createElement('canvas'),output=document.createElement('canvas');source.width=output.width=imageData.width;source.height=output.height=imageData.height;
 try{
  source.getContext('2d')!.putImageData(imageData,0,0);const ctx=output.getContext('2d')!;
  if(effect.type==='blur'){ctx.filter=`blur(${effect.blur*pixelRatio}px)`;ctx.drawImage(source,0,0);}
  else if(effect.type==='motionBlur'){const samples=motionSamples(effect);ctx.globalCompositeOperation='lighter';ctx.globalAlpha=1/samples.length;for(const p of samples)ctx.drawImage(source,p.x*pixelRatio,p.y*pixelRatio);}
  else if('color' in effect){
   const mask=document.createElement('canvas');mask.width=source.width;mask.height=source.height;
   try{const m=mask.getContext('2d')!,alpha=imageData.data.slice();if(effect.type==='innerShadow')for(let i=3;i<alpha.length;i+=4)alpha[i]=255-alpha[i];m.putImageData(new ImageData(spreadAlpha(alpha,source.width,source.height,(effect.spread||0)*pixelRatio),source.width,source.height),0,0);
    ctx.filter=`blur(${effect.blur*pixelRatio}px)`;ctx.drawImage(mask,effect.x*pixelRatio,effect.y*pixelRatio);ctx.filter='none';ctx.globalCompositeOperation='source-in';ctx.fillStyle=effect.color;ctx.fillRect(0,0,output.width,output.height);
    if(effect.type==='innerShadow'){ctx.globalCompositeOperation='destination-in';ctx.drawImage(source,0,0);ctx.globalCompositeOperation='destination-over';ctx.drawImage(source,0,0);}else{ctx.globalCompositeOperation='source-over';ctx.drawImage(source,0,0);}
   }finally{mask.width=mask.height=0;}
  }
  imageData.data.set(ctx.getImageData(0,0,output.width,output.height).data);
 }finally{source.width=source.height=output.width=output.height=0;}
});
// Konva retains rasterized group pixels across stage zooms. Track the actual
// density, including the memory cap, without keeping discarded groups alive.
const densities=new WeakMap<Konva.Group,{ratio:number;limit:number}>();
export function effectCacheStale(group:Konva.Group,pixelRatio:number){
 const cached=densities.get(group);
 return cached&&cached.ratio!==Math.min(pixelRatio,cached.limit);
}
export function applyEffects(group:Konva.Group,n:DesignNode,pixelRatio=1,maxPixels=4_000_000){
  const effects=group.hasName('vector-mask-source')?[]:n.paint.effects?.filter(e=>e.visible)||[];
  const needsCache=effects.some(e=>!backdropEffect(e))||!!n.mask||group.hasName('mask-source')||n.opacity<1||!!n.blendMode&&n.blendMode!=='pass-through';
  if(!needsCache){densities.delete(group);deferBackdropEffects(group,undefined,maxPixels);group.clearCache();return;}
  const cache=()=>{
  // A mask and its content must composite in isolation, including during export.
  group.clearCache();
  const margin=effects.reduce((sum,e)=>sum+effectMargin(e),2);
  const bounds=group.getClientRect({skipTransform:true,skipShadow:true});
  const x=bounds.x-margin,y=bounds.y-margin,width=Math.max(1,bounds.width+2*margin),height=Math.max(1,bounds.height+2*margin);
  // Bound temporary buffers even for unusually large effects. Geometry remains vector data.
  const limit=Math.min(Math.sqrt(maxPixels/(width*height)),4096/width,4096/height);
  const ratio=Math.min(pixelRatio,limit);
  densities.set(group,{ratio,limit});
  group.filters(filtersFor(effects));group.cache({x,y,width,height,pixelRatio:ratio,hitCanvasPixelRatio:Math.min(1,ratio)});
  };
  if(group.find('.background-blur').length)deferBackdropEffects(group,cache,maxPixels);else{deferBackdropEffects(group,undefined,maxPixels);cache();}
}
