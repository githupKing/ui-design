import Konva from 'konva';
import {cornerRadii,effectiveCorners,setCornerRadius,type DesignDocument,type Paint} from '@design/document';
import {invert,isLocked,transformPoint,worldMatrix,type Matrix,type Point} from '@design/editor-core';

const diagonal=1-Math.SQRT1_2;
export function createCornerTools(container:HTMLElement,stage:Konva.Stage,overlay:Konva.Layer,options:{document:()=>DesignDocument|undefined;selection:()=>string[];enabled:()=>boolean;preview:(id:string,paint?:Paint)=>void;commit:(id:string,paint:Paint)=>void;error:(message:string)=>void}){
 const layer=new Konva.Group({listening:false});overlay.add(layer);
 const status=document.createElement('div');status.setAttribute('role','status');status.dataset.cornerStatus='';Object.assign(status.style,{position:'absolute',bottom:'20px',left:'50%',transform:'translateX(-50%)',pointerEvents:'none',background:'#7565eb',color:'#fff',padding:'6px 10px',borderRadius:'6px',fontSize:'12px'});status.hidden=true;container.append(status);
 let handles:{index:number;point:Point}[]=[],drag:{doc:DesignDocument;id:string;index:number;matrix:Matrix;start:Point;paint:Paint;value:number;next?:Paint}|undefined;
 function node(){const doc=options.document(),ids=options.selection(),n=doc&&ids.length===1?doc.nodes[ids[0]]:undefined;return doc&&n&&n.visible&&!isLocked(doc,n.id)&&['rect','frame','image'].includes(n.type)&&options.enabled()?n:undefined;}
 function draw(){handles=[];layer.destroyChildren();const n=node();if(!n){overlay.batchDraw();return;}const scale=stage.scaleX();if(n.width*scale<44||n.height*scale<44){overlay.batchDraw();return;}
  const matrix=worldMatrix(options.document()!,n.id),r=effectiveCorners({...n,paint:drag?.next||n.paint}),offset=12/scale;
  for(let i=0;i<4;i++){const d=offset+r[i]*diagonal,point=transformPoint(matrix,{x:i===0||i===3?d:n.width-d,y:i<2?d:n.height-d});handles.push({index:i,point});layer.add(new Konva.Circle({...point,radius:4/scale,fill:'#fff',stroke:'#7565eb',strokeWidth:1.5/scale}));}overlay.batchDraw();
 }
 function hit(point:Point){if(!node())return;return handles.find(h=>Math.hypot(point.x-h.point.x,point.y-h.point.y)*stage.scaleX()<8);}
 function cancel(){const g=drag;drag=undefined;status.hidden=true;if(g)options.preview(g.id);draw();}
 return {draw,hit,active:()=>!!drag,
  down(point:Point){const n=node(),h=hit(point),doc=options.document();if(!n||!h||!doc)return false;const matrix=worldMatrix(doc,n.id);drag={doc,id:n.id,index:h.index,matrix,start:transformPoint(invert(matrix),point),paint:n.paint,value:effectiveCorners(n)[h.index]};return true;},
  move(point:Point,alt:boolean){const g=drag;if(!g)return false;const n=g.doc.nodes[g.id],local=transformPoint(invert(g.matrix),point),dx=(local.x-g.start.x)*(g.index===0||g.index===3?1:-1),dy=(local.y-g.start.y)*(g.index<2?1:-1);
   const single=alt||!!g.paint.cornerRadii,value=Math.max(0,Math.min(Math.min(n.width,n.height)/(single?1:2),Math.round(g.value+(dx+dy)/2/diagonal)));
   g.next=setCornerRadius(g.paint,value,single?g.index:undefined);options.preview(g.id,g.next);status.hidden=false;status.textContent=`${single?['左上','右上','右下','左下'][g.index]:'四角'}圆角 ${value} px · Esc 取消`;draw();return true;
  },
  up(){const g=drag;if(!g)return false;drag=undefined;status.hidden=true;options.preview(g.id);if(g.next&&JSON.stringify(g.next)!==JSON.stringify(g.paint))try{options.commit(g.id,g.next);}catch(e){options.error(e instanceof Error?e.message:'无法修改圆角');}draw();return true;},
  cancel,changed(next:DesignDocument){if(drag&&next!==drag.doc){cancel();options.error('设计已更新，本次圆角调整已取消。');}},destroy(){cancel();layer.destroy();status.remove();}
 };
}
