import {ellipseGeometry} from './ellipse-arc';
import type {DesignNode,Stroke,StrokeArrow,PathAnchor,VectorPath} from './types';
import {boxStrokePath,roundedRectPath,strokeWidths,strokeMaxWidth,strokeOutsets} from './appearance';
import {pathData,splitSegment} from './vector';

export interface StrokePart {data:string;width:number;filled?:boolean;clip?:string;solid?:boolean;evenOdd?:boolean;dashOffset?:number}
export function shapePathData(n:DesignNode):string{
 n=ellipseGeometry(n);
 if(n.path)return pathData(n.path);
 if(n.type==='line')return `M 0 0 H ${n.width}`;
 if(n.type==='ellipse'){const x=n.width/2,y=n.height/2,k=.5522847498307936;return `M ${x} 0 C ${x+x*k} 0 ${n.width} ${y-y*k} ${n.width} ${y} C ${n.width} ${y+y*k} ${x+x*k} ${n.height} ${x} ${n.height} C ${x-x*k} ${n.height} 0 ${y+y*k} 0 ${y} C 0 ${y-y*k} ${x-x*k} 0 ${x} 0 Z`;}
 return roundedRectPath(n);
}
/** One geometric plan is consumed by Canvas, SVG and outline conversion. */
export function strokeGeometry(n:DesignNode,s:Stroke):StrokePart[]{
 n=ellipseGeometry(n);
 const box=['frame','rect','image'].includes(n.type),widths=strokeWidths(s),uniform=widths.every(w=>w===widths[0]);
 let parts:StrokePart[];
 if(box&&s.sides&&!uniform&&!(s.dash?.length)&&(!s.join||s.join==='miter'))parts=[{data:boxStrokePath(n,s),width:0,filled:true,evenOdd:true}];
 else if(box){
  const align=s.align==='inside'?.5:s.align==='outside'?-.5:0;
  if(uniform){const width=widths[0],q=width*align,data=roundedRectPath(n,[q,q,q,q]);
   parts=data?[{data,width}]:[{data:roundedRectPath(n),width:width*2,clip:boxStrokePath(n,s)}];
  }else{
   const w=n.width,h=n.height,m=strokeMaxWidth(s)*Math.max(2,s.miterLimit||10)+1,cx=w/2,cy=h/2;
   const clips=[`M ${-m} ${-m} H ${w+m} L ${cx} ${cy} Z`,`M ${w+m} ${-m} V ${h+m} L ${cx} ${cy} Z`,`M ${w+m} ${h+m} H ${-m} L ${cx} ${cy} Z`,`M ${-m} ${h+m} V ${-m} L ${cx} ${cy} Z`];
   parts=widths.flatMap((width,i)=>{if(!width)return [];const q=width*align;return [{data:roundedRectPath(n,[q,q,q,q])||roundedRectPath(n),width,clip:clips[i]}];});
  }
 }else parts=n.path&&(s.startArrow==='triangle'||s.endArrow==='triangle')?n.path.contours.map(c=>({...shaftData({...n,path:{...n.path!,contours:[c]}},s),width:s.width})):[{...shaftData(n,s),width:s.width}];
 return [...parts,...arrowGeometry(n,s)].filter(p=>p.data&&(p.filled||p.width>0));
}
/** Tuck the shaft under filled triangle tips, including round/square caps. */
function shaftData(n:DesignNode,s:Stroke):{data:string;dashOffset?:number}{
 const start=s.startArrow==='triangle',end=s.endArrow==='triangle';if(!start&&!end)return {data:shapePathData(n)};
 const size=Math.max(8,s.width*3)/2;
 if(n.type==='line'){const d=Math.min(size,n.width*.45);return {data:`M ${start?d:0} 0 H ${n.width-(end?d:0)}`,dashOffset:start?d:0};}
 if(!n.path)return {data:shapePathData(n)};
 const segment=(a:PathAnchor,b:PathAnchor)=>{const points:{t:number;length:number}[]=[{t:0,length:0}];let prev={x:a.x,y:a.y};for(let i=1;i<=24;i++){const t=i/24,u=1-t,x=u*u*u*a.x+3*u*u*t*(a.x+a.outX)+3*u*t*t*(b.x+b.inX)+t*t*t*b.x,y=u*u*u*a.y+3*u*u*t*(a.y+a.outY)+3*u*t*t*(b.y+b.inY)+t*t*t*b.y;points.push({t,length:points.at(-1)!.length+Math.hypot(x-prev.x,y-prev.y)});prev={x,y};}return points;};
 const trim=(path:VectorPath,distance:number)=>{const a=path.contours[0].anchors;while(a.length>1){const samples=segment(a[0],a[1]),length=samples.at(-1)!.length;if(distance>=length&&a.length>2){distance-=length;a.shift();continue;}if(length<1e-9)return;const next=samples.findIndex(v=>v.length>=distance);if(next>0){const lo=samples[next-1],hi=samples[next],t=lo.t+(hi.t-lo.t)*(distance-lo.length)/(hi.length-lo.length);if(t>0&&t<1){splitSegment(path,0,0,t);a.shift();}}return;}};
 let dashOffset=0;const data=n.path.contours.map(c=>{if(c.closed)return pathData({fillRule:n.path!.fillRule,contours:[c]});const path:VectorPath={fillRule:n.path!.fillRule,contours:[structuredClone(c)]},a=path.contours[0].anchors;let length=0;for(let i=1;i<a.length;i++)length+=segment(a[i-1],a[i]).at(-1)!.length;const d=Math.min(size,length*.45);if(start){trim(path,d);dashOffset=d;}if(end){const reverse=()=>{path.contours[0].anchors=path.contours[0].anchors.reverse().map(p=>({...p,inX:p.outX,inY:p.outY,outX:p.inX,outY:p.inY}));};reverse();trim(path,d);reverse();}return pathData(path);}).join(' ');return {data,dashOffset};
}
type Point={x:number;y:number};
function endpointArrow(type:StrokeArrow|undefined,p:Point,inward:Point,width:number):StrokePart[]{
 if(!type||type==='none')return [];const length=Math.hypot(inward.x,inward.y);if(length<1e-9)return [];
 const size=Math.max(8,width*3),dx=inward.x/length,dy=inward.y/length;
 const point=(x:number,y:number)=>`${p.x+dx*x-dy*y} ${p.y+dy*x+dx*y}`;
 const polygon=(coords:number[][])=>`M ${coords.map(([x,y])=>point(x,y)).join(' L ')} Z`;
 let data:string;
 if(type==='open')return [{data:`M ${point(size,-size/2)} L ${point(0,0)} L ${point(size,size/2)}`,width,solid:true}];
 if(type==='triangle')data=polygon([[0,0],[size,-size/2],[size,size/2]]);
 else if(type==='square')data=polygon([[-size/2,-size/2],[size/2,-size/2],[size/2,size/2],[-size/2,size/2]]);
 else if(type==='diamond')data=polygon([[-size/2,0],[size/2,-size/2],[size*1.5,0],[size/2,size/2]]);
 else{const r=size/2,k=r*.5522847498307936;data=`M ${point(r,0)} C ${point(r,k)} ${point(k,r)} ${point(0,r)} C ${point(-k,r)} ${point(-r,k)} ${point(-r,0)} C ${point(-r,-k)} ${point(-k,-r)} ${point(0,-r)} C ${point(k,-r)} ${point(r,-k)} ${point(r,0)} Z`;}
 return [{data,width:0,filled:true,solid:true}];
}
export function arrowGeometry(n:DesignNode,s:Stroke):StrokePart[]{
 n=ellipseGeometry(n);
 if(!s.width)return [];
 if(n.type==='line')return [...endpointArrow(s.startArrow,{x:0,y:0},{x:n.width,y:0},s.width),...endpointArrow(s.endArrow,{x:n.width,y:0},{x:-n.width,y:0},s.width)];
 return (n.path?.contours||[]).flatMap(c=>{
  if(c.closed||c.anchors.length<2)return [];const a=c.anchors[0],b=c.anchors.at(-1)!,next=c.anchors.find(v=>Math.hypot(v.x-a.x,v.y-a.y)>1e-9),prev=[...c.anchors].reverse().find(v=>Math.hypot(v.x-b.x,v.y-b.y)>1e-9);
  const tangent=(v:Point,fallback:Point|undefined,p:Point)=>Math.hypot(v.x,v.y)>1e-9?v:{x:(fallback?.x??p.x)-p.x,y:(fallback?.y??p.y)-p.y};
  return [...endpointArrow(s.startArrow,a,tangent({x:a.outX,y:a.outY},next,a),s.width),...endpointArrow(s.endArrow,b,tangent({x:b.inX,y:b.inY},prev,b),s.width)];
 });
}
/** Include arrowheads and acute joins in exports and viewport culling. */
export function strokeVisualOutsets(n:DesignNode,s:Stroke):[number,number,number,number]{
 n=ellipseGeometry(n);
 const out=strokeOutsets(s),add=(p:Point,margin=0)=>{out[0]=Math.max(out[0],margin-p.y);out[1]=Math.max(out[1],p.x+margin-n.width);out[2]=Math.max(out[2],p.y+margin-n.height);out[3]=Math.max(out[3],margin-p.x);};
 for(const p of arrowGeometry(n,s)){const values=(p.data.match(/[-+]?(?:\d*\.)?\d+(?:e[-+]?\d+)?/gi)||[]).map(Number);for(let i=0;i<values.length;i+=2)add({x:values[i],y:values[i+1]},p.filled?0:p.width*1.2);}
 if(n.path){const unit=(p:Point)=>{const d=Math.hypot(p.x,p.y);return d>1e-9?{x:p.x/d,y:p.y/d}:undefined;};
  for(const c of n.path.contours)for(let i=0;i<c.anchors.length;i++){
   const a=c.anchors[i],prev=c.anchors[(i+c.anchors.length-1)%c.anchors.length],next=c.anchors[(i+1)%c.anchors.length];
   if(!c.closed&&(i===0||i===c.anchors.length-1)){if(s.cap==='square')add(a,s.width*Math.SQRT1_2);continue;}
   if(s.join&&s.join!=='miter')continue;
   const before=unit(a.inX||a.inY?{x:-a.inX,y:-a.inY}:{x:a.x-prev.x,y:a.y-prev.y}),after=unit(a.outX||a.outY?{x:a.outX,y:a.outY}:{x:next.x-a.x,y:next.y-a.y});if(!before||!after)continue;
   const bisector=unit({x:-before.y-after.y,y:before.x+after.x});if(!bisector)continue;const dot=bisector.x*-before.y+bisector.y*before.x;if(Math.abs(dot)<1e-9)continue;
   const length=s.width/2/dot;if(Math.abs(length)>s.width/2*(s.miterLimit||10))continue;
   add({x:a.x+bisector.x*length,y:a.y+bisector.y*length});add({x:a.x-bisector.x*length,y:a.y-bisector.y*length});
  }
 }return out;
}
