import type Konva from 'konva';
import {effectiveCorners,type DesignDocument} from '@design/document';
import {invert,transformPoint,type Matrix,type Point} from '@design/editor-core';
export interface WidgetBox {id:string;matrix:Matrix;clip:Point[];opacity?:number;order?:number}
function intersect(poly:Point[],clip:Point[]){
 const area=clip.reduce((sum,p,i)=>sum+p.x*clip[(i+1)%clip.length].y-p.y*clip[(i+1)%clip.length].x,0),sign=area>=0?1:-1;
 for(let i=0;i<clip.length&&poly.length;i++){const a=clip[i],b=clip[(i+1)%clip.length],distance=(p:Point)=>sign*((b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x)),old=poly;poly=[];for(let j=0;j<old.length;j++){const p=old[j],q=old[(j+1)%old.length],dp=distance(p),dq=distance(q);if(dp>=-1e-6)poly.push(p);if((dp>=0)!==(dq>=0)){const t=dp/(dp-dq);poly.push({x:p.x+(q.x-p.x)*t,y:p.y+(q.y-p.y)*t});}}}return poly;
}
export function widgetBounds(doc:DesignDocument,index:Map<string,Konva.Group>,width:number,height:number):WidgetBox[]{
 const result:WidgetBox[]=[];for(const n of Object.values(doc.nodes)){if(!n.prototypeWidget||n.prototypeWidget.kind==='panel')continue;const group=index.get(n.id);if(!group?.isVisible())continue;const matrix=group.getAbsoluteTransform().getMatrix() as Matrix;if(Math.abs(matrix[0]*matrix[3]-matrix[1]*matrix[2])<1e-9)continue;
  let clip=[{x:0,y:0},{x:width,y:0},{x:width,y:height},{x:0,y:height}],parent=doc.nodes[n.parentId];
  while(parent){const g=index.get(parent.id);if(g&&(parent.clipContent||parent.prototypeScroll)){const m=g.getAbsoluteTransform().getMatrix() as Matrix,r=effectiveCorners(parent),points:Point[]=[];for(let c=0;c<4;c++){const corner=[[parent.width-r[1],r[1]],[parent.width-r[2],parent.height-r[2]],[r[3],parent.height-r[3]],[r[0],r[0]]][c],radius=r[[1,2,3,0][c]];for(let s=0;s<=4;s++){const angle=(-90+c*90+s*22.5)*Math.PI/180;points.push(transformPoint(m,{x:corner[0]+Math.cos(angle)*radius,y:corner[1]+Math.sin(angle)*radius}));}}clip=intersect(clip,points);}parent=doc.nodes[parent.parentId];}
  clip=intersect(clip,[{x:0,y:0},{x:n.width,y:0},{x:n.width,y:n.height},{x:0,y:n.height}].map(p=>transformPoint(matrix,p)));
  const area=Math.abs(clip.reduce((sum,p,i)=>sum+p.x*clip[(i+1)%clip.length].y-p.y*clip[(i+1)%clip.length].x,0));
  if(clip.length>=3&&area>1e-6&&group.getAbsoluteOpacity()>0){const inverse=invert(matrix);result.push({id:n.id,matrix,opacity:group.getAbsoluteOpacity(),order:group.getAbsoluteZIndex(),clip:clip.map(p=>transformPoint(inverse,p))});}
 }return result.sort((a,b)=>(a.order||0)-(b.order||0));
}
