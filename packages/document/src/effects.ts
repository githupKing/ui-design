import type {DesignNode,Effect,GlassEffect} from './types';
import {effectiveCorners} from './appearance';
export const backdropEffect=(e:Effect):e is Extract<Effect,{type:'blur'|'backgroundBlur'}>|GlassEffect=>e.type==='backgroundBlur'||e.type==='glass';
export function effectMargin(e:Effect){return e.type==='shadow'?3*e.blur+Math.max(0,e.spread||0)+Math.max(Math.abs(e.x),Math.abs(e.y)):e.type==='motionBlur'?e.blur:e.type==='blur'?3*e.blur:0;}
export function motionSamples(e:Extract<Effect,{type:'motionBlur'}>){const count=Math.min(65,Math.max(1,Math.ceil(e.blur*2)+1)),a=e.angle*Math.PI/180;return Array.from({length:count},(_,i)=>{const t=count===1?0:(i/(count-1)-.5)*2*e.blur;return {x:Math.cos(a)*t,y:Math.sin(a)*t};});}
/** Shared optical map used by canvas and SVG; no image data or external URLs are involved. */
export function glassMap(n:DesignNode,e:GlassEffect,maxSide=256){
 const ratio=Math.min(1,maxSide/Math.max(1,n.width,n.height)),width=Math.max(1,Math.ceil(n.width*ratio)),height=Math.max(1,Math.ceil(n.height*ratio)),data=new Uint8ClampedArray(width*height*4),light=new Uint8ClampedArray(width*height*4),radii=effectiveCorners(n),angle=e.lightAngle*Math.PI/180;
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const px=(x+.5)/width*n.width,py=(y+.5)/height*n.height,dx=px-n.width/2,dy=py-n.height/2;let distance:number,nx:number,ny:number;
  if(n.type==='ellipse'){const a=Math.max(.001,n.width/2),b=Math.max(.001,n.height/2),len=Math.hypot(dx/a,dy/b);distance=(1-len)*Math.min(a,b);const length=Math.hypot(dx/(a*a),dy/(b*b))||1;nx=dx/(a*a)/length;ny=dy/(b*b)/length;}
  else {const radius=radii[dy<0?(dx<0?0:1):(dx<0?3:2)],qx=Math.abs(dx)-(n.width/2-radius),qy=Math.abs(dy)-(n.height/2-radius),vx=Math.max(0,qx),vy=Math.max(0,qy),len=Math.hypot(vx,vy);distance=radius-len-Math.min(Math.max(qx,qy),0);if(len){nx=vx/len*Math.sign(dx);ny=vy/len*Math.sign(dy);}else{nx=qx>qy?Math.sign(dx):0;ny=qx>qy?0:Math.sign(dy);}}
  const t=Math.min(1,Math.max(0,distance/e.depth)),bend=Math.sin(Math.PI*t),rim=Math.pow(1-t,2),i=(y*width+x)*4;data[i]=Math.round(127.5+nx*bend*127.5);data[i+1]=Math.round(127.5+ny*bend*127.5);data[i+2]=128;data[i+3]=255;
  light[i]=light[i+1]=light[i+2]=255;light[i+3]=Math.round(Math.max(0,nx*Math.cos(angle)+ny*Math.sin(angle))*rim*e.lightIntensity*255);
 }return {width,height,data,light};
}
