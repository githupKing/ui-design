import {matrixRenderTransform,invert,isLocked,transformPoint,worldMatrix,prepareVectorRegions,splitVectorIntersections,trimVectorEdges,crossedVectorEdges,sweptVectorRegions,type Matrix,type Point} from '@design/editor-core';
import {boxVertices,curveVertices,deleteVertices,translateVertices} from '../../editor-core/src/vertex-selection';
import {loadNudgePreferences} from '../../editor-core/src/batch-editing';
import Konva from 'konva';
import {pathData,ensureVectorNetwork,networkVertices,connectNetworkVertex,nearestPathEdge,splitNetworkEdge,removeNetworkEdge,vectorFaces,containsVectorPoint,pathEdges,fillLayers,type NetworkFace,type DesignDocument,type VectorPath} from '@design/document';
export type PathEditMode='select'|'pen'|'fill'|'trim';
export interface PathEditState {id:string;mode:PathEditMode;vertexIds:string[];regionId?:string;color:string;erase:boolean;keep:boolean}
export type PathConfiguration=Partial<Pick<PathEditState,'color'|'erase'|'keep'|'regionId'|'vertexIds'>>&{exit?:boolean};
type Handle='anchor'|'in'|'out';
type AnchorPick={contour:number;index:number;handle:Handle};
export function createPathTools(stage:Konva.Stage,overlay:Konva.Layer,options:{advanced?:boolean;document:()=>DesignDocument|undefined;create:(path:VectorPath,parent?:string)=>void;edit:(id:string,path:VectorPath)=>void;remove?:(id:string)=>void;preview?:(id:string,path?:VectorPath|null)=>void;state?:(state:PathEditState|undefined)=>void;error:(message:string)=>void;}){
 const layer=new Konva.Group({listening:false});overlay.add(layer);
 let pen=false,path:VectorPath|undefined,parent:string|undefined,id:string|undefined,head:string|undefined,branch:number|undefined;
 let drag:(AnchorPick&{start:Point;create:boolean;moved?:boolean;original?:Map<string,Point>;singleOnClick?:string})|undefined;
 let selected=new Set<string>();
 let marquee:{start:Point;end:Point;initial:string[]}|undefined;
 let edge:{contour:number;index:number}|undefined;
 let mode:PathEditMode='select',color='#7565EBFF',erase=false,keep=false,regionId:string|undefined,faces:NetworkFace[]=[],hoverFace:NetworkFace|undefined,hoverEdge:string|undefined,painted=new Set<string>(),trimmed=new Set<string>(),stroke:Point|undefined,strokeKeep=false,previewed=false,lastState='';
 const fallback=()=>id?fillLayers(options.document()!.nodes[id].paint):[];
 const isPen=()=>id?mode==='pen':pen;
 const emit=()=>{const state=id?{id,mode,vertexIds:[...selected],regionId,color,erase,keep}:undefined,key=JSON.stringify(state)||'';if(key!==lastState){lastState=key;options.state?.(state);}};
 const preview=(value?:VectorPath|null)=>{if(id)options.preview?.(id,value);previewed=value!==undefined;};
 function prepare(){if(!path||!id)return;if(mode==='fill'){path=prepareVectorRegions(path,fallback());faces=vectorFaces(path);}else if(mode==='trim')path=splitVectorIntersections(path).path;}
 function changeMode(value:PathEditMode){if(!id)return;if(options.advanced===false&&(value==='fill'||value==='trim'))return;if(previewed)preview();stroke=undefined;drag=undefined;marquee=undefined;trimmed.clear();painted.clear();head=undefined;branch=undefined;edge=undefined;hoverFace=undefined;hoverEdge=undefined;mode=value;reload();prepare();draw();}
 function mark(p:Point,alt=false){if(!path)return;const local=toLocal(p);
  if(mode==='fill'){hoverFace=faces.find(f=>containsVectorPoint(f.path,local));const crossed=stroke?sweptVectorRegions(path,faces,toLocal(stroke),local):[];if(hoverFace){regionId=hoverFace.id;crossed.push(regionId);}let changed=false;for(const id of crossed)if(!painted.has(id)){const r=path.regions!.find(r=>r.id===id)!;r.fills=erase||alt?[]:[{type:'solid',color,visible:true}];painted.add(id);changed=true;}if(changed)preview(path);}
  else if(mode==='trim'){const nearest=nearestPathEdge(path,p,toWorld);hoverEdge=nearest&&nearest.distance*stage.scaleX()<8?nearest.edge.from.edgeId:undefined;if(hoverEdge)trimmed.add(hoverEdge);if(stroke)for(const id of crossedVectorEdges(path,toLocal(stroke),local))trimmed.add(id);const remove=strokeKeep?pathEdges(path).map(e=>e.from.edgeId!).filter(id=>!trimmed.has(id)):trimmed;if(trimmed.size)preview(trimVectorEdges(path,remove,fallback())||null);}
  stroke=p;draw();
 }
 // Edge picking evaluates dozens of curve samples per segment. Reuse the
 // transform for this edit until the renderer receives a new document.
 let transform:{matrix:Matrix;inverse:Matrix}|undefined;
 function matrices(){
   if(!transform&&id){const matrix=worldMatrix(options.document()!,id);transform={matrix,inverse:invert(matrix)};}
   return transform!;
 }
 const toLocal=(p:Point)=>id?transformPoint(matrices().inverse,p):p;
 const toWorld=(p:Point)=>id?transformPoint(matrices().matrix,p):p;
 const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y)*stage.scaleX();
 function draw(){
  layer.destroyChildren();if(!path)return;const scale=stage.scaleX(),m=id&&options.document()?worldMatrix(options.document()!,id):[1,0,0,1,0,0];
  const group=new Konva.Group({...matrixRenderTransform(m as Matrix)});layer.add(group);
  group.add(new Konva.Path({data:pathData(path),fillEnabled:false,stroke:'#7565eb',strokeWidth:1.5/scale,opacity:mode==='trim'?.35:1}));
  if(mode==='fill'&&hoverFace)group.add(new Konva.Path({data:pathData(hoverFace.path),fill:'#416bff22',fillRule:'evenodd',stroke:'#416bff',strokeWidth:1/scale}));
  if(mode==='trim')for(const e of pathEdges(path))if(trimmed.has(e.from.edgeId!)||e.from.edgeId===hoverEdge)group.add(new Konva.Path({data:pathData({fillRule:'nonzero',contours:[{closed:false,anchors:[e.from,e.to]}]}),stroke:strokeKeep?'#13a66b':'#ef4556',strokeWidth:3/scale,fillEnabled:false}));
  if(edge){const c=path.contours[edge.contour];if(c){const a=c.anchors[edge.index],b=c.anchors[(edge.index+1)%c.anchors.length];if(a&&b)group.add(new Konva.Path({data:pathData({fillRule:'nonzero',contours:[{closed:false,anchors:[a,b]}]}),fillEnabled:false,stroke:'#416bff',strokeWidth:3/scale}));}}
  const drawn=new Set<string>();if(mode==='select'||mode==='pen')path.contours.forEach(c=>c.anchors.forEach(a=>{
   if(selected.size===1&&selected.has(a.vertexId!))for(const side of ['in','out'] as const){const dx=a[`${side}X`],dy=a[`${side}Y`];if(!dx&&!dy)continue;group.add(new Konva.Line({points:[a.x,a.y,a.x+dx,a.y+dy],stroke:'#9c91ef',strokeWidth:1/scale}),new Konva.Circle({x:a.x+dx,y:a.y+dy,radius:3/scale,fill:'#fff',stroke:'#7565eb',strokeWidth:1/scale}));}
   if(drawn.has(a.vertexId!))return;drawn.add(a.vertexId!);group.add(new Konva.Rect({x:a.x-3.5/scale,y:a.y-3.5/scale,width:7/scale,height:7/scale,fill:selected.has(a.vertexId!)?'#7565eb':'#fff',stroke:'#7565eb',strokeWidth:1/scale}));
  }));
  if(marquee){const {start,end}=marquee;layer.add(new Konva.Rect({x:Math.min(start.x,end.x),y:Math.min(start.y,end.y),width:Math.abs(end.x-start.x),height:Math.abs(end.y-start.y),fill:'#416bff17',stroke:'#416bff',strokeWidth:1/scale}));}
  overlay.batchDraw();emit();
 }
 function cancel(){transform=undefined;if(previewed)preview();path=undefined;id=undefined;parent=undefined;drag=undefined;marquee=undefined;selected.clear();edge=undefined;head=undefined;branch=undefined;stroke=undefined;painted.clear();trimmed.clear();faces=[];mode='select';regionId=undefined;hoverFace=undefined;hoverEdge=undefined;layer.destroyChildren();overlay.batchDraw();emit();}
 function reload(){transform=undefined;if(id){const node=options.document()?.nodes[id];if(!node?.path||isLocked(options.document()!,id)){cancel();return;}path=ensureVectorNetwork(structuredClone(node.path));
   if(selected.size){const vertices=networkVertices(path);for(const key of selected)if(!vertices.has(key))selected.delete(key);}
   if(edge&&!path.contours[edge.contour]?.anchors[edge.index])edge=undefined;
  }}
 function commit(){if(!path)return;if(previewed)preview();try{if(id){options.edit(id,structuredClone(path));reload();prepare();}else options.create(structuredClone(path),parent);}catch(error){options.error(error instanceof Error?error.message:'路径编辑失败');if(id)reload();}draw();}
 function finish(){if(!path)return;if(!id&&path.contours[0].anchors.length>=2)commit();cancel();}
 function nearest(p:Point,handles=true){let result:AnchorPick|undefined,best=9;path?.contours.forEach((c,contour)=>c.anchors.forEach((a,index)=>{for(const handle of ['anchor','in','out'] as const){if(handle!=='anchor'&&(!handles||selected.size!==1||!selected.has(a.vertexId!)))continue;const v=handle==='anchor'?a:{x:a.x+a[`${handle}X`],y:a.y+a[`${handle}Y`]};if(handle!=='anchor'&&v.x===a.x&&v.y===a.y)continue;const d=distance(toWorld(v),p);if(d<best){best=d;result={contour,index,handle};}}}));return result;}
 const safe=(fn:()=>void)=>{try{fn();}catch(e){options.error(e instanceof Error?e.message:'路径编辑失败');}};
 return {
  active:()=>!!path,editingId:()=>id,
  setPen(value:boolean){if(id){changeMode(value?'pen':'select');return;}if(value!==pen){if(path)finish();head=undefined;branch=undefined;edge=undefined;}pen=value;draw();},
  edit(value:string,next:PathEditMode='select'){const node=options.document()?.nodes[value];if(!node?.path||node.boolean||isLocked(options.document()!,value))return;if(id===value){safe(()=>changeMode(next));return;}cancel();pen=false;id=value;path=ensureVectorNetwork(structuredClone(node.path));safe(()=>changeMode(next));draw();},
  setMode:changeMode,
  configure(value:PathConfiguration){
   if(value.exit){cancel();return;}
   if(value.vertexIds&&path&&id){
    if(mode!=='select')changeMode('select');
    const vertices=networkVertices(path);selected=new Set(value.vertexIds.filter(v=>vertices.has(v)));edge=undefined;draw();
   }
   if(value.color&&/^#[0-9a-f]{8}$/i.test(value.color))color=value.color;if(value.erase!==undefined)erase=value.erase;if(value.keep!==undefined)keep=value.keep;if(value.regionId!==undefined)regionId=value.regionId;emit();},
  render(){if(id){if(stroke||drag||marquee){if(previewed)preview();stroke=undefined;drag=undefined;marquee=undefined;trimmed.clear();painted.clear();}reload();safe(prepare);}draw();},
  leave(){if(!stroke){hoverFace=undefined;hoverEdge=undefined;draw();}},
  down(p:Point,parentValue?:string,modifiers?:{ctrlKey:boolean;metaKey:boolean;altKey?:boolean;shiftKey?:boolean}){
   if(id&&path&&(mode==='fill'||mode==='trim')){safe(()=>{painted.clear();trimmed.clear();strokeKeep=keep||!!modifiers?.altKey;stroke=undefined;mark(p,!!modifiers?.altKey);});return true;}
   if(isPen()){safe(()=>{
    const local=toLocal(p);if(!path){path={fillRule:'nonzero',contours:[{closed:false,anchors:[{...local,inX:0,inY:0,outX:0,outY:0,vertexId:'v1'}]}]};parent=parentValue;head='v1';selected=new Set([head]);branch=0;drag={contour:0,index:0,handle:'out',start:local,create:true};draw();return;}
    const hit=nearest(p,false),target=hit?path.contours[hit.contour].anchors[hit.index].vertexId!:undefined;
    if(!head){if(!target){options.error('请从已有锚点开始绘制分支');return;}head=target;selected=new Set([head]);branch=undefined;edge=undefined;draw();return;}
    if(target===head){head=undefined;branch=undefined;draw();return;}
    const next=connectNetworkVertex(path,head,target||local,branch);selected=new Set([next.vertex]);head=next.vertex;branch=next.contour;edge=undefined;
    if(target){head=undefined;branch=undefined;if(id)commit();else if(path.contours[next.contour].closed)finish();draw();return;}
    drag={contour:next.contour,index:path.contours[next.contour].anchors.length-1,handle:'out',start:local,create:true};draw();
   });return true;}
   if(!id||!path)return false;const hit=nearest(p);
   if(hit){
    const key=path.contours[hit.contour].anchors[hit.index].vertexId!;
    edge=undefined;
    const makeHandle=hit.handle==='anchor'&&(modifiers?.ctrlKey||modifiers?.metaKey);
    if(modifiers?.shiftKey&&!makeHandle&&hit.handle==='anchor'){
      if(selected.delete(key)){draw();return true;}
      selected.add(key);
    }else if(!selected.has(key)||makeHandle)selected=new Set([key]);
    // On a previously selected anchor preserve the entire group until pointerup.
    drag={...hit,handle:makeHandle?'out':hit.handle,start:toLocal(p),create:!!makeHandle,
      singleOnClick:!modifiers?.shiftKey&&selected.size>1?key:undefined};
    draw();return true;
   }
   const closest=nearestPathEdge(path,p,toWorld);if(closest&&closest.distance*stage.scaleX()<8){edge={contour:closest.edge.contour,index:closest.edge.index};selected.clear();draw();return true;}
   const local=toLocal(p),node=options.document()!.nodes[id],margin=24/stage.scaleX();
   if(modifiers?.shiftKey||local.x>=-margin&&local.x<=node.width+margin&&local.y>=-margin&&local.y<=node.height+margin){
    edge=undefined;marquee={start:p,end:p,initial:modifiers?.shiftKey?[...selected]:[]};
    selected=new Set(marquee.initial);draw();return true;
   }
   cancel();return false;
  },
  double(p:Point){if(!id||!path||mode!=='select')return false;
   const anchor=nearest(p,false);
   if(anchor){
    const key=path.contours[anchor.contour].anchors[anchor.index].vertexId!;
    const hasHandle=path.contours.some(c=>c.anchors.some(a=>a.vertexId===key&&(a.inX||a.inY||a.outX||a.outY)));
    selected=new Set([key]);safe(()=>{curveVertices(path!,[key],!hasHandle);commit();});return true;
   }
   const segment=nearestPathEdge(path,p,toWorld);if(!segment||segment.distance*stage.scaleX()>=10||segment.t<.01||segment.t>.99)return false;safe(()=>{selected=new Set([splitNetworkEdge(path!,segment.edge.contour,segment.edge.index,segment.t)]);edge=undefined;commit();});return true;},
  move(p:Point,breakHandle:boolean){
   if(marquee&&id&&path){
    marquee.end=p;
    selected=new Set([...marquee.initial,...boxVertices(path,worldMatrix(options.document()!,id),marquee.start,p)]);
    draw();return true;
   }
   if(id&&path&&(mode==='fill'||mode==='trim')){safe(()=>{if(stroke)mark(p,breakHandle);else{const local=toLocal(p);hoverFace=mode==='fill'?faces.find(f=>containsVectorPoint(f.path,local)):undefined;const near=mode==='trim'?nearestPathEdge(path!,p,toWorld):undefined;hoverEdge=near&&near.distance*stage.scaleX()<8?near.edge.from.edgeId:undefined;draw();}});return true;}if(!drag||!path)return false;const a=path.contours[drag.contour]?.anchors[drag.index];if(!a)return false;const local=toLocal(p);
   if(drag.handle==='anchor'){
    if(!drag.moved&&distance(toWorld(local),toWorld(drag.start))<2)return true;
    if(!drag.original){
     drag.original=new Map();
     for(const [key,a] of networkVertices(path))if(selected.has(key))drag.original.set(key,{x:a.x,y:a.y});
    }
    translateVertices(path,selected,{x:local.x-drag.start.x,y:local.y-drag.start.y},drag.original);
   }
   else{if(drag.create&&distance(toWorld(local),toWorld(drag.start))<3)return true;const dx=local.x-a.x,dy=local.y-a.y;a[`${drag.handle}X`]=dx;a[`${drag.handle}Y`]=dy;if(!breakHandle){const other=drag.handle==='in'?'out':'in';a[`${other}X`]=-dx;a[`${other}Y`]=-dy;}}
   drag.moved=true;if(id)preview(path);draw();return true;
  },
  up(){if(marquee){marquee=undefined;draw();return true;}if(stroke&&path&&id){stroke=undefined;safe(()=>{if(mode==='trim'&&trimmed.size){const remove=strokeKeep?pathEdges(path!).map(e=>e.from.edgeId!).filter(id=>!trimmed.has(id)):trimmed,next=trimVectorEdges(path!,remove,fallback());if(previewed)preview();if(!next){const target=id!;cancel();options.remove?.(target);return;}path=next;commit();}else if(mode==='fill'&&painted.size)commit();});trimmed.clear();painted.clear();draw();return true;}if(!drag)return false;
   const ended=drag;drag=undefined;
   if(!ended.moved&&ended.singleOnClick)selected=new Set([ended.singleOnClick]);
   if(id&&(ended.moved||mode==='pen'&&ended.create))commit();
   draw();return true;
  },
  key(e:KeyboardEvent){if(!path)return false;
   if(id&&(marquee||drag)&&(e.key==='Escape'||(e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z')){
    if(marquee)selected=new Set(marquee.initial);
    safe(()=>changeMode(mode));return true;
   }
   if(stroke&&(e.key==='Escape'||(e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z')){changeMode(mode);return true;}
   if(e.key==='Escape'&&id&&mode!=='select'){changeMode('select');return true;}
   if(id&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&!e.shiftKey&&['v','p','b','x'].includes(e.key.toLowerCase())){safe(()=>changeMode(({v:'select',p:'pen',b:'fill',x:'trim'} as const)[e.key.toLowerCase() as 'v']));return true;}
   if(e.key==='Escape'||e.key==='Enter'){finish();return true;}
   if(id&&(e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='a'){
    if(mode==='select'){edge=undefined;selected=new Set(networkVertices(path).keys());draw();}
    return true;
   }
   if(id&&e.key.startsWith('Arrow')){
    if(mode==='select'&&!drag&&!marquee&&selected.size&&!e.metaKey&&!e.ctrlKey&&!e.altKey){
      const steps=loadNudgePreferences(),d=e.shiftKey?steps.large:steps.small;
      const dx=e.key==='ArrowLeft'?-d:e.key==='ArrowRight'?d:0,dy=e.key==='ArrowUp'?-d:e.key==='ArrowDown'?d:0;
      const m=invert(worldMatrix(options.document()!,id));
      translateVertices(path,selected,{x:m[0]*dx+m[2]*dy,y:m[1]*dx+m[3]*dy});
      commit();
    }
    return true;
   }
   if(mode==='fill'&&regionId&&['Delete','Backspace'].includes(e.key)){const region=path.regions?.find(r=>r.id===regionId);if(region){region.fills=[];commit();}return true;}
   if(['Delete','Backspace'].includes(e.key)){
    if((mode==='select'||mode==='pen')&&(selected.size||edge)&&!drag&&!marquee)safe(()=>{
     if(edge)removeNetworkEdge(path!,edge.contour,edge.index);
     else path=deleteVertices(path!,[...selected],e.shiftKey);
     selected.clear();edge=undefined;head=undefined;branch=undefined;if(id)commit();draw();
    });
    return true;
   }
   return false;
  },cancel,destroy(){cancel();layer.destroy();}
 };
}
