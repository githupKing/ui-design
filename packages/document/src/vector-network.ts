import type {PathAnchor,VectorPath} from './types';
import {pathData,splitSegment} from './vector';
import {regionPath} from './vector-regions';
type Point={x:number;y:number};
export type PathEdge={contour:number;index:number;from:PathAnchor;to:PathAnchor};
export const isVectorNetwork=(path:VectorPath)=>!!path.contours[0]?.anchors[0]?.vertexId;
export function vertexId(path:VectorPath){const used=new Set(path.contours.flatMap(c=>c.anchors.map(a=>a.vertexId)));let i=1;while(used.has('v'+i))i++;return 'v'+i;}
/** Each occurrence owns its edge handles; all occurrences of one vertex share its position. */
export function ensureVectorNetwork(path:VectorPath){let i=1;const used=new Set(path.contours.flatMap(c=>c.anchors.map(a=>a.vertexId)));for(const c of path.contours)for(const a of c.anchors)if(!a.vertexId){while(used.has('v'+i))i++;a.vertexId='v'+i;used.add(a.vertexId);}return path;}
export function networkVertices(path:VectorPath){const result=new Map<string,PathAnchor>();for(const c of path.contours)for(const a of c.anchors)if(a.vertexId&&!result.has(a.vertexId))result.set(a.vertexId,a);return result;}
export function pathEdges(path:VectorPath):PathEdge[]{return path.contours.flatMap((c,contour)=>c.anchors.slice(0,c.closed?undefined:-1).map((from,index)=>({contour,index,from,to:c.anchors[(index+1)%c.anchors.length]})));}
export function vectorNetworkIssues(path:VectorPath):string[]{
 const points=path.contours.flatMap(c=>c.anchors);if(!points.some(a=>a.vertexId))return [];
 const seen=new Map<string,Point>();for(const a of points){if(!a.vertexId)return ['网络锚点缺少顶点标识'];const old=seen.get(a.vertexId);if(old&&(Math.abs(a.x-old.x)>1e-6||Math.abs(a.y-old.y)>1e-6))return ['同一网络顶点的位置不一致'];seen.set(a.vertexId,a);}
 if(pathEdges(path).some(e=>e.from.vertexId===e.to.vertexId))return ['网络线段不能连接同一个顶点'];return [];
}
export function moveNetworkVertex(path:VectorPath,id:string,point:Point){for(const c of path.contours)for(const a of c.anchors)if(a.vertexId===id){a.x=point.x;a.y=point.y;}}
const plain=(point:Point,id:string):PathAnchor=>({...point,inX:0,inY:0,outX:0,outY:0,vertexId:id});
/** Start a branch or extend an open branch; duplicate connections are refused. */
export function connectNetworkVertex(path:VectorPath,fromId:string,target:string|Point,extend?:number){
 ensureVectorNetwork(path);const vertices=networkVertices(path),from=vertices.get(fromId),to=typeof target==='string'?vertices.get(target):plain(target,vertexId(path));
 if(!from||!to||from.vertexId===to.vertexId)throw new Error('请选择两个不同的锚点');
 if(pathEdges(path).some(e=>e.from.vertexId===fromId&&e.to.vertexId===to.vertexId||e.to.vertexId===fromId&&e.from.vertexId===to.vertexId))throw new Error('两个锚点已经相连');
 const count=path.contours.reduce((n,c)=>n+c.anchors.length,0),c=extend===undefined?undefined:path.contours[extend];
 if(c&&!c.closed&&c.anchors.at(-1)?.vertexId===fromId&&c.anchors[0].vertexId===to.vertexId){c.closed=true;return {vertex:to.vertexId!,contour:extend!};}
 if(count+(c?1:2)>4096)throw new Error('单条路径最多 4096 个锚点');
 if(c&&!c.closed&&c.anchors.at(-1)?.vertexId===fromId){c.anchors.push(plain(to,to.vertexId!));return {vertex:to.vertexId!,contour:extend!};}
 if(path.contours.length>=256)throw new Error('单条路径最多 256 条分支');
 path.contours.push({closed:false,anchors:[plain(from,fromId),plain(to,to.vertexId!)]});return {vertex:to.vertexId!,contour:path.contours.length-1};
}
export function mergeNetworkVertices(path:VectorPath,source:string,target:string){
 if(source===target)return;const dest=networkVertices(path).get(target);if(!dest)throw new Error('目标锚点不存在');
 if(pathEdges(path).some(e=>e.from.vertexId===source&&e.to.vertexId===target||e.to.vertexId===source&&e.from.vertexId===target))throw new Error('相邻锚点请使用删除并修复');
 for(const c of path.contours)for(const a of c.anchors)if(a.vertexId===source){a.vertexId=target;a.x=dest.x;a.y=dest.y;}
}
function removeEdges(path:VectorPath,remove:(edge:PathEdge)=>boolean){
 const next:VectorPath['contours']=[];
 for(let ci=0;ci<path.contours.length;ci++){
  const c=path.contours[ci],a=c.anchors,count=c.closed?a.length:a.length-1,cut=Array.from({length:count},(_,index)=>remove({contour:ci,index,from:a[index],to:a[(index+1)%a.length]}));
  if(!cut.some(Boolean)){next.push(c);continue;}
  const start=c.closed?(cut.findIndex(Boolean)+1)%a.length:0;let run:PathAnchor[]=[a[start]];
  for(let k=0;k<count;k++){const i=(start+k)%a.length;if(cut[i]){if(run.length>=2)next.push({closed:false,anchors:run});run=[a[(i+1)%a.length]];}else run.push(a[(i+1)%a.length]);}
  if(run.length>=2)next.push({closed:false,anchors:run});
 }
 if(!next.length)throw new Error('不能删除最后一条线段；退出路径编辑后可删除整个图层');
 path.contours=next;
}
export function removeNetworkEdge(path:VectorPath,contour:number,index:number){removeEdges(path,e=>e.contour===contour&&e.index===index);}
export function removeNetworkVertex(path:VectorPath,id:string,repair=false){
 const edges=pathEdges(path).filter(e=>e.from.vertexId===id||e.to.vertexId===id);
 if(!edges.length)return;
 if(repair){
  if(edges.length!==2)throw new Error('删除并修复只适用于连接两条线段的锚点');
  const ends=edges.map(e=>e.from.vertexId===id?{anchor:e.to,x:e.to.inX,y:e.to.inY}:{anchor:e.from,x:e.from.outX,y:e.from.outY});
  if(ends[0].anchor.vertexId===ends[1].anchor.vertexId)throw new Error('修复后无法保留有效线段');
  const replacement={closed:false,anchors:[{...plain(ends[0].anchor,ends[0].anchor.vertexId!),outX:ends[0].x,outY:ends[0].y},{...plain(ends[1].anchor,ends[1].anchor.vertexId!),inX:ends[1].x,inY:ends[1].y}]};
  const copy=structuredClone(path);copy.contours.push(replacement);removeEdges(copy,e=>e.from.vertexId===id||e.to.vertexId===id);path.contours=copy.contours;
 }else removeEdges(path,e=>e.from.vertexId===id||e.to.vertexId===id);
}
export function splitNetworkEdge(path:VectorPath,contour:number,index:number,t=.5){ensureVectorNetwork(path);const id=vertexId(path);splitSegment(path,contour,index,t);path.contours[contour].anchors[index+1].vertexId=id;return id;}
export function edgePoint(edge:PathEdge,t:number):Point{const {from:a,to:b}=edge,s=1-t;return {x:s*s*s*a.x+3*s*s*t*(a.x+a.outX)+3*s*t*t*(b.x+b.inX)+t*t*t*b.x,y:s*s*s*a.y+3*s*s*t*(a.y+a.outY)+3*s*t*t*(b.y+b.inY)+t*t*t*b.y};}
export function nearestPathEdge(path:VectorPath,p:Point,transform:(p:Point)=>Point=v=>v){let best:{edge:PathEdge;t:number;distance:number}|undefined;for(const edge of pathEdges(path)){const distance=(t:number)=>{const q=transform(edgePoint(edge,t));return Math.hypot(q.x-p.x,q.y-p.y);};let t=0,d=Infinity;for(let i=0;i<=24;i++){const v=distance(i/24);if(v<d){t=i/24;d=v;}}let lo=Math.max(0,t-1/24),hi=Math.min(1,t+1/24);for(let k=0;k<18;k++){const a=lo+(hi-lo)/3,b=hi-(hi-lo)/3;if(distance(a)<distance(b))hi=b;else lo=a;}t=(lo+hi)/2;d=distance(t);if(!best||d<best.distance)best={edge,t,distance:d};}return best;}
/** Traverse the planar half-edge graph. Open branches do not manufacture a fill;
 * bounded faces become fill contours while each segment is stroked exactly once. */
