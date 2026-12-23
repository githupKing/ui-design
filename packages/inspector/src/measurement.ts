import type {DesignDocument} from '@design/document';
import {measurementSpace,type Bounds} from '@design/editor-core/geometry';

function rotated(doc:DesignDocument,id:string){
 while(doc.nodes[id]){
  if(doc.nodes[id].rotation%360!==0)return true;
  id=doc.nodes[id].parentId;
 }
 return false;
}
const round=(n:number)=>Number(n.toFixed(4))||0;
function edgeDistances(parent:Bounds,child:Bounds){
 const {x,y,width,height}=child;
 return {left:round(x),right:round(parent.width-x-width),top:round(y),bottom:round(parent.height-y-height)};
}

export function measureBetween(doc:DesignDocument,first:string,second:string){
 const space=measurementSpace(doc,[first,second]);
 if(!space)return;
 const {bounds,common}=space,a=bounds(first),b=bounds(second);
 const insets=first===second?undefined:common===first?edgeDistances(a,b):common===second?edgeDistances(b,a):undefined;
 return {
  horizontalGap:round(Math.max(0,Math.max(a.x,b.x)-Math.min(a.x+a.width,b.x+b.width))),
  verticalGap:round(Math.max(0,Math.max(a.y,b.y)-Math.min(a.y+a.height,b.y+b.height))),
  leftOffset:round(b.x-a.x),topOffset:round(b.y-a.y),
  approximate:rotated(doc,first)||rotated(doc,second),common,insets
 };
}
