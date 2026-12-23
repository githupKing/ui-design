import type {DesignDocument} from '@design/document';
import {worldMatrix,identity,localMatrix,multiply,type Bounds,type Matrix} from '@design/editor-core';
import {localBounds,transformed} from './export-plan';

export const intersects=(a:Bounds,b:Bounds)=>a.x<=b.x+b.width&&a.x+a.width>=b.x&&a.y<=b.y+b.height&&a.y+a.height>=b.y;
/** Bounds include unclipped descendants, rotation, strokes and effects. */
export function pageBounds(doc:DesignDocument,pageId:string):Map<string,Bounds>{
 return new Map((doc.pages.find(p=>p.id===pageId)?.children||[]).filter(id=>doc.nodes[id].visible).map(id=>[id,transformed(localBounds(doc,id),worldMatrix(doc,id))]));
}
export function pageRoot(doc:DesignDocument,id:string):string{
 let n=doc.nodes[id];while(n&&doc.nodes[n.parentId])n=doc.nodes[n.parentId];return n?.id||id;
}
export function viewportRoots(bounds:Map<string,Bounds>,view:Bounds,pinned:Iterable<string>=[]):Set<string>{
 const result=new Set(pinned);for(const [id,b]of bounds)if(intersects(b,view))result.add(id);return result;
}
/** Keep a small safety margin for strokes and the frame title outside its bounds. */
export function retainsViewport(coverage:Bounds,view:Bounds,margin:number){
 return view.x>=coverage.x+margin&&view.y>=coverage.y+margin&&
   view.x+view.width<=coverage.x+coverage.width-margin&&view.y+view.height<=coverage.y+coverage.height-margin;
}
/** Quantized resolution avoids rebuilding thumbnails on every wheel event. */
export function previewRatio(scale:number,dpr:number):number{
 return Math.min(1,2**Math.ceil(Math.log2(Math.max(.03125,scale*Math.min(2,dpr)))));
}

export interface SceneBounds {roots:Map<string,Bounds>;nodes:Map<string,Bounds>;clips:Map<string,Bounds>}
/** Build once per document change. Memoized subtree bounds and parent matrices keep this linear. */
export function sceneBounds(doc:DesignDocument,pageId:string):SceneBounds{
 const result:SceneBounds={roots:new Map(),nodes:new Map(),clips:new Map()},local=new Map<string,Bounds>();
 const visit=(id:string,parent:Matrix)=>{
  const n=doc.nodes[id];if(!n.visible)return;
  const matrix=multiply(parent,localMatrix(n));result.nodes.set(id,transformed(localBounds(doc,id,local),matrix));
  if(n.type==='frame'&&n.clipContent)result.clips.set(id,transformed({x:0,y:0,width:n.width,height:n.height},matrix));
  n.children.forEach(child=>visit(child,matrix));
 };
 for(const id of doc.pages.find(p=>p.id===pageId)?.children||[]){visit(id,identity());const b=result.nodes.get(id);if(b)result.roots.set(id,b);}
 return result;
}
const intersection=(a:Bounds,b:Bounds):Bounds|undefined=>intersects(a,b)?{x:Math.max(a.x,b.x),y:Math.max(a.y,b.y),width:Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x),height:Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y)}:undefined;
/** Preserve ancestor chains, full selected subtrees and compositing inputs of effects. */
export function viewportNodes(doc:DesignDocument,bounds:SceneBounds,view:Bounds,pinned:Iterable<string>=[]):Set<string>{
 const selected=new Set([...pinned].filter(id=>bounds.nodes.has(id))),ancestors=new Set<string>(),result=new Set<string>();
 for(const id of selected){let n=doc.nodes[id];while(n&&!ancestors.has(n.id)){ancestors.add(n.id);n=doc.nodes[n.parentId];}}
 const visit=(id:string,area:Bounds|undefined,full=false)=>{
  const b=bounds.nodes.get(id);if(!b)return;
  if(!full&&!ancestors.has(id)&&(!area||!intersects(b,area)))return;
  result.add(id);const n=doc.nodes[id],complete=full||selected.has(id)||!!n.mask||!!n.paint.effects?.some(e=>e.visible);
  const clip=bounds.clips.get(id),childArea=area&&clip?intersection(area,clip):area;
  for(const child of n.children)visit(child,childArea,complete);
 };
 for(const id of bounds.roots.keys())visit(id,view);
 return result;
}
