import {gradientGeometry,type DesignNode,type Fill} from '@design/document';
import type {Point} from './geometry';

export type Gradient=Exclude<Fill,{type:'solid'}>;
export type GradientHandle='start'|'center'|'end'|number;
type Size=Pick<DesignNode,'width'|'height'>;
const clamp=(v:number,min:number,max:number)=>Math.max(min,Math.min(v,max));
const polar=(c:Point,r:number,a:number)=>({x:c.x+r*Math.cos(a),y:c.y+r*Math.sin(a)});
export function gradientAxis(size:Size,fill:Gradient){
  const {width,height}=size,g=gradientGeometry(fill,width,height),{center}=g,angle=fill.angle*Math.PI/180;
  const start=fill.type==='linear'?g.start:center;
  const radius=fill.type==='angular'?Math.max(width,height)/2:g.radius;
  const end=fill.type==='linear'?g.end:polar(center,radius,angle);
  const stops=fill.stops.map(({offset:t})=>fill.type==='angular'?polar(center,radius,angle+t*2*Math.PI):
    {x:start.x+(end.x-start.x)*t,y:start.y+(end.y-start.y)*t});
  return {start,center,end,stops};
}

/** Positions are node-local, including under reflected/rotated parent transforms. */
export function moveGradient(size:Size,fill:Gradient,key:GradientHandle,p:Point,snap=false):Gradient{
  const {width,height}=size;
  if(!Number.isFinite(p.x+p.y)||width<=0||height<=0)return fill;
  const {start,center,end}=gradientAxis(size,fill);
  const normalized=(q:Point):[number,number]=>[clamp(q.x/width,-2,3),clamp(q.y/height,-2,3)];
  if(key==='center')return {...fill,center:normalized(p)};
  if(typeof key==='number'){
    if(!fill.stops[key])return fill;
    const dx=end.x-start.x,dy=end.y-start.y;
    let t=((p.x-start.x)*dx+(p.y-start.y)*dy)/(dx*dx+dy*dy||1);
    if(fill.type==='angular'){
      t=(Math.atan2(p.y-center.y,p.x-center.x)-fill.angle*Math.PI/180)/(2*Math.PI);
      t+=Math.round(fill.stops[key].offset-t);
    }
    const offset=clamp(snap?Math.round(t*20)/20:t,fill.stops[key-1]?.offset??0,fill.stops[key+1]?.offset??1);
    return {...fill,stops:fill.stops.map((s,i)=>i===key?{...s,offset}:s)};
  }
  const anchor=key==='start'?end:start,sign=key==='start'?-1:1;
  const dx=(p.x-anchor.x)*sign,dy=(p.y-anchor.y)*sign,len=Math.hypot(dx,dy);
  if(len<1e-6)return fill;
  const raw=Math.atan2(dy,dx)*180/Math.PI,angle=snap?Math.round(raw/15)*15:raw;
  if(fill.type==='angular')return {...fill,angle};
  if(fill.type==='radial')return {...fill,angle,radius:clamp(len/Math.max(width,height),.001,10)};
  const a=angle*Math.PI/180,projection=Math.abs(width*Math.cos(a))+Math.abs(height*Math.sin(a));
  const radius=clamp(len/(2*projection),.001,10);
  return {...fill,angle,radius,center:normalized(polar(anchor,sign*radius*projection,a))};
}
