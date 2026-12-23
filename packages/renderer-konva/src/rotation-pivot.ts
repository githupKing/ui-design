import Konva from 'konva';
import type {DesignDocument} from '@design/document';
import {invert,multiply,worldMatrix,matrixRenderTransform,nodeBounds,unionBounds,topLevelSelection,isLocked,type Point,type Matrix} from '@design/editor-core';
export function createRotationPivotTools(stage:Konva.Stage,overlay:Konva.Layer,index:Map<string,Konva.Group>,options:{document:()=>DesignDocument|undefined;selection:()=>string[];enabled:()=>boolean;changed:(p:Point|undefined)=>void;rotate:(ids:string[],degrees:number,p:Point)=>void;refresh:(group:Konva.Group)=>void;error:(message:string)=>void}){
 const layer=new Konva.Group({listening:false});overlay.add(layer);let pivot:Point|undefined,handle:Point|undefined;
 let drag:{kind:'pivot'|'rotate';doc:DesignDocument;ids:string[];start:Point;pivot:Point;degrees:number;current?:Point;matrices:Map<string,Matrix>}|undefined;
 function draw(){layer.destroyChildren();handle=undefined;const doc=options.document();if(!pivot||!doc||!options.enabled())return;
  const ids=topLevelSelection(doc,options.selection());if(!ids.length||ids.some(id=>isLocked(doc,id)||!index.has(id)))return;
  const scale=stage.scaleX(),b=unionBounds(ids.map(id=>nodeBounds(doc.nodes[id],worldMatrix(doc,id))));handle=drag?.current||{x:b.x+b.width/2,y:b.y-28/scale};
  layer.add(new Konva.Line({points:[handle.x,b.y,handle.x,handle.y],stroke:'#7565eb',strokeWidth:1/scale}),new Konva.Circle({...handle,radius:5/scale,fill:'#fff',stroke:'#7565eb',strokeWidth:1.5/scale}));
  layer.add(new Konva.Circle({...pivot,radius:6/scale,fill:'#fff',stroke:'#7565eb',strokeWidth:1/scale}),new Konva.Line({points:[pivot.x-10/scale,pivot.y,pivot.x+10/scale,pivot.y],stroke:'#7565eb',strokeWidth:1/scale}),new Konva.Line({points:[pivot.x,pivot.y-10/scale,pivot.x,pivot.y+10/scale],stroke:'#7565eb',strokeWidth:1/scale}));overlay.batchDraw();
 }
 function reset(){if(drag)for(const id of drag.ids){const node=index.get(id);if(node){node.setAttrs(matrixRenderTransform(drag.matrices.get(id)!));options.refresh(node);}}stage.batchDraw();}
 return {
  active:()=>!!drag,enabled:()=>!!pivot&&!!handle,
  set(point:Point|undefined){pivot=point;draw();},draw,
  down(point:Point){if(!pivot||!handle||!options.enabled())return false;const d=(p:Point)=>Math.hypot(p.x-point.x,p.y-point.y)*stage.scaleX(),kind=d(pivot)<10?'pivot':d(handle)<9?'rotate':undefined,doc=options.document();if(!kind||!doc)return false;
   const ids=topLevelSelection(doc,options.selection());drag={kind,doc,ids,start:point,pivot:{...pivot},degrees:0,matrices:new Map(ids.map(id=>[id,[...index.get(id)!.getTransform().getMatrix()] as Matrix]))};return true;
  },
  move(point:Point,shift:boolean){if(!drag)return false;const g=drag;if(g.kind==='pivot'){pivot={x:g.pivot.x+point.x-g.start.x,y:g.pivot.y+point.y-g.start.y};options.changed(pivot);draw();return true;}
   let degrees=(Math.atan2(point.y-g.pivot.y,point.x-g.pivot.x)-Math.atan2(g.start.y-g.pivot.y,g.start.x-g.pivot.x))*180/Math.PI;degrees=((degrees+540)%360)-180;if(shift)degrees=Math.round(degrees/15)*15;g.degrees=degrees;g.current=point;draw();
   const a=degrees*Math.PI/180,c=Math.cos(a),s=Math.sin(a),p=g.pivot,r:Matrix=[c,s,-s,c,p.x-c*p.x+s*p.y,p.y-s*p.x-c*p.y];
   for(const id of g.ids){const node=index.get(id)!;node.setAttrs(matrixRenderTransform(multiply(invert(worldMatrix(g.doc,g.doc.nodes[id].parentId)),multiply(r,worldMatrix(g.doc,id)))));options.refresh(node);}stage.batchDraw();return true;
  },
  up(){const g=drag;if(!g)return false;drag=undefined;if(g.kind==='rotate'&&Math.abs(g.degrees)>1e-7){try{options.rotate(g.ids,g.degrees,g.pivot);}catch(e){options.error(e instanceof Error?e.message:'旋转失败');}}draw();return true;},
  cancel(){if(!drag)return;reset();pivot=drag.pivot;drag=undefined;options.changed(pivot);draw();},
  changed(doc:DesignDocument){if(drag&&doc!==drag.doc){this.cancel();options.error('设计已更新，本次旋转已取消。');}},
  destroy(){layer.destroy();}
 };
}
