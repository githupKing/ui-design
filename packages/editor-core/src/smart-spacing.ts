import type {DesignDocument} from '@design/document';
import {isDescendant,nodeBounds,topLevelSelection,unionBounds,worldMatrix,type Bounds,type Point} from './geometry';
import {layerAncestors} from './selection';
import {referenceSnapValues} from './layout-aids';
import type {DistanceLine} from './layer-measurement';

type Axis='x'|'y';
export interface SnapBox extends Bounds {id:string}
export interface MoveSnapContext {moving:Bounds;targets:SnapBox[];parent?:Bounds;references:{x:number[];y:number[]};automatic:boolean}
export interface MoveSnapResult {delta:Point;alignments:{axis:Axis;value:number}[];gaps:DistanceLine[]}
const end=(box:Bounds,axis:Axis)=>box[axis]+box[axis==='x'?'width':'height'];
const crossOverlap=(boxes:Bounds[],axis:Axis)=>{
 const other=axis==='x'?'y':'x',start=Math.max(...boxes.map(b=>b[other])),finish=Math.min(...boxes.map(b=>end(b,other)));
 return {start,finish,valid:finish-start>1e-7};
};

/** Built once per drag/scope/modifier change, so world transforms aren't traversed on every move. */
export function createMoveSnapContext(doc:DesignDocument,pageId:string,selection:string[],parentId?:string,duplicate=false):MoveSnapContext{
 const ids=topLevelSelection(doc,selection),parent=parentId||(ids.every(id=>doc.nodes[id].parentId===doc.nodes[ids[0]].parentId)?doc.nodes[ids[0]]?.parentId:pageId)||pageId;
 const children=doc.nodes[parent]?.children||doc.pages.find(p=>p.id===parent)?.children||[];
 const targets=children.filter(id=>[...layerAncestors(doc,id),id].every(key=>doc.nodes[key].visible)&&(!ids.some(root=>id===root||isDescendant(doc,id,root))||duplicate));
 const box=(id:string)=>nodeBounds(doc.nodes[id],worldMatrix(doc,id));
 return {moving:unionBounds(ids.map(box)),targets:targets.map(id=>({...box(id),id})),parent:doc.nodes[parent]?box(parent):undefined,references:referenceSnapValues(doc,pageId,parent),automatic:!!doc.nodes[parent]?.layout&&doc.nodes[parent].layout!.mode!=='none'};
}

type SpacingMatch={offset:number;lines:DistanceLine[]};
/** Only the adjacent neighbours in the same row/column can define a repeated gap. */
function spacingMatches(moving:Bounds,targets:SnapBox[],axis:Axis,tolerance:number):SpacingMatch[]{
 const other=axis==='x'?'y':'x',movingEnd=end(moving,axis),crossEnd=end(moving,other);
 let left:SnapBox|undefined,leftNext:SnapBox|undefined,right:SnapBox|undefined,rightNext:SnapBox|undefined;
 // Keep only two neighbours per side, without per-candidate arrays or sorting.
 for(const box of targets){
  if(Math.min(crossEnd,end(box,other))-Math.max(moving[other],box[other])<=1e-7)continue;
  const finish=end(box,axis);
  if(finish<=moving[axis]+tolerance){
   if(!left||finish>end(left,axis)){leftNext=left;left=box;}
   else if(!leftNext||finish>end(leftNext,axis))leftNext=box;
  }
  if(box[axis]>=movingEnd-tolerance){
   if(!right||box[axis]<right[axis]){rightNext=right;right=box;}
   else if(!rightNext||box[axis]<rightNext[axis])rightNext=box;
  }
 }
 const result:SpacingMatch[]=[],size=moving[axis==='x'?'width':'height'];
 function add(a:Bounds,b:Bounds,c:Bounds,offset:number){
  if(Math.abs(offset)>tolerance+1e-7)return;
  const cross=crossOverlap([a,b,c],axis),gaps=[b[axis]-end(a,axis),c[axis]-end(b,axis)];
  if(!cross.valid||gaps.some(g=>g<0)||Math.abs(gaps[0]-gaps[1])>1e-6)return;
  const middle=(cross.start+cross.finish)/2,point=(value:number)=>axis==='x'?{x:value,y:middle}:{x:middle,y:value};
  result.push({offset,lines:[[a,b],[b,c]].map(([first,second],i)=>({axis,from:point(end(first,axis)),to:point(second[axis]),distance:gaps[i]}))});
 }
 if(left&&right&&left.id!==right.id){
  const position=(end(left,axis)+right[axis]-size)/2;
  add(left,{...moving,[axis]:position},right,position-moving[axis]);
 }
 if(left&&leftNext){
  const b=left,a=leftNext,gap=b[axis]-end(a,axis),position=end(b,axis)+gap;
  if(gap>=0)add(a,b,{...moving,[axis]:position},position-moving[axis]);
 }
 if(right&&rightNext){
  const b=right,c=rightNext,gap=c[axis]-end(b,axis),position=b[axis]-gap-size;
  if(gap>=0)add({...moving,[axis]:position},b,c,position-moving[axis]);
 }
 return result.sort((a,b)=>Math.abs(a.offset)-Math.abs(b.offset));
}

/** All tolerances are screen pixels; returned geometry and distance labels are design pixels. */
export function snapMove(context:MoveSnapContext,delta:Point,scale:number,locked?:Axis,guideSnap=true):MoveSnapResult{
 const result:MoveSnapResult={delta:{...delta},alignments:[],gaps:[]};
 if(context.automatic||!Number.isFinite(scale)||scale<=0)return result;
 const tolerance=6/scale,boxes=[...context.targets,...(context.parent?[context.parent]:[])];
 const moved=()=>({...context.moving,x:context.moving.x+result.delta.x,y:context.moving.y+result.delta.y});
 for(const axis of ['x','y'] as const){
  if(axis===locked)continue;
  const moving=moved(),edges=[moving[axis],(moving[axis]+end(moving,axis))/2,end(moving,axis)];
  let best=tolerance+1e-7,offset=0,line:number|undefined,nearAlignment=false;
  const consider=(value:number,near:boolean)=>{for(const edge of edges){const change=value-edge;if(Math.abs(change)<best-1e-7||Math.abs(change)<=best+1e-7&&near&&!nearAlignment){best=Math.abs(change);offset=change;line=value;nearAlignment=near;}}};
  const other=axis==='x'?'y':'x',crossEnd=end(moving,other);
  for(const b of boxes){const near=Math.min(crossEnd,end(b,other))-Math.max(moving[other],b[other])>1e-7;consider(b[axis],near);consider((b[axis]+end(b,axis))/2,near);consider(end(b,axis),near);}
  if(guideSnap)for(const value of context.references[axis])consider(value,true);
  const spacing=spacingMatches(moving,context.targets,axis,tolerance)[0];
  if(spacing&&(!nearAlignment&&best>1e-6||Math.abs(spacing.offset)<=best+1e-7)){offset=spacing.offset;line=undefined;}
  result.delta[axis]+=offset;
  if(line!==undefined)result.alignments.push({axis,value:line});
 }
 // Re-evaluate after both axes snap: labels must describe the actual preview and committed geometry.
 const final=moved();
 for(const axis of ['x','y'] as const){const match=spacingMatches(final,context.targets,axis,1e-6)[0];if(match)result.gaps.push(...match.lines);}
 return result;
}
