import {defaultEllipseArc,ellipsePoint,type DesignNode,type EllipseArc} from '@design/document';
import type {Point} from './geometry';
export type ArcHandle='start'|'end'|'inner';
export const normalizedArcAngle=(v:number)=>((v%360)+360)%360;
export function ellipseHandles(n:DesignNode,scale:number){
 const arc=n.ellipseArc||defaultEllipseArc(),minRadius=Math.max(.001,Math.min(n.width,n.height)/2),gap=12/(scale*minRadius);
 const end=ellipsePoint(n.width,n.height,arc.start+arc.sweep,1-gap),start=ellipsePoint(n.width,n.height,arc.start,1+gap);
 const inner=ellipsePoint(n.width,n.height,arc.start+arc.sweep/2,arc.innerRatio);
 return [{kind:'end' as const,point:end},{kind:'start' as const,point:start},...(arc.mode==='sector'?[{kind:'inner' as const,point:inner}]:[])];
}
export function beginArcDrag(n:DesignNode,kind:ArcHandle,p:Point){
 const angle=(p:Point)=>Math.atan2((p.y-n.height/2)/Math.max(.001,n.height/2),(p.x-n.width/2)/Math.max(.001,n.width/2))*180/Math.PI;
 const arc=structuredClone(n.ellipseArc||defaultEllipseArc());let last=angle(p),delta=0,base=arc.sweep,initialized=false;
 return (point:Point,shift=false):EllipseArc=>{
  if(kind==='inner'){
   const a=(arc.start+arc.sweep/2)*Math.PI/180,ratio=(point.x-n.width/2)/Math.max(.001,n.width/2)*Math.cos(a)+(point.y-n.height/2)/Math.max(.001,n.height/2)*Math.sin(a),step=shift?.1:.01;
   return {...arc,innerRatio:Math.round(Math.max(0,Math.min(1,Math.round(ratio/step)*step))*100)/100};
  }
  if(Math.hypot(point.x-n.width/2,point.y-n.height/2)<1e-6)return {...arc};
  const current=angle(point);delta+=((current-last+540)%360)-180;last=current;
  // On a full ellipse both endpoints coincide. The first movement chooses which
  // side opens, without forcing users to drag all the way around the circle.
  if(!initialized&&Math.abs(delta)>.1){initialized=true;if(Math.abs(base)===360&&Math.sign(delta)*(kind==='start'?-1:1)===Math.sign(base))base=0;}
  const movement=shift?Math.round(delta/15)*15:Math.round(delta),sweep=Math.max(-360,Math.min(360,base+(kind==='start'?-movement:movement)));
  return {...arc,sweep,start:kind==='start'?normalizedArcAngle(arc.start+base-sweep):arc.start};
 };
}
