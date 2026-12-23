import Konva from 'konva';
import type {Connector,ConnectorPort,DesignDocument,DesignNode} from '@design/document';
import {worldMatrix,transformPoint,isLocked,invert,isDescendant,type Point} from '../../editor-core/src/geometry';
import {connectorPoints,connectorPort,prepareConnector,routeConnector} from '../../editor-core/src/connectors';

export type ConnectionGesture={kind:'create';start:Point;end:Point;connector:Connector;container?:string}
 |{kind:'move';id:string;key:'start'|'end';point:Point;port?:ConnectorPort};
type Drag={origin:Point;edit?:{id:string;key:'start'|'end'};start?:ConnectorPort;container?:string};
const coords=(ps:Point[])=>ps.flatMap(p=>[p.x,p.y]);
function endpoints(doc:DesignDocument,n:DesignNode){
 const m=worldMatrix(doc,n.parentId),p=connectorPoints(n);
 return {start:transformPoint(m,p.start),end:transformPoint(m,p.end)};
}
export function makeConnectorTools(stage:Konva.Stage,overlay:Konva.Layer,index:Map<string,Konva.Group>){
 const ink=new Konva.Group({listening:false});overlay.add(ink);
 let drag:Drag|undefined;
 const hidden=new Map<Konva.Group,number>();
 function clear(){
  for(const [group,alpha] of hidden)group.opacity(alpha);
  if(hidden.size)stage.batchDraw();
  hidden.clear();ink.destroyChildren();overlay.batchDraw();
 }
 function hide(id:string){const g=index.get(id);if(g&&!hidden.has(g)){hidden.set(g,g.opacity());g.opacity(0);}}
 function draw(ps:Point[],color:string){
  const u=1/stage.scaleX();
  ink.add(new Konva.Arrow({points:coords(ps),pointerLength:u*9,pointerWidth:u*8,strokeWidth:2*u,stroke:color,fill:color,lineJoin:'round'}));
 }
 function handles(doc:DesignDocument,n:DesignNode,outlines:Konva.Group){
  const m=worldMatrix(doc,n.id),ps=n.path!.contours[0].anchors.map(p=>transformPoint(m,p)),u=1/stage.scaleX();
  outlines.add(new Konva.Line({points:coords(ps),strokeWidth:u,stroke:'#356bff'}));
  for(const p of Object.values(endpoints(doc,n)))outlines.add(new Konva.Circle({...p,radius:4.5*u,stroke:'#356bff',strokeWidth:1.5*u,fill:'white'}));
 }
 function down(doc:DesignDocument,selection:string[],w:Point,create:boolean,id?:string){
  const n=doc.nodes[selection[0]];
  if(!create){
   if(selection.length!==1||!n?.connector||isLocked(doc,n.id))return false;
   const tips=endpoints(doc,n);
   for(const key of ['start','end'] as const)if(Math.hypot(w.x-tips[key].x,w.y-tips[key].y)*stage.scaleX()<=9){
    drag={origin:w,edit:{id:n.id,key}};return true;
   }
   return false;
  }
  let container=id;
  while(container&&doc.nodes[container]?.type!=='frame')container=doc.nodes[container]?.parentId;
  drag={origin:{x:Math.round(w.x),y:Math.round(w.y)},start:connectorPort(doc,id,w,10/stage.scaleX()),container};
  return true;
 }
 function result(doc:DesignDocument,page:string,w:Point,id?:string,free=false){
  const {origin,edit,start,container}=drag!,end={x:Math.round(w.x),y:Math.round(w.y)};
  const click=Math.hypot(w.x-origin.x,w.y-origin.y)*stage.scaleX()<3;
  let port=free||click?undefined:connectorPort(doc,id,w,10/stage.scaleX());
  if(edit){
   const n=doc.nodes[edit.id];if(!n?.connector||click)return;
   const c=structuredClone(n.connector),m=worldMatrix(doc,n.parentId),pts=connectorPoints(n);
   if(port?.nodeId===c[edit.key==='start'?'end':'start']?.nodeId||port&&isDescendant(doc,n.id,port.nodeId))port=undefined;
   c[edit.key]=port;pts[edit.key]=transformPoint(invert(m),end);
   const points=routeConnector(doc,n.parentId,c,pts,doc.nodes[n.parentId]?.children||doc.pages.find(p=>p.id===page)?.children);
   return {action:{kind:'move',...edit,point:end,port} as ConnectionGesture,ps:points.map(p=>transformPoint(m,p)),port};
  }
  if(click)end.x+=120;
  if(port?.nodeId===start?.nodeId)port=undefined;
  const connector:Connector={routing:'elbow',...(start?{start}:{}),...(port?{end:port}:{})};
  return {action:{kind:'create',start:origin,end,connector,container} as ConnectionGesture,ps:prepareConnector(doc,page,origin,end,connector,container).world,port};
 }
 function move(doc:DesignDocument,page:string,w:Point,id?:string,free=false){
  if(!drag)return false;
  ink.destroyChildren();
  const v=result(doc,page,w,id,free);
  if(v){
   draw(v.ps,'#3469fa');
   if(v.port){
    const p=v.ps[drag.edit?.key==='start'?0:v.ps.length-1];
    ink.add(new Konva.Circle({...p,radius:6/stage.scaleX(),fill:'#386afb',stroke:'white',strokeWidth:1.5/stage.scaleX()}));
   }
  }
  overlay.batchDraw();return true;
 }
 function moving(doc:DesignDocument,ids:string[]){
  if(!connections.length)return;
  clear();
  const nodes=Object.create(doc.nodes) as DesignDocument['nodes'];
  // DocumentStore freezes committed nodes. Shadow inherited entries without
  // assigning to read-only keys or cloning thousands of unaffected siblings.
  for(const id of ids){
   const g=index.get(id);
   if(g)Object.defineProperty(nodes,id,{value:{...doc.nodes[id],...g.position()},enumerable:true,configurable:true});
  }
  const preview={...doc,nodes};
  for(const n of connections){
   const c=n.connector!;
   if(![c.start,c.end].some(r=>r&&ids.some(id=>id===r.nodeId||isDescendant(doc,r.nodeId,id)))||ids.some(id=>isDescendant(doc,n.id,id)))continue;
   hide(n.id);
   const m=worldMatrix(preview,n.parentId),ps=routeConnector(preview,n.parentId,c,connectorPoints(n),nodes[n.parentId]?.children||doc.pages.find(p=>p.id===n.parentId)?.children);
   draw(ps.map(p=>transformPoint(m,p)),n.paint.strokes?.[0]?.color||n.paint.stroke);
  }
 }
 let connections:DesignNode[]=[],last:DesignDocument|undefined;
 return {handles,down,move,moving,active:()=>!!drag,clear,
  sync(doc:DesignDocument){if(doc!==last){clear();connections=Object.values(doc.nodes).filter(n=>!!n.connector);last=doc;}},
  up(doc:DesignDocument,page:string,w:Point,id?:string,free=false){const action=result(doc,page,w,id,free)?.action;drag=undefined;clear();return action;},
  cancel(){drag=undefined;clear();}
 };
}
