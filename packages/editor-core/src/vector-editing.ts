import paper from 'paper/dist/paper-core';
import type {} from 'paper';
import {ensureNetworkEdges,pathEdges,networkVertices,regionPath,rebuildVectorRegions,vectorFaces,containsVectorPoint,type NetworkFace,type Fill,type PathAnchor,type PathEdge,type VectorPath} from '@design/document';
type Point={x:number;y:number};
const EPS=1e-7;
const point=(p:Point)=>new paper.Point(p.x,p.y);
const curveFor=(e:PathEdge)=>new paper.Curve(new paper.Segment(point(e.from),[e.from.inX,e.from.inY],[e.from.outX,e.from.outY]),new paper.Segment(point(e.to),[e.to.inX,e.to.inY],[e.to.outX,e.to.outY]));
const plain=(p:Point,id:string):PathAnchor=>({x:p.x,y:p.y,inX:0,inY:0,outX:0,outY:0,vertexId:id});
/** Exact cubic splitting. Work is isolated on a copy; errors never partially edit a file. */
export function splitVectorIntersections(input:VectorPath){
 const path=ensureNetworkEdges(structuredClone(input)),edges=pathEdges(path),curves=edges.map(curveFor),vertices=networkVertices(path),parents=new Map<string,string>(),positions=new Map<string,Point>([...vertices].map(([id,a])=>[id,{x:a.x,y:a.y}]));
 const usedVertices=new Set(vertices.keys()),usedEdges=new Set(edges.map(e=>e.from.edgeId));let vi=1,ei=1;
 const freshVertex=()=>{while(usedVertices.has('v'+vi))vi++;const id='v'+vi++;usedVertices.add(id);return id;};
 const freshEdge=()=>{while(usedEdges.has('e'+ei))ei++;const id='e'+ei++;usedEdges.add(id);return id;};
 const root=(id:string):string=>{const parent=parents.get(id);if(!parent)return id;const r=root(parent);parents.set(id,r);return r;};
 const join=(a:string,b:string)=>{a=root(a);b=root(b);if(a===b)return a;const keep=vertices.has(a)?a:vertices.has(b)?b:a;parents.set(keep===a?b:a,keep);return keep;};
 const cuts=edges.map(e=>[{t:0,id:e.from.vertexId!},{t:1,id:e.to.vertexId!}]);let intersections=0;
 const snapTime=(index:number,t:number,p:Point)=>{const curve=curves[index],at=point(p);if(t<.0001&&at.getDistance(curve.point1)<1e-6)return 0;if(t>.9999&&at.getDistance(curve.point2)<1e-6)return 1;return t;};
 const attach=(index:number,t:number,p:Point)=>{const existing=cuts[index].find(c=>Math.abs(c.t-t)<1e-8);if(existing)return existing.id;const id=freshVertex();positions.set(id,{x:p.x,y:p.y});cuts[index].push({t,id});return id;};
 function connect(i:number,t:number,j:number,u:number,p:Point){if(t<0||t>1||u<0||u>1)return;t=snapTime(i,t,p);u=snapTime(j,u,p);if(i===j&&Math.abs(t-u)<1e-8)return;if(curves[i].getPointAtTime(t).getDistance(curves[j].getPointAtTime(u))>1e-5)return;const a=attach(i,t,p),b=attach(j,u,p);if(root(a)!==root(b)){join(a,b);intersections++;}}
 // Sweep broad-phase avoids calling the intersection solver on disjoint curves.
 const sorted=curves.map((c,index)=>({index,bounds:c.bounds})).sort((a,b)=>a.bounds.left-b.bounds.left);let comparisons=0;
 for(let k=0;k<sorted.length;k++){
  const {index:i,bounds:a}=sorted[k],self=curves[i].getIntersections(curves[i]);for(const hit of self)if(hit.intersection)connect(i,hit.time,i,hit.intersection.time,hit.point);
  for(let l=k+1;l<sorted.length;l++){const {index:j,bounds:b}=sorted[l];if(b.left>a.right+EPS)break;if(b.top>a.bottom+EPS||b.bottom<a.top-EPS)continue;if(++comparisons>500000)throw new Error('交点过于密集，请将路径拆分后再处理');
   for(const hit of curves[i].getIntersections(curves[j]))if(hit.intersection)connect(i,hit.time,j,hit.intersection.time,hit.point);
   // End-point / T junctions, including coincident endpoints omitted by some solvers.
   for(const t of [0,1]){const p=curves[i].getPointAtTime(t),loc=curves[j].getNearestLocation(p);if(loc&&loc.point.getDistance(p)<1e-6)connect(i,t,j,loc.time,p);}
   for(const u of [0,1]){const p=curves[j].getPointAtTime(u),loc=curves[i].getNearestLocation(p);if(loc&&loc.point.getDistance(p)<1e-6)connect(i,loc.time,j,u,p);}
  }
 }
 // A self-intersection can leave a cubic loop with identical endpoints. Give that
 // loop an intermediate vertex rather than storing an invalid self edge.
 cuts.forEach((list,i)=>{list.sort((a,b)=>a.t-b.t);for(let k=list.length-2;k>=0;k--)if(root(list[k].id)===root(list[k+1].id)){const t=(list[k].t+list[k+1].t)/2,p=curves[i].getPointAtTime(t),id=freshVertex();positions.set(id,{x:p.x,y:p.y});list.splice(k+1,0,{t,id});}});
 const pieces=edges.map((edge,i)=>cuts[i].slice(0,-1).map((cut,k)=>{
  const end=cuts[i][k+1],curve=curves[i].getPart(cut.t,end.t),from=root(cut.id),to=root(end.id),a=plain(positions.get(from)!,from),b=plain(positions.get(to)!,to);
  // Keep absolute control points exact if a shared coordinate was canonicalized.
  a.outX=curve.point1.x+curve.handle1.x-a.x;a.outY=curve.point1.y+curve.handle1.y-a.y;b.inX=curve.point2.x+curve.handle2.x-b.x;b.inY=curve.point2.y+curve.handle2.y-b.y;a.edgeId=k===0?edge.from.edgeId:freshEdge();return {a,b,curve};
 }));
 const duplicates=new Set<string>(),seen=new Map<string,typeof pieces[number][number]>();let duplicateCount=0;
 for(const piece of pieces.flat()){
  const {a,b,curve}=piece,forward=a.vertexId!<b.vertexId!,ends=forward?[a,b]:[b,a],key=ends.map(a=>a.vertexId).join(':');const bucket=key+(curve.isStraight()?':line':':'+(forward?[a.outX+a.x,a.outY+a.y,b.inX+b.x,b.inY+b.y]:[b.inX+b.x,b.inY+b.y,a.outX+a.x,a.outY+a.y]).map(n=>Math.round(n*1e6)).join(','));
  if(seen.has(bucket)){duplicates.add(a.edgeId!);duplicateCount++;}else seen.set(bucket,piece);
 }
 let offset=0;const contours:VectorPath['contours']=[];
 for(const c of path.contours){const count=c.closed?c.anchors.length:c.anchors.length-1,list=pieces.slice(offset,offset+count).flat();offset+=count;const cut=list.findIndex(p=>duplicates.has(p.a.edgeId!));
  if(c.closed&&cut<0){const anchors=list.map((p,i)=>({...p.a,inX:list[(i+list.length-1)%list.length].b.inX,inY:list[(i+list.length-1)%list.length].b.inY}));contours.push({closed:true,anchors});continue;}
  const ordered=c.closed?list.slice(cut+1).concat(list.slice(0,cut+1)):list;let run:PathAnchor[]=[];
  const flush=()=>{if(run.length>1){delete run.at(-1)!.edgeId;contours.push({closed:false,anchors:run});}run=[];};
  for(const p of ordered){if(duplicates.has(p.a.edgeId!)){flush();continue;}if(!run.length)run.push({...p.a});else Object.assign(run.at(-1)!,{outX:p.a.outX,outY:p.a.outY,edgeId:p.a.edgeId});run.push({...p.b});}flush();
 }
 if(contours.length>256||contours.reduce((n,c)=>n+c.anchors.length,0)>4096)throw new Error('拆分后超过路径的 256 条分支或 4096 个锚点限制');
 if(!contours.length)throw new Error('路径没有可编辑线段');path.contours=contours;return {path,intersections,duplicates:duplicateCount};
}
export function prepareVectorRegions(input:VectorPath,fills:Fill[],previous:VectorPath=input){const {path}=splitVectorIntersections(input);return rebuildVectorRegions(path,previous,fills);}
export function paintVectorRegion(input:VectorPath,p:Point,fills:Fill[],fallback:Fill[]){const path=prepareVectorRegions(input,fallback),face=vectorFaces(path).find(face=>containsVectorPoint(face.path,p));if(!face)return undefined;const region=path.regions!.find(r=>r.id===face.id)!;region.fills=structuredClone(fills);return {path,regionId:region.id};}
/** Delete complete atomic segments between adjacent intersections. */
export function trimVectorEdges(input:VectorPath,ids:Iterable<string>,fallback:Fill[]=[]):VectorPath|undefined{
 const removed=new Set(ids),path=structuredClone(input);ensureNetworkEdges(path);const next:VectorPath['contours']=[];
 for(const c of path.contours){const count=c.closed?c.anchors.length:c.anchors.length-1,cut=Array.from({length:count},(_,i)=>removed.has(c.anchors[i].edgeId!));if(!cut.some(Boolean)){next.push(c);continue;}const start=c.closed?(cut.findIndex(Boolean)+1)%c.anchors.length:0;let run:PathAnchor[]=[c.anchors[start]];
  const flush=()=>{if(run.length>1){delete run.at(-1)!.edgeId;next.push({closed:false,anchors:run});}run=[];};
  for(let k=0;k<count;k++){const i=(start+k)%c.anchors.length;if(cut[i]){flush();run=[c.anchors[(i+1)%c.anchors.length]];}else run.push(c.anchors[(i+1)%c.anchors.length]);}flush();
 }
 if(!next.length)return;path.contours=next;if(path.regions)rebuildVectorRegions(path,input,fallback);return path;
}
/** An actual drag sweep hits every crossed atomic segment, even on sparse pointer events. */
export function crossedVectorEdges(path:VectorPath,from:Point,to:Point){if(Math.hypot(to.x-from.x,to.y-from.y)<EPS)return [];const sweep=new paper.Curve(new paper.Segment(point(from)),new paper.Segment(point(to)));return pathEdges(path).filter(e=>curveFor(e).getIntersections(sweep).length>0).map(e=>e.from.edgeId!);}
export function sweptVectorRegions(path:VectorPath,faces:NetworkFace[],from:Point,to:Point){
 const sweep=new paper.Curve(new paper.Segment(point(from)),new paper.Segment(point(to))),times=[0,1];
 for(const e of pathEdges(path))for(const hit of curveFor(e).getIntersections(sweep))if(hit.intersection)times.push(hit.intersection.time);
 times.sort((a,b)=>a-b);const ids=new Set<string>();for(let i=1;i<times.length;i++){const p=sweep.getPointAtTime((times[i-1]+times[i])/2),face=faces.find(f=>containsVectorPoint(f.path,p));if(face)ids.add(face.id);}return [...ids];
}
