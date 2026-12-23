import type {Fill,PathAnchor,VectorEdgeRef,VectorPath,VectorRegion} from './types';
import {edgePoint,ensureVectorNetwork,networkFaces,pathEdges,type PathEdge} from './vector-network';
type Point={x:number;y:number};
export interface NetworkFace {id:string;loops:VectorEdgeRef[][];path:VectorPath;point:Point;area:number}
export function ensureNetworkEdges(path:VectorPath){
 ensureVectorNetwork(path);const used=new Set(pathEdges(path).map(e=>e.from.edgeId));let i=1;
 for(const e of pathEdges(path))if(!e.from.edgeId){while(used.has('e'+i))i++;e.from.edgeId='e'+i;used.add(e.from.edgeId);}
 for(const c of path.contours)if(!c.closed)delete c.anchors.at(-1)!.edgeId;
 return path;
}
export function directedEdge(e:PathEdge,reversed:boolean):PathEdge{return reversed?{...e,from:{...e.to,outX:e.to.inX,outY:e.to.inY},to:{...e.from,inX:e.from.outX,inY:e.from.outY}}:e;}
export function regionPath(path:VectorPath,region:Pick<VectorRegion,'loops'>):VectorPath{
 const edges=new Map(pathEdges(path).map(e=>[e.from.edgeId,e]));
 return {fillRule:'evenodd',contours:region.loops.map(loop=>{
  const directed=loop.map(ref=>edges.has(ref.edgeId)?directedEdge(edges.get(ref.edgeId)!,ref.reversed):undefined);
  if(directed.some(e=>!e))return {closed:true,anchors:[]};
  return {closed:true,anchors:directed.map((e,i)=>({...e!.from,inX:directed[(i+loop.length-1)%loop.length]!.to.inX,inY:directed[(i+loop.length-1)%loop.length]!.to.inY}))};
 }).filter(c=>c.anchors.length>=2)};
}
const reverseLoop=(loop:VectorEdgeRef[])=>loop.slice().reverse().map(r=>({...r,reversed:!r.reversed}));
function canonical(loop:VectorEdgeRef[]){const keys=loop.map(e=>e.edgeId+(e.reversed?'-':'+'));let best=0;for(let i=1;i<keys.length;i++)if(keys[i]<keys[best])best=i;return keys.slice(best).concat(keys.slice(0,best)).join('/');}
export const regionKey=(region:Pick<VectorRegion,'loops'>)=>region.loops.map(canonical).sort().join('|');
function identity(key:string){let a=2166136261,b=5381;for(const ch of key){a=Math.imul(a^ch.charCodeAt(0),16777619);b=Math.imul(b,33)^ch.charCodeAt(0);}return 'region_'+(a>>>0).toString(36)+'_'+(b>>>0).toString(36);}
// Gaussian quadrature integrates x dy - y dx exactly for a cubic Bézier.
export function edgeArea(e:PathEdge){const times=[.046910077030668,.230765344947158,.5,.769234655052842,.953089922969332],weights=[.118463442528095,.239314335249683,.284444444444444,.239314335249683,.118463442528095];return times.reduce((sum,t,i)=>{const p=edgePoint(e,t),s=1-t,a=e.from,b=e.to,dx=3*s*s*a.outX+6*s*t*(b.x+b.inX-a.x-a.outX)-3*t*t*b.inX,dy=3*s*s*a.outY+6*s*t*(b.y+b.inY-a.y-a.outY)-3*t*t*b.inY;return sum+weights[i]*(p.x*dy-p.y*dx)/2;},0);}
function flattened(e:PathEdge):Point[]{
 const result:Point[]=[e.from];
 function part(a:Point,b:Point,c:Point,d:Point,depth:number){const dx=d.x-a.x,dy=d.y-a.y,length=Math.hypot(dx,dy),distance=(p:Point)=>length?Math.abs(dx*(p.y-a.y)-dy*(p.x-a.x))/length:Math.hypot(p.x-a.x,p.y-a.y);
  if(depth===14||Math.max(distance(b),distance(c))<.0001){result.push(d);return;}
  const mid=(p:Point,q:Point)=>({x:(p.x+q.x)/2,y:(p.y+q.y)/2}),ab=mid(a,b),bc=mid(b,c),cd=mid(c,d),abc=mid(ab,bc),bcd=mid(bc,cd),m=mid(abc,bcd);part(a,ab,abc,m,depth+1);part(m,bcd,cd,d,depth+1);
 }part(e.from,{x:e.from.x+e.from.outX,y:e.from.y+e.from.outY},{x:e.to.x+e.to.inX,y:e.to.y+e.to.inY},e.to,0);return result;
}
export function containsVectorPoint(path:VectorPath,p:Point){let winding=0;for(const e of pathEdges(path).filter(e=>path.contours[e.contour].closed)){const line=flattened(e);for(let i=1;i<line.length;i++){const a=line[i-1],b=line[i],cross=(b.x-a.x)*(p.y-a.y)-(p.x-a.x)*(b.y-a.y);if(a.y<=p.y&&b.y>p.y&&cross>0)winding++;else if(a.y>p.y&&b.y<=p.y&&cross<0)winding--;}}return path.fillRule==='evenodd'?Math.abs(winding)%2===1:winding!==0;}
function interior(path:VectorPath):Point|undefined{
 for(const e of pathEdges(path).filter(e=>e.contour===0))for(const t of [.5,.25,.75]){const p=edgePoint(e,t),a=edgePoint(e,t-.001),b=edgePoint(e,t+.001),dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);if(!len)continue;for(const offset of [.01,.001,.00001,1]){const q={x:p.x-dy/len*offset,y:p.y+dx/len*offset};if(containsVectorPoint(path,q))return q;}}
}
/** Bounded half-edge faces, with disconnected inner boundaries assigned as holes.
 * Bridges are omitted: a dangling branch cannot manufacture or puncture a region. */
