import type {DesignNode,EllipseArc,PathAnchor,VectorPath} from './types';

export const defaultEllipseArc=():EllipseArc=>({start:0,sweep:360,innerRatio:0,mode:'sector'});
export const ellipsePoint=(width:number,height:number,degrees:number,ratio=1)=>({x:width/2+width/2*ratio*Math.cos(degrees*Math.PI/180),y:height/2+height/2*ratio*Math.sin(degrees*Math.PI/180)});
/** Keep the authored ellipse box: changing the arc must never move or resize it. */
export function ellipseArcPath(width:number,height:number,arc:EllipseArc):VectorPath{
 const path:VectorPath={fillRule:'evenodd',contours:[]};
 if(Math.abs(arc.sweep)<1e-9||width<=0||height<=0)return path;
 const full=Math.abs(arc.sweep)===360;
 const anchor=(x:number,y:number):PathAnchor=>({x,y,inX:0,inY:0,outX:0,outY:0});
 const curve=(start:number,sweep:number,ratio:number)=>{
  // At most 45 degrees per cubic; much smaller error than a four-segment ellipse.
  const count=Math.ceil(Math.abs(sweep)/45),step=sweep/count*Math.PI/180,k=4/3*Math.tan(step/4),rx=width/2*ratio,ry=height/2*ratio;
  const a=Array.from({length:count+1},(_,i)=>{const t=start*Math.PI/180+step*i,p=anchor(width/2+rx*Math.cos(t),height/2+ry*Math.sin(t));if(i){p.inX=k*rx*Math.sin(t);p.inY=-k*ry*Math.cos(t);}if(i<count){p.outX=-k*rx*Math.sin(t);p.outY=k*ry*Math.cos(t);}return p;});
  return a;
 };
 const close=(a:PathAnchor[])=>{const last=a.pop()!;a[0].inX=last.inX;a[0].inY=last.inY;return {anchors:a,closed:true};};
 const outer=curve(arc.start,arc.sweep,1);
 if(full){path.contours.push(close(outer));if(arc.mode==='sector'&&arc.innerRatio>0)path.contours.push(close(curve(arc.start,-arc.sweep,arc.innerRatio)));}
 else if(arc.mode==='arc')path.contours.push({anchors:outer,closed:false});
 else {if(arc.innerRatio>0)outer.push(...curve(arc.start+arc.sweep,-arc.sweep,arc.innerRatio));else outer.push(anchor(width/2,height/2));path.contours.push({anchors:outer,closed:true});}
 return path;
}
/** Derived geometry is never serialized as an ordinary path on an ellipse. */
export function ellipseGeometry<T extends DesignNode>(node:T):T{
 return node.type==='ellipse'&&node.ellipseArc?{...node,path:ellipseArcPath(node.width,node.height,node.ellipseArc)}:node;
}
export const isOpenEllipseArc=(n:Pick<DesignNode,'ellipseArc'>)=>n.ellipseArc?.mode==='arc';
/** Analytic hit test for arc gaps and ring holes, including noncircular ellipses. */
export function ellipseArcContains(width:number,height:number,arc:EllipseArc,p:{x:number;y:number},tolerance=0){
 if(width<=0||height<=0||!arc.sweep)return false;
 const x=(p.x-width/2)/(width/2),y=(p.y-height/2)/(height/2),radius=Math.hypot(x,y),pad=tolerance/Math.max(.001,Math.min(width,height)/2),angle=Math.atan2(y,x)*180/Math.PI;
 const delta=((arc.sweep<0?arc.start-angle:angle-arc.start)%360+360)%360;
 const angular=radius<1e-9||Math.abs(arc.sweep)===360||delta<=Math.abs(arc.sweep)+1e-7;
 return angular&&(arc.mode==='arc'?Math.abs(radius-1)<=pad:radius<=1+pad&&radius>=arc.innerRatio-pad);
}
