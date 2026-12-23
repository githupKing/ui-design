import type {DesignDocument,NodeType} from '@design/document';
import {invert,transformPoint,worldMatrix,type Point} from './geometry';

export function pixelDrawingPoint(doc:DesignDocument,parentId:string,point:Point,clampToFrame=false):Point{
 const matrix=worldMatrix(doc,parentId),local=transformPoint(invert(matrix),point);
 const parent=doc.nodes[parentId];
 if(clampToFrame&&parent?.type==='frame'){
  local.x=Math.max(0,Math.min(parent.width,local.x));local.y=Math.max(0,Math.min(parent.height,local.y));
 }
 return transformPoint(matrix,{x:Math.round(local.x),y:Math.round(local.y)});
}
/** Newly drawn shapes use integer local pixels; existing design geometry is left untouched. */
export function drawnShapeGeometry(type:NodeType|'polygon'|'star',start:Point,end:Point,click=false){
 const a={x:Math.round(start.x),y:Math.round(start.y)},b={x:Math.round(end.x),y:Math.round(end.y)};
 const defaults=type==='frame'?{width:390,height:844}:type==='text'?{width:240,height:48}:{width:160,height:type==='polygon'||type==='star'?160:100};
 if(type==='line'){
  let rotation=click?0:Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI;if(rotation===180)rotation=-180;
  return {x:a.x,y:a.y,width:click?160:Math.max(1,Math.round(Math.hypot(b.x-a.x,b.y-a.y))),height:0,rotation};
 }
 return {x:click?a.x:Math.min(a.x,b.x),y:click?a.y:Math.min(a.y,b.y),width:click?defaults.width:Math.max(1,Math.abs(b.x-a.x)),height:click?defaults.height:Math.max(1,Math.abs(b.y-a.y)),rotation:0};
}
