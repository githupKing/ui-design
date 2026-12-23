import {effectiveGrids,type DesignDocument,type LayoutGrid,type ReferenceGuide} from '@design/document';
import {worldMatrix,transformPoint,invert,multiply,topLevelSelection,type Point,type Matrix} from './geometry';

export function defaultGrid(id:string,type:LayoutGrid['type']='grid'):LayoutGrid {
  return {id,type,visible:true,color:'#3567F624',size:type==='grid'?8:64,count:4,gutter:16,margin:24,alignment:'stretch'};
}
export function gridMetrics(grid:LayoutGrid,length:number){
  const available=Math.max(0,length-grid.margin*2),count=grid.count||Math.max(0,Math.floor((available+grid.gutter)/(grid.size+grid.gutter)));
  const size=count===0?0:grid.alignment==='stretch'&&grid.count>0?Math.max(0,(available-grid.gutter*(count-1))/count):grid.size;
  const total=Math.max(0,size*count+grid.gutter*(count-1));
  const offset=grid.alignment==='center'?(length-total)/2:grid.alignment==='end'?length-grid.margin-total:grid.margin;
  return {count,size,total,offset};
}
/** Explicit grids have at most 64 bands. Automatic grids use a repeating SVG pattern. */
export function gridBands(grid:LayoutGrid,length:number){
  const {count,size,offset}=gridMetrics(grid,length);if(size<=0)return [];
  return Array.from({length:Math.min(64,count)},(_,i)=>({start:offset+i*(size+grid.gutter),size}));
}
export function rulerTicks(origin:number,scale:number,length:number){
  if(!Number.isFinite(scale)||scale===0||!Number.isFinite(origin)||!Number.isFinite(length)||length<=0)return [];
  const raw=70/Math.abs(scale),power=10**Math.floor(Math.log10(raw)),major=[1,2,5,10].map(n=>n*power).find(n=>n>=raw)!;
  const minor=major/5,a=-origin/scale,b=(length-origin)/scale,start=Math.ceil(Math.min(a,b)/minor),end=Math.floor(Math.max(a,b)/minor);
  return Array.from({length:Math.min(1000,Math.max(0,end-start+1))},(_,i)=>{
    const index=start+i,value=Number((index*minor).toPrecision(10));return {position:origin+value*scale,value,major:index%5===0};
  });
}
/** A ruler reads the local coordinate at its inner edge. At quarter turns X/Y
 * exchange sides; mirrors reverse the tick direction. No angle singularity. */
export function localRulers(screenMatrix:Matrix,inset=22){
  const m=invert(screenMatrix),topAxis:'x'|'y'=Math.abs(m[0])>=Math.abs(m[1])?'x':'y',leftAxis=topAxis==='x'?'y':'x';
  const axis=(coordinate:'x'|'y',horizontal:boolean)=>{const i=coordinate==='x'?0:1,rate=m[i+(horizontal?0:2)],offset=m[i]*inset+m[i+2]*inset+m[i+4];return {axis:coordinate,origin:-offset/rate,scale:1/rate};};
  return {top:axis(topAxis,true),left:axis(leftAxis,false)};
}
export function aidFrames(doc:DesignDocument,pageId:string){
  const result:string[]=[];
  const visit=(id:string)=>{const n=doc.nodes[id];if(!n?.visible)return;if(n.type==='frame'&&(n.guides?.length||effectiveGrids(doc,n).some(g=>g.visible)))result.push(id);n.children.forEach(visit);};
  doc.pages.find(p=>p.id===pageId)?.children.forEach(visit);return result;
}
export function guideEndpoints(doc:DesignDocument,ownerId:string,guide:ReferenceGuide,view:{x:number;y:number;width:number;height:number}):[Point,Point]{
  const n=doc.nodes[ownerId],m=worldMatrix(doc,ownerId);
  if(n)return guide.axis==='x'?[transformPoint(m,{x:guide.position,y:0}),transformPoint(m,{x:guide.position,y:n.height})]:[transformPoint(m,{x:0,y:guide.position}),transformPoint(m,{x:n.width,y:guide.position})];
  return guide.axis==='x'?[{x:guide.position,y:view.y},{x:guide.position,y:view.y+view.height}]:[{x:view.x,y:guide.position},{x:view.x+view.width,y:guide.position}];
}
/** Only ancestor/page guides affect a moving layer; hidden guides never attract it. */
export function referenceSnapValues(doc:DesignDocument,pageId:string,parentId:string){
  const result:{x:number[];y:number[]}={x:[],y:[]};
  const add=(ownerId:string,guides:ReferenceGuide[])=>{for(const g of guides){const [a,b]=guideEndpoints(doc,ownerId,g,{x:0,y:0,width:1,height:1});if(Math.abs(a.x-b.x)<1e-7)result.x.push(a.x);else if(Math.abs(a.y-b.y)<1e-7)result.y.push(a.y);}};
  add(pageId,doc.pages.find(p=>p.id===pageId)?.guides||[]);
  for(let n=doc.nodes[parentId];n;n=doc.nodes[n.parentId])if(n.visible)add(n.id,n.guides||[]);
  return result;
}

export interface GuideMeasurement {from:Point;to:Point;distance:number}
/** Measure in the guide owner's coordinate system, never in zoomed screen pixels. */
export function guideMeasurements(doc:DesignDocument,ownerId:string,guide:ReferenceGuide,selection:string[]):GuideMeasurement[]{
  const world=worldMatrix(doc,ownerId),inverse=invert(world),points:Point[]=[];
  for(const id of topLevelSelection(doc,selection.filter(id=>doc.nodes[id]?.visible))){
    const n=doc.nodes[id],m=multiply(inverse,worldMatrix(doc,id));
    for(const p of [{x:0,y:0},{x:n.width,y:0},{x:n.width,y:n.height},{x:0,y:n.height}])points.push(transformPoint(m,p));
  }
  if(!points.length)return [];
  const axis=guide.axis,cross=axis==='x'?'y':'x',min=Math.min(...points.map(p=>p[axis])),max=Math.max(...points.map(p=>p[axis]));
  const center=(Math.min(...points.map(p=>p[cross]))+Math.max(...points.map(p=>p[cross])))/2;
  const edges=guide.position<=min?[min]:guide.position>=max?[max]:[min,max];
  return edges.map(edge=>({from:transformPoint(world,axis==='x'?{x:guide.position,y:center}:{x:center,y:guide.position}),to:transformPoint(world,axis==='x'?{x:edge,y:center}:{x:center,y:edge}),distance:Math.abs(edge-guide.position)}));
}
export function distanceToSegment(point:Point,a:Point,b:Point){
  const dx=b.x-a.x,dy=b.y-a.y,length=dx*dx+dy*dy;
  const t=length?Math.max(0,Math.min(1,((point.x-a.x)*dx+(point.y-a.y)*dy)/length)):0;
  return Math.hypot(point.x-a.x-t*dx,point.y-a.y-t*dy);
}