export function networkFaces(path:VectorPath):VectorPath{
 if(!isVectorNetwork(path))return path;
 const all=path.contours.flatMap(c=>c.anchors);if(path.contours.every(c=>c.closed)&&new Set(all.map(a=>a.vertexId)).size===all.length)return path;
 const edges=pathEdges(path),out=new Map<string,number[]>();
 const oriented=(half:number)=>{const e=edges[half>>1];return half%2?{from:{...e.to,outX:e.to.inX,outY:e.to.inY},to:{...e.from,inX:e.from.outX,inY:e.from.outY}}:e;};
 const angle=(h:number)=>{const e=oriented(h),dx=e.from.outX||e.from.outY?e.from.outX:e.to.x-e.from.x,dy=e.from.outX||e.from.outY?e.from.outY:e.to.y-e.from.y;return Math.atan2(dy,dx);};
 edges.forEach((e,i)=>{for(const [v,h] of [[e.from.vertexId!,2*i],[e.to.vertexId!,2*i+1]] as const){const a=out.get(v)||[];a.push(h);out.set(v,a);}});for(const a of out.values())a.sort((a,b)=>angle(a)-angle(b)||a-b);
 const visited=new Set<number>(),contours:VectorPath['contours']=[];
 const originalClosed=new Map<string,number>();let offset=0;
 for(const c of path.contours){if(c.closed)originalClosed.set(Array.from({length:c.anchors.length},(_,i)=>offset+i).join(','),signedArea(c.anchors.map((_,i)=>({from:c.anchors[i],to:c.anchors[(i+1)%c.anchors.length]}))));offset+=c.closed?c.anchors.length:c.anchors.length-1;}
 for(let start=0;start<2*edges.length;start++){
  if(visited.has(start))continue;const loop:number[]=[];let h=start;
  while(!visited.has(h)){visited.add(h);loop.push(h);const e=oriented(h),a=out.get(e.to.vertexId!)!,i=a.indexOf(h^1);h=a[(i-1+a.length)%a.length];}
  if(h!==start||loop.length<2)continue;const directed=loop.map(oriented);if(signedArea(directed)<=1e-7)continue;
  let anchors=directed.map((e,i)=>({...e.from,inX:directed[(i+directed.length-1)%directed.length].to.inX,inY:directed[(i+directed.length-1)%directed.length].to.inY}));
  const key=loop.map(h=>h>>1).sort((a,b)=>a-b).join(',');if((originalClosed.get(key)||0)<0)anchors=anchors.reverse().map(a=>({...a,inX:a.outX,inY:a.outY,outX:a.inX,outY:a.inY}));
  contours.push({closed:true,anchors});
 }
 return {fillRule:path.fillRule,contours};
}
function signedArea(edges:{from:PathAnchor;to:PathAnchor}[]){let area=0;for(const e of edges){let p=e.from;for(let i=1;i<=12;i++){const q=edgePoint(e as PathEdge,i/12);area+=p.x*q.y-q.x*p.y;p=q as PathAnchor;}}return area/2;}
export function pathFillData(path:VectorPath){return pathData(path.regions?{fillRule:'nonzero',contours:path.regions.filter(r=>r.fills.some(f=>f.visible)).flatMap(r=>regionPath(path,r).contours)}:networkFaces(path));}
