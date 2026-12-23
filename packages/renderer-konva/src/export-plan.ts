import {effectMargin} from '@design/document';
import {resolveNode,strokeLayers,strokeVisualOutsets,type DesignDocument} from '@design/document';
import {layerAncestors,localMatrix,matrixPose,makeNode,nodeBounds,topLevelSelection,transformPoint,unionBounds,worldMatrix,type Bounds,type Matrix} from '@design/editor-core';

export type ExportTarget={ids:string[];name?:string}|{region:Bounds;pageId:string;name?:string};
export interface ExportPlan {roots:string[];bounds:Bounds;normalized:boolean;name:string}
const genericName=/^(?:path|shape|vector|circle|ellipse|polygon|rect(?:angle)?|line|group|frame|svg|g|icon|图标|组|编组|分组|路径|矢量|圆形|椭圆|矩形|线条|画板|容器)[\s._#-]*\d*$/i;
/** Keep authored names. For anonymous SVG fragments, derive a label from the nearest named container. */
export function suggestedAssetName(doc:DesignDocument,id:string){
  const n=doc.nodes[id];
  if(!n||n.assetId||n.text||!genericName.test(n.name.trim())||Math.max(n.width,n.height)>128)return;
  for(let parent=doc.nodes[n.parentId];parent;parent=doc.nodes[parent.parentId]){
    if(parent.type==='frame'&&!doc.nodes[parent.parentId]&&!parent.component&&!parent.instance&&Math.max(parent.width,parent.height)>128)break;
    const label=parent.name.trim().replace(/[\s\\/:*?"<>|]+/g,'_').replace(/^_+|_+$/g,'');
    if(!label||genericName.test(label))continue;
    return (/^(?:icon|ic|glyph)[_-]/i.test(label)?label:'icon_'+label).slice(0,80);
  }
}
export function assetBaseName(doc:DesignDocument,id:string){
  const n=doc.nodes[id];
  return n.exportAlias||(!n.exportSettings?.length&&suggestedAssetName(doc,id))||n.name;
}
/** Offset the exported image from the top left of the transformed layer box.
 * A frame is exported in its own unrotated coordinates. */
export function exportPlacement(doc:DesignDocument,plan:ExportPlan){
  if(plan.roots.length!==1)return;
  const id=plan.roots[0],n=doc.nodes[id];
  const box=plan.normalized?{x:0,y:0}:nodeBounds(n,worldMatrix(doc,id));
  const {x,y,width,height}=plan.bounds;
  return {layerSize:{width:n.width,height:n.height},exportSize:{width,height},
    placementOffset:{x:x-box.x,y:y-box.y}};
}
export function pixelSize(bounds:Bounds,scale:number){
  const width=Math.ceil(bounds.width*scale),height=Math.ceil(bounds.height*scale);
  if(![bounds.x,bounds.y,bounds.width,bounds.height,scale].every(Number.isFinite)||scale<=0||bounds.width<=0||bounds.height<=0||width<1||height<1||width*height>20_000_000||width>32767||height>32767)throw new Error('导出尺寸需在 1 到 2000 万像素之间，单边不超过 32767 像素');
  return {width,height};
}
export function transformed(b:Bounds,m:Matrix):Bounds{
  return unionBounds([[b.x,b.y],[b.x+b.width,b.y],[b.x,b.y+b.height],[b.x+b.width,b.y+b.height]].map(([x,y])=>({...transformPoint(m,{x,y}),width:0,height:0})));
}
export function localBounds(doc:DesignDocument,id:string,cache?:Map<string,Bounds>):Bounds{
  const cached=cache?.get(id);if(cached)return cached;
  const source=doc.nodes[id],n=source.colorStyleId||source.textStyleId||source.effectStyleId||source.strokeStyleId?resolveNode(doc,id):source,strokes=strokeLayers(n.paint).filter(s=>s.visible).map(s=>strokeVisualOutsets(n,s)),outsets=[0,1,2,3].map(side=>Math.max(0,...strokes.map(s=>s[side])));
  const own={x:-outsets[3]||0,y:-outsets[0]||0,width:n.width+outsets[1]+outsets[3],height:n.height+outsets[0]+outsets[2]};
  let bounds=n.type==='frame'&&n.clipContent?{x:0,y:0,width:n.width,height:n.height}:unionBounds([own,...n.children.filter(key=>doc.nodes[key].visible).map(key=>transformed(localBounds(doc,key,cache),localMatrix(doc.nodes[key])))]);
  const effects=n.paint.effects?.filter(e=>e.visible&&(e.type==='shadow'||e.type==='blur'||e.type==='motionBlur'))||[];
  if(effects.length){const margin=effects.reduce((sum,e)=>sum+effectMargin(e),2);bounds={x:bounds.x-margin,y:bounds.y-margin,width:bounds.width+2*margin,height:bounds.height+2*margin};}
  cache?.set(id,bounds);return bounds;
}
export function exportPlan(doc:DesignDocument,target:ExportTarget):ExportPlan{
  if('region' in target){pixelSize(target.region,1);const page=doc.pages.find(p=>p.id===target.pageId);if(!page)throw new Error('切图所在页面不存在');return {roots:page.children.filter(id=>doc.nodes[id].visible),bounds:target.region,normalized:false,name:target.name||'区域切图'};}
  const wanted=new Set(topLevelSelection(doc,target.ids).filter(id=>[...layerAncestors(doc,id),id].every(key=>doc.nodes[key].visible))),roots:string[]=[];
  const visit=(id:string)=>{if(wanted.has(id))roots.push(id);else doc.nodes[id].children.forEach(visit);};
  if(wanted.size===1)roots.push(...wanted);
  else if(wanted.size)doc.pages.forEach(p=>p.children.forEach(visit));
  if(!roots.length)throw new Error('请选择可见图层，或按 S 拖出切图区域');
  const n=doc.nodes[roots[0]],normalized=roots.length===1&&n.type==='frame';
  const bounds=normalized?{x:0,y:0,width:n.width,height:n.height}:unionBounds(roots.map(id=>transformed(localBounds(doc,id),worldMatrix(doc,id))));
  return {roots,bounds,normalized,name:target.name?.trim()||(roots.length===1?assetBaseName(doc,n.id):`合并切图 ${roots.length} 个图层`)};
}
export function exportTransform(doc:DesignDocument,id:string,plan:ExportPlan){
  const m=worldMatrix(doc,id),n=doc.nodes[id];
  const pose=plan.normalized?{x:0,y:0,rotation:0,flipX:n.flipX,flipY:n.flipY}:matrixPose(m,n);return {...pose,x:pose.x-plan.bounds.x,y:pose.y-plan.bounds.y,opacity:[...layerAncestors(doc,id),id].reduce((value,key)=>value*doc.nodes[key].opacity,1),visible:n.visible};
}

/** Rendering-only scene. Validate the original document, not this detached, flattened view. */
export function exportScene(doc:DesignDocument,plan:ExportPlan){
  const root=makeNode('frame','export_page',{width:plan.bounds.width,height:plan.bounds.height});root.name=plan.name;root.paint.fill='#00000000';root.paint.fills=[];root.paint.strokeWidth=0;root.paint.strokes=[];root.children=plan.roots;
  const nodes={...doc.nodes,[root.id]:root};
  for(const id of plan.roots)nodes[id]={...doc.nodes[id],parentId:root.id,...exportTransform(doc,id,plan)};
  return {scene:{...doc,nodes},rootId:root.id};
}
