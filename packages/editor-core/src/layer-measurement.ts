import type {DesignDocument} from '@design/document';
import {measurementSpace,topLevelSelection,transformPoint,unionBounds,worldMatrix,type Bounds,type Point} from './geometry';
import {layerAncestors,selectionTarget} from './selection';

export interface DistanceLine {from:Point;to:Point;distance:number;axis:'x'|'y';extensions?:{from:Point;to:Point}[]}
export interface LayerMeasurement {targetId:string;target:Point[];lines:DistanceLine[]}
const visible=(doc:DesignDocument,id:string)=>!!doc.nodes[id]&&[...layerAncestors(doc,id),id].every(key=>doc.nodes[key].visible);

/** Hovering a selected layer measures its container; groups keep the current editing scope. */
export function measurementHoverTarget(doc:DesignDocument,selection:string[],rawId?:string):string|undefined{
 if(!rawId||!visible(doc,rawId))return;
 const selected=new Set(topLevelSelection(doc,selection));
 if(!selected.size)return;
 const scoped=selectionTarget(doc,rawId,selection);
 for(const id of [scoped,rawId,...layerAncestors(doc,rawId).reverse()]){
  if(!selected.has(id)&&visible(doc,id))return id;
 }
}

/** Geometry is measured in the nearest shared container's axes, without stroke/effect expansion. */
export function measureLayers(doc:DesignDocument,selection:string[],targetId:string):LayerMeasurement|undefined{
 const ids=topLevelSelection(doc,selection).filter(id=>visible(doc,id));
 if(!ids.length||ids.includes(targetId)||!visible(doc,targetId))return;
 const space=measurementSpace(doc,[...ids,targetId]);
 if(!space)return;
 const {basis,bounds}=space;
 const a=unionBounds(ids.map(bounds)),b=bounds(targetId),lines:DistanceLine[]=[];
 const end=(box:Bounds,axis:'x'|'y')=>box[axis]+box[axis==='x'?'width':'height'];
 const center=(box:Bounds,axis:'x'|'y')=>(box[axis]+end(box,axis))/2;
 function add(axis:'x'|'y',start:number,finish:number,cross:number,fromBox:Bounds,toBox:Bounds){
  const other=axis==='x'?'y':'x';
  const point=(value:number,c:number)=>axis==='x'?{x:value,y:c}:{x:c,y:value};
  const from=point(start,cross),to=point(finish,cross);
  const extensions=[{point:from,box:fromBox},{point:to,box:toBox}].flatMap(({point:p,box})=>{
   const edge=Math.max(box[other],Math.min(end(box,other),cross));
   return Math.abs(edge-cross)<1e-7?[]:[{from:transformPoint(basis,point(p[axis],edge)),to:transformPoint(basis,p)}];
  });
  lines.push({axis,from:transformPoint(basis,from),to:transformPoint(basis,to),distance:Math.abs(finish-start),extensions});
 }
 for(const axis of ['x','y'] as const){
  const other=axis==='x'?'y':'x',overlapStart=Math.max(a[other],b[other]),overlapEnd=Math.min(end(a,other),end(b,other));
  const cross=overlapEnd>=overlapStart?(overlapStart+overlapEnd)/2:center(a,other);
  if(end(a,axis)<=b[axis])add(axis,end(a,axis),b[axis],cross,a,b);
  else if(end(b,axis)<=a[axis])add(axis,a[axis],end(b,axis),cross,a,b);
  else {
   // Containment and overlap use corresponding edges instead of a misleading zero gap.
   if(Math.abs(a[axis]-b[axis])>1e-7)add(axis,a[axis],b[axis],cross,a,b);
   if(Math.abs(end(a,axis)-end(b,axis))>1e-7)add(axis,end(a,axis),end(b,axis),cross,a,b);
  }
 }
 const matrix=worldMatrix(doc,targetId),n=doc.nodes[targetId];
 return {targetId,target:[{x:0,y:0},{x:n.width,y:0},{x:n.width,y:n.height},{x:0,y:n.height}].map(p=>transformPoint(matrix,p)),lines};
}