export function vectorFaces(path:VectorPath):NetworkFace[]{
 const edges=pathEdges(path);if(!edges.length||edges.some(e=>!e.from.edgeId||!e.from.vertexId||!e.to.vertexId))return [];
 const outgoing=new Map<string,number[]>();edges.forEach((e,i)=>{for(const [v,h] of [[e.from.vertexId!,i*2],[e.to.vertexId!,i*2+1]] as const){const list=outgoing.get(v)||[];list.push(h);outgoing.set(v,list);}});
 const orient=(h:number)=>directedEdge(edges[h>>1],!!(h&1));
 const discovered=new Map<string,number>(),low=new Map<string,number>(),bridges=new Set<number>();let time=0;
 function visit(v:string,parent=-1){discovered.set(v,++time);low.set(v,time);for(const h of outgoing.get(v)||[]){const ei=h>>1;if(ei===parent)continue;const to=orient(h).to.vertexId!;if(!discovered.has(to)){visit(to,ei);low.set(v,Math.min(low.get(v)!,low.get(to)!));if(low.get(to)!>discovered.get(v)!)bridges.add(ei);}else low.set(v,Math.min(low.get(v)!,discovered.get(to)!));}}
 for(const v of outgoing.keys())if(!discovered.has(v))visit(v);
 const angle=(h:number)=>{const e=orient(h),q=edgePoint(e,.0001);return Math.atan2(q.y-e.from.y,q.x-e.from.x);};
 for(const [v,list] of outgoing)outgoing.set(v,list.filter(h=>!bridges.has(h>>1)).sort((a,b)=>angle(a)-angle(b)||a-b));
 const seen=new Set<number>(),loops:{refs:VectorEdgeRef[];path:VectorPath;area:number;point:Point}[]=[];
 for(let start=0;start<edges.length*2;start++){
  if(seen.has(start)||bridges.has(start>>1))continue;let h=start;const walk:number[]=[];
  while(!seen.has(h)){seen.add(h);walk.push(h);const a=outgoing.get(orient(h).to.vertexId!)!,i=a.indexOf(h^1);h=a[(i-1+a.length)%a.length];}
  if(h!==start||walk.length<2)continue;const area=walk.reduce((sum,h)=>sum+edgeArea(orient(h)),0);if(area<1e-8)continue;
  const refs=walk.map(h=>({edgeId:edges[h>>1].from.edgeId!,reversed:!!(h&1)})),geometry=regionPath(path,{loops:[refs]}),point=interior(geometry);if(point)loops.push({refs,path:geometry,area,point});
 }
 const parents=loops.map((loop,i)=>{let parent=-1;for(let j=0;j<loops.length;j++)if(j!==i&&loops[j].area>loop.area+1e-7&&(parent<0||loops[j].area<loops[parent].area)&&containsVectorPoint(loops[j].path,loop.point))parent=j;return parent;});
 return loops.map((loop,i)=>{const children=loops.filter((_,j)=>parents[j]===i),refs=[loop.refs,...children.map(c=>reverseLoop(c.refs))],geometry=regionPath(path,{loops:refs}),point=interior(geometry);return point?{id:identity(regionKey({loops:refs})),loops:refs,path:geometry,point,area:loop.area-children.reduce((s,c)=>s+c.area,0)}:undefined;}).filter((f):f is NetworkFace=>!!f).sort((a,b)=>a.point.y-b.point.y||a.point.x-b.point.x||a.id.localeCompare(b.id));
}
export function rebuildVectorRegions(path:VectorPath,previous:VectorPath,fallback:Fill[]){
 const old=(previous.regions||[]).map(region=>({region,geometry:regionPath(previous,region)})),direct=new Map((path.regions||[]).map(r=>[regionKey(r),r])),before=new Map(old.map(r=>[regionKey(r.region),r.region]));
 const base=networkFaces(previous);
 path.regions=vectorFaces(path).map(face=>{const exact=direct.get(regionKey(face))||before.get(regionKey(face)),inherited=old.find(r=>containsVectorPoint(r.geometry,face.point));return {id:face.id,loops:face.loops,fills:structuredClone(exact?.fills??inherited?.region.fills??(previous.regions?fallback:containsVectorPoint(base,face.point)?fallback:[]))};});
 return path;
}
export function vectorRegionIssues(path:VectorPath):string[]{
 const edges=pathEdges(path),ids=new Set<string>();let identified=0;
 for(const e of edges)if(e.from.edgeId){identified++;if(ids.has(e.from.edgeId))return ['网络线段标识重复'];ids.add(e.from.edgeId);}
 if(identified&&(identified!==edges.length||edges.some(e=>!e.from.vertexId||!e.to.vertexId)))return ['网络线段缺少标识'];
 if(path.contours.some(c=>!c.closed&&c.anchors.at(-1)?.edgeId))return ['开放路径末端不能含出边标识'];
 if(!path.regions)return [];if(identified!==edges.length)return ['区域填色需要完整的线段标识'];
 const byId=new Map(edges.map(e=>[e.from.edgeId,e])),regions=new Set<string>(),keys=new Set<string>();let refs=0;
 for(const region of path.regions){const used=new Set<string>();if(regions.has(region.id)||keys.has(regionKey(region)))return ['网络区域重复'];regions.add(region.id);keys.add(regionKey(region));for(const loop of region.loops){refs+=loop.length;for(let i=0;i<loop.length;i++){const ref=loop[i],next=loop[(i+1)%loop.length],a=byId.get(ref.edgeId),b=byId.get(next.edgeId);if(!a||!b||used.has(ref.edgeId))return ['区域边界引用无效'];used.add(ref.edgeId);if(directedEdge(a,ref.reversed).to.vertexId!==directedEdge(b,next.reversed).from.vertexId)return ['区域边界不闭合'];}}}
 return refs>16384?['区域边界过多']:[];
}
