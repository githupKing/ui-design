import type {DesignDocument,DesignNode,ParametricShape,PathAnchor,VectorPath} from './types';

/** The authored box stays in integer pixels; vertices retain vector precision. */
export function parametricPath(width:number,height:number,shape:ParametricShape):VectorPath {
 const count=shape.count*(shape.kind==='star'?2:1),points=Array.from({length:count},(_,i)=>{
  const a=-Math.PI/2+i*Math.PI*2/count,r=shape.kind==='star'&&i%2?shape.innerRatio:1;
  return {x:Math.cos(a)*r,y:Math.sin(a)*r};
 });
 const xs=points.map(p=>p.x),ys=points.map(p=>p.y),minX=Math.min(...xs),minY=Math.min(...ys),sx=width/(Math.max(...xs)-minX||1),sy=height/(Math.max(...ys)-minY||1);
 points.forEach(p=>{p.x=(p.x-minX)*sx;p.y=(p.y-minY)*sy;});
 const anchor=(x:number,y:number):PathAnchor=>({x,y,inX:0,inY:0,outX:0,outY:0}),anchors:PathAnchor[]=[];
 for(let i=0;i<count;i++){
  const p=points[i],a=points[(i+count-1)%count],b=points[(i+1)%count],la=Math.hypot(a.x-p.x,a.y-p.y),lb=Math.hypot(b.x-p.x,b.y-p.y),d=Math.min(shape.cornerRadius,la/2,lb/2);
  if(!d||!la||!lb){anchors.push(anchor(p.x,p.y));continue;}
  const start=anchor(p.x+(a.x-p.x)*d/la,p.y+(a.y-p.y)*d/la),end=anchor(p.x+(b.x-p.x)*d/lb,p.y+(b.y-p.y)*d/lb);
  start.outX=(p.x-start.x)*2/3;start.outY=(p.y-start.y)*2/3;end.inX=(p.x-end.x)*2/3;end.inY=(p.y-end.y)*2/3;anchors.push(start,end);
 }
 return {fillRule:'nonzero',contours:[{closed:true,anchors}]};
}
export function materializeShapes(doc:DesignDocument){for(const n of Object.values(doc.nodes))if(n.shape)n.path=parametricPath(n.width,n.height,n.shape);}
export function shapeIssues(n:DesignNode):string[]{return n.shape&&(n.type!=='path'||!!n.boolean||!!n.path?.regions)?['Parametric shape requires an ordinary path: '+n.id]:[];}
