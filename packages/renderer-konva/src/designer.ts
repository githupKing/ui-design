import {makeConnectorTools,type ConnectionGesture} from './connector-tools';
import {createEllipseTools} from './ellipse-tools';
import type {EllipseArc} from '@design/document';
import {prototypeSVG} from './svg';
import {layoutText} from './text-layout';
import {widgetBounds} from './widget-bounds';
import {backdropEffect,resolveNode} from '@design/document';
import {createCornerTools} from './corner-tools';
import {clearTextMeasurementCache} from './text-layout';
import {prototypeScrollExtent,prototypeScrollPositions} from '../../editor-core/src/prototype-scroll';
import {autoLayoutControls,autoLayoutPreview,layoutControlValue,type LayoutControl,type LayoutControlPlan} from '../../editor-core/src/auto-layout-controls';
import {createAutoLayoutFeedback} from './auto-layout-feedback';
import {matrixRenderTransform} from '@design/editor-core';
import {createMoveSnapContext,snapMove,type MoveSnapContext} from '../../editor-core/src/smart-spacing';
import {measurementHoverTarget} from '../../editor-core/src/layer-measurement';
import {createSnapFeedback} from './snap-feedback';
import {smartArrangement,arrangementUpdates,arrangementTarget,minimumArrangementGap,type SmartArrangement,type ArrangementHandle,type ArrangementUpdate,type ArrangementAction} from '../../editor-core/src/smart-arrangement';
import {createSmartArrangementFeedback} from './smart-arrangement-feedback';
import {renderTransform,resizedTransform,type Matrix} from '@design/editor-core';
import {isShortcutInput} from '../../editor-core/src/shortcuts';
import Konva from 'konva';
import {canvasSelectionTarget,isPageFrame} from '../../editor-core/src/selection';
import {pixelDrawingPoint} from '../../editor-core/src/shape-creation';
import {validCanvasViewport,MIN_ZOOM,MAX_ZOOM,type CanvasViewport} from '../../editor-core/src/design-overview';
import {createRotationPivotTools} from './rotation-pivot';
import { type DesignDocument, type NodeType, type VectorPath, type Paint, type Layout, type RasterFormat } from '@design/document';
import { invert, isLocked, marqueeSelection, nodeBounds, topLevelSelection, transformPoint, unionBounds, worldMatrix, selectionTarget,drillSelectionTarget,layersAtPoint,canvasDropParent,pixelAlignedPoint,pixelAlignedPose,type DragOptions,type Bounds,type Point, type ScaledGeometry } from '@design/editor-core';
import { createPathTools,type PathEditMode,type PathEditState } from './path-tools';
import {maskedIntersection} from './mask-hit';
import {applyEffects,effectCacheStale,paintShape} from './appearance';
import {backdropShape} from './backdrop';
import {repaintPlan,translationChanges} from './translation-changes';
import {dragDelta} from './drag-delta';
import {createLayoutDragFeedback} from './layout-drag-preview';
import {createDragFeedback} from './drag-feedback';
import {buildSceneNode,reconcileSceneNode,removeSceneNode,type SceneContext} from './scene-node';
import {imageQueue} from './image-queue';
import {createRegionZoom,fitZoom} from './region-zoom';
import {pageBounds,pageRoot,sceneBounds,viewportNodes,previewRatio,intersects,retainsViewport,type SceneBounds} from './viewport-plan';
import {exportPlan,exportTransform,localBounds,transformed,pixelSize,type ExportTarget} from './export-plan';

