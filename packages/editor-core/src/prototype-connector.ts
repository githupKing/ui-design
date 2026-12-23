import type {DesignDocument,PrototypeInteraction} from '@design/document';
import {invert,transformPoint,worldMatrix,isLocked,type Point} from './geometry';

export function linkFrames(doc:DesignDocument,pageId:string){
 return (doc.pages.find(p=>p.id===pageId)?.children||[]).flatMap(id=>{
   const n=doc.nodes[id];
   if(n.type!=='frame'||!n.visible||n.opacity<=0)return [];
   const matrix=worldMatrix(doc,id);
   return [{id,matrix,inverse:invert(matrix),width:n.width,height:n.height}];
 }).reverse();
}
export function linkTarget(frames:ReturnType<typeof linkFrames>,p:Point){
 return frames.find(f=>{
   const local=transformPoint(f.inverse,p);
   return local.x>=0&&local.y>=0&&local.x<=f.width&&local.y<=f.height;
 });
}
export function linkable(doc:DesignDocument,id:string){
 if(!doc.nodes[id]||isLocked(doc,id))return false;
 for(let n=doc.nodes[id];n;n=doc.nodes[n.parentId])if(!n.visible||!n.opacity)return false;
 return true;
}
export function connectPrototype(doc:DesignDocument,id:string,targetId:string):PrototypeInteraction[]{
 if(!linkable(doc,id))throw Error('请选中可编辑的可见图层');
 let root=doc.nodes[id];while(doc.nodes[root.parentId])root=doc.nodes[root.parentId];
 const target=doc.nodes[targetId];
 if(root.id===targetId||!target?.visible||!target.opacity||target.type!=='frame'||root.parentId!==target.parentId)
   throw Error('请将连线拖到本页的其他画板');
 const items=doc.nodes[id].interactions||[],click=items.find(a=>a.trigger==='click');
 if(!click)return [...items,{trigger:'click',action:'navigate',targetId,delay:1000,transition:'fade',duration:250}];
 if(click.action!=='navigate'&&click.action!=='overlay')throw Error('此图层已有点击动作，请先在原型面板修改');
 return items.map(a=>a===click?{...a,targetId}:a);
}
