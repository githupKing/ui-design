import {normalizePath,cleanConnectorPorts,pageOfConnectorNode,type DesignDocument,type DesignNode,type Connector,type ConnectorPort,type ConnectorSide} from '@design/document';
import {worldMatrix,localMatrix,transformPoint,invert,multiply,nodeBounds,isDescendant,childrenOf,type Point,type Bounds,type Matrix} from './geometry';
import {defaultLayoutItem} from './layout';

type End='start'|'end';
const rounded=(n:number)=>Math.round(n*10000)/10000;
const point=(x:number,y:number)=>({x:rounded(x),y:rounded(y)});
function center(n:DesignNode,m:Matrix){return transformPoint(m,{x:n.width/2,y:n.height/2});}
const directions={left:[-1,0],right:[1,0],top:[0,-1],bottom:[0,1]} as const;
function sideAt(n:DesignNode,p:Point):Exclude<ConnectorSide,'auto'>{
 const x=p.x/Math.max(1,n.width)-.5,y=p.y/Math.max(1,n.height)-.5;
 return Math.abs(x)>Math.abs(y)?x<0?'left':'right':y<0?'top':'bottom';
}
/** A drop close to a side pins it. Interior drops choose the facing side on every edit. */
export function connectorPort(doc:DesignDocument,id:string|undefined,w:Point,margin=10):ConnectorPort|undefined{
 const n=id&&doc.nodes[id];
 if(!n||n.connector||n.type==='line'||!n.visible)return;
 const p=transformPoint(invert(worldMatrix(doc,n.id)),w);
 const edge=Math.min(p.x,p.y,n.width-p.x,n.height-p.y);
 if(n.type==='frame'&&edge>margin)return;
 return {nodeId:n.id,side:edge<=Math.min(margin,Math.min(n.width,n.height)/4)?sideAt(n,p):'auto'};
}
type Port={p:Point;direction?:Point;box?:Bounds};
function terminal(doc:DesignDocument,inv:Matrix,ref:ConnectorPort|undefined,free:Point,other:Point):Port{
 if(!ref)return {p:free};
 const n=doc.nodes[ref.nodeId],m=multiply(inv,worldMatrix(doc,n.id));
 const side=ref.side==='auto'?sideAt(n,transformPoint(invert(m),other)):ref.side;
 const [u,v]=directions[side],dx=u*m[0]+v*m[2],dy=u*m[1]+v*m[3];
 const direction=Math.abs(dx)>=Math.abs(dy)?{x:Math.sign(dx),y:0}:{x:0,y:Math.sign(dy)};
 return {p:transformPoint(m,{x:n.width*(1+u)/2,y:n.height*(1+v)/2}),direction,box:nodeBounds(n,m)};
}
function simplify(points:Point[]){
 const out:Point[]=[];
 for(const p of points){
  const b=out.at(-1),a=out.at(-2);
  if(b&&b.x===p.x&&b.y===p.y)continue;
  if(a&&b&&((a.x===b.x&&b.x===p.x)||(a.y===b.y&&b.y===p.y)))out.pop();
  out.push(p);
 }
 return out;
}
function crosses(a:Point,b:Point,r:Bounds){
 if(a.x===b.x)return a.x>r.x+.001&&a.x<r.x+r.width-.001&&Math.max(a.y,b.y)>r.y+.001&&Math.min(a.y,b.y)<r.y+r.height-.001;
 return a.y>r.y+.001&&a.y<r.y+r.height-.001&&Math.max(a.x,b.x)>r.x+.001&&Math.min(a.x,b.x)<r.x+r.width-.001;
}
/** Score horizontal/vertical lanes around the endpoints and nearby siblings. */
export function elbowRoute(a:Port,b:Port,obstacles:Bounds[]=[]){
 const distance=Math.abs(a.p.x-b.p.x)+Math.abs(a.p.y-b.p.y),gap=Math.min(16,distance/3);
 const lead=({p,direction:d}:Port)=>d?point(p.x+gap*d.x,p.y+gap*d.y):point(p.x,p.y);
 const s=lead(a),e=lead(b),boxes=[a.box,b.box,...obstacles].filter((r):r is Bounds=>!!r);
 const xs=new Set([(s.x+e.x)/2]),ys=new Set([(s.y+e.y)/2]);
 for(const r of boxes){xs.add(r.x-12);xs.add(r.x+r.width+12);ys.add(r.y-12);ys.add(r.y+r.height+12);}
 let best:Point[]=[],cost=Infinity;
 function tryRoute(...middle:Point[]){
  const path=simplify([point(a.p.x,a.p.y),s,...middle,e,point(b.p.x,b.p.y)]);
  if(path.length<2)return;
  let score=path.length*8;
  for(let i=1;i<path.length;i++){
   const u=path[i-1],v=path[i],dx=v.x-u.x,dy=v.y-u.y;
   score+=Math.abs(dx)+Math.abs(dy);
   if(i===1&&a.direction&&dx*a.direction.x+dy*a.direction.y<=0)score+=1e8;
   if(i===path.length-1&&b.direction&&dx*b.direction.x+dy*b.direction.y>=0)score+=1e8;
   for(const r of boxes)if(crosses(u,v,r))score+=1e6;
   if(score>=cost)return;
  }
  if(score<cost){best=path;cost=score;}
 }
 for(const x of xs)tryRoute(point(x,s.y),point(x,e.y));
 for(const y of ys)tryRoute(point(s.x,y),point(e.x,y));
 tryRoute(point(s.x,e.y));tryRoute(point(e.x,s.y));
 return best.length?best:[a.p,b.p];
}
export function connectorPoints(n:DesignNode){
 const pts=n.path!.contours[0].anchors,m=localMatrix(n);
 return {start:transformPoint(m,pts[0]),end:transformPoint(m,pts[pts.length-1])};
}
export function routeConnector(doc:DesignDocument,parentId:string,c:Connector,free:{start:Point;end:Point},siblings?:string[]){
 const inv=invert(worldMatrix(doc,parentId));
 const refCenter=(end:End)=>c[end]?center(doc.nodes[c[end]!.nodeId],multiply(inv,worldMatrix(doc,c[end]!.nodeId))):free[end];
 const a=terminal(doc,inv,c.start,free.start,refCenter('end')),b=terminal(doc,inv,c.end,free.end,refCenter('start'));
 if(c.routing==='straight')return [a.p,b.p];
 const boxes:Bounds[]=[];
 // Bound the work on dense boards. Target outlines are always considered.
 if(siblings&&siblings.length<=200)for(const id of siblings){
   const n=doc.nodes[id];
   if(!n||!n.visible||n.connector||n.type==='line'||id===c.start?.nodeId||id===c.end?.nodeId)continue;
   const r=nodeBounds(n);
   if(r.x>Math.max(a.p.x,b.p.x)||r.x+r.width<Math.min(a.p.x,b.p.x)||r.y>Math.max(a.p.y,b.p.y)||r.y+r.height<Math.min(a.p.y,b.p.y))continue;
   if([a.p,b.p].some(p=>p.x>=r.x&&p.x<=r.x+r.width&&p.y>=r.y&&p.y<=r.y+r.height))continue;
   boxes.push(r);if(boxes.length===12)break;
 }
 return elbowRoute(a,b,boxes);
}
function setRoute(n:DesignNode,points:Point[]){
 const anchors=points.map(p=>({...point(p.x,p.y),inX:0,inY:0,outX:0,outY:0}));
 const box=normalizePath({fillRule:'nonzero',contours:[{closed:false,anchors}]});
 Object.assign(n,box,{rotation:0,width:Math.max(1,box.width),height:Math.max(1,box.height)});
 delete n.flipX;delete n.flipY;
}
function siblingIds(doc:DesignDocument,parent:string){return doc.nodes[parent]?.children||doc.pages.find(p=>p.id===parent)?.children;}
export function prepareConnector(doc:DesignDocument,page:string,start:Point,end:Point,c:Connector,container?:string){
 if(c.start&&c.start.nodeId===c.end?.nodeId)delete c.end;
 let parent=container||page;
 while(doc.nodes[parent]){
   const n=doc.nodes[parent],p=transformPoint(invert(worldMatrix(doc,parent)),end);
   if(n.type==='frame'&&p.x>=0&&p.y>=0&&p.x<=n.width&&p.y<=n.height&&[c.start,c.end].every(r=>!r||r.nodeId!==parent&&isDescendant(doc,r.nodeId,parent)))break;
   parent=n.parentId;
 }
 const matrix=worldMatrix(doc,parent),inv=invert(matrix);
 const points=routeConnector(doc,parent,c,{start:transformPoint(inv,start),end:transformPoint(inv,end)},siblingIds(doc,parent));
 return {parent,points,world:points.map(p=>transformPoint(matrix,p))};
}
export function initializeConnector(n:DesignNode,c:Connector,points:Point[]){
 n.connector=c;n.name='连接线';n.layoutItem={...defaultLayoutItem(),position:'absolute'};
 n.paint.strokes=[{color:n.paint.stroke,width:n.paint.strokeWidth,visible:true,endArrow:'triangle'}];
 setRoute(n,points);
}
/** Promote a wire out of a clipping board if its destination is now outside.
 * Keep both loose tips in world space and leave groups and component structure intact. */