export type DesignerTool = 'select'|'scale'|'marquee'|'hand'|'frame'|'rect'|'ellipse'|'line'|'text'|'pen'|'slice'|'triangle'|'polygon'|'star'|'region'|'connector';
type Geometry = {id:string;x:number;y:number;width?:number;height?:number;rotation?:number};
export interface CanvasPeer {clientId:string;userId:string;displayName:string;pageId:string;x:number;y:number;active:boolean;selection:string[]}
export interface DesignerRendererOptions {
  deepSelection?():boolean;
  onPointer?(point:Point):void;
  onConnection?(gesture:ConnectionGesture):void;
  onActivate?(id:string):void;
  onHover?(id?:string):void;
  onLayerHover?(id?:string):void;
  onSwipe?(id:string,direction:'dragLeft'|'dragRight'|'dragUp'|'dragDown'):void;
  onPrototypeLayout?():void;
  /** Runtime scroll belongs to the preview session, never the document. */
  prototypeOffsets?:Map<string,Point>;
  prototype?:boolean;
  readonly?:boolean;
  onSelection(ids:string[]):void;
  onSlice?(bounds:Bounds):void;
  onContextMenu?(ids:string[],position:Point,worldPoint:Point,hitId?:string):void;
  onGeometry(updates:Geometry[]):void;
  onArrange?(ids:string[],action:ArrangementAction):void;
  onLayout?(id:string,layout:Layout):void;
  onPaint?(id:string,paint:Paint):void;
  onEllipseArc?(id:string,arc:EllipseArc):void;
  onDrag?(updates:Geometry[],options:DragOptions):string[];
  onRotationPivot?(point:Point|undefined):void;
  onRotate?(ids:string[],degrees:number,pivot:Point):void;
  onScaleGeometry(updates:ScaledGeometry[]):void;
  onCreate(type:NodeType|'triangle'|'polygon'|'star'|'region'|'connector',start:Point,end:Point,containerId?:string):void;
  onTextEdit(id:string):void;
  onImageEdit?(id:string):void;
  onRenameTitle?(id:string):void;
  advancedVectors?:boolean;
  onPathCreate?(path:VectorPath,containerId?:string):void;
  onPathEdit?(id:string,path:VectorPath):void;
  onPathRemove?(id:string):void;
  onPathState?(state:PathEditState|undefined):void;
  onViewport(scale:number):void;
  loadImage(assetId:string):Promise<HTMLImageElement>;
  onError(message:string):void;
}
type ArrangeGesture={kind:'arrange';start:Point;plan:SmartArrangement;handle:ArrangementHandle;updates:ArrangementUpdate[];action?:ArrangementAction;moved:boolean};
type LayoutGesture={kind:'layout';start:Point;plan:LayoutControlPlan;handle:LayoutControl;layout?:Layout};
type Gesture = LayoutGesture | ArrangeGesture | {kind:'pan';start:Point;origin:Point} | {kind:'slice';start:Point;end:Point} | {kind:'draw';start:Point;end:Point;tool:DesignerTool;parent?:string} | {kind:'box';start:Point;end:Point;previous:string[]} | {kind:'move';start:Point;ids:string[];positions:Map<string,Point>;moved:boolean;clickId?:string;duplicate?:boolean;parentId?:string;snapContext?:{doc:DesignDocument;parentId?:string;duplicate:boolean;value:MoveSnapContext}};
export function createDesignerRenderer(container:HTMLDivElement,options:DesignerRendererOptions){
  const stage=new Konva.Stage({container,width:container.clientWidth||600,height:container.clientHeight||600});
  const scene=new Konva.Layer(),overlay=new Konva.Layer();stage.add(scene,overlay);
  const hoverOutline=new Konva.Line({stroke:'#4b78ff',closed:true,visible:false,listening:false,strokeWidth:1});
  overlay.add(hoverOutline);
  let highlighted:string|undefined;
  const allAnchors=['top-left','top-center','top-right','middle-right','bottom-right','bottom-center','bottom-left','middle-left'],cornerAnchors=['top-left','top-right','bottom-right','bottom-left'];
  const transformer=new Konva.Transformer({rotateEnabled:true,flipEnabled:false,ignoreStroke:true,padding:1,borderStroke:'#4b78ff',anchorStroke:'#4b78ff',anchorFill:'#fff',anchorSize:7,rotateAnchorOffset:24,keepRatio:false,enabledAnchors:allAnchors,
    boundBoxFunc:(oldBox,newBox)=>Math.abs(newBox.width)<2||Math.abs(newBox.height)<1?oldBox:newBox});
  const outlines=new Konva.Group({listening:false}),guides=new Konva.Group({listening:false}),marquee=new Konva.Rect({visible:false,listening:false,fill:'#4b78ff15',stroke:'#4b78ff'});
  overlay.add(outlines,guides,marquee,transformer);
  const snapFeedback=createSnapFeedback(container,stage,guides);
  const arrangementFeedback=createSmartArrangementFeedback(container,stage,overlay);
  let arrangementPlan:SmartArrangement|undefined;
  const autoLayoutFeedback=createAutoLayoutFeedback(container,stage,overlay);let layoutPlan:LayoutControlPlan|undefined;let layoutPreviewGroup:Konva.Group|undefined,layoutPreviewHidden:Konva.Group|undefined;
  let transformAborted=false;
  const sliceOutline=new Konva.Rect({visible:false,listening:false,fill:'#ed8c3210',stroke:'#e68a2e'});overlay.add(sliceOutline);
  const peerLayer=new Konva.Group({listening:false});overlay.add(peerLayer);let peers:CanvasPeer[]=[];
  const linksLayer=new Konva.Group({listening:false});overlay.add(linksLayer);let showLinks=false,activation:{id:string;point:Point;last:Point}|undefined;let hovered:string|undefined;const scrollPositions=options.prototypeOffsets??new Map<string,Point>();
  function drawLinks(){linksLayer.destroyChildren();if(!showLinks||!doc)return;const scale=stage.scaleX();for(const [id,source] of index){const n=doc.nodes[id];if(!n?.interactions?.length||!source.isVisible())continue;for(const a of n.interactions||[]){const target=a.targetId&&index.get(a.targetId);if(!target)continue;const from=nodeBounds(n,worldMatrix(doc,n.id)),to=nodeBounds(doc.nodes[target.id()],worldMatrix(doc,target.id())),x=from.x+from.width,y=from.y+from.height/2,endX=to.x,endY=to.y+to.height/2;linksLayer.add(new Konva.Arrow({points:[x,y,x+40/scale,y,endX-40/scale,endY,endX,endY],bezier:true,pointerLength:8/scale,pointerWidth:6/scale,stroke:'#8561dc',fill:'#8561dc',strokeWidth:2/scale,opacity:.8}));}}}
  const index=new Map<string,Konva.Group>();
  const wires=makeConnectorTools(stage,overlay,index);
  const layoutFeedback=createLayoutDragFeedback(container,stage,scene,overlay,index,node=>refreshCompositing(node));
  const dragFeedback=createDragFeedback(container,overlay,index,node=>refreshCompositing(node));
  let doc:DesignDocument|undefined,pageId='',selection:string[]=[],tool:DesignerTool='select',space=false,snap=true,gesture:Gesture|undefined,disposed=false,generation=0,textEditing:string|undefined;
  let snapReferenceGuides=true;
  const roots=new Map<string,Konva.Group>(),titles=new Map<string,Konva.Text>(),previews=new Map<string,number>();
  const images=imageQueue(options.loadImage);let layout:SceneBounds={roots:new Map(),nodes:new Map(),clips:new Map()},bounds=layout.roots,effectBudget=4_000_000,viewportFrame=0;
  const dirtyPreviews=new Set<string>();let previewRootCount=0;
  const paths=createPathTools(stage,overlay,{advanced:options.advancedVectors!==false,document:()=>doc,create:(path,parent)=>options.onPathCreate?.(path,parent),edit:(id,path)=>options.onPathEdit?.(id,path),remove:id=>options.onPathRemove?.(id),state:state=>options.onPathState?.(state),preview:(id,path)=>{
    const n=doc?.nodes[id],group=index.get(id);if(!n||!group)return;group.visible(path!==null&&n.visible);group.destroyChildren();const draft=path?{...n,path}:n;
    for(const effect of draft.paint.effects||[])if(effect.visible&&backdropEffect(effect))group.add(backdropShape(draft,effect,effectBudget));
    paintShape(group,draft);refreshCompositing(group);scene.batchDraw();
  },error:options.onError});
  const rotationPivot=createRotationPivotTools(stage,overlay,index,{document:()=>doc,selection:()=>selection,enabled:()=>!options.readonly&&tool==='select'&&!space&&!textEditing&&!paths.active(),changed:p=>options.onRotationPivot?.(p),rotate:(ids,degrees,p)=>options.onRotate?.(ids,degrees,p),refresh:group=>refreshCompositing(group),error:options.onError});
  const corners=createCornerTools(container,stage,overlay,{document:()=>doc,selection:()=>selection,enabled:()=>!!options.onPaint&&!options.readonly&&!options.prototype&&tool==='select'&&!space&&!textEditing&&!paths.active()&&!gesture&&!transformer.isTransforming(),commit:(id,paint)=>options.onPaint?.(id,paint),error:options.onError,preview:previewPaint});
  function previewPaint(id:string,paint?:Paint){
    if(disposed)return;
    clearLayoutPreview();
    const original=index.get(id),parent=original?.getParent();
    if(!doc||!paint||!original||!parent||!doc.nodes[id])return;
    const nodes=Object.create(doc.nodes,{[id]:{value:{...doc.nodes[id],paint}}}) as DesignDocument['nodes'];
    const current=buildSceneNode(id,parent,{doc:{...doc,nodes},index:new Map(),scale:effectScale(),effectBudget,
      loadImage:images.load,valid:()=>!disposed&&layoutPreviewGroup===current,imageReady:()=>{refreshCompositing(parent);scene.batchDraw();}});
    layoutPreviewGroup=current;current.listening(false);current.zIndex(original.zIndex()+1);
    original.visible(false);layoutPreviewHidden=original;refreshCompositing(parent);scene.batchDraw();
  }
  const ellipseTools=createEllipseTools(container,stage,overlay,{document:()=>doc,selection:()=>selection,enabled:()=>!!options.onEllipseArc&&!options.readonly&&!options.prototype&&tool==='select'&&!space&&!textEditing&&!paths.active()&&!gesture&&!transformer.isTransforming()&&!rotationPivot.enabled(),commit:(id,arc)=>options.onEllipseArc?.(id,arc),error:options.onError,preview:(id,arc)=>{
    const n=doc?.nodes[id],group=index.get(id);if(!n||!group)return;const draft=arc?{...n,ellipseArc:arc}:n;
    group.destroyChildren();for(const effect of draft.paint.effects||[])if(effect.visible&&backdropEffect(effect))group.add(backdropShape(draft,effect,effectBudget));
    paintShape(group,draft);applyEffects(group,draft,effectScale(),effectBudget);refreshCompositing(group.getParent()||undefined);scene.batchDraw();
  }});
  const screen=(event:PointerEvent|WheelEvent)=>{const box=container.getBoundingClientRect();return {x:event.clientX-box.left,y:event.clientY-box.top};};
  const world=(p:Point)=>({x:(p.x-stage.x())/stage.scaleX(),y:(p.y-stage.y())/stage.scaleY()});
  const cursor=()=>container.style.cursor=gesture?.kind==='move'&&gesture.duplicate?'copy':gesture?.kind==='pan'||gesture?.kind==='move'?'grabbing':tool==='hand'||space?'grab':tool==='select'||tool==='scale'?'default':'crosshair';
  function selected(ids:string[]){selection=ids;syncScene();drawSelection();options.onSelection(ids);}
  function drawSelection(){
    corners.draw();ellipseTools.draw();outlines.destroyChildren();transformer.nodes([]);
    if(!doc||textEditing||paths.active()){rotationPivot.draw();arrangementPlan=undefined;arrangementFeedback.clear();autoLayoutFeedback.clear();return;}
    const roots=topLevelSelection(doc,selection).filter(id=>index.get(id)?.isVisible());
    transformer.rotateEnabled(true);
    if(!options.readonly&&roots.length===1&&doc.nodes[roots[0]].connector&&!isLocked(doc,roots[0])&&tool==='select'){
      wires.handles(doc,doc.nodes[roots[0]],outlines);
    }else if(!options.readonly && roots.length===1 && !isLocked(doc,roots[0]) && tool==='select'){
      const n=doc.nodes[roots[0]],group=index.get(n.id)!;
      const proportion=n.type==='group'||!!n.constrainProportions;transformer.keepRatio(proportion);
      transformer.enabledAnchors(n.type==='line'||n.textAutoHeight?['middle-left','middle-right']:proportion?['top-left','top-right','bottom-left','bottom-right']:['top-left','top-center','top-right','middle-left','middle-right','bottom-left','bottom-center','bottom-right']);
      transformer.nodes([group]);
    }else if(!options.readonly&&roots.length>1&&tool==='select'&&roots.every(id=>!isLocked(doc!,id)&&(doc!.nodes[id].layoutItem?.position==='absolute'||!doc!.nodes[doc!.nodes[id].parentId]?.layout||doc!.nodes[doc!.nodes[id].parentId].layout!.mode==='none'))){
      transformer.keepRatio(true);transformer.rotateEnabled(true);
      transformer.enabledAnchors(['top-left','top-right','bottom-left','bottom-right']);
      transformer.nodes(roots.map(id=>index.get(id)!));
    }else for(const id of roots){const group=index.get(id)!;outlines.add(new Konva.Rect({...group.getClientRect({relativeTo:stage}),stroke:isLocked(doc,id)?'#a1a5b6':'#4b78ff',strokeWidth:1/stage.scaleX(),fillEnabled:false}));}
    if(gesture?.kind==='layout'){transformer.nodes([]);autoLayoutFeedback.draw(gesture.plan,gesture.handle,gesture.handle.kind==='padding'?gesture.layout?.padding[gesture.handle.side!]:gesture.layout?.[gesture.handle.kind]);}
    else{layoutPlan=!options.readonly&&!options.prototype&&options.onLayout&&tool==='select'&&!gesture&&!space?autoLayoutControls(doc,selection):undefined;autoLayoutFeedback.draw(layoutPlan);}
    if(gesture?.kind==='arrange')arrangementFeedback.draw(gesture.plan,gesture.updates,gesture.handle,gesture.handle.kind==='swap');
    else{
      arrangementPlan=!options.readonly&&!options.prototype&&!!options.onArrange&&tool==='select'&&!gesture&&!space?smartArrangement(doc,selection):undefined;
      arrangementFeedback.draw(arrangementPlan);
    }
    rotationPivot.draw();if(rotationPivot.enabled())transformer.rotateEnabled(false);overlay.batchDraw();
  }
  // Resolve hover through the same scoped picker as pointerdown, including transformed cards.
  function highlightLayer(id?:string){
    if(options.readonly||options.prototype||highlighted===id)return;
    highlighted=id;options.onLayerHover?.(id);
    const group=id?index.get(id):undefined,node=id&&doc?.nodes[id];
    if(!node||!group?.isVisible()||selection.includes(node.id)||textEditing||gesture||transformer.isTransforming()){
      hoverOutline.hide();
    }else{
      const transform=group.getAbsoluteTransform(stage);
      const points=[[0,0],[node.width,0],[node.width,node.height],[0,node.height]].flatMap(([x,y])=>{
        const p=transform.point({x,y});return [p.x,p.y];
      });
      hoverOutline.points(points).strokeWidth(1/stage.scaleX()).show();
    }
    overlay.batchDraw();
  }
  function frameTitleAt(p:Point){const target=stage.getIntersection(p);return target?.hasName('designer-frame-title')?target.getAttr('frameId') as string:undefined;}
  function titleBounds(id:string):Bounds|undefined{const title=titles.get(id);if(!title?.isVisible())return;const b=title.getClientRect(),width=Math.min(stage.width()-16,Math.max(160,Math.min(360,b.width+24)));return {x:Math.max(8,Math.min(b.x,stage.width()-width-8)),y:Math.max(4,Math.min(b.y-5,stage.height()-32)),width,height:28};}
  const deepHit=(event:MouseEvent|KeyboardEvent)=>!!(event.metaKey||event.ctrlKey)!==!!options.deepSelection?.();
  // A click can arrive between a document/viewport update and Konva's next batch draw.
  // Refresh only the hit buffer on demand. Ordinary moves and pans stay batched.
  let hitPending=false;
  scene.on('draw.hitSync',()=>{hitPending=false;});
  function ensureHitMap(){if(hitPending){scene.drawHit();hitPending=false;}}
  function hit(p:Point,deep=false,titleOnlyFrames=false):string|undefined{
    const title=frameTitleAt(p);if(title)return title;
    // A mask source is invisible in the composite but remains directly movable
    // after explicit layer-list selection, including outside its masked content.
    if(!deep&&!options.readonly&&!options.prototype&&doc&&selection.length===1){const n=doc.nodes[selection[0]],g=index.get(selection[0]);if(n&&g&&n.visible&&doc.nodes[n.parentId]?.mask?.sourceId===n.id){const local=g.getAbsoluteTransform().copy().invert().point(p);if(local.x>=0&&local.y>=0&&local.x<=n.width&&local.y<=n.height)return n.id;}}
    let target:Konva.Node|null=maskedIntersection(stage,scene,doc,p);let id:string|undefined;
    while(target&&target!==stage){if(target instanceof Konva.Transformer||target.getParent() instanceof Konva.Transformer)return undefined;if(target.hasName('designer-node')){id=target.id();break;}target=target.getParent();}
    if(id&&doc)id=titleOnlyFrames?canvasSelectionTarget(doc,id,selection,deep):selectionTarget(doc,id,selection,deep);
    return id;
  }
  function isTransformHandle(p:Point){let target:Konva.Node|null=stage.getIntersection(p);while(target){if(target===transformer)return true;target=target.getParent();}return false;}
  function drawPeers(){
    drawLinks();peerLayer.destroyChildren();const scale=stage.scaleX();
    for(const p of peers){if(p.pageId!==pageId)continue;const hash=[...p.userId].reduce((n,c)=>(n*31+c.charCodeAt(0))>>>0,0),color=['#e05b75','#188d95','#dc8a26','#477adb','#8c57c7'][hash%5];
      for(const id of p.selection){const node=index.get(id);if(node?.isVisible())peerLayer.add(new Konva.Rect({...node.getClientRect({relativeTo:stage}),stroke:color,strokeWidth:1/scale,dash:[4/scale,3/scale],fillEnabled:false}));}
      if(p.active){peerLayer.add(new Konva.Line({points:[p.x,p.y,p.x+4/scale,p.y+15/scale,p.x+8/scale,p.y+10/scale,p.x+14/scale,p.y+9/scale],closed:true,fill:color,stroke:'#fff',strokeWidth:1/scale}));peerLayer.add(new Konva.Text({x:p.x+12/scale,y:p.y+13/scale,text:p.displayName,fontSize:12/scale,fill:color,padding:3/scale}));}
    }overlay.batchDraw();
  }
  const effectScale=()=>Math.max(1,stage.scaleX()*scene.getCanvas().getPixelRatio());
  let resolutionTimer:ReturnType<typeof setTimeout>|undefined,previousZoom=0;
  function refreshZoomCaches(){
    if(disposed||!doc)return;
    if(gesture||transformer.isTransforming()){
      resolutionTimer=setTimeout(refreshZoomCaches,120);
      return;
    }
    const ratio=effectScale(),affected=new Set<Konva.Group>();
    // Visit mounted layers only, then composite children before their cached
    // parents. A low-zoom board preview has its own independent pixel budget.
    for(const [id,group] of index){
      if(!effectCacheStale(group,ratio)||previews.size&&previews.has(pageRoot(doc,id)))continue;
      affected.add(group);
      let parent=group.getParent();
      while(parent instanceof Konva.Group){
        if(index.get(parent.id())===parent&&parent.isCached())affected.add(parent);
        parent=parent.getParent();
      }
    }
    for(const group of [...affected].sort((a,b)=>b.getDepth()-a.getDepth())){
      const n=doc.nodes[group.id()];
      if(n)applyEffects(group,n.effectStyleId?resolveNode(doc,n.id):n,ratio,effectBudget);
    }
    if(affected.size){hitPending=true;scene.batchDraw();}
  }
  function notifyViewport(){if(!viewportFrame)viewportFrame=requestAnimationFrame(()=>{viewportFrame=0;options.onViewport(stage.scaleX());});}
  function viewport(){
    hitPending=true;highlightLayer();
    const reused=syncScene();
    if(stage.scaleX()!==previousZoom){
      previousZoom=stage.scaleX();
      clearTimeout(resolutionTimer);
      resolutionTimer=setTimeout(refreshZoomCaches,110);
    }
    // These overlays are stage children: a translation already moves them together.
    if(!reused){
      sliceOutline.strokeWidth(1/stage.scaleX());sliceOutline.dash([6/stage.scaleX(),4/stage.scaleX()]);drawPeers();
    }
    if(!reused||paths.active()){paths.render();drawSelection();}
    stage.batchDraw();notifyViewport();cursor();
  }
  function zoom(scale:number,p:Point={x:stage.width()/2,y:stage.height()/2}){const anchor=world(p),next=Math.max(MIN_ZOOM,Math.min(MAX_ZOOM,scale));stage.scale({x:next,y:next});stage.position({x:p.x-anchor.x*next,y:p.y-anchor.y*next});viewport();}
  function fit(ids?:string[],detail=false){if(!doc)return;const roots=ids?.length?ids:doc.pages.find(p=>p.id===pageId)?.children||[];
    const boxes=roots.filter(id=>doc!.nodes[id]?.visible).map(id=>{
      const node=doc!.nodes[id],m=worldMatrix(doc!,id);
      return detail&&node.type==='path'?transformed(localBounds(doc!,id),m):nodeBounds(node,m);
    });
    if(!boxes.length){stage.position({x:80,y:80});stage.scale({x:1,y:1});viewport();return;}
    const b=unionBounds(boxes),scale=fitZoom({width:stage.width(),height:stage.height()},b,detail&&!!ids?.length,!!options.prototype);
    stage.scale({x:scale,y:scale});stage.position({x:(stage.width()-b.width*scale)/2-b.x*scale,y:(stage.height()-b.height*scale)/2-b.y*scale});viewport();
  }
  function updatePreviews(){
    if(!doc)return;const scale=stage.scaleX(),ratio=previewRatio(scale,window.devicePixelRatio||1);
    const pinned=new Set([...selection,...(textEditing?[textEditing]:[]),...(paths.editingId()?[paths.editingId()!]:[])].map(id=>pageRoot(doc!,id)));
    const budget=16_000_000/Math.max(1,roots.size),budgetChanged=previewRootCount!==roots.size;previewRootCount=roots.size;
    for(const [id,group]of roots){
      const n=doc.nodes[id],use=!options.prototype&&scale<=.25&&n.type==='frame'&&n.children.length>0&&!pinned.has(id)&&!group.find('.background-blur').length;
      if(!use){if(previews.has(id)){group.clearCache();previews.delete(id);applyEffects(group,n,effectScale(),effectBudget);}continue;}
      if(previews.get(id)===ratio&&!dirtyPreviews.has(id)&&!budgetChanged)continue;
      // Effect caches already composite the whole subtree; preserve their filters.
      if(n.mask||n.paint.effects?.some(e=>e.visible)){applyEffects(group,n,ratio,budget);}
      else{
        group.clearCache();const b=group.getClientRect({skipTransform:true}),width=Math.max(1,b.width+4),height=Math.max(1,b.height+4);
        const pixelRatio=Math.min(ratio,Math.sqrt(budget/(width*height)),4096/width,4096/height);
        group.cache({x:b.x-2,y:b.y-2,width,height,pixelRatio,hitCanvasPixelRatio:pixelRatio});
      }
      previews.set(id,ratio);
    }
    dirtyPreviews.clear();
  }
  let imageFrame=0;
  function imageReady(group:Konva.Group){
    if(!doc)return;
    let current:Konva.Node|null=group;
    while(current&&current!==scene){if(current instanceof Konva.Group&&doc.nodes[current.id()])applyEffects(current,doc.nodes[current.id()],effectScale(),effectBudget);current=current.getParent();}
    dirtyPreviews.add(pageRoot(doc,group.id()));
    if(!imageFrame)imageFrame=requestAnimationFrame(()=>{imageFrame=0;if(disposed)return;updatePreviews();scene.batchDraw();drawSelection();options.onPrototypeLayout?.();});
  }
  function discardRoot(id:string,group:Konva.Group){
    removeSceneNode(group,index);roots.delete(id);titles.get(id)?.destroy();
    titles.delete(id);previews.delete(id);dirtyPreviews.delete(id);
  }
  let retained:{layout:SceneBounds;scale:number;view:Bounds;pinned:string[]}|undefined;
  let membershipPasses=0,leafRepaints=0;
  function syncScene(force=false,repaint?:Map<string,string[]|null>){
    if(!doc||!force&&(gesture&&gesture.kind!=='pan'||transformer.isTransforming()))return;
    const token=generation,scale=stage.scaleX(),padding=160/scale,origin=world({x:0,y:0});
    const pinned=[...selection,...(textEditing?[textEditing]:[]),...(paths.editingId()?[paths.editingId()!]:[])];
    const view={...origin,width:stage.width()/scale,height:stage.height()/scale};
    // Pan within the previous overscan window without traversing mounted subtrees.
    // The layout object is replaced on every render, including leaf translations.
    if(!options.prototype&&!force&&retained?.layout===layout&&retained.scale===scale&&
      pinned.length===retained.pinned.length&&pinned.every((id,i)=>id===retained!.pinned[i])&&
      retainsViewport(retained.view,view,32/scale))return true;
    const padded={x:view.x-padding,y:view.y-padding,width:view.width+2*padding,height:view.height+2*padding};
    retained=options.prototype?undefined:{view:padded,scale,pinned,layout};
    membershipPasses++;
    const included=options.prototype?undefined:viewportNodes(doc,layout,padded,pinned);
    const membershipChanged=!!included&&(included.size!==index.size||[...included].some(id=>!index.has(id)));
    const wanted=new Set([...bounds.keys()].filter(id=>!included||included.has(id)));
    const context:SceneContext={doc,index,included,textEditing,prototype:options.prototype,scale:effectScale(),effectBudget,loadImage:images.load,imageReady,valid:()=>!disposed&&generation===token};
    // Recreate only changed leaves at their old paint indices. Reconciliation below
    // handles layers which have moved into or out of the padded viewport.
    if(repaint)for(const [owner,leaves] of repaint){
      if(!leaves||!wanted.has(owner))continue;
      for(const id of leaves){
        const old=index.get(id),parent=old?.getParent();
        if(!old||!parent||!included?.has(id))continue;
        const z=old.zIndex();
        removeSceneNode(old,index);
        buildSceneNode(id,parent,context).zIndex(z);
        dirtyPreviews.add(owner);leafRepaints++;
      }
    }
    let changed=false;
    for(const [id,group]of roots)if(!wanted.has(id)){
      discardRoot(id,group);changed=true;
    }
    for(const id of doc.pages.find(p=>p.id===pageId)?.children||[]){
      if(!wanted.has(id)||!doc.nodes[id].visible)continue;
      if(roots.has(id)){if(membershipChanged&&reconcileSceneNode(id,context))dirtyPreviews.add(id);continue;}
      const group=buildSceneNode(id,scene,context);roots.set(id,group);changed=true;
      const n=doc.nodes[id];if(!options.prototype&&n.type==='frame'){
        const label=new Konva.Text({text:n.name,fill:'#8b8998',listening:true,name:'designer-frame-title',frameId:id,ellipsis:true,wrap:'none'});titles.set(id,label);scene.add(label);
      }
    }
    if(changed){for(const id of doc.pages.find(p=>p.id===pageId)?.children||[]){roots.get(id)?.moveToTop();titles.get(id)?.moveToTop();}}
    for(const [id,label]of titles){const n=doc.nodes[id],font=Math.min(12,Math.max(7,80*scale));label.setAttrs({x:n.x,y:n.y-(font+4)/scale,fontSize:font/scale,width:Math.max(10,n.width),height:(font+4)/scale,visible:n.width*scale>=12});}
    updatePreviews();
  }
  function render(next:DesignDocument,nextPage:string){
    hitPending=true;highlightLayer();
    const incremental=!!doc&&pageId===nextPage&&!options.prototype&&!textEditing&&!gesture&&!transformer.isTransforming()&&!corners.active()&&!ellipseTools.active()&&!rotationPivot.active();
    corners.changed(next);ellipseTools.changed(next);rotationPivot.changed(next);
    if(transformer.isTransforming()){cancelTransform();if(next!==doc)options.onError('设计已更新，本次变换已取消。');}
    if(gesture?.kind==='arrange'){
      previewArrangement(gesture,[]);gesture=undefined;
      if(doc!==next)options.onError('设计已更新，本次排列已取消，请重新拖动。');cursor();
    }
    if(gesture?.kind==='layout'){clearLayoutPreview();gesture=undefined;if(doc!==next)options.onError('设计已更新，本次布局调整已取消。');}
    snapFeedback.clear();
    dragFeedback.clear();
    layoutFeedback.clear();
    if(gesture?.kind==='move'&&doc!==next){gesture=undefined;snapFeedback.clear();options.onError('设计已更新，本次拖动已取消，请重新拖动。');cursor();}
    wires.sync(next);
    const moved=doc&&incremental?translationChanges(doc,next):undefined;
    if(moved){doc=next;for(const id of moved){index.get(id)?.position({x:next.nodes[id].x,y:next.nodes[id].y});dirtyPreviews.add(pageRoot(next,id));}layout=sceneBounds(next,pageId);bounds=layout.roots;syncScene();paths.render();drawSelection();drawPeers();scene.batchDraw();return;}
    const changed=doc&&incremental?repaintPlan(doc,next):undefined;
    const pageChanged=pageId!==nextPage;if(pageChanged)magnify.cancel();doc=next;pageId=nextPage;
    transformer.nodes([]);
    if(changed){
      for(const [id,leaves] of changed){const group=roots.get(id);if(group&&!leaves)discardRoot(id,group);}
    }else{
      generation++;scene.destroyChildren();index.clear();roots.clear();titles.clear();previews.clear();dirtyPreviews.clear();
    }
    layout=sceneBounds(next,pageId);bounds=layout.roots;
    effectBudget=Math.min(4_000_000,16_000_000/Math.max(1,Object.values(next.nodes).filter(n=>n.mask||n.opacity<1||n.blendMode&&n.blendMode!=='pass-through'||n.paint.effects?.some(e=>e.visible)).length));
    if(pageChanged){gesture=undefined;paths.cancel();fit();}else syncScene(true,changed);
    if(options.prototype){const restore=(id:string)=>{const n=next.nodes[id];n.children.forEach(restore);if(n.prototypeScroll){const previous=scrollPositions.get(id)||{x:0,y:0};scrollPositions.set(id,{x:0,y:0});applyFrameScroll(id,previous.x,previous.y);}};next.pages.find(p=>p.id===pageId)?.children.forEach(restore);}
    paths.render();drawSelection();drawPeers();scene.batchDraw();
  }
  function snapped(g:Extract<Gesture,{kind:'move'}>,delta:Point,locked?:'x'|'y'):Point{
    snapFeedback.clear();if(!doc||!snap)return delta;
    if(!g.snapContext||g.snapContext.doc!==doc||g.snapContext.parentId!==g.parentId||g.snapContext.duplicate!==!!g.duplicate){
      g.snapContext={doc,parentId:g.parentId,duplicate:!!g.duplicate,value:createMoveSnapContext(doc,pageId,g.ids,g.parentId,!!g.duplicate)};
    }
    const result=snapMove(g.snapContext.value,delta,stage.scaleX(),locked,snapReferenceGuides);
    snapFeedback.draw(result);return result.delta;
  }
  const fontsChanged=()=>{clearTextMeasurementCache();if(doc&&!disposed)render(doc,pageId);};window.addEventListener('design-fonts-changed',fontsChanged);
  const down=(event:PointerEvent)=>{
    highlightLayer();lastDragPointer=undefined;
    if(!doc||textEditing||event.button===2)return;ensureHitMap();const p=screen(event),w=world(p);
    if(options.onConnection&&!options.readonly&&!space&&event.button===0&&!paths.active()&&(tool==='connector'||tool==='select')&&wires.down(doc,selection,w,tool==='connector',tool==='connector'&&!event.altKey?hit(p,true):undefined)){
      event.preventDefault();container.setPointerCapture(event.pointerId);return;
    }
    if(event.button===0&&!event.ctrlKey&&!event.metaKey&&ellipseTools.down(w)){event.preventDefault();container.setPointerCapture(event.pointerId);return;}
    if(event.button===0&&!event.ctrlKey&&!event.metaKey&&corners.down(w)){event.preventDefault();container.setPointerCapture(event.pointerId);return;}
    if(event.button===0&&rotationPivot.down(w)){event.preventDefault();container.setPointerCapture(event.pointerId);return;}
    if(options.onActivate&&!space&&tool!=='hand'&&event.button===0){const id=hit(p,true);if(id||options.prototype){activation={id:id||'',point:p,last:p};container.setPointerCapture(event.pointerId);}return;}
    if(!options.readonly&&!space&&tool!=='hand'&&event.button===0){let parent=hit(p,true);while(parent&&doc.nodes[parent]?.type!=='frame')parent=doc.nodes[parent]?.parentId;if(paths.down(w,parent&&doc.nodes[parent]?parent:undefined,event)){event.preventDefault();container.setPointerCapture(event.pointerId);drawSelection();return;}}
    const control=!options.readonly&&!options.prototype&&!space&&tool==='select'&&event.button===0&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey?arrangementFeedback.hit(w):undefined;
    if(control&&arrangementPlan){
      gesture={kind:'arrange',start:w,plan:arrangementPlan,handle:control,updates:[],moved:false};
      event.preventDefault();container.setPointerCapture(event.pointerId);container.style.cursor=control.kind==='swap'?'grabbing':control.axis==='x'?'ew-resize':'ns-resize';return;
    }
    const layoutHandle=!options.readonly&&!options.prototype&&!space&&tool==='select'&&event.button===0&&!event.ctrlKey&&!event.metaKey?autoLayoutFeedback.hit(w):undefined;
    if(layoutHandle&&layoutPlan){gesture={kind:'layout',start:w,plan:layoutPlan,handle:layoutHandle};event.preventDefault();container.setPointerCapture(event.pointerId);container.style.cursor=layoutHandle.axis==='x'?'ew-resize':'ns-resize';return;}
    if(isTransformHandle(p))return;
    if(event.button===1||tool==='hand'||space){gesture={kind:'pan',start:p,origin:stage.position()};event.preventDefault();}
    else if(tool==='slice'){
      selected([]);sliceOutline.visible(false);gesture={kind:'slice',start:w,end:w};
      marquee.setAttrs({x:w.x,y:w.y,width:0,height:0,visible:true,strokeWidth:1/stage.scaleX()});
    }else if(tool==='marquee'){
      gesture={kind:'box',start:w,end:w,previous:event.shiftKey?selection:[]};if(!event.shiftKey)selected([]);
      marquee.setAttrs({x:w.x,y:w.y,width:0,height:0,visible:true,strokeWidth:1/stage.scaleX()});
    }else if(tool!=='select'&&tool!=='scale'&&tool!=='pen'){
      let parent=tool==='text'?canvasDropParent(doc,pageId,[],w,Math.min(2,1/stage.scaleX())):hit(p,true);
      while(parent&&doc.nodes[parent]&&doc.nodes[parent].type!=='frame')parent=doc.nodes[parent].parentId;
      const owner=parent&&doc.nodes[parent]?parent:undefined;
      const start=pixelDrawingPoint(doc,owner||pageId,w,tool==='text');
      gesture={kind:'draw',tool,start,end:start,parent:owner};
      marquee.setAttrs({x:start.x,y:start.y,width:0,height:0,visible:true,strokeWidth:1/stage.scaleX()});
    }else{
      const id=hit(p,deepHit(event),!options.readonly&&!options.prototype),title=frameTitleAt(p);
      if(id){
        let next=selection;
        // Keep the drag origins until we know if this was a click or a group drag.
        const clickId=!event.shiftKey&&!event.altKey&&selection.length>1&&selection.includes(id)?id:undefined;
        if(event.shiftKey){next=selection.includes(id)?selection.filter(s=>s!==id):[...selection,id];selected(next);}
        else if(!selection.includes(id)||options.readonly&&clickId){next=[id];selected(next);}
        const ids=topLevelSelection(doc,next).filter(key=>!isLocked(doc!,key)&&index.has(key)&&(!!title||!isPageFrame(doc!,key)));
        if(!options.readonly&&ids.length&&next.includes(id))gesture={kind:'move',start:w,ids,clickId,positions:new Map(ids.map(key=>[key,index.get(key)!.position()])),moved:false};
        else if(clickId&&!options.readonly)selected([clickId]);
      }else{gesture={kind:'box',start:w,end:w,previous:event.shiftKey?selection:[]};if(!event.shiftKey)selected([]);marquee.setAttrs({x:w.x,y:w.y,width:0,height:0,visible:true,strokeWidth:1/stage.scaleX()});}
    }
    if(gesture){container.setPointerCapture(event.pointerId);cursor();}
  };
  let lastDragPointer:{clientX:number;clientY:number;pointerId:number}|undefined;
  const move=(event:PointerEvent)=>{
    lastDragPointer={clientX:event.clientX,clientY:event.clientY,pointerId:event.pointerId};
    const position=screen(event);options.onPointer?.(world(position));
    if(doc&&wires.active()){wires.move(doc,pageId,world(position),hit(position,true),event.altKey);return;}
    if(!activation&&!gesture&&options.onHover){const id=hit(position,true);if(id!==hovered){hovered=id;options.onHover(id);}}
    if(activation&&options.prototype){const a=activation;if(Math.hypot(position.x-a.point.x,position.y-a.point.y)>6){scrollAt(a.point,a.last.x-position.x,a.last.y-position.y);a.last=position;}return;}
    if(ellipseTools.move(world(screen(event)),event.shiftKey)){event.preventDefault();return;}
    if(corners.move(world(screen(event)),event.altKey)){event.preventDefault();return;}
    if(paths.move(world(screen(event)),event.altKey)){event.preventDefault();return;}
    if(!gesture&&!transformer.isTransforming()&&doc&&tool==='select'&&!space){if(!options.readonly&&!options.prototype&&!textEditing&&!paths.active())highlightLayer(hit(position,deepHit(event),true));const title=frameTitleAt(position),handle=event.altKey||event.ctrlKey||event.metaKey||event.shiftKey?undefined:arrangementFeedback.hit(world(position));arrangementFeedback.draw(arrangementPlan,[],handle);const inset=!options.readonly&&!paths.active()&&autoLayoutFeedback.hit(world(position));container.style.cursor=inset?(inset.axis==='x'?'ew-resize':'ns-resize'):handle?(handle.kind==='swap'?'grab':handle.axis==='x'?'ew-resize':'ns-resize'):title?(options.readonly||isLocked(doc,title)?'pointer':'grab'):'default';}
    if(!gesture&&ellipseTools.hit(world(position)))container.style.cursor='crosshair';
    if(!gesture&&corners.hit(world(position)))container.style.cursor='nwse-resize';
    if(rotationPivot.move(world(screen(event)),event.shiftKey)){event.preventDefault();transformer.forceUpdate();return;}
    if(!gesture||!doc)return;const p=screen(event),w=world(p),g=gesture;
    if(g.kind==='layout'){
      const local=transformPoint(invert(g.plan.matrix),w),start=transformPoint(invert(g.plan.matrix),g.start);
      try{g.layout=layoutControlValue(g.plan,g.handle,local[g.handle.axis]-start[g.handle.axis],{alt:event.altKey,shift:event.shiftKey});previewAutoLayout(g);drawSelection();}
      catch(error){cancel();options.onError(error instanceof Error?error.message:'无法调整自动布局');}event.preventDefault();return;
    }
    if(g.kind==='arrange'){
      const distance=Math.hypot(w.x-g.start.x,w.y-g.start.y)*stage.scaleX();if(distance<3&&!g.moved)return;g.moved=true;
      const local=transformPoint(invert(g.plan.matrix),w),start=transformPoint(invert(g.plan.matrix),g.start);
      g.action=undefined;
      if(distance>=3){
        if(g.handle.kind==='gap')g.action={kind:'gap',axis:g.handle.axis,value:Math.max(minimumArrangementGap(g.plan,g.handle.axis),Math.min(100000,Math.round(g.handle.value+local[g.handle.axis]-start[g.handle.axis])))};
        else{const targetId=arrangementTarget(g.plan,g.handle.id,local);if(targetId)g.action={kind:'swap',sourceId:g.handle.id,targetId};}
      }
      try{g.updates=g.action?arrangementUpdates(g.plan,g.action):[];previewArrangement(g,g.updates);drawSelection();notifyViewport();}
      catch(error){cancel();options.onError(error instanceof Error?error.message:'无法调整排列');}
      event.preventDefault();return;
    }
    if(g.kind==='pan'){stage.position({x:g.origin.x+p.x-g.start.x,y:g.origin.y+p.y-g.start.y});viewport();return;}
    if(g.kind==='move'){
      let delta={x:w.x-g.start.x,y:w.y-g.start.y};if(Math.hypot(delta.x,delta.y)*stage.scaleX()<3&&!g.moved)return;g.moved=true;
      if(options.onDrag){g.duplicate=event.altKey;g.parentId=event.ctrlKey||event.metaKey?undefined:canvasDropParent(doc,pageId,g.ids,w);dragFeedback.begin(doc,g.ids);}
      delta=dragDelta(delta,event.shiftKey,(value,locked)=>snapped(g,value,locked));
      for(const id of g.ids){const origin=g.positions.get(id)!,m=invert(worldMatrix(doc,doc.nodes[id].parentId));const d={x:m[0]*delta.x+m[2]*delta.y,y:m[1]*delta.x+m[3]*delta.y};index.get(id)!.position(pixelAlignedPoint(doc,doc.nodes[id].parentId,{x:origin.x+d.x,y:origin.y+d.y}));}
      if(g.duplicate||g.parentId&&g.ids.some(id=>doc!.nodes[id].parentId!==g.parentId))layoutFeedback.clear();
      else layoutFeedback.update(doc,g.ids.map(id=>({id,...index.get(id)!.position()})));
      if(options.onDrag)dragFeedback.update(doc,!!g.duplicate,g.parentId);cursor();
      if(!g.duplicate)wires.moving(doc,g.ids);else wires.clear();
      for(const id of g.ids){const label=titles.get(id),node=index.get(id);if(label&&node)label.position({x:node.x(),y:node.y()-(label.fontSize()+4/stage.scaleX())});refreshCompositing(node);}transformer.forceUpdate();drawSelection();scene.batchDraw();notifyViewport();
    }else{g.end=w;if(event.shiftKey&&g.kind==='draw'&&g.tool!=='line'&&g.tool!=='connector'){const size=Math.max(Math.abs(w.x-g.start.x),Math.abs(w.y-g.start.y));g.end={x:g.start.x+Math.sign(w.x-g.start.x||1)*size,y:g.start.y+Math.sign(w.y-g.start.y||1)*size};}
      if(g.kind==='draw')g.end=pixelDrawingPoint(doc,g.parent||pageId,g.end);
      marquee.setAttrs({x:Math.min(g.start.x,g.end.x),y:Math.min(g.start.y,g.end.y),width:Math.abs(g.end.x-g.start.x),height:Math.abs(g.end.y-g.start.y)});overlay.batchDraw();
    }
  };
  const up=(event:PointerEvent)=>{
    if(doc&&wires.active()){
      const p=screen(event),result=wires.up(doc,pageId,world(p),hit(p,true),event.altKey);
      if(container.hasPointerCapture(event.pointerId))container.releasePointerCapture(event.pointerId);
      if(result)options.onConnection?.(result);
      return;
    }
    if(activation){const a=activation;activation=undefined;if(container.hasPointerCapture(event.pointerId))container.releasePointerCapture(event.pointerId);const p=screen(event);const dx=p.x-a.point.x,dy=p.y-a.point.y;if(Math.hypot(dx,dy)<6)options.onActivate?.(a.id);else if(Math.hypot(dx,dy)>=30)options.onSwipe?.(a.id,Math.abs(dx)>Math.abs(dy)?dx<0?'dragLeft':'dragRight':dy<0?'dragUp':'dragDown');return;}
    if(ellipseTools.up()){if(container.hasPointerCapture(event.pointerId))container.releasePointerCapture(event.pointerId);if(doc)render(doc,pageId);return;}
    if(corners.up()){if(container.hasPointerCapture(event.pointerId))container.releasePointerCapture(event.pointerId);if(doc)render(doc,pageId);return;}
    if(rotationPivot.up()){if(container.hasPointerCapture(event.pointerId))container.releasePointerCapture(event.pointerId);if(doc)render(doc,pageId);return;}
    if(paths.up()){if(container.hasPointerCapture(event.pointerId))container.releasePointerCapture(event.pointerId);return;}
    // A coalesced pointerup can have a different position or modifier state from the last move.
    if(gesture?.kind==='move')move(event);
    if(gesture?.kind==='move')wires.clear();
    const g=gesture;if(!g||!doc){if(container.hasPointerCapture(event.pointerId))container.releasePointerCapture(event.pointerId);return;}gesture=undefined;snapFeedback.clear();marquee.visible(false);cursor();
    try{
      if(g.kind==='layout'){clearLayoutPreview();if(g.layout&&JSON.stringify(g.layout)!==JSON.stringify(g.plan.layout))options.onLayout?.(g.plan.id,g.layout);render(doc,pageId);}
      if(g.kind==='arrange'){
        previewArrangement(g,[]);arrangementFeedback.clear();
        if(g.action&&g.updates.some(n=>Math.abs(n.x-g.plan.entries[n.id].position.x)>.00001||Math.abs(n.y-g.plan.entries[n.id].position.y)>.00001))options.onArrange?.(g.plan.ids,g.action);
        render(doc,pageId);
      }
      if(g.kind==='move'&&!g.moved&&g.clickId&&selection.includes(g.clickId))selected([g.clickId]);
      if(g.kind==='move'&&g.moved){const updates=g.ids.map(id=>({id,...index.get(id)!.position()}));dragFeedback.clear();layoutFeedback.clear();
        // Restore preview positions before the store publishes the real move or duplicate.
        for(const [id,origin] of g.positions){const node=index.get(id);node?.position(origin);refreshCompositing(node);}
        syncScene(true);scene.batchDraw();
        if(options.onDrag)selected(options.onDrag(updates,{duplicate:g.duplicate,parentId:g.parentId}));
        else options.onGeometry(updates);
      }
      if(g.kind==='draw')options.onCreate(g.tool as Parameters<DesignerRendererOptions['onCreate']>[0],g.start,g.end,g.parent||pageId);
      if(g.kind==='slice'){
        const b={x:Math.floor(Math.min(g.start.x,g.end.x)),y:Math.floor(Math.min(g.start.y,g.end.y)),width:Math.max(1,Math.round(Math.abs(g.end.x-g.start.x))),height:Math.max(1,Math.round(Math.abs(g.end.y-g.start.y)))};
        if(Math.hypot(g.end.x-g.start.x,g.end.y-g.start.y)*stage.scaleX()>3)options.onSlice?.(b);
      }
      if(g.kind==='box'){
        const b={x:Math.min(g.start.x,g.end.x),y:Math.min(g.start.y,g.end.y),width:Math.abs(g.end.x-g.start.x),height:Math.abs(g.end.y-g.start.y)};
        const ids=marqueeSelection(doc,pageId,b).filter(id=>options.readonly||options.prototype||!isPageFrame(doc!,id));
        selected(topLevelSelection(doc,[...g.previous,...ids]));
      }
    }catch(error){options.onError(error instanceof Error?error.message:'操作失败');render(doc,pageId);}
    if(container.hasPointerCapture(event.pointerId))container.releasePointerCapture(event.pointerId);drawSelection();overlay.batchDraw();
  };
  function previewArrangement(g:ArrangeGesture,updates:ArrangementUpdate[]){
    const positions=new Map(updates.map(n=>[n.id,n]));
    for(const id of g.plan.ids){const position=positions.get(id)||g.plan.entries[id].position,node=index.get(id);node?.position(position);refreshCompositing(node);const title=titles.get(id);if(title)title.position({x:position.x,y:position.y-(title.fontSize()+4/stage.scaleX())});}
    transformer.forceUpdate();scene.batchDraw();
  }
  function clearLayoutPreview(){const parent=layoutPreviewHidden?.getParent();layoutPreviewGroup?.destroy();layoutPreviewGroup=undefined;layoutPreviewHidden?.visible(true);layoutPreviewHidden=undefined;if(parent)refreshCompositing(parent);scene.batchDraw();}
  function previewAutoLayout(g:LayoutGesture){
    clearLayoutPreview();if(!doc||!g.layout)return;const nodes=autoLayoutPreview(doc,g.plan.id,g.layout);if(!nodes)return;
    const preview={...doc,nodes:{...doc.nodes,...nodes}},root=nodes[g.plan.id],original=index.get(root.id);if(!original)return;
    layoutPreviewGroup=new Konva.Group({...matrixRenderTransform(worldMatrix(doc,root.parentId)),listening:false});scene.add(layoutPreviewGroup);
    const current=layoutPreviewGroup;buildSceneNode(root.id,current,{doc:preview,index:new Map(),scale:effectScale(),effectBudget:1_000_000,loadImage:images.load,valid:()=>layoutPreviewGroup===current,imageReady:()=>scene.batchDraw()});
    original.visible(false);layoutPreviewHidden=original;scene.batchDraw();
  }
  function cancelTransform(){if(!transformer.isTransforming())return;transformAborted=true;transformer.stopTransform();if(doc)for(const id of topLevelSelection(doc,selection)){const node=index.get(id);if(node){node.setAttrs(renderTransform(doc.nodes[id]));refreshCompositing(node);}}transformer.forceUpdate();scene.batchDraw();}
  const cancel=()=>{wires.cancel();ellipseTools.cancel();corners.cancel();rotationPivot.cancel();cancelTransform();clearLayoutPreview();activation=undefined;paths.cancel();if(gesture?.kind==='arrange')previewArrangement(gesture,[]);gesture=undefined;dragFeedback.clear();layoutFeedback.clear();snapFeedback.clear();marquee.visible(false);if(doc)render(doc,pageId);cursor();};
  function applyFrameScroll(id:string,dx:number,dy:number){
    const n=doc?.nodes[id],group=index.get(id);if(!n?.prototypeScroll||!group)return false;
    const previous=scrollPositions.get(id)||{x:0,y:0},{x:maxX,y:maxY}=prototypeScrollExtent(doc!,id);
    const next={x:n.prototypeScroll==='vertical'?0:Math.max(0,Math.min(maxX,previous.x+dx)),y:n.prototypeScroll==='horizontal'?0:Math.max(0,Math.min(maxY,previous.y+dy))};
    scrollPositions.set(id,next);for(const [key,position]of prototypeScrollPositions(doc!,id,next))index.get(key)?.position(position);
    options.onPrototypeLayout?.();
    group.find('.prototype-scrollbar').forEach(shape=>shape.destroy());
    if(maxY&&n.prototypeScroll!=='horizontal')group.add(new Konva.Rect({name:'prototype-scrollbar',x:n.width-5,y:next.y/(maxY+n.height)*n.height,width:4,height:n.height*n.height/(maxY+n.height),fill:'#57456866',cornerRadius:2,listening:false}));
    if(maxX&&n.prototypeScroll!=='vertical')group.add(new Konva.Rect({name:'prototype-scrollbar',x:next.x/(maxX+n.width)*n.width,y:n.height-5,width:n.width*n.width/(maxX+n.width),height:4,fill:'#57456866',cornerRadius:2,listening:false}));
    return next.x!==previous.x||next.y!==previous.y;
  }
  function scrollAt(point:Point,dx:number,dy:number){
    let id=hit(point,true);while(id&&doc?.nodes[id]){const group=index.get(id);if(group&&doc.nodes[id].prototypeScroll){const inverse=group.getAbsoluteTransform().copy().invert(),a=inverse.point({x:0,y:0}),b=inverse.point({x:dx,y:dy});if(applyFrameScroll(id,b.x-a.x,b.y-a.y)){let ancestor:string|undefined=id;while(ancestor&&doc.nodes[ancestor]){const g=index.get(ancestor);if(g)applyEffects(g,doc.nodes[ancestor],effectScale(),1_000_000);ancestor=doc.nodes[ancestor].parentId;}scene.batchDraw();return true;}}id=doc.nodes[id].parentId;}return false;
  }
  const leave=()=>{highlightLayer();if(!gesture)lastDragPointer=undefined;paths.leave();hovered=undefined;options.onHover?.();if(!gesture)arrangementFeedback.draw(arrangementPlan);cursor();};
  const wheel=(event:WheelEvent)=>{if(textEditing)return;if(gesture?.kind==='arrange'||gesture?.kind==='layout'||rotationPivot.active()||(corners.active()||ellipseTools.active()))cancel();event.preventDefault();if(options.prototype&&!event.ctrlKey&&!event.metaKey&&!space){const unit=event.deltaMode===1?16:event.deltaMode===2?stage.height():1;scrollAt(screen(event),event.deltaX*unit,event.deltaY*unit);return;}if(event.ctrlKey||event.metaKey)zoom(stage.scaleX()*Math.exp(-event.deltaY*.01),screen(event));else{stage.position({x:stage.x()-event.deltaX,y:stage.y()-event.deltaY});viewport();}};
  const dragModifiers=(event:KeyboardEvent)=>{
    if(lastDragPointer&&!options.readonly&&!options.prototype&&!gesture&&!space&&!textEditing&&tool==='select'&&!paths.active()&&['Control','Meta'].includes(event.key)){
      const rect=container.getBoundingClientRect();
      highlightLayer(hit({x:lastDragPointer.clientX-rect.left,y:lastDragPointer.clientY-rect.top},deepHit(event),true));
    }
    if((gesture?.kind==='move'&&gesture.moved||(corners.active()||ellipseTools.active()))&&lastDragPointer&&['Alt','Shift','Control','Meta'].includes(event.key))move(new PointerEvent('pointermove',{...lastDragPointer,buttons:1,altKey:event.altKey,shiftKey:event.shiftKey,ctrlKey:event.ctrlKey,metaKey:event.metaKey}));};
  const magnify=createRegionZoom(container,()=>({x:stage.x(),y:stage.y(),zoom:stage.scaleX()}),view=>{
    stage.scale({x:view.zoom,y:view.zoom});stage.position({x:view.x,y:view.y});viewport();
  });
  const keydown=(event:KeyboardEvent)=>{if(event.currentTarget===window&&container.contains(event.target as Node))return;if(document.querySelector('[role="dialog"]')&&!container.closest('[role="dialog"]'))return;if(event.defaultPrevented||event.isComposing||event.keyCode===229||isShortcutInput(event.target))return;if(!options.prototype&&!space&&!gesture&&!textEditing&&!paths.active()&&!transformer.isTransforming()&&!corners.active()&&!ellipseTools.active()&&!rotationPivot.active()&&magnify.key(event))return;if(paths.key(event)){event.preventDefault();event.stopImmediatePropagation();drawSelection();return;}if((gesture||transformer.isTransforming()||rotationPivot.active()||corners.active()||ellipseTools.active())&&((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='z')){cancel();event.preventDefault();event.stopImmediatePropagation();return;}if(event.code==='Space'){if((corners.active()||ellipseTools.active()))cancel();space=true;cursor();event.preventDefault();}if(event.key==='Escape'){const active=!!gesture||!!activation||transformer.isTransforming()||rotationPivot.active()||(corners.active()||ellipseTools.active());cancel();if(active){event.preventDefault();event.stopImmediatePropagation();}}dragModifiers(event);};
  const keyup=(event:KeyboardEvent)=>{magnify.up(event);if(event.code==='Space'){space=false;cursor();}dragModifiers(event);};
  const blur=()=>{magnify.cancel();space=false;cancel();};
  const focusIn=(event:FocusEvent)=>{if(isShortcutInput(event.target)||document.querySelector('[role="dialog"]'))magnify.cancel();if((gesture?.kind==='arrange'||gesture?.kind==='layout'||(corners.active()||ellipseTools.active()))&&isShortcutInput(event.target))cancel();};
  const double=(event:MouseEvent)=>{if(options.prototype||tool!=='select'||!doc)return;const p={x:event.clientX-container.getBoundingClientRect().left,y:event.clientY-container.getBoundingClientRect().top},title=frameTitleAt(p);
    if(title&&!options.readonly&&!isLocked(doc,title)&&options.onRenameTitle){event.preventDefault();selected([title]);options.onRenameTitle(title);return;}
    if(!options.readonly&&paths.double(world(p))){event.preventDefault();return;}const raw=hit(p,true,!options.readonly);if(!raw)return;let id=deepHit(event)||!options.readonly&&doc.nodes[raw].assetId?raw:drillSelectionTarget(doc,raw,selection);if(!options.readonly&&isPageFrame(doc,id))id=canvasSelectionTarget(doc,raw,selection)||raw;selected([id]);
    if(!options.readonly&&doc.nodes[id].assetId&&!isLocked(doc,id)&&options.onImageEdit){event.preventDefault();options.onImageEdit(id);return;}
    if(!options.readonly&&doc.nodes[id].type==='text'&&!isLocked(doc,id))options.onTextEdit(id);if(!options.readonly&&doc.nodes[id].path&&!doc.nodes[id].connector&&!doc.nodes[id].boolean&&!isLocked(doc,id)){paths.edit(id);drawSelection();}};
  const context=(event:MouseEvent)=>{
    if(gesture?.kind==='arrange'||gesture?.kind==='layout'||rotationPivot.active()||corners.active()||ellipseTools.active())cancel();
    if(options.prototype||!doc||!options.onContextMenu)return;
    event.preventDefault();
    const box=container.getBoundingClientRect(),p={x:event.clientX-box.left,y:event.clientY-box.top};
    const title=frameTitleAt(p),point=world(p);
    const ids=title?[title]:layersAtPoint(doc,pageId,point,4/stage.scaleX()).filter(id=>options.readonly||!isPageFrame(doc!,id));
    // The bounds stack includes ancestors and covered layers. Inspect the actual painted
    // target independently of the previous selection, including inside a selected group.
    if(options.readonly)ensureHitMap();
    options.onContextMenu(ids,{x:event.clientX,y:event.clientY},point,options.readonly?hit(p,true):undefined);
  };
  function refreshCompositing(node:Konva.Node|undefined){let current=node;while(current&&current!==scene){if(current instanceof Konva.Group&&doc?.nodes[current.id()])applyEffects(current,doc.nodes[current.id()],effectScale(),effectBudget);current=current.getParent()||undefined;}}
  transformer.on('transformstart',()=>{transformAborted=false;arrangementFeedback.clear();});
  transformer.on('transform',()=>{for(const id of selection)refreshCompositing(index.get(id));scene.batchDraw();notifyViewport();});
  transformer.on('transformend',()=>{if(transformAborted){transformAborted=false;return;}if(!doc)return;const roots=topLevelSelection(doc,selection).filter(id=>index.has(id));
    try{
      if(tool==='scale'&&roots.length===1){
        const id=roots[0],group=index.get(id)!,n=doc.nodes[id],pose=resizedTransform(n,group.getTransform().getMatrix() as Matrix),snapped=pixelAlignedPose(doc,id,pose);
        // K scales children and relative positions like MasterGo rescale; keep the root
        // width on the design pixel grid when the parent allows it.
        const width=Math.max(n.width>0?1:0,snapped.width),scale=pose.scale>0&&n.width>0?width/n.width:pose.scale;
        options.onScaleGeometry([{id,x:snapped.x,y:snapped.y,scale,rotation:pose.rotation}]);
      }
      else if(roots.length>1)options.onScaleGeometry(roots.map(id=>{const pose=resizedTransform(doc!.nodes[id],index.get(id)!.getTransform().getMatrix() as Matrix),snapped=pixelAlignedPose(doc!,id,pose);return {id,x:snapped.x,y:snapped.y,scale:pose.scale,rotation:pose.rotation};}));
      else if(roots.length===1){const id=roots[0],group=index.get(id)!,n=doc.nodes[id];
        const pose=resizedTransform(n,group.getTransform().getMatrix() as Matrix),snapped=pixelAlignedPose(doc,id,pose);
        const {scale:_,...rest}=snapped;options.onGeometry([{id,...rest}]);
      }
    }catch(error){options.onError(error instanceof Error?error.message:'变换失败');}render(doc,pageId);
  });
  container.addEventListener('pointerleave',leave);container.addEventListener('keydown',keydown);
  container.addEventListener('contextmenu',context);
  container.addEventListener('pointerdown',down);container.addEventListener('pointermove',move);container.addEventListener('pointerup',up);container.addEventListener('pointercancel',cancel);container.addEventListener('wheel',wheel,{passive:false});container.addEventListener('dblclick',double);
  window.addEventListener('focusin',focusIn);window.addEventListener('keydown',keydown);window.addEventListener('keyup',keyup);window.addEventListener('blur',blur);
  const observer=new ResizeObserver(()=>{
    const width=Math.max(1,container.clientWidth),height=Math.max(1,container.clientHeight);
    if(width===stage.width()&&height===stage.height())return;
    stage.size({width,height});
    if(options.prototype&&doc)fit();else viewport();
  });observer.observe(container);
  return {
    render,previewPaint,
    drawNow(){scene.draw();overlay.draw();},
    diagnostics(){return {membershipPasses,leafRepaints,mountedNodes:index.size,mountedRoots:roots.size,cachedBoards:previews.size,pageRoots:bounds.size,pageNodes:layout.nodes.size,scale:stage.scaleX()};},
    setPrototypeLinks(value:boolean){showLinks=value;drawLinks();overlay.batchDraw();},
    setPeers(value:CanvasPeer[]){peers=value;drawPeers();},
    setRotationPivot(point:Point|undefined){rotationPivot.set(point);drawSelection();},
    highlightLayer,
    setSelection(ids:string[]){highlightLayer();if(selection.join()!==ids.join()){corners.cancel();ellipseTools.cancel();}if(paths.editingId()&&!ids.includes(paths.editingId()!))paths.cancel();rotationPivot.cancel();cancelTransform();if(gesture?.kind==='layout'){clearLayoutPreview();gesture=undefined;}if(gesture?.kind==='arrange'){previewArrangement(gesture,[]);gesture=undefined;}selection=ids;syncScene();drawSelection();scene.batchDraw();},
    setSlice(bounds?:Bounds){sliceOutline.setAttrs({...(bounds||{}),visible:!!bounds,strokeWidth:1/stage.scaleX(),dash:[6/stage.scaleX(),4/stage.scaleX()]});overlay.batchDraw();},
    setTool(next:DesignerTool){if(next!==tool)wires.cancel();highlightLayer();if(gesture?.kind==='move'||gesture?.kind==='arrange'||gesture?.kind==='layout'||transformer.isTransforming()||rotationPivot.active()||(corners.active()||ellipseTools.active()))cancel();if(options.readonly&&!['select','hand','marquee','slice'].includes(next))return;paths.setPen(next==='pen');transformer.keepRatio(next==='scale');transformer.enabledAnchors(next==='scale'?cornerAnchors:allAnchors);tool=next;drawSelection();cursor();},
    editPath(id:string,mode:PathEditMode='select'){if(options.readonly||doc?.nodes[id]?.connector)return;paths.edit(id,mode);syncScene();drawSelection();},
    configurePath(value:Parameters<typeof paths.configure>[0]){paths.configure(value);drawSelection();},
    setGuideSnap(value:boolean){snapReferenceGuides=value;},
    setSnap(value:boolean){snap=value;if(!value){snapFeedback.clear();overlay.batchDraw();}},zoom,fit,titleBounds,
    getViewport:():CanvasViewport=>({x:stage.x(),y:stage.y(),zoom:stage.scaleX()}),
    restoreViewport(value:CanvasViewport){const view=validCanvasViewport(value);if(!view)return;stage.scale({x:view.zoom,y:view.zoom});stage.position({x:view.x,y:view.y});viewport();},
    measurementTarget(p:Point){
      if(!doc||gesture||(corners.active()||ellipseTools.active())||transformer.isTransforming()||space||textEditing||paths.active()||tool!=='select'||options.prototype)return;
      let node:Konva.Node|null=maskedIntersection(stage,scene,doc,p,scene),id=frameTitleAt(p);
      while(node&&!id){if(node.hasName('designer-node'))id=node.id();node=node.getParent();}
      return measurementHoverTarget(doc,selection,id);
    },
    prototypeSnapshot:(source:(image:HTMLImageElement)=>string)=>{
      if(!doc)return;const frame=doc.pages.find(p=>p.id===pageId)?.children[0];if(!frame)return;
      const transforms:Record<string,number[]>={},imageData:Record<string,string>={};
      for(const [id,group] of index){
        transforms[id]=group.getTransform().getMatrix();
        const assetId=doc.nodes[id].assetId;
        if(!assetId||imageData[assetId])continue;
        const image=(group.findOne('Image') as Konva.Image|undefined)?.image();
        if(image instanceof HTMLImageElement)imageData[assetId]=source(image);
      }
      return {visibleWidgets:widgetBounds(doc,index,stage.width(),stage.height()).map(b=>b.id),nodes:doc.nodes,markup:prototypeSVG(doc,frame,{imageData,textLayout:layoutText,prototype:{transforms}}),viewport:{x:stage.x(),y:stage.y(),zoom:stage.scaleX()}};
    },
    dropTarget:(point:Point)=>{ensureHitMap();return {id:hit(point,true),point:world(point)};},
    scrollPrototype:(positions:Map<string,Point>)=>{
      if(options.prototype)for(const [id,p] of positions){
        const old=scrollPositions.get(id)||{x:0,y:0};
        applyFrameScroll(id,p.x-old.x,p.y-old.y);
      }
    },
    prototypeHit:(point:Point)=>hit(point,true),
    prototypeWidgetBounds:()=>doc?widgetBounds(doc,index,stage.width(),stage.height()):[],
    nodeScreenMatrix:(id:string)=>gesture?.kind==='move'||gesture?.kind==='arrange'||transformer.isTransforming()?index.get(id)?.getAbsoluteTransform().getMatrix() as Matrix|undefined:undefined,
    project:(p:Point)=>({x:p.x*stage.scaleX()+stage.x(),y:p.y*stage.scaleY()+stage.y()}),
    focus:(p:Point)=>{stage.position({x:stage.width()/2-p.x*stage.scaleX(),y:stage.height()/2-p.y*stage.scaleY()});viewport();},
    center:()=>world({x:stage.width()/2,y:stage.height()/2}),
    editText(id?:string){textEditing=id;if(doc)render(doc,pageId);if(!id)return;const group=index.get(id);return group?.getAbsoluteTransform().getMatrix();},
    async exportPNG(target:string|ExportTarget,scale:number,format:RasterFormat='PNG',localTexture=false){
      if(!doc)throw new Error('文档尚未加载');const root=doc,currentPage=pageId,spec=typeof target==='string'?{ids:[target]}:target,plan=exportPlan(root,spec);
      // A snippet applies its own rotation, flips, position and opacity. Render a layer
      // texture in local coordinates without baking its ancestors into the PNG.
      const texture=localTexture&&typeof target==='string'?root.nodes[target]:undefined;
      const size=pixelSize(texture?{x:0,y:0,width:Math.max(1,texture.width),height:Math.max(1,texture.height)}:plan.bounds,scale);
      const exportBounds='region' in spec?pageBounds(root,spec.pageId):undefined,exportRoots=exportBounds?plan.roots.filter(id=>exportBounds.has(id)&&intersects(exportBounds.get(id)!,plan.bounds)):plan.roots;
      const assets=new Set<string>();const collect=(key:string)=>{const item=root.nodes[key];if(!item.visible)return;if(item.assetId)assets.add(item.assetId);item.children.forEach(collect);};exportRoots.forEach(collect);
      const ready=new Map<string,HTMLImageElement>();await Promise.all([...assets].map(async id=>{const image=await images.load(id,()=>!disposed);if(image)ready.set(id,image);else if(texture)throw new Error('图片资源加载失败');}));await document.fonts.ready;
      if(disposed)throw new Error('编辑器已经关闭');
      if(doc!==root||pageId!==currentPage)throw new Error('文档或页面已变化，请重新导出');
      const offscreen=document.createElement('div');const output=new Konva.Stage({container:offscreen,...size});const layer=new Konva.Layer();output.add(layer);
      // JPEG has no alpha channel; match design tools with a white matte instead of black.
      if(format==='JPG')layer.add(new Konva.Rect({x:0,y:0,width:size.width,height:size.height,fill:'#FFFFFF',listening:false}));
      const group=new Konva.Group({scaleX:scale,scaleY:scale});layer.add(group);
      const exportIndex=new Map<string,Konva.Group>();
      try{
        for(const id of exportRoots){const node=buildSceneNode(id,group,{doc:root,index:exportIndex,images:ready,scale,effectBudget,valid:()=>true});node.setAttrs(texture?{x:0,y:0,rotation:0,scaleX:1,scaleY:1,offsetX:0,offsetY:0,opacity:1}:renderTransform({...root.nodes[id],...exportTransform(root,id,plan)}));}
        layer.draw();
        const data=output.toDataURL({pixelRatio:1,mimeType:format==='JPG'?'image/jpeg':format==='WEBP'?'image/webp':'image/png',quality:format==='PNG'?1:.92,x:0,y:0,...size});
        if(format==='WEBP'&&!data.startsWith('data:image/webp'))throw new Error('当前浏览器不支持 WebP 编码，请改用 PNG 或 JPG');
        return data;
      }finally{output.destroy();}
    },
    destroy(){clearTimeout(resolutionTimer);magnify.cancel();window.removeEventListener('design-fonts-changed',fontsChanged);window.removeEventListener('focusin',focusIn);arrangementFeedback.destroy();autoLayoutFeedback.destroy();clearLayoutPreview();snapFeedback.destroy();container.removeEventListener('contextmenu',context);paths.destroy();disposed=true;generation++;images.close();cancelAnimationFrame(viewportFrame);cancelAnimationFrame(imageFrame);observer.disconnect();container.removeEventListener('pointerleave',leave);container.removeEventListener('keydown',keydown);container.removeEventListener('pointerdown',down);container.removeEventListener('pointermove',move);container.removeEventListener('pointerup',up);container.removeEventListener('pointercancel',cancel);container.removeEventListener('wheel',wheel);container.removeEventListener('dblclick',double);window.removeEventListener('keydown',keydown);window.removeEventListener('keyup',keyup);window.removeEventListener('blur',blur);ellipseTools.destroy();corners.destroy();dragFeedback.destroy();layoutFeedback.destroy();stage.destroy();index.clear();},
  };
}
