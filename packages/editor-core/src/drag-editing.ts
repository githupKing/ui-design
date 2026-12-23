import type {DesignDocument,DesignNode} from '@design/document';
import {instanceRoot} from './components';
import {identity,invert,multiply,localMatrix,transformPoint,worldMatrix,topLevelSelection,type Point,type Matrix} from './geometry';

export interface DragGeometry extends Point {id:string}
export interface DragOptions {duplicate?:boolean;parentId?:string}

/** The deepest visible frame under the pointer, excluding the moved subtrees. */
export function canvasDropParent(doc:DesignDocument,pageId:string,ids:string[],point:Point,edgeTolerance=0):string|undefined{
 const roots=topLevelSelection(doc,ids),excluded=new Set(roots);
 if(roots.some(id=>instanceRoot(doc,doc.nodes[id].parentId)))return;
 // A text click on a frame edge can be rounded to the previous screen pixel.
 // Prefer exact siblings over a tolerant hit. A drag always uses zero tolerance.
 type Target={id:string;near:boolean};
 const children=(ids:string[],matrix:Matrix):Target|undefined=>{
  let near:Target|undefined;
  for(let i=ids.length-1;i>=0;i--){
   const target=visit(ids[i],matrix);
   if(target&&!target.near)return target;
   if(target&&!near)near=target;
  }
  return near;
 };
 const visit=(id:string,parent:Matrix):Target|undefined=>{
  const n=doc.nodes[id];if(!n.visible||n.locked||n.instance||excluded.has(id))return;
  if(n.type!=='frame'&&!n.children.length)return;
  const matrix=multiply(parent,localMatrix(n)),p=transformPoint(invert(matrix),point),inside=p.x>=0&&p.y>=0&&p.x<=n.width&&p.y<=n.height;
  const near=!inside&&edgeTolerance>0&&p.x>=-edgeTolerance&&p.y>=-edgeTolerance&&p.x<=n.width+edgeTolerance&&p.y<=n.height+edgeTolerance;
  if(n.type==='frame'&&n.clipContent&&!inside&&!near)return;
  return children(n.children,matrix)??(n.type==='frame'&&(inside||near)?{id,near}:undefined);
 };
 const page=doc.pages.find(p=>p.id===pageId);if(!page)return;
 const target=children(page.children,identity())?.id??pageId;
 // A group remains a group while moving its child within the same containing frame.
 const frameAncestor=(id:string):string=>{const n=doc.nodes[id];return !n?id:n.type==='frame'?id:frameAncestor(n.parentId);};
 if(roots.length&&roots.every(id=>doc.nodes[id].parentId!==target&&frameAncestor(doc.nodes[id].parentId)===target))return;
 return target;
}

export function droppedTransform(doc:DesignDocument,update:DragGeometry,parentId:string){
 const n=doc.nodes[update.id];
 return multiply(invert(worldMatrix(doc,parentId)),multiply(worldMatrix(doc,n.parentId),localMatrix({...n,x:update.x,y:update.y})));
}

/** Panel edits change the other dimension once, before responsive-layout handling. */
export function proportionalSize<T extends {width?:number;height?:number}>(node:DesignNode,patch:T):T{
 if(!node.constrainProportions||node.type==='line'||node.width<=0||node.height<=0)return patch;
 if(patch.width!==undefined&&patch.height===undefined)return {...patch,height:patch.width*node.height/node.width};
 if(patch.height!==undefined&&patch.width===undefined)return {...patch,width:patch.height*node.width/node.height};
 return patch;
}
