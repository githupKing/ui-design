import Konva from 'konva';
import {defaultEllipseArc,type DesignDocument,type EllipseArc} from '@design/document';
import {invert,isLocked,transformPoint,worldMatrix,type Matrix,type Point} from '@design/editor-core';
import {beginArcDrag,ellipseHandles,type ArcHandle} from '../../editor-core/src/ellipse-controls';

export function createEllipseTools(container:HTMLElement,stage:Konva.Stage,overlay:Konva.Layer,options:{document:()=>DesignDocument|undefined;selection:()=>string[];enabled:()=>boolean;preview:(id:string,arc?:EllipseArc)=>void;commit:(id:string,arc:EllipseArc)=>void;error:(message:string)=>void}){
 const layer=new Konva.Group({listening:false});overlay.add(layer);
 const status=document.createElement('div');status.setAttribute('role','status');status.dataset.ellipseStatus='';Object.assign(status.style,{position:'absolute',bottom:'20px',left:'50%',transform:'translateX(-50%)',pointerEvents:'none',background:'#3b6bff',color:'#fff',padding:'6px 10px',borderRadius:'6px',fontSize:'12px',whiteSpace:'nowrap'});status.hidden=true;container.append(status);
 let handles:{kind:ArcHandle;point:Point}[]=[],drag:{doc:DesignDocument;id:string;kind:ArcHandle;matrix:Matrix;update:ReturnType<typeof beginArcDrag>;next?:EllipseArc}|undefined;
 const names={start:'起始角',end:'扫过角',inner:'内径'};
 function node(){const d=options.document(),ids=options.selection(),n=d&&ids.length===1?d.nodes[ids[0]]:undefined;return d&&n&&n.type==='ellipse'&&n.visible&&!isLocked(d,n.id)&&options.enabled()?n:undefined;}
 function draw(){handles=[];layer.destroyChildren();const n=node(),scale=stage.scaleX();if(!n||Math.min(n.width,n.height)*scale<48){overlay.batchDraw();return;}
  const matrix=worldMatrix(options.document()!,n.id),value={...n,ellipseArc:drag?.next||n.ellipseArc};
  handles=ellipseHandles(value,scale).map(h=>({...h,point:transformPoint(matrix,h.point)}));
  for(const h of handles){const active=drag?.kind===h.kind;layer.add(new Konva.Circle({...h.point,name:'ellipse-handle-'+h.kind,radius:(active?5:4)/scale,fill:active?'#3b6bff':'#fff',stroke:'#3b6bff',strokeWidth:1.5/scale}));}
  overlay.batchDraw();
 }
 function hit(p:Point){if(!node())return;return handles.find(h=>Math.hypot(h.point.x-p.x,h.point.y-p.y)*stage.scaleX()<8);}
 function cancel(){const g=drag;drag=undefined;status.hidden=true;if(g)options.preview(g.id);draw();}
 return {draw,hit,active:()=>!!drag,
  down(p:Point){const n=node(),h=hit(p),doc=options.document();if(!n||!h||!doc)return false;const matrix=worldMatrix(doc,n.id);drag={doc,id:n.id,kind:h.kind,matrix,update:beginArcDrag(n,h.kind,transformPoint(invert(matrix),p))};return true;},
  move(p:Point,shift:boolean){if(!drag)return false;const g=drag;g.next=g.update(transformPoint(invert(g.matrix),p),shift);options.preview(g.id,g.next);status.hidden=false;status.textContent=`${names[g.kind]} ${g.kind==='inner'?Math.round(g.next.innerRatio*100)+'%':(g.kind==='start'?g.next.start:g.next.sweep)+'°'} · Shift 吸附 · Esc 取消`;draw();return true;},
  up(){const g=drag;if(!g)return false;drag=undefined;status.hidden=true;options.preview(g.id);if(g.next&&JSON.stringify(g.next)!==JSON.stringify(g.doc.nodes[g.id].ellipseArc||defaultEllipseArc()))try{options.commit(g.id,g.next);}catch(e){options.error(e instanceof Error?e.message:'无法调整圆弧');}draw();return true;},
  cancel,changed(next:DesignDocument){if(drag&&next!==drag.doc){cancel();options.error('设计已更新，本次圆弧调整已取消。');}},destroy(){cancel();layer.destroy();status.remove();}
 };
}
