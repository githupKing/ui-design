import {ellipseGeometry} from '@design/document';
import {renderGlass} from './glass';
import type {Effect} from '@design/document';
import Konva from 'konva';
import {pathFillData,effectiveCorners,type DesignNode} from '@design/document';
type Snapshot={image:HTMLCanvasElement;matrix:DOMMatrix};
const stack:Snapshot[]=[];
const matrix=(values:number[])=>new DOMMatrix(values);
function snapshot(ctx:CanvasRenderingContext2D,worldToPixel:DOMMatrix,rect:{x:number;y:number;width:number;height:number},budget:number):Snapshot{
 const x=Math.max(0,Math.floor(rect.x)),y=Math.max(0,Math.floor(rect.y)),width=Math.max(1,Math.min(ctx.canvas.width,Math.ceil(rect.x+rect.width))-x),height=Math.max(1,Math.min(ctx.canvas.height,Math.ceil(rect.y+rect.height))-y);
 const ratio=Math.min(1,Math.sqrt(budget/(width*height)),4096/width,4096/height),image=document.createElement('canvas');image.width=Math.max(1,Math.ceil(width*ratio));image.height=Math.max(1,Math.ceil(height*ratio));
 const output=image.getContext('2d')!,crop=new DOMMatrix().scale(ratio).translate(-x,-y),map=crop.multiply(worldToPixel),under=stack.at(-1);
 if(under){output.setTransform(map.multiply(under.matrix.inverse()));output.drawImage(under.image,0,0);}
 output.setTransform(crop);output.drawImage(ctx.canvas,0,0);return {image,matrix:map};
}
function transformedBox(m:DOMMatrix,b:{x:number;y:number;width:number;height:number},margin=0){const points=[[b.x,b.y],[b.x+b.width,b.y],[b.x,b.y+b.height],[b.x+b.width,b.y+b.height]].map(([x,y])=>m.transformPoint({x,y})),xs=points.map(p=>p.x),ys=points.map(p=>p.y);return {x:Math.min(...xs)-margin,y:Math.min(...ys)-margin,width:Math.max(...xs)-Math.min(...xs)+2*margin,height:Math.max(...ys)-Math.min(...ys)+2*margin};}
export function backdropShape(n:DesignNode,e:Effect,budget:number){
 n=ellipseGeometry(n);const blur=e.blur;
 return new Konva.Shape({name:'background-blur',width:n.width,height:n.height,listening:false,perfectDrawEnabled:false,hitFunc:()=>{},sceneFunc(context,shape){
  const ctx=context._context,localToPixel=ctx.getTransform(),absolute=matrix(shape.getAbsoluteTransform().getMatrix()),worldToPixel=localToPixel.multiply(absolute.inverse());
  const sigma=blur*Math.sqrt(Math.abs(localToPixel.a*localToPixel.d-localToPixel.b*localToPixel.c)),rect=transformedBox(localToPixel,{x:0,y:0,width:n.width,height:n.height},Math.ceil((blur*3+(e.type==='glass'?e.refraction*(1+e.dispersion):0))*Math.sqrt(Math.abs(localToPixel.a*localToPixel.d-localToPixel.b*localToPixel.c))));
  const source=snapshot(ctx,worldToPixel,rect,budget),filtered=document.createElement('canvas');filtered.width=source.image.width;filtered.height=source.image.height;
  try{
   const dest=filtered.getContext('2d')!,scale=Math.sqrt(Math.abs(source.matrix.a*source.matrix.d-source.matrix.b*source.matrix.c)/Math.max(1e-12,Math.abs(worldToPixel.a*worldToPixel.d-worldToPixel.b*worldToPixel.c)));dest.filter=`blur(${sigma*scale}px) saturate(${'saturation' in e?e.saturation??1:1})`;dest.drawImage(source.image,0,0);
   const path=new Path2D();if(n.path)path.addPath(new Path2D(pathFillData(n.path)));else if(n.type==='ellipse')path.ellipse(n.width/2,n.height/2,n.width/2,n.height/2,0,0,Math.PI*2);else path.roundRect(0,0,n.width,n.height,effectiveCorners(n));
   ctx.save();try{ctx.clip(path,n.path?.fillRule||'nonzero');if(e.type==='glass'){const glass=renderGlass(n,e,source.image,source.matrix.multiply(absolute),budget);try{ctx.drawImage(glass,0,0,n.width,n.height);}finally{glass.width=glass.height=0;}}else{ctx.setTransform(worldToPixel.multiply(source.matrix.inverse()));ctx.drawImage(filtered,0,0);}}finally{ctx.restore();}
  }finally{source.image.width=source.image.height=filtered.width=filtered.height=0;}
 }});
}
type Deferred={original:Konva.Group['drawScene'];cache:()=>void;drawing:boolean;budget:number};
const deferred=new WeakMap<Konva.Group,Deferred>();
/** Cache a composite only when the pixels behind it are available. The stack
 * supplies ancestor backdrops while nested effects render into isolated caches. */
export function deferBackdropEffects(group:Konva.Group,cache:(()=>void)|undefined,budget:number){
 const previous=deferred.get(group);
 if(!cache){if(previous){group.drawScene=previous.original;deferred.delete(group);}return;}
 if(previous){previous.cache=cache;previous.budget=budget;group.clearCache();return;}
 const state:Deferred={original:group.drawScene,cache,drawing:false,budget};deferred.set(group,state);group.clearCache();
 group.drawScene=function(can,top){
  if(state.drawing||top===this||!this.isVisible())return state.original.call(this,can,top);
  const canvas=can||this.getLayer()?.getCanvas();if(!canvas)return this;
  const ctx=canvas.getContext()._context,relative=matrix(this.getAbsoluteTransform(top).getMatrix()),absolute=matrix(this.getAbsoluteTransform().getMatrix()),worldToPixel=ctx.getTransform().multiply(relative).multiply(absolute.inverse());
  const b=this.getClientRect({skipTransform:true}),device=transformedBox(ctx.getTransform().multiply(relative),b,600),source=snapshot(ctx,worldToPixel,device,state.budget);
  stack.push(source);state.drawing=true;
  try{state.cache();}finally{state.drawing=false;stack.pop();source.image.width=source.image.height=0;}
  return state.original.call(this,can,top);
 };
}
