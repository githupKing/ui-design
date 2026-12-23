import type { PathAnchor, VectorPath } from './types';
const num=(n:number)=>String(Number(n.toFixed(6)));
export function pathData(path:VectorPath):string {
  return path.contours.map(({anchors:a,closed})=>{
    let data=`M ${num(a[0].x)} ${num(a[0].y)}`;
    for(let i=1;i<a.length+(closed?1:0);i++){
      const p=a[i-1],q=a[i%a.length];
      data+=p.outX||p.outY||q.inX||q.inY?` C ${num(p.x+p.outX)} ${num(p.y+p.outY)} ${num(q.x+q.inX)} ${num(q.y+q.inY)} ${num(q.x)} ${num(q.y)}`:` L ${num(q.x)} ${num(q.y)}`;
    }
    return data+(closed?' Z':'');
  }).join(' ');
}
const cubic=(a:number,b:number,c:number,d:number,t:number)=>a*(1-t)**3+3*b*(1-t)**2*t+3*c*(1-t)*t*t+d*t**3;
function extrema(a:number,b:number,c:number,d:number):number[]{
  const A=-a+3*b-3*c+d,B=2*(a-2*b+c),C=b-a;
  if(Math.abs(A)<1e-10)return Math.abs(B)<1e-10?[]:[-C/B].filter(t=>t>0&&t<1);
  const disc=B*B-4*A*C;return disc<0?[]:[(-B+Math.sqrt(disc))/(2*A),(-B-Math.sqrt(disc))/(2*A)].filter(t=>t>0&&t<1);
}
export function pathBounds(path:VectorPath){
  const xs:number[]=[],ys:number[]=[];
  for(const {anchors:a,closed} of path.contours){
    for(const p of a){xs.push(p.x);ys.push(p.y);}
    for(let i=1;i<a.length+(closed?1:0);i++){
      const p=a[i-1],q=a[i%a.length];
      for(const [axis,out,inc,values] of [['x','outX','inX',xs],['y','outY','inY',ys]] as const){
        const args=[p[axis],p[axis]+p[out],q[axis]+q[inc],q[axis]] as const;
        for(const t of extrema(...args))values.push(cubic(...args,t));
      }
    }
  }
  const x=Math.min(...xs),y=Math.min(...ys);return {x,y,width:Math.max(...xs)-x,height:Math.max(...ys)-y};
}
export function normalizePath(value:VectorPath){
  const path=structuredClone(value),bounds=pathBounds(path);
  for(const c of path.contours)for(const a of c.anchors){a.x-=bounds.x;a.y-=bounds.y;}
  return {path,...bounds};
}
export function scalePath(path:VectorPath,sx:number,sy:number){
  for(const c of path.contours)for(const a of c.anchors){a.x*=sx;a.y*=sy;a.inX*=sx;a.inY*=sy;a.outX*=sx;a.outY*=sy;}
}
/** Split the exact cubic at the requested t, preserving the curve rather than approximating it. */
export function splitSegment(path:VectorPath,contour:number,index:number,t=.5){
  if(!(t>0&&t<1))throw new Error('拆分位置必须位于线段内部');
  const c=path.contours[contour],a=c?.anchors;
  if(!a||index<0||index>=a.length||(!c.closed&&index===a.length-1))throw new Error('请选择一个可拆分的路径段');
  const p=a[index],q=a[(index+1)%a.length],mid=(a:{x:number;y:number},b:{x:number;y:number})=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
  const p1={x:p.x+p.outX,y:p.y+p.outY},p2={x:q.x+q.inX,y:q.y+q.inY};
  const l=mid(p,p1),r=mid(p2,q),m=mid(p1,p2),l2=mid(l,m),r2=mid(m,r),v=mid(l2,r2);
  const anchor:PathAnchor={...v,inX:l2.x-v.x,inY:l2.y-v.y,outX:r2.x-v.x,outY:r2.y-v.y};
  p.outX=l.x-p.x;p.outY=l.y-p.y;q.inX=r.x-q.x;q.inY=r.y-q.y;a.splice(index+1,0,anchor);
}
