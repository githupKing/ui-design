import {matrixRenderTransform,type Matrix} from '@design/editor-core';
import Konva from 'konva';
import type {DesignDocument} from '@design/document';
import {worldMatrix} from '@design/editor-core';

/** Lift the dragged shapes above clipping frames without changing document parents. */
export function createDragFeedback(container:HTMLElement,overlay:Konva.Layer,index:Map<string,Konva.Group>,refresh:(node:Konva.Node)=>void){
 const lifted=new Konva.Group({listening:false}),hint=new Konva.Group({listening:false});overlay.add(lifted,hint);
 const status=document.createElement('div');status.setAttribute('role','status');status.hidden=true;
 Object.assign(status.style,{position:'absolute',top:'12px',left:'50%',transform:'translateX(-50%)',padding:'7px 12px',borderRadius:'8px',background:'#fff',color:'#5144bf',boxShadow:'0 2px 12px #2222',fontSize:'12px',pointerEvents:'none',zIndex:'3',whiteSpace:'nowrap',maxWidth:'90%',overflow:'hidden',textOverflow:'ellipsis'});container.append(status);
 type Entry={id:string;node:Konva.Group;parent:Konva.Container;z:number;ghost?:Konva.Group};
 let entries:Entry[]=[],copy=false,key='';
 function begin(doc:DesignDocument,ids:string[]){
  if(entries.length)return;
  entries=ids.filter(id=>index.has(id)).map(id=>{const node=index.get(id)!;return {id,node,parent:node.getParent()!,z:node.zIndex()};});
  for(const entry of entries){const m=worldMatrix(doc,doc.nodes[entry.id].parentId),wrap=new Konva.Group({...matrixRenderTransform(m as Matrix),opacity:entry.parent.getAbsoluteOpacity(),listening:false});lifted.add(wrap);entry.node.moveTo(wrap);refresh(entry.parent);}
 }
 function update(doc:DesignDocument,duplicate:boolean,parentId?:string){
  if(copy!==duplicate){copy=duplicate;
   for(const entry of entries){entry.ghost?.destroy();entry.ghost=undefined;
    if(copy){const n=doc.nodes[entry.id],ghost=entry.node.clone({x:n.x,y:n.y,listening:false,id:''});entry.parent.add(ghost);ghost.zIndex(Math.min(entry.z,entry.parent.getChildren().length-1));entry.ghost=ghost;}
    refresh(entry.parent);
   }
  }
  const target=parentId?doc.nodes[parentId]:undefined,changed=parentId&&entries.some(entry=>doc.nodes[entry.id].parentId!==parentId);
  const next=JSON.stringify([duplicate,parentId]);if(key!==next){key=next;hint.destroyChildren();
   if(target&&(changed||duplicate)){const m=worldMatrix(doc,target.id),scale=overlay.getStage()!.scaleX();hint.add(new Konva.Rect({...matrixRenderTransform(m as Matrix),width:target.width,height:target.height,stroke:'#7565eb',strokeWidth:2/scale,fill:'#7565eb0a',listening:false}));}
   status.hidden=!duplicate&&!changed;
   if(!status.hidden)status.textContent=(duplicate?'复制': '移动')+(target?`到「${target.name}」`:changed?'到当前页面':'选中图层')+(target?.layout&&target.layout.mode!=='none'?' · 自动排列':'')+' · Esc 取消';
  }
  overlay.batchDraw();
 }
 function clear(){
  for(const entry of entries)entry.ghost?.destroy();
  for(const entry of [...entries].sort((a,b)=>a.z-b.z)){entry.node.moveTo(entry.parent);entry.node.zIndex(Math.min(entry.z,entry.parent.getChildren().length-1));refresh(entry.parent);}
  entries=[];copy=false;key='';lifted.destroyChildren();hint.destroyChildren();status.hidden=true;overlay.batchDraw();
 }
 return {begin,update,clear,destroy(){clear();lifted.destroy();hint.destroy();status.remove();}};
}