function sharedSpace(doc:DesignDocument,n:DesignNode,free:{start:Point;end:Point},dragged?:End){
 const c=n.connector!,oldParent=n.parentId;
 let parent=oldParent;
 const world=worldMatrix(doc,parent);
 for(let id=oldParent;doc.nodes[id];id=doc.nodes[id].parentId){
   if(doc.nodes[id].component||doc.nodes[id].instance)return free;
 }
 while(doc.nodes[parent]?.type==='frame'){
   const frame=doc.nodes[parent];
   const outside=(key:End)=>{
    const port=c[key];
    if(port)return !isDescendant(doc,port.nodeId,parent);
    if(key!==dragged)return false;
    const p=transformPoint(multiply(invert(worldMatrix(doc,parent)),world),free[key]);
    return p.x<0||p.y<0||p.x>frame.width||p.y>frame.height;
   };
   if(!outside('start')&&!outside('end'))break;
   parent=frame.parentId;
 }
 if(parent===oldParent)return free;
 const from=childrenOf(doc,oldParent),at=from.indexOf(n.id);
 if(at<0)throw new Error('连接线父级已变化');
 from.splice(at,1);childrenOf(doc,parent).push(n.id);
 n.parentId=parent;
 const m=multiply(invert(worldMatrix(doc,parent)),world);
 return {start:transformPoint(m,free.start),end:transformPoint(m,free.end)};
}
export function editConnectorEnd(doc:DesignDocument,id:string,end:End,w:Point,ref?:ConnectorPort){
 const n=doc.nodes[id],c=n?.connector;
 if(!c)throw new Error('连接线已改变，请重新选择');
 const other=c[end==='start'?'end':'start'];
 if(ref&&(ref.nodeId===other?.nodeId||pageOfConnectorNode(doc,id)!==pageOfConnectorNode(doc,ref.nodeId)))throw new Error('请选择同一页面中的另一个图层');
 const free=connectorPoints(n);
 free[end]=transformPoint(invert(worldMatrix(doc,n.parentId)),w);
 if(ref)c[end]=ref;else delete c[end];
 const after=sharedSpace(doc,n,free,end);
 setRoute(n,routeConnector(doc,n.parentId,c,after,siblingIds(doc,n.parentId)));
}
export function refreshConnectors(doc:DesignDocument){
 cleanConnectorPorts(doc);
 for(const n of Object.values(doc.nodes))if(n.connector&&n.path){
  const tips=sharedSpace(doc,n,connectorPoints(n));
  setRoute(n,routeConnector(doc,n.parentId,n.connector,tips,siblingIds(doc,n.parentId)));
 }
}
