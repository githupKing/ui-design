import type {BooleanOperand,DesignDocument,DesignNode,EditableBoolean} from './types';
import {vectorNetworkIssues} from './vector-network';
import {vectorRegionIssues} from './vector-regions';
import {scalePath} from './vector';
export function booleanScene(value:EditableBoolean):DesignDocument{
 const page='page_boolean';return {schemaVersion:3,pages:[{id:page,name:'Boolean',children:value.operands.map(n=>n.id)}],styles:{},nodes:Object.fromEntries(value.operands.map(n=>[n.id,{...structuredClone(n),parentId:page,children:[],opacity:1,visible:true,locked:false}]))};
}
export function booleanOperand(n:DesignNode):BooleanOperand{
 if(!['rect','ellipse','path'].includes(n.type))throw new Error('不支持的布尔源图形');
 const {id,name,x,y,width,height,rotation,flipX,flipY,paint,path,boolean,ellipseArc}=n;return {id,name,type:n.type as BooleanOperand['type'],x,y,width,height,rotation,...(flipX?{flipX}:{}),...(flipY?{flipY}:{}),paint:structuredClone(paint),...(ellipseArc?{ellipseArc:structuredClone(ellipseArc)}:{}),...(path?{path:structuredClone(path)}:{}),...(boolean?{boolean:structuredClone(boolean)}:{})};
}
export function resizeBoolean(n:Pick<DesignNode,'width'|'height'|'boolean'>,width:number,height:number){
 if(!n.boolean)return;const sx=n.width?width/n.width:1,sy=n.height?height/n.height:1;
 if(Math.abs(sx-sy)>1e-6&&n.boolean.operands.some(n=>n.rotation))throw new Error('含旋转源图形的布尔结果需等比缩放，或先转为普通路径');
 for(const p of n.boolean.operands){resizeBoolean(p,p.width*sx,p.height*sy);p.x*=sx;p.y*=sy;p.width*=sx;p.height*=sy;if(p.path)scalePath(p.path,sx,sy);p.paint.radius*=Math.min(sx,sy);}
}
// Trimming a Bézier network can open its source strokes while leaving complete,
// independently painted faces. Keep the original edges for release/edit.
export function hasBooleanArea(path:DesignNode['path']){
 if(!path)return true;
 return path.regions?path.regions.some(r=>r.loops.length&&r.fills.some(f=>f.visible)):path.contours.every(c=>c.closed);
}
export function editableBooleanIssues(value:EditableBoolean){
 const issues:string[]=[];let anchors=0,count=0;
 function visit(b:EditableBoolean,depth:number){
  if(depth>8){issues.push('Boolean nesting exceeds 8 levels');return;}
  const ids=new Set<string>();for(const p of b.operands){if(++count>256){issues.push('Boolean source exceeds 256 operands');return;}if(ids.has(p.id))issues.push('Duplicate boolean operand');ids.add(p.id);
   if(p.ellipseArc?.mode==='arc'||p.ellipseArc?.sweep===0||(p.path?.contours.some(c=>!c.closed)&&!hasBooleanArea(p.path)))issues.push('Boolean operands must be closed');
   if(p.path)issues.push(...vectorNetworkIssues(p.path),...vectorRegionIssues(p.path));
   if(p.boolean)visit(p.boolean,depth+1);else anchors+=p.path?.contours.reduce((n,c)=>n+c.anchors.length,0)||4;
  }
 }
 visit(value,1);if(anchors>2000)issues.push('Boolean source exceeds 2000 anchors');return issues;
}
export function booleanIssues(doc:DesignDocument){return Object.values(doc.nodes).flatMap(n=>n.boolean?editableBooleanIssues(n.boolean):[]);}
