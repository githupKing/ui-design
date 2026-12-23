import Konva from 'konva';
import type {DesignDocument} from '@design/document';
import {matrixRenderTransform,multiply,localMatrix,instanceRoot,layoutDragPreview,planLayoutDrag,transformPoint,worldMatrix} from '@design/editor-core';

/** Visual-only reorder feedback. The document and undo stack are untouched until pointerup. */
export function createLayoutDragFeedback(container:HTMLElement,stage:Konva.Stage,scene:Konva.Layer,overlay:Konva.Layer,index:Map<string,Konva.Group>,refresh:(node:Konva.Node)=>void){
 const hints=new Konva.Group({listening:false});overlay.add(hints);
 const status=document.createElement('div');status.setAttribute('role','status');status.setAttribute('aria-live','polite');status.hidden=true;
 Object.assign(status.style,{position:'absolute',top:'44px',left:'50%',transform:'translateX(-50%)',padding:'7px 12px',borderRadius:'8px',background:'#fff',color:'#5144bf',boxShadow:'0 2px 12px #2222',fontSize:'12px',pointerEvents:'none',zIndex:'3',whiteSpace:'nowrap',maxWidth:'90%',overflow:'hidden',textOverflow:'ellipsis'});container.append(status);
 const original=new Map<string,{x:number;y:number}>(),tweens=new Map<string,Konva.Tween>();let key='';
 function clear(){
  for(const tween of tweens.values())tween.destroy();tweens.clear();
  for(const [id,position]of original){const node=index.get(id);if(node){node.position(position);refresh(node);}}
  original.clear();key='';hints.destroyChildren();status.hidden=true;scene.batchDraw();overlay.batchDraw();
 }
 function update(doc:DesignDocument,updates:{id:string;x:number;y:number}[]){
  const plans=planLayoutDrag(doc,updates).filter(plan=>!instanceRoot(doc,plan.parentId));
  const next=JSON.stringify(plans.map(p=>[p.parentId,p.children]));if(next===key)return;key=next;
  hints.destroyChildren();if(!plans.length){status.hidden=true;overlay.batchDraw();return;}
  const preview=layoutDragPreview(doc,plans),moving=new Set(updates.map(n=>n.id));
  const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  for(const [id,position]of preview.geometry){
   const node=index.get(id);if(!node||moving.has(id)||!doc.nodes[id].visible)continue;
   if(Math.abs(node.x()-position.x)<.001&&Math.abs(node.y()-position.y)<.001&&!tweens.has(id))continue;
   if(!original.has(id))original.set(id,{x:doc.nodes[id].x,y:doc.nodes[id].y});
   tweens.get(id)?.destroy();tweens.delete(id);
   if(reduced){node.position(position);refresh(node);}
   else{const tween=new Konva.Tween({node,duration:.12,x:position.x,y:position.y,easing:Konva.Easings.EaseOut,onUpdate:()=>refresh(node)});tweens.set(id,tween);tween.play();}
  }
  const scale=stage.scaleX();
  for(const plan of plans){
   const matrix=worldMatrix(doc,plan.parentId),line=preview.lines.get(plan.parentId)||plan.line;
   const points=line.map(p=>transformPoint(matrix,p));
   hints.add(new Konva.Line({points:points.flatMap(p=>[p.x,p.y]),stroke:'#7565eb',strokeWidth:3/scale,lineCap:'round'}));
   for(const p of points)hints.add(new Konva.Circle({x:p.x,y:p.y,radius:3/scale,fill:'#7565eb',stroke:'#fff',strokeWidth:1/scale}));
   for(const id of plan.moving){const target=preview.geometry.get(id);if(!target)continue;const n=doc.nodes[id];
    const pose=matrixRenderTransform(multiply(matrix,localMatrix({...n,...target})));
    hints.add(new Konva.Rect({...pose,width:target.width,height:target.height,stroke:'#7565eb',strokeWidth:1/scale,dash:[4/scale,3/scale],fill:'#7565eb0c',cornerRadius:Math.min(n.paint.radius,6)}));
   }
  }
  status.textContent=plans.length===1?`松开后调整「${doc.nodes[plans[0].parentId].name}」中的顺序 · Esc 取消`:'松开后调整自动布局顺序 · Esc 取消';status.hidden=false;scene.batchDraw();overlay.batchDraw();
 }
 return {update,clear,destroy(){clear();hints.destroy();status.remove();}};
}
