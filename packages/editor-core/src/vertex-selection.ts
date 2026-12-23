import {networkVertices,pathEdges,removeNetworkVertex,type VectorPath} from '@design/document';
import {transformPoint,type Matrix,type Point} from './geometry';

export type PointAlignment='left'|'center'|'right'|'top'|'middle'|'bottom'|'distributeX'|'distributeY';
export function boxVertices(path:VectorPath,matrix:Matrix,from:Point,to:Point){
 const ids:string[]=[];
 for(const [id,anchor] of networkVertices(path)){
   const p=transformPoint(matrix,anchor);
   if(p.x>=Math.min(from.x,to.x)&&p.x<=Math.max(from.x,to.x)&&
      p.y>=Math.min(from.y,to.y)&&p.y<=Math.max(from.y,to.y))ids.push(id);
 }
 return ids;
}

/** A junction can occur on several contours. Update all occurrences, once
 * per occurrence, preserving their independent, relative curve handles. */
export function translateVertices(path:VectorPath,ids:ReadonlySet<string>,delta:Point,original?:ReadonlyMap<string,Point>){
 for(const c of path.contours)for(const a of c.anchors)if(ids.has(a.vertexId!)){
   const base=original?.get(a.vertexId!)??a;
   a.x=base.x+delta.x;a.y=base.y+delta.y;
 }
}

export function alignVertices(path:VectorPath,ids:readonly string[],mode:PointAlignment){
 const keys=new Set(ids),axis=['left','right','center','distributeX'].includes(mode)?'x':'y';
 const points=[...networkVertices(path)].filter(([id])=>keys.has(id)).sort((a,b)=>a[1][axis]-b[1][axis]);
 const spread=mode.startsWith('distribute');
 if(points.length<(spread?3:2))return false;
 const min=points[0][1][axis],max=points.at(-1)![1][axis];
 const factor=mode==='center'||mode==='middle'?.5:mode==='right'||mode==='bottom'?1:0;
 const targets=new Map(points.map(([id],i)=>[id,min+(max-min)*(spread?i/(points.length-1):factor)]));
 let changed=false;
 for(const c of path.contours)for(const a of c.anchors){
   const value=targets.get(a.vertexId!);
   if(value!==undefined&&a[axis]!==value){a[axis]=value;changed=true;}
 }
 return changed;
}

/** Smoothing is only defined for a vertex with two incident segments. */
export function curveVertices(path:VectorPath,ids:readonly string[],smooth:boolean){
 const selected=new Set(ids);
 const incident=new Map<string,ReturnType<typeof pathEdges>>();
 for(const edge of pathEdges(path))for(const id of [edge.from.vertexId!,edge.to.vertexId!]){
   if(!selected.has(id))continue;
   const list=incident.get(id)||[];list.push(edge);incident.set(id,list);
 }
 if(smooth&&ids.some(id=>incident.get(id)?.length!==2))throw new Error('平滑需要每个锚点都与两条线段相连');
 for(const c of path.contours)for(const a of c.anchors)if(selected.has(a.vertexId!)){
   a.inX=a.inY=a.outX=a.outY=0;
 }
 if(!smooth)return;
 for(const [id,edges] of incident){
   const [a,b]=edges.map(e=>e.from.vertexId===id?e.to:e.from);
   edges.forEach((edge,index)=>{
     const start=edge.from.vertexId===id,p=start?edge.from:edge.to,side=start?'out':'in';
     p[`${side}X`]=(b.x-a.x)*(index?1:-1)/6;
     p[`${side}Y`]=(b.y-a.y)*(index?1:-1)/6;
   });
 }
}

export function deleteVertices(path:VectorPath,ids:readonly string[],repair:boolean){
 const copy=structuredClone(path);
 for(const id of new Set(ids))removeNetworkVertex(copy,id,repair);
 return copy;
}
