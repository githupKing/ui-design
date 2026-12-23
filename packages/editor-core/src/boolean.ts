import paperCore from 'paper/dist/paper-core';
import type {} from 'paper';
import {hasBooleanArea,pathFillData,pathData,strokeLayers,strokeMaxWidth,shapePathData,strokeGeometry,editableBooleanIssues,booleanOperand,booleanScene,resolveNode,splitSegment,type DesignDocument,type DesignNode,type VectorPath,type BooleanOperation} from '@design/document';
import {childrenOf,isLocked,localMatrix,topLevelSelection} from './geometry';
export type {BooleanOperation} from '@design/document';
export function paperPath(n:DesignNode):paper.PathItem{
 if(n.boolean){const scene=booleanScene(n.boolean),items=scene.pages[0].children.map(id=>{const source=scene.nodes[id],item=paperPath(source);item.transform(new paperCore.Matrix(...localMatrix(source)));return item;});return combine(items,n.boolean.operation);}
 if(n.path?.regions){
   const data=pathFillData(n.path);
   if(!data)throw new Error('请先填充至少一个闭合区域');
   const area=paperCore.PathItem.create(data);
   area.fillRule='nonzero';
   return area;
 }
 const item=paperCore.PathItem.create(shapePathData(n));
 item.fillRule=n.ellipseArc?'evenodd':n.path?.fillRule||'nonzero';return item;
}
function combine(items:paper.PathItem[],operation:BooleanOperation){let result=items[0];for(const next of items.slice(1)){const previous=result;result=previous[operation](next,{insert:false});previous.remove();next.remove();}return result;}
export function vectorPathOrEmpty(item:paper.PathItem):VectorPath|undefined{
 const paths=item instanceof paperCore.Path?[item]:(item as paper.CompoundPath).children as paper.Path[];
 const result:VectorPath={fillRule:item.fillRule==='evenodd'?'evenodd':'nonzero',contours:[]};
 let total=0;
 for(const p of paths){
  if(!p.segments.length)continue;
  // Paper joins a coincident start/end into one anchor. Preserve its handles
  // by subdividing the cubic exactly; a lone move-to has no geometry.
  const loop=p.segments.length===1;
  if(loop&&(!p.closed||!p.firstSegment.hasHandles()))continue;
  total+=loop?2:p.segments.length;
  if(total>4096)throw new Error('运算结果超过 4096 个锚点');
  result.contours.push({closed:p.closed,anchors:p.segments.map(s=>({x:s.point.x,y:s.point.y,inX:s.handleIn.x,inY:s.handleIn.y,outX:s.handleOut.x,outY:s.handleOut.y}))});
  if(loop)splitSegment(result,result.contours.length-1,0);
 }
 return result.contours.length?result:undefined;
}
export function vectorPath(item:paper.PathItem):VectorPath{
 const result=vectorPathOrEmpty(item);
 if(!result)throw new Error('运算结果为空，原图形已保留');
 return result;
}
/** Execute in a disposable worker in the UI; this pure entry point also runs in geometry tests. */
export function booleanPath(doc:DesignDocument,ids:string[],operation:BooleanOperation):VectorPath{
 const roots=topLevelSelection(doc,ids),parent=doc.nodes[roots[0]]?.parentId;
 if(roots.length<2||roots.length>32||roots.some(id=>doc.nodes[id].parentId!==parent||isLocked(doc,id)))throw new Error('请选择同一容器内 2–32 个未锁定图形');
 const ordered=childrenOf(doc,parent).filter(id=>roots.includes(id));
 if(ordered.some(id=>!['rect','ellipse','path'].includes(doc.nodes[id].type)||!hasBooleanArea(doc.nodes[id].path)))throw new Error('布尔运算支持矩形、椭圆、闭合路径或已填色的闭合区域');
 const issues=editableBooleanIssues({operation,operands:ordered.map(id=>booleanOperand(doc.nodes[id]))});if(issues.length)throw new Error(issues[0]);
 if(doc.nodes[parent]?.layout&&doc.nodes[parent].layout!.mode!=='none')throw new Error('请先关闭所在容器的自动布局');
 const project=new paperCore.Project(undefined!);
 try{
  const items=ordered.map(id=>{const n=resolveNode(doc,id),item=paperPath(n);item.transform(new paperCore.Matrix(...localMatrix(n)));return item;});
  const result=combine(items,operation);
  result.reorient(true,true);if(Math.abs((result as paper.Path|paper.CompoundPath).area)<1e-8)throw new Error('运算结果为空，原图形已保留');return vectorPath(result);
 }finally{project.remove();}
}
export function outlineStrokes(n:DesignNode):{path:VectorPath;color:string}[]{
 if(!['rect','ellipse','line','path'].includes(n.type))throw new Error('描边轮廓化支持矩形、椭圆、直线和路径');
 const strokes=strokeLayers(n.paint).filter(s=>s.visible&&strokeMaxWidth(s)>0);if(!strokes.length)throw new Error('请先设置可见描边');
 if(n.path&&n.path.contours.reduce((sum,c)=>sum+c.anchors.length,0)>2000)throw new Error('描边轮廓化最多支持 2000 个锚点');
 const project=new paperCore.Project(undefined!);
 try{return strokes.map(stroke=>{
  const contours:VectorPath['contours']=[];
  for(const part of strokeGeometry(n,stroke)){
   const source=paperCore.PathItem.create(part.data);source.fillRule=part.evenOdd?'evenodd':'nonzero';
   const pieces=part.filled?[source]:dashPaths(source,part.solid?[]:stroke.dash||[],(stroke.dashOffset||0)+(part.dashOffset||0)).map(path=>{
    const dot=(path as DottedPath).strokeDot;if(dot){if(stroke.cap==='round')return new paperCore.Path.Circle(dot.point,part.width/2);if(stroke.cap==='square'){const box=new paperCore.Path.Rectangle(new paperCore.Rectangle(dot.point.x-part.width/2,dot.point.y-part.width/2,part.width,part.width));box.rotate(dot.angle,dot.point);return box;}return new paperCore.CompoundPath({children:[],insert:false});}
    return path.outline({width:part.width,join:stroke.join||'miter',cap:stroke.cap||'butt',miterLimit:stroke.miterLimit||10,insert:false});
   });
   for(let result of pieces){if(part.clip){const clip=paperCore.PathItem.create(part.clip);clip.fillRule='evenodd';result=result.intersect(clip,{insert:false});}
    if(!(result as paper.Path).segments?.length&&!(result as paper.CompoundPath).children?.length)continue;
    if(part.evenOdd)result.fillRule='evenodd';result.reorient(true,true);contours.push(...vectorPath(result).contours);
    if(contours.reduce((sum,c)=>sum+c.anchors.length,0)>4096)throw new Error('描边轮廓超过 4096 个锚点，请增大虚线间隔或拆分路径');
   }
  }
  if(!contours.length)throw new Error('描边没有可见轮廓');return {path:{fillRule:'nonzero',contours} as VectorPath,color:stroke.color};
 });}finally{project.remove();}
}
type DottedPath=paper.Path & {strokeDot?:{point:paper.Point;angle:number}};
function dashPaths(item:paper.PathItem,pattern:number[],offset:number):paper.PathItem[]{
 if(!pattern.length)return [item];const dash=pattern.length%2?[...pattern,...pattern]:pattern,total=dash.reduce((a,b)=>a+b,0);if(total<=0)throw new Error('虚线间隔无效');
 const paths=item instanceof paperCore.Path?[item]:(item as paper.CompoundPath).children as paper.Path[],result:paper.Path[]=[];let budget=0;
 for(const input of paths){const firstIndex=result.length;let phase=((offset%total)+total)%total,index=0;while(phase>0&&phase>=dash[index]){phase-=dash[index];index=(index+1)%dash.length;}
  const base=input.clone({insert:false});if(base.closed)base.splitAt(0);let position=0,remaining=dash[index]-phase;
  while(position<base.length-1e-8){if(++budget>4096)throw new Error('虚线过密，请增大间隔或拆分路径');const end=Math.min(base.length,position+remaining);
   if(index%2===0){let piece=base.clone({insert:false});if(end-position<=1e-8){const p=base.getPointAt(position),t=base.getTangentAt(position);piece.remove();piece=new paperCore.Path.Line(p,p);(piece as DottedPath).strokeDot={point:p,angle:t.angle};}else if(end<base.length-1e-8)piece.splitAt(end)?.remove();if(position>1e-8&&end-position>1e-8){const tail=piece.splitAt(position);piece.remove();if(tail)piece=tail;}if(input.closed&&position===0&&end===base.length)piece.closed=true;result.push(piece);}
   position=end;index=(index+1)%dash.length;remaining=dash[index];
  }
  const first=result[firstIndex],last=result.at(-1);if(input.closed&&first&&last&&first!==last&&first.firstSegment.point.getDistance(base.firstSegment.point)<1e-7&&last.lastSegment.point.getDistance(base.lastSegment.point)<1e-7){last.join(first);result.splice(firstIndex,1);}
 }
 return result;
}
