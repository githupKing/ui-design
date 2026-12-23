import {pathData,vectorRegionIssues,vectorNetworkIssues,type DesignNode,type PathAnchor,type VectorPath} from '@design/document';

// MasterGo stores absolute control points, whereas a Design path has handles
// relative to each anchor. Shared endpoints retain the same vertex index.
export function penNetwork(path:VectorPath){
 const nodes:{x:number;y:number;cornerRadius:number;strokeCap:string}[]=[],ctrlNodes:number[][]=[],paths:number[][]=[];
 const vertices=new Map<string,number>(),edges=new Map<string,number>(),loops:number[][]=[];
 for(const {anchors,closed} of path.contours){
   const indices=anchors.map(a=>{
     if(a.vertexId&&vertices.has(a.vertexId))return vertices.get(a.vertexId)!;
     const index=nodes.push({x:a.x,y:a.y,cornerRadius:0,strokeCap:'NONE'})-1;
     if(a.vertexId)vertices.set(a.vertexId,index);
     return index;
   });
   const loop:number[]=[];
   for(let i=0;i<anchors.length-(closed?0:1);i++){
     const j=(i+1)%anchors.length,a=anchors[i],b=anchors[j];
     const curved=a.outX||a.outY||b.inX||b.inY;
     const c=curved?ctrlNodes.push([a.x+a.outX,a.y+a.outY])-1:-1;
     const d=curved?ctrlNodes.push([b.x+b.inX,b.y+b.inY])-1:-1;
     const index=paths.push([indices[i],c,d,indices[j]])-1;
     if(a.edgeId)edges.set(a.edgeId,index);
     loop.push(index);
   }
   if(closed)loops.push(loop);
 }
 const windingRule=path.fillRule==='evenodd'?'Evenodd':'Nonzero';
 const regions=path.regions?.length?path.regions.map(r=>({windingRule,loops:r.loops.map(loop=>loop.map(e=>edges.get(e.edgeId)!))})):
   loops.length?[{windingRule,loops}]:[];
 return {nodes,paths,ctrlNodes,regions};
}

// Only self-contained paths can be exported synchronously inside the worker.
export function simplePathSvg(n:DesignNode){
 const p=n.paint;
 if(!n.path||n.path.regions?.length||p.effects?.length||p.strokes?.length||p.fills?.length||n.colorStyleId||n.strokeStyleId)return;
 return '<svg xmlns="http://www.w3.org/2000/svg" width="'+n.width+'" height="'+n.height+'" viewBox="0 0 '+n.width+' '+n.height+'"><path fill="'+p.fill+'" fill-rule="'+n.path.fillRule+'" stroke="'+p.stroke+'" stroke-width="'+p.strokeWidth+'" opacity="'+n.opacity+'" d="'+pathData(n.path)+'"/></svg>';
}

type PenNetwork=ReturnType<typeof penNetwork>;

// Reconstruct edges on the host. No worker-supplied IDs, arbitrary node
// attributes or style references are accepted as part of a pen edit.
export function pathFromPenNetwork(net:PenNetwork,layer:DesignNode):VectorPath{
 const invalid=():never=>{throw Error('无效的矢量网络或未闭合的填充区域');};
 const {nodes,ctrlNodes,paths,regions}=net;
 if(!Array.isArray(nodes)||!Array.isArray(ctrlNodes)||!Array.isArray(paths)||!Array.isArray(regions)||
    !paths.length||paths.length>4096||nodes.length>4096||ctrlNodes.length>8192||regions.length>256)invalid();
 const coord=(v:number)=>Number.isFinite(v)&&Math.abs(v)<=1e6?v:invalid();
 const ends=nodes.map(p=>({x:coord(p.x),y:coord(p.y)}));
 const ref=(i:number,n:number)=>Number.isInteger(i)&&i>=0&&i<n?i:invalid();
 const point=(i:number):PathAnchor=>({...ends[ref(i,ends.length)],inX:0,inY:0,outX:0,outY:0,vertexId:'v'+i});
 const control=(i:number)=>{
   const pair=ctrlNodes[ref(i,ctrlNodes.length)];
   if(!Array.isArray(pair)||pair.length!==2)invalid();
   return pair.map(coord);
 };
 const winding=regions[0]?.windingRule??'Nonzero';
 if(!['Evenodd','Nonzero'].includes(winding)||regions.some(r=>r.windingRule!==winding))throw Error('同一路径暂不支持混用不同的填充规则');
 const path:VectorPath={fillRule:winding==='Evenodd'?'evenodd':'nonzero',contours:[]};
 // Consecutive directed segments form a contour. Shared vertices can
 // participate in other contours, but their handles belong to each edge.
 let run:PathAnchor[]=[];
 for(const [i,edge] of paths.entries()){
   if(!Array.isArray(edge)||edge.length!==4)invalid();
   const [a,c,d,b]=edge;
   if(a===b||c===-1&&d!==-1)invalid();
   const start=point(a),end=point(b);
   if(run.length&&run.at(-1)!.vertexId!==start.vertexId){path.contours.push({closed:false,anchors:run});run=[];}
   if(!run.length)run.push(start);
   const from=run.at(-1)!;
   from.edgeId='e'+i;
   if(c!==-1){
     const [x,y]=control(c),[u,v]=d===-1?[x,y]:control(d),factor=d===-1?2/3:1;
     from.outX=(x-from.x)*factor;from.outY=(y-from.y)*factor;
     end.inX=(u-end.x)*factor;end.inY=(v-end.y)*factor;
   }
   if(run[0].vertexId===end.vertexId){
     run[0].inX=end.inX;run[0].inY=end.inY;
     path.contours.push({closed:true,anchors:run});run=[];
   }else run.push(end);
 }
 if(run.length)path.contours.push({closed:false,anchors:run});
 if(path.contours.length>256||path.contours.reduce((sum,c)=>sum+c.anchors.length,0)>4096)invalid();
 const orient=(indices:number[])=>{
   if(!Array.isArray(indices)||indices.length<2||indices.length>paths.length)invalid();
   const edges=indices.map(i=>paths[ref(i,paths.length)]);
   for(const reverse of [false,true]){
     let vertex=edges[0][reverse?3:0];
     const first=vertex,loop=[];
     for(const [j,e] of edges.entries()){
       if(e[0]!==vertex&&e[3]!==vertex)break;
       const reversed=e[0]!==vertex;
       loop.push({edgeId:'e'+indices[j],reversed});
       vertex=e[reversed?0:3];
     }
     if(loop.length===indices.length&&vertex===first)return loop;
   }
   return invalid();
 };
 if(regions.length){
   path.regions=regions.map((r,i)=>{
     if(!Array.isArray(r.loops)||!r.loops.length)invalid();
     const previous=layer.path?.regions?.[i];
     return {id:previous?.id??'region_'+i,loops:r.loops.map(orient),
       fills:structuredClone(previous?.fills??layer.paint.fills??[{type:'solid',color:layer.paint.fill,visible:true}])};
   });
   if(vectorRegionIssues(path).length)invalid();
   // Ordinary compound paths use the path winding rule, preserving holes
   // and allowing the layer fill to remain editable as a whole.
   const closed=path.contours.filter(c=>c.closed).map(c=>c.anchors.map(a=>a.edgeId));
   if(!layer.path?.regions&&regions.length===1&&JSON.stringify(closed)===JSON.stringify(regions[0].loops.map(loop=>loop.map(i=>'e'+i))))delete path.regions;
 }
 if(vectorNetworkIssues(path).length)invalid();
 return path;
}
