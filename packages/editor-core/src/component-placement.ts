import type {DesignDocument} from '@design/document';
import {canvasDropParent} from './drag-editing';
import {childrenOf,invert,nodeBounds,transformPoint,worldMatrix,pixelAlignedPoint,type Bounds,type Point} from './geometry';
import {planLayoutDrag} from './layout-editing';

/** Clicking the asset tray inserts near the last copy, without moving the camera.
 * The placement is in parent coordinates. Pointer drops and flow layout have their own rules. */
export function componentClickPosition(doc:DesignDocument,id:string,viewport?:Bounds){
 const item=doc.nodes[id],parent=doc.nodes[item.parentId];
 if(parent?.layout&&parent.layout.mode!=='none'&&item.layoutItem?.position!=='absolute')return;
 const area=parent?{x:0,y:0,width:parent.width,height:parent.height}:viewport;
 const bounds=nodeBounds(item),{width,height}=bounds;
 const gaps=parent?12:32;
 let anchor:Bounds|undefined;
 const occupied=childrenOf(doc,item.parentId).flatMap(key=>{
   const sibling=doc.nodes[key];if(!sibling.visible)return [];
   const box=nodeBounds(sibling);
   if(key===item.instance?.componentId||sibling.instance?.componentId===item.instance?.componentId)anchor=box;
   return [box];
 });
 const first=anchor||bounds;
 const offsets={x:item.x-bounds.x,y:item.y-bounds.y};
 const candidates:Point[]=[];
 function around(b:Bounds){
   candidates.push({x:b.x+b.width+gaps,y:b.y},{x:b.x,y:b.y+b.height+gaps},
    {x:b.x-width-gaps,y:b.y},{x:b.x,y:b.y-height-gaps});
 }
 if(anchor)around(anchor);
 else if(area)candidates.push({x:area.x+(area.width-width)/2,y:area.y+(area.height-height)/2});
 if(area){
   const right=area.x+area.width-width,bottom=area.y+area.height-height;
   for(const x of [area.x+gaps,right-gaps,area.x,right])for(const y of [area.y+gaps,bottom-gaps,area.y,bottom])candidates.push({x,y});
   // Bound the work even for a page with thousands of layers.
   for(const b of occupied.slice(-12))around(b);
 }
 const fits=({x,y}:Point)=>!area||x>=area.x&&y>=area.y&&x+width<=area.x+area.width&&y+height<=area.y+area.height;
 const free=({x,y}:Point)=>occupied.every(b=>x>=b.x+b.width||y>=b.y+b.height||x+width<=b.x||y+height<=b.y);
 const point=candidates.map(p=>({x:Math.round(p.x),y:Math.round(p.y)})).find(p=>fits(p)&&free(p));
 if(!point&&parent)throw Error('容器内没有足够的空位，请将组件拖到目标位置');
 const chosen=point??{x:Math.ceil(occupied.reduce((edge,b)=>Math.max(edge,b.x+b.width),first.x)+gaps),y:first.y};
 return {x:chosen.x+offsets.x,y:chosen.y+offsets.y};
}

/** The pointer follows the centre of the new instance, in the destination's axes. */
export function componentPlacement(doc:DesignDocument,mainId:string,pageId:string,point:Point){
 const main=doc.nodes[mainId];
 if(!main?.component||!Number.isFinite(point.x)||!Number.isFinite(point.y))throw new Error('组件或落点无效');
 const parentId=canvasDropParent(doc,pageId,[mainId],point);
 if(!parentId)throw new Error('请选择可用画板');
 const matrix=worldMatrix(doc,parentId),local=transformPoint(invert(matrix),point);
 const position=pixelAlignedPoint(doc,parentId,{x:local.x-main.width/2,y:local.y-main.height/2});
 const parent=doc.nodes[parentId];
 const flow=!!parent?.layout&&parent.layout.mode!=='none'&&main.layoutItem?.position!=='absolute';
 // Lend the source bounds to the ordering algorithm without cloning or modifying the document.
 let line:[Point,Point]|undefined,before:string|undefined;
 if(flow){
  // Frozen snapshot entries cannot be shadowed with ordinary assignment.
  const nodes=Object.create(doc.nodes,{
    [mainId]:{value:{...main,...position,parentId}},
    [parentId]:{value:{...parent,children:[...parent.children,mainId]}}
  }) as DesignDocument['nodes'];
  const plan=planLayoutDrag({...doc,nodes},[{id:mainId,...position}])[0];
  line=plan?.line;before=plan?.before;
 }
 return {parentId,position,matrix,line,before,flow};
}
