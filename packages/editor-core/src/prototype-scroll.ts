import type {DesignDocument} from '@design/document';
import {invert,localMatrix,multiply,nodeBounds,transformPoint,unionBounds,type Matrix,type Point} from './geometry';
const identity:Matrix=[1,0,0,1,0,0];
/** A nested scroll viewport bounds its own overflow; fixed subtrees do not extend the scroll range. */
export function prototypeScrollExtent(doc:DesignDocument,frameId:string){
 const boxes:ReturnType<typeof nodeBounds>[]=[],walk=(id:string,matrix:Matrix)=>{const n=doc.nodes[id];if(!n.visible||n.prototypePosition?.mode==='fixed')return;const m=multiply(matrix,localMatrix(n));boxes.push(nodeBounds(n,m));if(n.type==='frame'&&(n.clipContent||n.prototypeScroll))return;n.children.forEach(id=>walk(id,m));};
 doc.nodes[frameId].children.forEach(id=>walk(id,identity));const b=unionBounds(boxes),n=doc.nodes[frameId];return {x:Math.max(0,b.x+b.width-n.width),y:Math.max(0,b.y+b.height-n.height)};
}
/** All poses are expressed in their original parents, including nested fixed/sticky descendants. */
export function prototypeScrollPositions(doc:DesignDocument,frameId:string,offset:Point){
 const positions=new Map<string,Point>(),root=doc.nodes[frameId];
 const walk=(id:string,originalParent:Matrix,currentParent:Matrix,parentHeight:number,parentWidth:number,first=false)=>{
  const n=doc.nodes[id];if(!n.visible)return;const original=multiply(originalParent,localMatrix(n)),base={x:n.x-(first?offset.x:0),y:n.y-(first?offset.y:0)};
  let current=multiply(currentParent,localMatrix({...n,...base}));const mode=n.prototypePosition;
  if(mode?.mode==='fixed'){
   const inv=invert(currentParent),dx=original[4]-current[4],dy=original[5]-current[5];base.x+=inv[0]*dx+inv[2]*dy;base.y+=inv[1]*dx+inv[3]*dy;current=multiply(currentParent,localMatrix({...n,...base}));
  }else if(mode?.mode==='sticky'){
   const box=nodeBounds(n,current),parentBox=nodeBounds({width:parentWidth,height:parentHeight} as typeof n,currentParent);
   // Root sticky content remains inside the viewport; nested content also stops at its parent's end.
   const maxY=first?root.height-box.height:parentBox.y+parentBox.height-box.height,maxX=first?root.width-box.width:parentBox.x+parentBox.width-box.width;
   const dx=mode.left===undefined?0:Math.max(0,Math.min(mode.left,maxX)-box.x),dy=Math.max(0,Math.min(mode.top??0,maxY)-box.y);
   const inv=invert(currentParent);base.x+=inv[0]*dx+inv[2]*dy;base.y+=inv[1]*dx+inv[3]*dy;current=multiply(currentParent,localMatrix({...n,...base}));
  }
  positions.set(id,base);
  if(n.prototypeScroll)return;
  n.children.forEach(key=>walk(key,original,current,n.height,n.width));
 };
 root.children.forEach(id=>walk(id,identity,identity,root.height,root.width,true));return positions;
}

/** Align the destination inside each nested viewport, from the inner one out.
 * The result is absolute, so a second click does not accumulate a scroll delta. */
export function prototypeDestinations(doc:DesignDocument,board:string,target:string,margin=0){
 const offsets=new Map<string,Point>();
 let matrix=identity;
 const dest=doc.nodes[target];
 if(!dest)return offsets;
 for(let id=target;id!==board;){
  const node=doc.nodes[id],parent=doc.nodes[node?.parentId];
  if(!node?.visible||!parent)return new Map<string,Point>();
  matrix=multiply(localMatrix(node),matrix);
  if(parent.prototypeScroll&&node.prototypePosition?.mode!=='fixed'){
   const box=nodeBounds(dest,matrix),max=prototypeScrollExtent(doc,parent.id);
   let top=0,left=0;
   for(const key of parent.children){
    const pin=doc.nodes[key];
    if(!pin.visible||key===id||!['sticky','fixed'].includes(pin.prototypePosition?.mode||''))continue;
    const b=nodeBounds(pin);
    if((b.y<=1||pin.prototypePosition?.mode==='sticky')&&b.height<parent.height*.6&&b.x<box.x+box.width&&b.x+b.width>box.x)
     top=Math.max(top,(pin.prototypePosition?.top??Math.max(0,b.y))+b.height);
    if(b.x<=1&&b.width<parent.width*.6&&b.height>=parent.height*.5)left=Math.max(left,b.x+b.width);
   }
   const x=parent.prototypeScroll==='vertical'?0:Math.min(max.x,Math.max(0,box.x-left-margin));
   const y=parent.prototypeScroll==='horizontal'?0:Math.min(max.y,Math.max(0,box.y-top-margin));
   offsets.set(parent.id,{x,y});
   matrix=multiply([1,0,0,1,-x,-y],matrix);
  }
  id=parent.id;
 }
 return offsets;
}

/** Keep pinned siblings above moving content in both the preview and its hit tree. */
export function prototypeBoard(doc:DesignDocument,frameId:string):DesignDocument{
 const page=doc.pages[0].id,nodes:DesignDocument['nodes']={};
 const order=(id:string)=>doc.nodes[id].prototypePosition?.mode==='fixed'?2:doc.nodes[id].prototypePosition?.mode==='sticky'?1:0;
 const visit=(id:string)=>{
  const n=doc.nodes[id];nodes[id]=n;
  if(!n.children.length)return;
  if(!n.mask&&n.children.some((key,i)=>i>0&&order(key)<order(n.children[i-1]))){
   nodes[id]={...n,children:[...n.children].sort((a,b)=>order(a)-order(b))};
  }
  n.children.forEach(visit);
 };
 visit(frameId);
 nodes[frameId]={...nodes[frameId],parentId:page,x:0,y:0,rotation:0,visible:true};
 return {...doc,pages:[{id:page,name:'Preview',children:[frameId]}],nodes};
}
