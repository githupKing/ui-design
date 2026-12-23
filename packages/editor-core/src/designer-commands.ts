import {batchInstances} from './batch-instances';
import {assertDocument,editTextContent} from '@design/document';
import {samplePlan,type SampleOptions} from './sample-fill';
import {recordTextFields} from './component-text';
import {fitVectorViewport,releaseVectorPaths} from './vector-container';
import {automaticLineHeight} from './typography';
import {replaceLibrary} from './library-replacement';
import {canFillImage,coverCrop,zoomCrop,imageTileSize,materializeShapes,ellipseArcPath,defaultEllipseArc,strokeLayers,type EllipseArc,type ParametricShape} from '@design/document';
import {widgetValue,defaultWidget,type PrototypeWidget} from '@design/document';
import {acceptsPaintStyle,materializePaintStyle,materializePaintStyles,paintStyleKeys,sameSceneValue,type PaintStyleKind} from '@design/document';
import {applyStyleToNode,editDesignStyle,importDesignResources,type ResourceKind} from './design-system';
import {setVariableDefinition,removeVariableDefinition,setCollection,removeCollection,changeVariableMode,removeVariableMode,moveVariable} from './variable-editing';
import {type VariableCollection} from '@design/document';
import {documentFonts} from './fonts';
import {splitVectorIntersections} from './vector-editing';
import {sceneFeatures} from './scene-features';
import {componentReferences,rebuildVectorRegions,fillLayers,type OverrideField} from '@design/document';
import {cleanPrototype,resizeImageCrops,vectorMaskSupported,type ImageCrop,type LayerMask,type DevelopmentUpdate,type DevelopmentStatus,type DesignSlice,type ExportSetting,type PrototypeInteraction} from '@design/document';
import { textLayerName, normalizePath, scalePath, resolveNode, booleanOperand, resizeBoolean, type EditableBoolean, type BooleanOperation, materializeVariables, unbindPatched, type DesignVariable, type VariableField, type DesignDocument, type DesignNode, type NodeType, type VectorPath } from '@design/document';
import type { DocumentStore } from './index';
import {applyPluginDetails,preservePlacementEdits,type PluginChanges} from './plugin-details';
import { editableExposedReference, instanceRoot, instantiateComponent, remapComponents, synchronizeComponents, switchComponent, switchNestedComponent } from './components';
import { angle, setNodeMatrix, childrenOf, invert, isDescendant, isLocked, localMatrix, multiply, nodeBounds, topLevelSelection, transformPoint, unionBounds, worldMatrix, pixelAlignedPoint, type Bounds } from './geometry';

export function newUUID(){const bytes=crypto.getRandomValues(new Uint8Array(16));bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;const h=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');return `${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`;}
export const newId = (prefix = 'node') => `${prefix}_${newUUID().replaceAll('-', '')}`;
export const defaultLayout = () => ({ mode: 'none' as const, gap: 16, padding: [24,24,24,24] as [number,number,number,number], align: 'start' as const, widthMode: 'fixed' as const, heightMode: 'fixed' as const });
const names: Record<NodeType,string> = {frame:'画板',group:'组合',rect:'矩形',ellipse:'椭圆',line:'直线',text:'文本',image:'图片',path:'路径'};
export {automaticLineHeight,textLayerName};

export function makeNode(type: NodeType, parentId: string, geometry: Partial<Bounds> = {}): DesignNode {
  const node: DesignNode = { id:newId(type), type, name:names[type], parentId, x:0,y:0,width:160,height:100,rotation:0,opacity:1,visible:true,locked:false,children:[],paint:{fill:'#7565EBFF',stroke:'#5144BFFF',strokeWidth:0,radius:0},...geometry };
  if(type==='path'){node.paint.fill='#00000000';node.paint.strokeWidth=2;node.path={fillRule:'nonzero',contours:[{closed:false,anchors:[{x:0,y:0,inX:0,inY:0,outX:0,outY:0},{x:node.width,y:node.height,inX:0,inY:0,outX:0,outY:0}]}]};}
  if(type==='frame'){node.paint.fill='#FFFFFFFF';node.clipContent=true;node.layout=defaultLayout();}
  if(type==='group')node.paint.fill='#00000000';
  if(type==='line'){node.height=0;node.paint.strokeWidth=2;node.paint.fill='#00000000';}
  if(type==='text'){node.paint.fill='#00000000';node.textAutoHeight=true;node.text={content:'输入文本',fontFamily:'Arial',fontSize:24,fontWeight:400,lineHeight:34,letterSpacing:0,align:'left',color:'#242733FF'};}
  return node;
}

export {resolveLayout,defaultLayoutItem} from './layout';
import {replaceTextWithInk,type Ink} from './outline-text';
import {refreshConnectors,editConnectorEnd,initializeConnector,prepareConnector} from './connectors';
import type {Connector,ConnectorPort} from '@design/document';
import {resolveLayout,applyConstraints,editedConstraintAxes} from './layout';
import {componentPlacement,componentClickPosition} from './component-placement';
import {documentationURL} from './component-handoff';
import {setFlowSizing,type FlowSizing,applyManualSizing,autoLayoutParent,nudgeLayout,reorderLayoutDrag,enableFlow,layoutTarget} from './layout-editing';
import {proportionalSize,droppedTransform,type DragGeometry,type DragOptions} from './drag-editing';
import {importLibrary} from './libraries';
import {transferLayers,type TransferredLayers} from './transfer-layers';
import {defaultGrid} from './layout-aids';
import {effectiveGrids,materializeGridStyles,detachGridStyle,gridStyle} from '@design/document';
import {importGridStyles} from './grid-styles';
import {smartArrangement,arrangementSelection,arrangementUpdates,type ArrangementAction} from './smart-arrangement';
import type {ReferenceGuide,LayoutGrid} from '@design/document';
import {renamePreview,type RenameOptions} from './batch-editing';
function guideOwner(doc:DesignDocument,id:string){
  const page=doc.pages.find(p=>p.id===id);if(page)return page;
  editable(doc,[id]);const n=doc.nodes[id];if(n?.type!=='frame')throw new Error('参考线只能添加到页面或画板');return n;
}
function unlink(doc:DesignDocument,id:string){const n=doc.nodes[id],siblings=childrenOf(doc,n.parentId);siblings.splice(siblings.indexOf(id),1);}
function removeTree(doc:DesignDocument,id:string){doc.nodes[id].children.forEach(child=>removeTree(doc,child));delete doc.nodes[id];}
function cleanMasks(doc:DesignDocument){for(const n of Object.values(doc.nodes))if(n.mask&&doc.nodes[n.mask.sourceId]?.parentId!==n.id)delete n.mask;}
function editable(doc:DesignDocument,ids:string[]){const roots=topLevelSelection(doc,ids);if(roots.some(id=>isLocked(doc,id)))throw new Error('请先解锁选中的图层或其父图层。');return roots;}
function siblingSelection(doc:DesignDocument,ids:string[],minimum=2){
  const roots=editable(doc,ids);if(roots.length<minimum)throw new Error(`请至少选择 ${minimum} 个图层。`);
  const parentId=doc.nodes[roots[0]].parentId;
  if(roots.some(id=>doc.nodes[id].parentId!==parentId))throw new Error('请选择同一容器中的图层。');
  if(doc.nodes[parentId]?.layout?.mode && doc.nodes[parentId].layout!.mode!=='none')throw new Error('自动布局中的图层由容器排列，请先关闭自动布局。');
  return {roots,parentId};
}
function scaleTree(doc:DesignDocument,id:string,scale:number,position=true){
  const n=doc.nodes[id];if(position){n.x*=scale;n.y*=scale;}
  detachGridStyle(doc,n);
  if(scale!==1){delete n.strokeStyleId;delete n.effectStyleId;}
  resizeBoolean(n,n.width*scale,n.height*scale);
  if(n.path)scalePath(n.path,scale,scale);if(n.shape)n.shape.cornerRadius*=scale;
  n.width*=scale;n.height*=scale;n.paint.radius*=scale;if(n.paint.cornerRadii)n.paint.cornerRadii=n.paint.cornerRadii.map(v=>v*scale) as [number,number,number,number];n.paint.strokeWidth*=scale;
  n.guides?.forEach(g=>g.position*=scale);
  n.layoutGrids?.forEach(g=>{g.size*=scale;g.gutter*=scale;g.margin*=scale;});
  n.paint.strokes?.forEach(stroke=>{stroke.width*=scale;if(stroke.dash)stroke.dash=stroke.dash.map(v=>v*scale);if(stroke.dashOffset!==undefined)stroke.dashOffset*=scale;if(stroke.sides)stroke.sides=stroke.sides.map(v=>v*scale) as [number,number,number,number];});n.paint.effects?.forEach(effect=>{effect.blur*=scale;if(effect.type==='shadow'||effect.type==='innerShadow'){effect.x*=scale;effect.y*=scale;if(effect.spread!==undefined)effect.spread*=scale;}if(effect.type==='glass'){effect.refraction*=scale;effect.depth*=scale;}});
  if(n.text){n.text=resolveNode(doc,id).text!;n.text.fontSize*=scale;n.text.lineHeight*=scale;n.text.letterSpacing*=scale;if(n.text.paragraphSpacing!==undefined)n.text.paragraphSpacing*=scale;n.text.runs?.forEach(run=>{for(const key of ['fontSize','lineHeight','letterSpacing'] as const)if(run.style[key]!==undefined)run.style[key]!*=scale;});delete n.textStyleId;}
  if(n.layout){n.layout.gap*=scale;if(n.layout.lineGap!==undefined)n.layout.lineGap*=scale;n.layout.padding=n.layout.padding.map(v=>v*scale) as [number,number,number,number];}
  n.children.forEach(child=>scaleTree(doc,child,scale));
}

export interface ClipboardScene { document:DesignDocument; roots:string[] }
export type ClipboardProperties=Pick<DesignNode,'paint'|'opacity'|'blendMode'> & {text?:Omit<NonNullable<DesignNode['text']>,'content'|'runs'>};
export interface ScaledGeometry {id:string;x:number;y:number;scale:number;rotation?:number}
/** F creates a nestable container. Canvas hits take precedence over selection. */
export function creationParent(doc:DesignDocument,pageId:string,selection:string[],hit?:string){
  if(hit&&!isLocked(doc,hit)&&(doc.pages.some(p=>p.id===hit)||['frame','group'].includes(doc.nodes[hit]?.type)))return hit;
  if(hit)return pageId;
  const n=selection.length===1?doc.nodes[selection[0]]:undefined;
  return n&&!isLocked(doc,n.id)?(['frame','group'].includes(n.type)?n.id:n.parentId):pageId;
}
function pasteInto(doc:DesignDocument,clipboard:ClipboardScene,parentId?:string,inPlace=false,preserveReferences=false,mapping=new Map<string,string>()){
 const source=clipboard.document,created:string[]=[];
 const clone=(id:string,parent:string):string=>{const original=preserveReferences?source.nodes[id]:resolveNode(source,id),n=structuredClone(original);n.id=newId(n.type);mapping.set(id,n.id);n.parentId=parent;if(clipboard.roots.includes(id)||!preserveReferences)n.locked=false;for(const key of ['developmentStatus','developmentAssignee','developmentDueDate','developmentRevision'] as const)delete n[key];if(!preserveReferences){if(n.prototypeWidget){n.prototypeWidget.value=widgetValue(source,original);delete n.prototypeWidget.variableId;}delete n.colorStyleId;delete n.textStyleId;delete n.gridStyleId;delete n.strokeStyleId;delete n.effectStyleId;delete n.variableBindings;delete n.variableModes;}delete n.componentVariant;delete n.library;doc.nodes[n.id]=n;n.children=original.children.map(child=>clone(child,n.id));return n.id;};
 for(const id of clipboard.roots){const original=source.nodes[id];if(!original)continue;
  const parent=parentId||(doc.nodes[original.parentId]||doc.pages.find(p=>p.id===original.parentId)?original.parentId:doc.pages[0].id);
  if(isLocked(doc,parent))throw new Error('目标容器已锁定');const copy=clone(id,parent),n=doc.nodes[copy];
  if(parent!==original.parentId){const m=multiply(invert(worldMatrix(doc,parent)),worldMatrix(source,id));setNodeMatrix(n,m);}
  if(!inPlace){n.x+=24;n.y+=24;}n.name=n.textAutoName&&n.text?textLayerName(n.text.content):(n.name+' 副本').slice(0,120);childrenOf(doc,parent).push(copy);created.push(copy);
 }
 remapComponents(doc,source,mapping);
 return created;
}
const fastPatchKeys=new Set<string>(['name','opacity','paint','blendMode','clipContent','constrainProportions']);
const plainPatchKeys=new Set<string>([...fastPatchKeys,'x','y','width','height','rotation']);
function insideComponent(doc:DesignDocument,id:string){
  let n=doc.nodes[id];
  while(n){if(n.component||n.instance)return true;n=doc.nodes[n.parentId];}
  return false;
}
function resizeNeedsFullPass(doc:DesignDocument,id:string){
  const stack=[...doc.nodes[id].children];
  while(stack.length){
    const node=doc.nodes[stack.pop()!];
    if(!node)continue;
    if(node.constraints||node.component||node.instance||node.mask||node.boolean||node.path||(node.layout&&node.layout.mode!=='none')||node.textAutoHeight||node.textAutoWidth)return true;
    stack.push(...node.children);
  }
  return false;
}
/** A free-layout leaf/container transform that cannot trigger layout, component or mask passes. */
function localGeometry(doc:DesignDocument,id:string,keys:Set<string>){
  const node=doc.nodes[id];
  if(!node||node.component||node.instance||node.mask||node.boolean||node.path)return false;
  const container=node.type==='frame'||node.type==='group';
  if(!container&&!['rect','ellipse','line','text'].includes(node.type))return false;
  if(keys.has('width')||keys.has('height')){
    if(node.type==='text'&&(node.textAutoHeight||node.textAutoWidth))return false;
    if(container){
      // A frame resize leaves free children untouched; groups scale their tree.
      if(node.type==='frame'&&(!(node.layout&&node.layout.mode!=='none'))&&!resizeNeedsFullPass(doc,id)){
        // fall through to the parent check
      } else if(node.children.length||((node.type==='frame')&&node.layout&&node.layout.mode!=='none')) return false;
    }
  }
  const parent=doc.nodes[node.parentId];
  if(parent&&(parent.mask||(parent.layout&&parent.layout.mode!=='none')))return false;
  return true;
}
export class DesignerCommands {
  constructor(readonly store:DocumentStore,private measureText?:(node:DesignNode)=>number,private measureWidth?:(node:DesignNode)=>number){}
  addGuide(ownerId:string,axis:ReferenceGuide['axis'],position:number){const id=newId('guide');this.commit(doc=>{const owner=guideOwner(doc,ownerId);(owner.guides??=[]).push({id,axis,position});});return id;}
  updateGuide(ownerId:string,id:string,position:number){this.commit(doc=>{const guide=guideOwner(doc,ownerId).guides?.find(g=>g.id===id);if(!guide)throw new Error('参考线已删除');guide.position=position;});}
  removeGuide(ownerId:string,id:string){this.commit(doc=>{const owner=guideOwner(doc,ownerId);owner.guides=(owner.guides||[]).filter(g=>g.id!==id);});}
  addGrid(frameId:string,type:LayoutGrid['type']='grid'){const id=newId('grid');this.commit(doc=>{editable(doc,[frameId]);const n=doc.nodes[frameId];if(n?.type!=='frame')throw new Error('请选择画板');detachGridStyle(doc,n);(n.layoutGrids??=[]).push(defaultGrid(id,type));});return id;}
  updateGrid(frameId:string,id:string,patch:Partial<Omit<LayoutGrid,'id'>>){this.commit(doc=>{editable(doc,[frameId]);const n=doc.nodes[frameId];detachGridStyle(doc,n);const g=n.layoutGrids?.find(g=>g.id===id);if(!g)throw new Error('布局网格已删除');Object.assign(g,patch);});}
  removeGrid(frameId:string,id:string){this.commit(doc=>{editable(doc,[frameId]);const n=doc.nodes[frameId];detachGridStyle(doc,n);n.layoutGrids=(n.layoutGrids||[]).filter(g=>g.id!==id);});}
  saveGridStyle(frameId:string,name:string,grids?:LayoutGrid[]){const id=newId('style');this.commit(doc=>{editable(doc,[frameId]);const n=doc.nodes[frameId];if(n?.type!=='frame')throw new Error('请选择画板');const value=structuredClone(grids??effectiveGrids(doc,n));doc.styles[id]={kind:'grid',name:name.trim(),value};n.gridStyleId=id;});return id;}
  applyGridStyle(frameId:string,id:string){this.commit(doc=>{editable(doc,[frameId]);gridStyle(doc,id);if(doc.nodes[frameId]?.type!=='frame')throw new Error('请选择画板');doc.nodes[frameId].gridStyleId=id;});}
  detachGridStyle(frameId:string){this.commit(doc=>{editable(doc,[frameId]);detachGridStyle(doc,doc.nodes[frameId]);});}
  updateGridStyle(id:string,patch:{name?:string;value?:LayoutGrid[]}){this.commit(doc=>{const s=gridStyle(doc,id);if(s.library)throw new Error('请到源文件编辑共享样式，或先转为本地样式');Object.assign(s,structuredClone(patch));if(patch.name!==undefined)s.name=patch.name.trim();});}
  deleteGridStyle(id:string){this.commit(doc=>{gridStyle(doc,id);for(const n of Object.values(doc.nodes))if(n.gridStyleId===id)detachGridStyle(doc,n);delete doc.styles[id];});}
  publishGridStyle(id:string,published:boolean){this.commit(doc=>{const s=gridStyle(doc,id);if(s.library)throw new Error('共享样式需在源文件发布');s.published=published;});}
  detachGridLibrary(id:string){this.commit(doc=>{const s=gridStyle(doc,id);delete s.library;delete s.published;});}
  importGridLibrary(source:DesignDocument,fileId:string,version:number,selected?:string[]){let result={ids:[] as string[],detached:0};this.commit(doc=>{result=importGridStyles(doc,source,fileId,version,newId,selected);},false);return result;}
  private withoutConnectors=new WeakSet<DesignDocument>();
  private featureCache=new WeakMap<DesignDocument,ReturnType<typeof sceneFeatures>>();
  private features(){const doc=this.store.getSnapshot();let value=this.featureCache.get(doc);if(!value){value=sceneFeatures(doc);this.featureCache.set(doc,value);}return value;}
  private plainScene(){return !Object.values(this.features()).some(Boolean);}
  commit(change:(doc:DesignDocument)=>void,capture=true,touched?:string[],verify?:(doc:DesignDocument)=>void){
    if(touched?.length&&this.plainScene()){this.store.executeTouched(touched,doc=>{doc.schemaVersion=3;change(doc);});return;}
    this.store.execute(doc=>{
    doc.schemaVersion=3;change(doc);
    // Large files spend most of a commit in full-document normalization. Skip the
    // passes whose input features are absent, and share one before-snapshot lookup.
    const features=sceneFeatures(doc),before=this.store.getSnapshot();
    if(features.variables)materializeVariables(doc);
    if(features.shapes)materializeShapes(doc);
    if(features.masks)cleanMasks(doc);
    const edited=features.layout||features.constraints?editedConstraintAxes(doc,before):new Map();
    // Direct image resizes are user overrides; derive their crop before capturing
    // component overrides. Layout-driven resizes are derived separately below.
    if(features.images)resizeImageCrops(doc,before);
    if(features.components)synchronizeComponents(doc,capture?before:{...doc,nodes:{}},newId);
    if(features.variables)materializeVariables(doc);
    if(features.grids)materializeGridStyles(doc);
    if(features.paintStyles)materializePaintStyles(doc);
    if(features.prototype)cleanPrototype(doc);
    const cropBase=features.images?{nodes:Object.fromEntries(Object.values(doc.nodes).filter(n=>n.imageCrop).map(n=>[n.id,{...n,imageCrop:{...n.imageCrop!}}]))}:{nodes:{}};
    if(features.constraints)applyConstraints(doc,before);
    if(features.layout)resolveLayout(doc,this.measureText?n=>this.measureText!(resolveNode(doc,n.id)):undefined,edited,this.measureWidth?n=>this.measureWidth!(resolveNode(doc,n.id)):undefined);
    if(features.images)resizeImageCrops(doc,cropBase);
    if(features.shapes)materializeShapes(doc);
    if(features.masks)cleanMasks(doc);
    if(features.connectors)refreshConnectors(doc);
    verify?.(doc);
  });}
  connect(page:string,start:{x:number;y:number},end:{x:number;y:number},connector:Connector,container?:string){
    const c=structuredClone(connector),{parent,points}=prepareConnector(this.store.getSnapshot(),page,start,end,c,container);
    const node=makeNode('path',parent);
    initializeConnector(node,c,points);
    return this.add(node);
  }
  reconnect(id:string,end:'start'|'end',point:{x:number;y:number},port?:ConnectorPort){
    this.commit(d=>{editable(d,[id]);editConnectorEnd(d,id,end,point,port);});
  }
  convertLineToConnector(id:string){
    this.commit(doc=>{
      editable(doc,[id]);
      const n=doc.nodes[id];
      if(n.type!=='line'||!n.width)throw new Error('请选择有长度的直线或箭头');
      const matrix=localMatrix(n),name=n.name,strokes=n.paint.strokes;
      n.type='path';
      initializeConnector(n,{routing:'straight'},[transformPoint(matrix,{x:0,y:0}),transformPoint(matrix,{x:n.width,y:0})]);
      n.name=name;
      if(strokes?.length)n.paint.strokes=strokes;
    });
  }
  configureConnector(id:string,connector?:Connector){
    this.commit(d=>{editable(d,[id]);const n=d.nodes[id];if(!n?.connector)throw new Error('请选择连接线');
     if(connector)n.connector=structuredClone(connector);else delete n.connector;});
  }
  detachVariableCollection(id:string){this.commit(doc=>{const col=doc.variables?.collections?.[id];if(!col)throw new Error('集合不存在');delete col.library;for(const v of Object.values(doc.variables!.items))if(v.collectionId===id)delete v.library;});}
  exportAlias(id:string,value:string){
    const name=value.trim();
    if(name.length>120||/[\\/\u0000-\u001f]/.test(name))throw new Error('请填写合法的交付文件名');
    this.commit(doc=>{
      const [key]=editable(doc,[id]);if(!key)throw new Error('未找到切图图层');
      if(name)doc.nodes[key].exportAlias=name;else delete doc.nodes[key].exportAlias;
    });
  }
  exportSettings(ids:string[],rules:ExportSetting[]){this.commit(doc=>{for(const id of topLevelSelection(doc,ids))doc.nodes[id].exportSettings=structuredClone(rules);});}
  developmentStatus(ids:string[],status?:DevelopmentStatus){this.developmentDetails(ids,{status:status||null});}
  developmentDetails(ids:string[],patch:DevelopmentUpdate){this.store.execute(doc=>{
    const unique=[...new Set(ids)];if(!unique.length||unique.some(id=>!['frame','group'].includes(doc.nodes[id]?.type)))throw new Error('请选择画板或容器设置交付信息');
    if(unique.some(id=>isLocked(doc,id)))throw new Error('请先解锁容器或父图层');doc.schemaVersion=3;
    for(const id of unique){const n=doc.nodes[id];
      if('status' in patch){if(patch.status)n.developmentStatus=patch.status;else delete n.developmentStatus;}
      if('assigneeId' in patch){if(patch.assigneeId)n.developmentAssignee=patch.assigneeId;else delete n.developmentAssignee;}
      if('dueDate' in patch){if(patch.dueDate)n.developmentDueDate=patch.dueDate;else delete n.developmentDueDate;}
      if('status' in patch||patch.confirm){if(n.developmentStatus==='ready'||n.developmentStatus==='done')n.developmentRevision=crypto.randomUUID();else delete n.developmentRevision;}
    }
  });}
  createSlice(pageId:string,bounds:Bounds){const id=newId('slice');this.commit(doc=>{if(!doc.pages.some(p=>p.id===pageId))throw new Error('页面不存在');doc.slices??={};doc.slices[id]={id,pageId,name:`切图 ${Object.keys(doc.slices).length+1}`,...bounds,exportSettings:[{scale:1,suffix:'',format:'PNG'}]};});return id;}
  updateSlice(id:string,patch:Partial<Omit<DesignSlice,'id'|'pageId'>>){this.commit(doc=>{const slice=doc.slices?.[id];if(!slice)throw new Error('切图不存在');Object.assign(slice,structuredClone(patch));});}
  removeSlice(id:string){this.commit(doc=>{if(doc.slices)delete doc.slices[id];});}
  setShape(id:string,shape:ParametricShape|undefined){this.commit(doc=>{editable(doc,[id]);const n=doc.nodes[id];if(n.type!=='path'||n.boolean)throw new Error('请选择多边形或星形');if(shape)n.shape=structuredClone(shape);else delete n.shape;});}
  setEllipseArc(id:string,arc:EllipseArc|undefined){this.commit(doc=>{
    editable(doc,[id]);const n=doc.nodes[id];if(n?.type!=='ellipse')throw new Error('请选择椭圆');
    if(arc){n.ellipseArc=structuredClone(arc);if(arc.mode==='arc'&&!strokeLayers(n.paint).some(s=>s.visible&&s.width>0)){
      const color=fillLayers(n.paint).find(f=>f.visible&&f.type==='solid');const stroke={color:color?.type==='solid'?color.color:'#3D3D3DFF',width:2,visible:true,cap:'round' as const};
      delete n.strokeStyleId;
      n.paint={...n.paint,strokes:[...(n.paint.strokes||[]),stroke],stroke:stroke.color,strokeWidth:stroke.width};
    }}else delete n.ellipseArc;
  });}
  ellipseToPath(id:string){this.commit(doc=>{
    editable(doc,[id]);const n=doc.nodes[id];if(n?.type!=='ellipse')throw new Error('请选择椭圆');
    const arc=n.ellipseArc||defaultEllipseArc();if(!arc.sweep)throw new Error('请先设置非零的扫过角');
    n.path=ellipseArcPath(n.width,n.height,arc);n.type='path';delete n.ellipseArc;
    if(arc.mode==='arc'){n.paint.fill='#00000000';n.paint.fills=[];}
    // Glass uses a closed primitive optical map; preserve its blur on conversion.
    if(n.paint.effects?.some(e=>e.type==='glass'))delete n.effectStyleId;
    if(n.paint.effects)n.paint.effects=n.paint.effects.map(e=>e.type==='glass'?{type:'backgroundBlur',visible:e.visible,blur:e.blur,saturation:1}:e);
  });}
  add(node:DesignNode){this.addMany([node]);return node.id;}
  /** One history/cloud commit for a plugin run: creates, deletes and updates are atomic. */
  applyPluginOperations(operations:{add:DesignNode[];details?:PluginChanges;layerBudget?:number;detached?:ReadonlySet<string>;moves?:ReadonlyMap<string,{parentId:string;index:number}>;order?:{id:string;index:number}[];remove:string[];updates:{id:string;changes:Parameters<DesignerCommands['patch']>[1]&{fillRule?:'evenodd'|'nonzero'}}[];styles?:{create:{id:string;nodeId:string;name:string;kind:'color'|'text'}[];apply:{ids:string[];kind:'color'|'text';styleId:string}[]};variables?:{id:string;value:DesignVariable}[];collections?:{id:string;value:VariableCollection}[];modes?:{collectionId:string;mode:string;create:boolean}[];binds?:{ids:string[];field:VariableField;id?:string}[]}){
    this.commit(doc=>{
      for(const node of operations.add){
        const page=doc.pages.find(item=>item.id===node.parentId);
        if(!page&&!doc.nodes[node.parentId])throw new Error('目标容器不存在');
        if(!page&&isLocked(doc,node.parentId))throw new Error('目标容器已锁定');
        if(doc.nodes[node.id])throw new Error('图层标识已存在');
        doc.nodes[node.id]=structuredClone(node);
        (page?page.children:childrenOf(doc,node.parentId)).push(node.id);
      }
      for(const id of operations.detached||[]){
        editable(doc,[id]);delete doc.nodes[id].instance;
      }
      // A plugin may append existing layers between newly created children.
      // Replay each insertion at its original position after staging new nodes.
      for(const [id,{parentId,index}] of operations.moves||[]){
        editable(doc,[id]);
        if(!doc.nodes[parentId]||isLocked(doc,parentId)||id===parentId||isDescendant(doc,parentId,id))throw Error('插件目标容器无效');
        unlink(doc,id);
        doc.nodes[id].parentId=parentId;
        const children=doc.nodes[parentId].children;
        if(index>children.length)throw Error('图层顺序超出容器范围');
        children.splice(index,0,id);
      }
      for(const {id,index} of operations.order||[]){
        editable(doc,[id]);
        const list=childrenOf(doc,doc.nodes[id].parentId);
        if(index>list.length)throw Error('图层顺序超出容器范围');
        unlink(doc,id);list.splice(index,0,id);
      }
      if(operations.remove.length){
        editable(doc,operations.remove);
        for(const id of operations.remove){if(!doc.nodes[id])continue;unlink(doc,id);removeTree(doc,id);}
      }
      this.patchNodes(doc,operations.updates.map(({id,changes:{fillRule,...changes}})=>{
        if(fillRule){
          const path=doc.nodes[id]?.path;
          if(!path||path.regions?.length)throw Error('请选择普通矢量路径');
          path.fillRule=fillRule;
        }
        return {id,changes};
      }));
      const created=new Set(operations.add.map(n=>n.id));
      for(const {id,changes} of operations.updates){
        const n=doc.nodes[id];
        if(n.shape&&changes.paint)n.shape.cornerRadius=changes.paint.radius;
        if(created.has(id))preservePlacementEdits(n,changes);
      }
      if(operations.details)applyPluginDetails(doc,operations.details,created,()=>newId('text'));
      for(const style of operations.styles?.create||[]){
        if(doc.styles[style.id])throw new Error('样式标识已存在');
        editable(doc,[style.nodeId]);const node=resolveNode(doc,style.nodeId);
        if(style.kind==='text'){if(!node.text)throw new Error('文字样式只能从文本图层保存');const {content:_,runs:__,...value}=node.text;doc.styles[style.id]={name:style.name,kind:'text',value};}
        else doc.styles[style.id]={name:style.name,kind:'color',value:node.text?.color||node.paint.fill};
        applyStyleToNode(doc,style.nodeId,style.kind,style.id);
      }
      for(const apply of operations.styles?.apply||[]){
        if(doc.styles[apply.styleId]?.kind!==apply.kind)throw new Error('样式类型不匹配');
        for(const id of editable(doc,apply.ids))applyStyleToNode(doc,id,apply.kind,apply.styleId);
      }
      for(const collection of operations.collections||[])setCollection(doc,collection.id,collection.value);
      for(const variable of operations.variables||[])setVariableDefinition(doc,variable.id,variable.value);
      for(const mode of operations.modes||[])changeVariableMode(doc,mode.mode,mode.create,mode.collectionId);
      for(const bind of operations.binds||[])for(const key of editable(doc,bind.ids)){
        const node=doc.nodes[key];
        if(bind.id){
          if(bind.field==='fill'||bind.field==='textColor')delete node.colorStyleId;
          if(bind.field==='stroke'||bind.field==='strokeWidth')delete node.strokeStyleId;
          if(['fontFamily','fontSize','textColor','lineHeight','letterSpacing','paragraphSpacing'].includes(bind.field)&&node.textStyleId){node.text=resolveNode(doc,key).text;delete node.textStyleId;}
          node.variableBindings??={};node.variableBindings[bind.field]=bind.id;
        }else if(node.variableBindings)delete node.variableBindings[bind.field];
      }
    },true,undefined,doc=>{
      if(operations.layerBudget!==undefined){
        const before=this.store.getSnapshot();
        if(Object.keys(doc.nodes).filter(id=>!before.nodes[id]).length>operations.layerBudget)throw Error('插件生成图层超过限制');
      }
      assertDocument(doc);
    });
  }
  addMany(nodes:DesignNode[]){this.commit(doc=>{for(const node of nodes){if(isLocked(doc,node.parentId))throw new Error('目标容器已锁定');if(doc.nodes[node.id])throw new Error('图层标识已存在');doc.nodes[node.id]=structuredClone(node);childrenOf(doc,node.parentId).push(node.id);}});return nodes.map(n=>n.id);}
  cropImage(id:string,crop?:ImageCrop,fit:DesignNode['imageFit']='cover',tile?:[number,number]){
    this.commit(doc=>{
      editable(doc,[id]);const n=doc.nodes[id];if(!n.assetId)throw new Error('请选择带图片的图层');
      if(crop)n.imageCrop=structuredClone(crop);else delete n.imageCrop;
      n.imageFit=fit;
      if(fit==='tile'&&tile)n.imageTile=tile;else delete n.imageTile;
    });
  }
  replaceImage(id:string,assetId:string,size?:{width:number;height:number}){
    this.replaceImages([{id,assetId,size}]);
  }
  /** Validate the entire batch first. A drop/replacement is one undoable operation. */
  replaceImages(items:{id:string;assetId:string;size?:{width:number;height:number}}[]){
    if(!items.length)return;
    const snapshot=this.store.getSnapshot(),targets=new Set<string>();
    for(const {id,assetId,size} of items){
      const n=snapshot.nodes[id];
      if(!n||!assetId||targets.has(id))throw new Error('图片目标已失效或重复');
      if(size&&!(size.width>0&&size.height>0))throw new Error('图片尺寸无效');
      targets.add(id);editable(snapshot,[id]);
      if(n.type!=='image'&&!n.assetId&&!canFillImage(n))throw new Error('请选择可填充的图形或图片');
      if(instanceRoot(snapshot,id))throw new Error('请先分离组件实例，再替换图片');
    }
    this.commit(doc=>{
      for(const {id,assetId,size} of items){
        const n=doc.nodes[id],crop=n.imageCrop;
        n.assetId=assetId;n.imageFit??='cover';
        if(crop&&size&&n.width>0&&n.height>0){
          // Carry the focal point and relative zoom into an image of a different aspect ratio.
          const aspect=n.width/n.height*crop.height/crop.width;
          const zoom=coverCrop(aspect,1,n.width,n.height).width/crop.width;
          n.imageCrop=zoomCrop(coverCrop(size.width,size.height,n.width,n.height),zoom,
            {x:crop.x+crop.width/2,y:crop.y+crop.height/2});
        }else delete n.imageCrop;
        if(n.imageFit==='tile'&&size&&!n.imageTile)n.imageTile=imageTileSize(size.width,size.height);
      }
    });
  }
  removeImageFill(id:string){
    this.commit(doc=>{
      editable(doc,[id]);const n=doc.nodes[id];
      if(n.type==='image'||!n.assetId||instanceRoot(doc,id))throw new Error('不能移除此图层的图片填充');
      delete n.assetId;delete n.imageFit;delete n.imageCrop;delete n.imageTile;delete n.imageAdjustments;
    });
  }
  adjustImage(id:string,adjustments?:DesignNode['imageAdjustments']){
    this.commit(doc=>{
      editable(doc,[id]);const n=doc.nodes[id];
      if(!n.assetId)throw new Error('该图层没有图片');
      if(adjustments)n.imageAdjustments={...adjustments};else delete n.imageAdjustments;
    });
  }
  createMask(ids:string[],type:LayerMask['type']='vector'){let groupId='';this.commit(doc=>{
    const {roots,parentId}=siblingSelection(doc,ids),siblings=childrenOf(doc,parentId),ordered=siblings.filter(id=>roots.includes(id)),sourceId=ordered.at(-1)!;
    if(type==='vector'&&!vectorMaskSupported(doc.nodes[sourceId]))throw new Error('请将矩形、椭圆或路径放在选区最上层，或使用透明蒙版');
    const at=Math.min(...ordered.map(id=>siblings.indexOf(id))),group=makeNode('group',parentId,unionBounds(ordered.map(id=>nodeBounds(doc.nodes[id]))));
    group.name=type==='vector'?'轮廓蒙版':'透明蒙版';group.mask={type,sourceId};groupId=group.id;
    for(const id of ordered){unlink(doc,id);const n=doc.nodes[id];n.parentId=group.id;n.x-=group.x;n.y-=group.y;}
    group.children=ordered;doc.nodes[group.id]=group;siblings.splice(at,0,group.id);
  });return groupId;}
  setMask(id:string,mask?:LayerMask){this.commit(doc=>{editable(doc,[id]);const n=doc.nodes[id];if(!['frame','group'].includes(n.type))throw new Error('请选择蒙版容器');if(mask){const source=doc.nodes[mask.sourceId];if(source?.parentId!==id)throw new Error('蒙版来源必须是容器的直接子图层');if(mask.type==='vector'&&!vectorMaskSupported(source))throw new Error('轮廓蒙版仅支持矩形、椭圆和路径');n.mask=structuredClone(mask);}else delete n.mask;});}
  patch(ids:string[],input:Partial<Pick<DesignNode,'blendMode'|'name'|'x'|'y'|'width'|'height'|'rotation'|'opacity'|'paint'|'text'|'textAutoHeight'|'textAutoWidth'|'textAutoName'|'textAutoLineHeight'|'textList'|'textEllipsis'|'layout'|'layoutItem'|'constraints'|'clipContent'|'imageFit'|'constrainProportions'>>){
    this.patchMany(topLevelSelection(this.store.getSnapshot(),ids).map(id=>({id,changes:input})));
  }
  private patchNodes(doc:DesignDocument,updates:{id:string;changes:Parameters<DesignerCommands['patch']>[1]}[]){
    for(const {id,changes:input} of updates){
      editable(doc,[id]);
      const n=doc.nodes[id],patch={...proportionalSize(n,input)};
      if(n.text){
        if(input.name!==undefined&&n.textAutoName)patch.textAutoName=false;
        if(patch.text){
          if(input.name===undefined&&n.textAutoName&&patch.text.content!==n.text.content&&!instanceRoot(doc,id))patch.name=textLayerName(patch.text.content);
          if(input.textAutoLineHeight===undefined&&n.textAutoLineHeight&&patch.text.lineHeight!==n.text.lineHeight&&!n.textStyleId&&!n.variableBindings?.lineHeight)patch.textAutoLineHeight=false;
          if(input.textAutoLineHeight===true||
             (n.textAutoLineHeight&&patch.textAutoLineHeight!==false&&!n.textStyleId&&!n.variableBindings?.lineHeight&&patch.text.fontSize!==n.text.fontSize)){
            patch.text={...patch.text,lineHeight:automaticLineHeight(patch.text.fontSize)};
          }
        }
      }
      applyManualSizing(doc,n,patch);
      if(n.text&&(patch.textAutoWidth||patch.textAutoHeight)&&n.textEllipsis)patch.textEllipsis=false;
      const styled=(n.textStyleId||n.colorStyleId)?resolveNode(doc,id):undefined;
      if(patch.paint&&n.effectStyleId&&!sameSceneValue(n.paint.effects,patch.paint.effects))delete n.effectStyleId;
      if(patch.paint&&n.strokeStyleId&&(n.paint.stroke!==patch.paint.stroke||n.paint.strokeWidth!==patch.paint.strokeWidth||
         !sameSceneValue(n.paint.strokes,patch.paint.strokes)))delete n.strokeStyleId;
      if(patch.paint&&n.colorStyleId&&!n.text&&styled){
        const a=styled.paint,b=patch.paint;
        if(a.fill!==b.fill||JSON.stringify(a.fills?.[0])!==JSON.stringify(b.fills?.[0]))delete n.colorStyleId;
      }
      if(patch.text&&styled?.text){
        if(styled.text.color!==patch.text.color)delete n.colorStyleId;
        const style=n.textStyleId&&doc.styles[n.textStyleId];
        if(style&&style.kind==='text'&&Object.keys(style.value).some(key=>{
          const k=key as keyof typeof patch.text;
          return styled.text![k]!==patch.text![k];
        }))delete n.textStyleId;
      }
      unbindPatched(n,patch);
      if(n.type==='group'&&(patch.width!==undefined||patch.height!==undefined)){
        const scale=patch.width!==undefined?patch.width/Math.max(n.width,.001):patch.height!/Math.max(n.height,.001);
        if(scale<=0)throw new Error('组合尺寸必须大于 0');scaleTree(doc,id,scale,false);
      }
      resizeBoolean(n,patch.width??n.width,patch.height??n.height);
      if(n.path)scalePath(n.path,patch.width===undefined?1:patch.width/Math.max(n.width,.000001),patch.height===undefined?1:patch.height/Math.max(n.height,.000001));
      const {width,height,...rest}=patch;Object.assign(n,structuredClone(rest));
      if(n.type!=='group'){if(width!==undefined)n.width=width;if(height!==undefined)n.height=n.type==='line'?0:height;}
      n.rotation=angle(n.rotation);
    }
  }
  patchMany(updates:{id:string;changes:Parameters<DesignerCommands['patch']>[1]}[]){
    if(!updates.length)return;
    const doc=this.store.getSnapshot(),keys=new Set(updates.flatMap(update=>Object.keys(update.changes)));
    // Appearance-only edits cannot change layout, components or normalization output.
    // Geometry is also local for free-layout leaves; unrelated layout/component
    // features elsewhere in the document must not force a full clone/pass.
    const geometry=[...keys].every(key=>plainPatchKeys.has(key))&&updates.every(update=>localGeometry(doc,update.id,new Set(Object.keys(update.changes))));
    const fast=([...keys].every(key=>fastPatchKeys.has(key))||geometry)&&updates.every(update=>!insideComponent(doc,update.id));
    // Free text and simple groups only affect the immediate siblings. Keep
    // the full pass for auto layout, constraints, bindings and components.
    const localText=keys.has('text')&&[...keys].every(k=>k==='text'||k==='x'||k==='y')&&updates.every(({id})=>{
      const n=doc.nodes[id];
      return n?.type==='text'&&!n.constraints&&!n.variableBindings&&!n.children.length&&
        !insideComponent(doc,id)&&localGeometry(doc,id,keys);
    });
    const touched=new Set(updates.map(u=>u.id)),groups=new Set<string>();
    let local=fast||localText;
    const moves=localText||[...keys].some(k=>!fastPatchKeys.has(k));
    // A resized leaf may be a terminal or an obstacle. Route using final layout
    // and record all changed paths in the same undo/remote operation.
    if(local&&moves&&!this.withoutConnectors.has(doc)&&this.features().connectors)local=false;
    if(local&&moves)for(const {id} of updates){
      const parent=doc.nodes[doc.nodes[id]?.parentId];
      if(parent?.type!=='group')continue;
      const outer=doc.nodes[parent.parentId];
      if(parent.mask||parent.rotation||parent.constraints||outer?.type==='group'||outer?.mask||
         (outer?.layout&&outer.layout.mode!=='none')){local=false;break;}
      groups.add(parent.id);touched.add(parent.id);
      parent.children.forEach(k=>touched.add(k));
    }
    if(local){
      this.store.patchExisting(touched,draft=>{
        this.patchNodes(draft,updates);
        if(localText)for(const {id} of updates){
          const n=draft.nodes[id];
          const set=(key:'width'|'height',value:number)=>{
            if(!Number.isFinite(value))throw new Error('布局尺寸无效');
            if(Math.abs(n[key]-value)>=.00001)n[key]=value;
          };
          if(this.measureWidth&&n.textAutoWidth)set('width',Math.max(.01,this.measureWidth(resolveNode(draft,id))));
          if(this.measureText&&(n.textAutoWidth||n.textAutoHeight))set('height',this.measureText(resolveNode(draft,id)));
        }
        for(const id of groups){
          const g=draft.nodes[id],b=unionBounds(g.children.map(key=>nodeBounds(draft.nodes[key])));
          g.x+=b.x;g.y+=b.y;g.width=b.width;g.height=b.height;
          for(const key of g.children){draft.nodes[key].x-=b.x;draft.nodes[key].y-=b.y;}
        }
      });
      // patchNodes never adds/removes nodes or links. Reuse a negative result.
      if(moves)this.withoutConnectors.add(this.store.getSnapshot());
      return;
    }
    this.commit(doc=>this.patchNodes(doc,updates));
  }
  arrange(ids:string[],action:ArrangementAction){
    this.commit(doc=>{
      const plan=(action.kind==='tidy'?arrangementSelection:smartArrangement)(doc,ids);if(!plan)throw new Error('请选择同一自由布局容器内至少三个可编辑图层');
      for(const update of arrangementUpdates(plan,action)){const n=doc.nodes[update.id];n.x=update.x;n.y=update.y;}
    });
  }
  replaceFonts(replacements:Record<string,string>){this.commit(doc=>{
    const changes=new Map(Object.entries(replacements).filter(([from,to])=>from!==to));
    for(const value of changes.values())if(!value.trim()||value.length>120||/[\x00-\x1f]/.test(value))throw new Error('替换字体名称无效');
    for(const [family,ids] of documentFonts(doc)){
      if(!changes.has(family))continue;
      for(const id of ids){
        if(isLocked(doc,id))throw new Error('部分文字图层已锁定，请解锁后再替换字体');
        const n=doc.nodes[id];
        if(n.variableBindings?.fontFamily&&n.text?.fontFamily===family)
          throw new Error('「'+n.name+'」的字体已绑定变量，请先修改字体变量或解除绑定');
      }
    }
    const replace=(t:{fontFamily?:string})=>{
      if(t.fontFamily&&changes.has(t.fontFamily))t.fontFamily=changes.get(t.fontFamily)!;
    };
    for(const style of Object.values(doc.styles))if(style.kind==='text'&&changes.has(style.value.fontFamily)){
      if(style.library)throw new Error('「'+style.name+'」来自共享库，请在源文件修改或先转为本地样式');
      replace(style.value);
    }
    for(const n of Object.values(doc.nodes))if(n.text){replace(n.text);n.text.runs?.forEach(r=>replace(r.style));}
    // Masters and their instances are changed together. Do not convert an
    // inherited family into a new local override on every instance.
  },false);}
  renameMany(ids:string[],options:RenameOptions,expected?:Record<string,string>){this.commit(doc=>{
    if(ids.some(id=>!doc.nodes[id]||expected&&expected[id]!==doc.nodes[id].name))throw new Error('图层名称已变化，请重新打开重命名');
    const preview=renamePreview(doc,ids,options),error=preview.find(item=>item.error);if(error)throw new Error(error.error);
    for(const item of preview){
      const n=doc.nodes[item.id];if(n.name!==item.name&&n.textAutoName)n.textAutoName=false;
      n.name=item.name;
    }
  });}
  resizeNudge(ids:string[],width:number,height:number){
    if(!Number.isFinite(width)||!Number.isFinite(height))throw new Error('尺寸增量无效');
    const doc=this.store.getSnapshot(),roots=editable(doc,ids);
    const updates=roots.map(id=>{const n=doc.nodes[id];
      let size=proportionalSize(n,{...(width?{width:Math.max(.01,n.width+width)}:{}),...(height&&n.type!=='line'?{height:Math.max(.01,n.height+height)}:{})});
      if(n.type==='group'&&size.height!==undefined&&size.width===undefined)size={width:n.width*size.height/Math.max(n.height,.001),height:size.height};
      return {id,x:n.x,y:n.y,...size};
    });if(updates.length)this.geometry(updates);
  }
  rotateSelection(ids:string[],degrees:number,pivot?:{x:number;y:number}){
    if(!Number.isFinite(degrees))throw new Error('旋转角度无效');
    this.commit(doc=>{const roots=editable(doc,ids);if(!roots.length)return;
      if(roots.some(id=>autoLayoutParent(doc,id)))throw new Error('请先将图层改为绝对定位，或旋转整个自动布局容器');
      const box=unionBounds(roots.map(id=>nodeBounds(doc.nodes[id],worldMatrix(doc,id)))),p=pivot||{x:box.x+box.width/2,y:box.y+box.height/2};
      const a=degrees*Math.PI/180,c=Math.cos(a),s=Math.sin(a),rotation:[number,number,number,number,number,number]=[c,s,-s,c,p.x-c*p.x+s*p.y,p.y-s*p.x-c*p.y];
      const poses=roots.map(id=>({id,m:multiply(invert(worldMatrix(doc,doc.nodes[id].parentId)),multiply(rotation,worldMatrix(doc,id)))}));
      for(const {id,m}of poses)setNodeMatrix(doc.nodes[id],m);
    },true,ids);
  }
  setFlowSizing(id:string,axis:'width'|'height',mode:FlowSizing){
    this.commit(doc=>{editable(doc,[id]);setFlowSizing(doc,id,axis,mode);});
  }
  geometry(updates:{id:string;x:number;y:number;width?:number;height?:number;rotation?:number}[]){
    this.commit(doc=>{editable(doc,updates.map(n=>n.id));const flow=updates.every(n=>n.width===undefined&&n.height===undefined&&n.rotation===undefined)?reorderLayoutDrag(doc,updates):new Set<string>();for(const update of updates){
      const n=doc.nodes[update.id];
      applyManualSizing(doc,n,update);
      unbindPatched(n,{...(update.width!==undefined&&Math.abs(update.width-n.width)>.00001?{width:update.width}:{}),...(update.height!==undefined&&Math.abs(update.height-n.height)>.00001?{height:update.height}:{})});
      if(n.type==='group'&&update.width!==undefined)scaleTree(doc,n.id,update.width/Math.max(n.width,.001),false);
      resizeBoolean(n,update.width??n.width,update.height??n.height);
      if(n.path)scalePath(n.path,update.width===undefined?1:update.width/Math.max(n.width,.000001),update.height===undefined?1:update.height/Math.max(n.height,.000001));
      if(!flow.has(n.id)){n.x=update.x;n.y=update.y;}
      if(n.type!=='group'){if(update.width!==undefined)n.width=Math.max(0,update.width);if(update.height!==undefined)n.height=n.type==='line'?0:Math.max(0,update.height);}
      if(update.rotation!==undefined)n.rotation=angle(update.rotation);
    }},true,updates.map(update=>update.id));
  }
  /** Duplicate, move and reparent as one history/cloud operation, only on drop. */
  drag(updates:DragGeometry[],options:DragOptions={}){let result:string[]=[];
    this.commit(doc=>{
      const roots=editable(doc,updates.map(n=>n.id)),wanted=new Set(roots),ordered:string[]=[];
      if(roots.length!==updates.length)throw new Error('请勿同时拖动容器和它的子图层');
      const visit=(id:string)=>{if(wanted.has(id))ordered.push(id);else doc.nodes[id].children.forEach(visit);};doc.pages.forEach(p=>p.children.forEach(visit));
      const target=options.parentId;
      if(target){childrenOf(doc,target);if(doc.nodes[target]&&!['frame','group'].includes(doc.nodes[target].type))throw new Error('只能移入画板或组合');
        if(isLocked(doc,target))throw new Error('目标容器已锁定');if(instanceRoot(doc,target))throw new Error('请先分离实例，再移入图层');
        if(roots.some(id=>id===target||isDescendant(doc,target,id)))throw new Error('不能移入自己的子图层');
      }
      for(const id of roots)if(instanceRoot(doc,doc.nodes[id].parentId)&&(options.duplicate||target&&target!==doc.nodes[id].parentId))throw new Error('请先分离实例，再调整内部结构');
      const byId=new Map(updates.map(n=>[n.id,n])),transforms=new Map(ordered.map(id=>[id,droppedTransform(doc,byId.get(id)!,target||doc.nodes[id].parentId)]));
      const source=this.store.getSnapshot();result=options.duplicate?pasteInto(doc,{document:source,roots:ordered},target,true,true):ordered;
      result.forEach((id,i)=>{const n=doc.nodes[id],parent=target||n.parentId,m=transforms.get(ordered[i])!;
        if(n.parentId!==parent){unlink(doc,id);childrenOf(doc,parent).push(id);n.parentId=parent;}
        setNodeMatrix(n,m);
        // Dropping must not inherit pointer sub-pixels from the canvas transform.
        const snapped=pixelAlignedPoint(doc,parent,{x:n.x,y:n.y});n.x=snapped.x;n.y=snapped.y;
      });
      reorderLayoutDrag(doc,result.map(id=>({id,x:doc.nodes[id].x,y:doc.nodes[id].y})));
    });return result;
  }
  scaleGeometry(updates:ScaledGeometry[]){
    this.commit(doc=>{
      const roots=editable(doc,updates.map(n=>n.id));
      if(roots.length!==updates.length)throw new Error('请勿同时缩放容器和它的子图层');
      for(const update of updates){
        const n=doc.nodes[update.id],layout=doc.nodes[n.parentId]?.layout;
        if(layout&&layout.mode!=='none')throw new Error('请缩放整个自动布局画板，或先将所在容器改为自由布局');
        if(!Number.isFinite(update.scale)||update.scale<=0)throw new Error('缩放比例必须大于 0');
        n.x=update.x;n.y=update.y;if(update.rotation!==undefined)n.rotation=angle(update.rotation);scaleTree(doc,n.id,update.scale,false);
      }
    });
  }
  scale(ids:string[],factor:number){
    const doc=this.store.getSnapshot(),roots=editable(doc,ids);
    const bounds=unionBounds(roots.map(id=>nodeBounds(doc.nodes[id],worldMatrix(doc,id))));
    this.scaleGeometry(roots.map(id=>{
      const origin=transformPoint(worldMatrix(doc,doc.nodes[id].parentId),doc.nodes[id]),m=[0,0,0,0,origin.x,origin.y],p=transformPoint(invert(worldMatrix(doc,doc.nodes[id].parentId)),{x:bounds.x+(m[4]-bounds.x)*factor,y:bounds.y+(m[5]-bounds.y)*factor});
      return {id,...p,scale:factor};
    }));
  }
  prototypePosition(id:string,value:DesignNode['prototypePosition']){this.commit(doc=>{editable(doc,[id]);if(value)doc.nodes[id].prototypePosition=structuredClone(value);else delete doc.nodes[id].prototypePosition;});}
  prototypeScroll(id:string,value:DesignNode['prototypeScroll']){this.commit(doc=>{editable(doc,[id]);const n=doc.nodes[id];if(n.type!=='frame')throw new Error('请选择画板');if(value)n.prototypeScroll=value;else delete n.prototypeScroll;});}
  prototypeStart(id:string){this.commit(doc=>{doc.prototype={startFrameId:id};});}
  interactions(id:string,items:PrototypeInteraction[]){this.commit(doc=>{if(isLocked(doc,id))throw new Error('图层已锁定');if(items.length)doc.nodes[id].interactions=structuredClone(items);else delete doc.nodes[id].interactions;});}
  remove(ids:string[]){this.commit(doc=>{for(const id of editable(doc,ids)){unlink(doc,id);removeTree(doc,id);}});}
  toggle(id:string,field:'visible'|'locked'){this.commit(doc=>{
    const n=doc.nodes[id];if(!n)return;if(isLocked(doc,n.parentId))throw new Error('父图层已锁定');
    if(field==='visible'&&n.locked)throw new Error('请先解锁图层');n[field]=!n[field];
  });}
  lock(ids:string[]){this.commit(doc=>{for(const id of editable(doc,ids))doc.nodes[id].locked=true;});}
  reorder(ids:string[],direction:'front'|'back'|'up'|'down'){
    this.commit(doc=>{const roots=editable(doc,ids),selected=new Set(roots),parents=new Set(roots.map(id=>doc.nodes[id].parentId));
      for(const parent of parents){const list=childrenOf(doc,parent);
        if(direction==='front'||direction==='back'){const yes=list.filter(id=>selected.has(id)),no=list.filter(id=>!selected.has(id));list.splice(0,list.length,...(direction==='front'?[...no,...yes]:[...yes,...no]));}
        else if(direction==='up'){for(let i=list.length-2;i>=0;i--)if(selected.has(list[i])&&!selected.has(list[i+1]))[list[i],list[i+1]]=[list[i+1],list[i]];}
        else{for(let i=1;i<list.length;i++)if(selected.has(list[i])&&!selected.has(list[i-1]))[list[i],list[i-1]]=[list[i-1],list[i]];}
      }
    });
  }
  group(ids:string[]){let groupId='';this.commit(doc=>{
    const {roots,parentId}=siblingSelection(doc,ids),siblings=childrenOf(doc,parentId);
    const ordered=siblings.filter(id=>roots.includes(id));const at=Math.min(...ordered.map(id=>siblings.indexOf(id)));
    const group=makeNode('group',parentId,unionBounds(ordered.map(id=>nodeBounds(doc.nodes[id]))));groupId=group.id;
    for(const id of ordered){unlink(doc,id);const n=doc.nodes[id];n.parentId=group.id;n.x-=group.x;n.y-=group.y;}
    group.children=ordered;doc.nodes[group.id]=group;siblings.splice(at,0,group.id);
  });return groupId;}
  /** Wrap the background and its contiguous enclosed siblings without changing
   * their paint/effect inheritance. Ordinary rectangles remain leaf shapes. */
  containerFromRectangle(id:string){let frameId='';this.commit(doc=>{
    editable(doc,[id]);const rect=doc.nodes[id];
    if(rect.type!=='rect')throw new Error('请选择用作背景的矩形');
    if(instanceRoot(doc,id))throw new Error('请先分离实例，再调整容器结构');
    const {parentId}=siblingSelection(doc,[id],1),siblings=childrenOf(doc,parentId),at=siblings.indexOf(id);
    const relative=invert(localMatrix(rect)),ordered=[id];
    for(const key of siblings.slice(at+1)){
      const n=doc.nodes[key],m=multiply(relative,localMatrix(n));
      const inside=[[0,0],[n.width,0],[0,n.height],[n.width,n.height]].every(([x,y])=>{const p=transformPoint(m,{x,y});return p.x>=-1e-6&&p.y>=-1e-6&&p.x<=rect.width+1e-6&&p.y<=rect.height+1e-6;});
      // Never pull layers through an intervening sibling or out of an instance.
      if(!inside||isLocked(doc,key)||!n.visible)break;
      ordered.push(key);
    }
    const frame=makeNode('frame',parentId,{x:rect.x,y:rect.y,width:rect.width,height:rect.height});frame.rotation=rect.rotation;if(rect.flipX)frame.flipX=true;if(rect.flipY)frame.flipY=true;frame.name=rect.name==='矩形'?'容器':rect.name+' · 容器';frame.paint.fill='#00000000';frame.clipContent=false;frame.layout={...defaultLayout(),padding:[0,0,0,0]};frameId=frame.id;
    if(rect.constraints)frame.constraints=structuredClone(rect.constraints);
    if(rect.layoutItem)frame.layoutItem=structuredClone(rect.layoutItem);
    rect.constraints={horizontal:'stretch',vertical:'stretch'};
    const transforms=new Map(ordered.map(key=>[key,multiply(relative,localMatrix(doc.nodes[key]))]));
    ordered.forEach(key=>unlink(doc,key));doc.nodes[frame.id]=frame;siblings.splice(at,0,frame.id);frame.children=ordered;
    for(const key of ordered){const n=doc.nodes[key],m=transforms.get(key)!;n.parentId=frame.id;setNodeMatrix(n,m);}
  });return frameId;}
  fitVectorContent(id:string,longEdge?:number){
    this.commit(doc=>{
      editable(doc,[id]);
      fitVectorViewport(doc,id,longEdge,(viewport,factor)=>scaleTree(doc,viewport,factor,false));
    });
  }
  ungroupVector(id:string){
    let paths:string[]=[];
    this.commit(doc=>{editable(doc,[id]);paths=releaseVectorPaths(doc,id);});
    return paths;
  }
  ungroup(ids:string[]){const result:string[]=[];this.commit(doc=>{
    for(const id of editable(doc,ids)){const n=doc.nodes[id];if(n.type!=='group'&&n.type!=='frame')continue;if(n.mask||n.instance||n.component)throw new Error('请先解除蒙版或分离组件，再取消编组');
      const siblings=childrenOf(doc,n.parentId),at=siblings.indexOf(id);
      for(const childId of n.children){const child=doc.nodes[childId],m=multiply(localMatrix(n),localMatrix(child));child.parentId=n.parentId;setNodeMatrix(child,m);child.opacity*=n.opacity;child.visible=child.visible&&n.visible;result.push(childId);}
      siblings.splice(at,1,...n.children);delete doc.nodes[id];
    }
  });return result;}
  /** Children are in paint order (bottom to top); beforeId is an insertion anchor in that order. */
  moveLayers(ids:string[],parentId:string,beforeId?:string){this.commit(doc=>{
    const roots=editable(doc,ids),target=doc.nodes[parentId];
    if(target&&!['frame','group'].includes(target.type))throw new Error('只能移入画板或组合');
    if(isLocked(doc,parentId))throw new Error('目标容器已锁定');childrenOf(doc,parentId);
    for(const id of roots)if(id===parentId||isDescendant(doc,parentId,id))throw new Error('不能移入自己的子图层');
    if(beforeId&&(!childrenOf(doc,parentId).includes(beforeId)||roots.includes(beforeId)))throw new Error('拖放位置无效');
    // Capture every world transform before unlinking; maintain the original visual stack order.
    const selected=new Set(roots),ordered:string[]=[];
    const visit=(id:string)=>{if(selected.has(id))ordered.push(id);else doc.nodes[id].children.forEach(visit);};
    doc.pages.forEach(page=>page.children.forEach(visit));
    const transforms=new Map(ordered.map(id=>[id,multiply(invert(worldMatrix(doc,parentId)),worldMatrix(doc,id))]));
    ordered.forEach(id=>unlink(doc,id));
    const siblings=childrenOf(doc,parentId),at=beforeId?siblings.indexOf(beforeId):siblings.length;
    siblings.splice(at,0,...ordered);
    for(const id of ordered){
      const n=doc.nodes[id],relative=transforms.get(id)!;
      n.parentId=parentId;setNodeMatrix(n,relative);
    }
  });}
  reparent(ids:string[],parentId:string){this.moveLayers(ids,parentId);}
  dropLayers(ids:string[],targetId:string,position:'before'|'after'|'inside'){
    const doc=this.store.getSnapshot(),roots=topLevelSelection(doc,ids);
    if(roots.includes(targetId))return;
    if(position==='inside'){this.moveLayers(ids,targetId);return;}
    const target=doc.nodes[targetId];if(!target)throw new Error('目标图层不存在');
    const siblings=childrenOf(doc,target.parentId).filter(id=>!roots.includes(id)),at=siblings.indexOf(targetId);
    // The tree displays reverse paint order: before in the tree means above on the canvas.
    this.moveLayers(ids,target.parentId,position==='after'?targetId:siblings[at+1]);
  }
  capture(ids:string[]):ClipboardScene {const doc=this.store.getSnapshot();return {document:structuredClone(doc),roots:topLevelSelection(doc,ids)};}
  paste(clipboard:ClipboardScene,parentId?:string,inPlace=false){let created:string[]=[];
    this.commit(doc=>{created=pasteInto(doc,clipboard,parentId,inPlace);});return created;
  }
  pasteTransferred(value:TransferredLayers,options:{parentId:string;point?:{x:number;y:number};center?:{x:number;y:number};inPlace?:boolean;replace?:string[]}){let result:string[]=[];
    this.commit(doc=>{
      if(!options.replace?.length){result=transferLayers(doc,value,options,newId);return;}
      for(const targetId of editable(doc,options.replace)){const target=doc.nodes[targetId],siblings=childrenOf(doc,target.parentId),at=siblings.indexOf(targetId),bounds=nodeBounds(target,worldMatrix(doc,targetId));
        if(doc.nodes[target.parentId]?.mask?.sourceId===targetId)throw new Error('请先解除蒙版，再替换蒙版来源');
        const created=transferLayers(doc,value,{parentId:target.parentId,center:{x:bounds.x+bounds.width/2,y:bounds.y+bounds.height/2}},newId);
        created.forEach(key=>unlink(doc,key));siblings.splice(at,1,...created);removeTree(doc,targetId);result.push(...created);
      }
    });return result;
  }
  fillSamples(ids:string[],options:SampleOptions){
    const source=this.store.getSnapshot(),plan=samplePlan(source,ids,options),result=[...plan.roots];
    const original=source.nodes[result[0]],bounds=nodeBounds(original);
    this.commit(doc=>{
      plan.rows.forEach((row,index)=>{
        const mapping=new Map<string,string>();
        if(index){
          const [id]=pasteInto(doc,{document:source,roots:plan.roots},undefined,true,true,mapping);
          const n=doc.nodes[id];n.name=original.name;
          if(!plan.flow){
            n.x+=(index%options.columns)*(bounds.width+options.gap);
            n.y+=Math.floor(index/options.columns)*(bounds.height+options.gap);
          }
          result.push(id);
        }
        this.patchNodes(doc,row.map(item=>{
          const id=mapping.get(item.id)??item.id;
          return {id,changes:{text:editTextContent(doc.nodes[id].text!,item.content)}};
        }));
        // The normal override pass compares existing instances with the previous
        // document. Newly cloned instances have no previous placement to compare.
        if(index){
          const previous=new Map(row.map(item=>[mapping.get(item.id)!,source.nodes[item.id]]));
          for(const id of mapping.values()){
            const instance=doc.nodes[id].instance;if(!instance)continue;
            for(const ref of componentReferences(instance))for(const [key,target] of Object.entries(ref.mapping)){
              const old=previous.get(target),now=doc.nodes[target];
              if(!old||old.text?.content===now.text?.content||ref.swaps?.[key])continue;
              const overrides=ref.overrides[key]??=[];
              recordTextFields(ref,key,old,now,overrides.includes('text')?resolveNode(doc,key):undefined);
              if(!overrides.includes('text'))overrides.push('text');
            }
          }
        }
      });
    });
    return result;
  }
  duplicate(ids:string[]){
    // Same-document duplication keeps the same variable and style references as Alt-drag.
    const document=this.store.getSnapshot(),roots=topLevelSelection(document,ids);
    let created:string[]=[];
    this.commit(doc=>{created=pasteInto(doc,{document,roots},undefined,false,true);});
    return created;
  }
  /** Pointer is in world coordinates. Keep source size and relative spacing. */
  pasteAt(clipboard:ClipboardScene,parentId:string,point:{x:number;y:number}){let created:string[]=[];
    this.commit(doc=>{created=pasteInto(doc,clipboard,parentId,true);if(!created.length)return;
      const b=unionBounds(created.map(id=>nodeBounds(doc.nodes[id],worldMatrix(doc,id))));
      const inverse=invert(worldMatrix(doc,parentId)),dx=point.x-b.x,dy=point.y-b.y;
      for(const id of created){const n=doc.nodes[id];n.x+=inverse[0]*dx+inverse[2]*dy;n.y+=inverse[1]*dx+inverse[3]*dy;}
    });return created;
  }
  /** Replace each target at its original stack slot, centered on its bounds. */
  pasteReplace(clipboard:ClipboardScene,ids:string[]){let result:string[]=[];
    this.commit(doc=>{const roots=editable(doc,ids);if(!clipboard.roots.length||!roots.length)return;
      for(const id of roots){const target=doc.nodes[id],parentId=target.parentId;
        if(instanceRoot(doc,parentId))throw new Error('请先分离实例，再替换内部图层');
        if(doc.nodes[parentId]?.mask?.sourceId===id)throw new Error('请先解除蒙版，再替换蒙版来源');
        const siblings=childrenOf(doc,parentId),at=siblings.indexOf(id),b=nodeBounds(target);
        const copies=pasteInto(doc,clipboard,parentId,true),box=unionBounds(copies.map(key=>nodeBounds(doc.nodes[key])));
        for(const key of copies){const n=doc.nodes[key];n.x+=b.x+b.width/2-box.x-box.width/2;n.y+=b.y+b.height/2-box.y-box.height/2;unlink(doc,key);}
        siblings.splice(at,1,...copies);removeTree(doc,id);result.push(...copies);
      }
    });return result;
  }
  captureProperties(id:string):ClipboardProperties{const n=resolveNode(this.store.getSnapshot(),id),{content:_,runs:__,...text}=n.text||{};return structuredClone({paint:n.paint,opacity:n.opacity,...(n.blendMode?{blendMode:n.blendMode}:{}),...(n.text?{text:text as ClipboardProperties['text']}: {})});}
  pasteProperties(ids:string[],properties:ClipboardProperties){this.commit(doc=>{for(const id of editable(doc,ids)){
    const n=doc.nodes[id];delete n.strokeStyleId;delete n.effectStyleId;n.paint=structuredClone(properties.paint);n.opacity=properties.opacity;if(properties.blendMode)n.blendMode=properties.blendMode;else delete n.blendMode;delete n.colorStyleId;
    const patch:Partial<DesignNode>={paint:n.paint,opacity:n.opacity};
    if(n.text&&properties.text){n.text={...structuredClone(properties.text),content:n.text.content};delete n.textStyleId;patch.text=n.text;}
    const contentBinding=n.variableBindings?.textContent;unbindPatched(n,patch);if(contentBinding){n.variableBindings??={};n.variableBindings.textContent=contentBinding;}
  }});}
  setFlag(ids:string[],field:'visible'|'locked',value:boolean){this.commit(doc=>{for(const id of topLevelSelection(doc,ids)){
    const n=doc.nodes[id];if(isLocked(doc,n.parentId)||field==='visible'&&n.locked)throw new Error('请先解锁图层或其父图层');n[field]=value;
  }});}
  roundGeometry(ids:string[],part:'position'|'size'){
    const doc=this.store.getSnapshot(),roots=editable(doc,ids);
    if(part==='position'&&roots.some(id=>autoLayoutParent(doc,id)))throw new Error('自动布局中的位置由容器排列，请调整容器');
    this.geometry(roots.map(id=>{const n=doc.nodes[id];return part==='position'?{id,x:Math.round(n.x),y:Math.round(n.y)}:{id,x:n.x,y:n.y,width:Math.max(n.width>0?1:0,Math.round(n.width)),height:n.type==='line'?0:Math.max(n.height>0?1:0,Math.round(n.height))};}));
  }
  flip(ids:string[],axis:'x'|'y'){this.commit(doc=>{
    const roots=editable(doc,ids);if(!roots.length)return;
    // Flow layout owns positions. A single child mirrors in its own box.
    const flow=roots.some(id=>autoLayoutParent(doc,id));
    if(flow&&roots.length>1)throw new Error('请翻转整个自动布局容器，或逐个翻转子图层');
    if(roots.length===1){const n=doc.nodes[roots[0]],key=axis==='x'?'flipX':'flipY';n[key]=!n[key];if(!n[key])delete n[key];return;}
    const b=unionBounds(roots.map(id=>nodeBounds(doc.nodes[id],worldMatrix(doc,id)))),reflection:import('./geometry').Matrix=axis==='x'?[-1,0,0,1,2*b.x+b.width,0]:[1,0,0,-1,0,2*b.y+b.height];
    const transforms=roots.map(id=>multiply(invert(worldMatrix(doc,doc.nodes[id].parentId)),multiply(reflection,worldMatrix(doc,id))));
    roots.forEach((id,i)=>{const n=doc.nodes[id];if(axis==='x')n.flipX=!n.flipX;setNodeMatrix(n,transforms[i]);});
  });}
  wrap(ids:string[],autoLayout=false){let result='';this.commit(doc=>{
    const {roots,parentId}=siblingSelection(doc,ids,1);if(instanceRoot(doc,parentId))throw new Error('请先分离实例，再调整内部结构');
    const siblings=childrenOf(doc,parentId),ordered=siblings.filter(id=>roots.includes(id)),at=Math.min(...ordered.map(id=>siblings.indexOf(id)));
    const frame=makeNode('frame',parentId,unionBounds(ordered.map(id=>nodeBounds(doc.nodes[id]))));frame.name=autoLayout?'自动布局':'容器';frame.paint.fill='#00000000';frame.clipContent=false;frame.layout={...defaultLayout(),padding:[0,0,0,0]};
    const single=ordered.length===1&&doc.nodes[ordered[0]],parentLayout=doc.nodes[parentId]?.layout;
    if(autoLayout&&single&&single.type==='text'&&single.visible&&single.layoutItem?.position!=='absolute'&&(!parentLayout||parentLayout.mode==='none')){
      // Inferred padding surrounds the existing text. Its page position stays fixed.
      frame.x-=10;frame.y-=10;frame.width+=20;frame.height+=20;
    }
    for(const id of ordered){const n=doc.nodes[id];unlink(doc,id);n.parentId=frame.id;n.x-=frame.x;n.y-=frame.y;}
    frame.children=ordered;doc.nodes[frame.id]=frame;siblings.splice(at,0,frame.id);result=frame.id;
    if(autoLayout)enableFlow(doc,frame,{...frame.layout,widthMode:'hug',heightMode:'hug'});
  });return result;}
  autoLayout(ids:string[],direction?:'horizontal'|'vertical'){
    const doc=this.store.getSnapshot(),roots=editable(doc,ids);
    const target=roots.length===1?layoutTarget(doc,doc.nodes[roots[0]]):undefined;
    if(target?.type!=='frame')return this.wrap(roots,true);
    const id=target.id;
    if(target.layout&&target.layout.mode!=='none'){
      this.patch([id],{layout:{...target.layout,mode:direction||'none'}});
    }else this.commit(draft=>{
      editable(draft,[id]);
      const frame=draft.nodes[id];
      enableFlow(draft,frame,frame.layout||defaultLayout(),direction);
    });
    return id;
  }
  duplicatePage(id:string){let result='';this.commit(doc=>{const page=doc.pages.find(p=>p.id===id);if(!page)throw new Error('页面不存在');
    result=newId('page');doc.pages.splice(doc.pages.indexOf(page)+1,0,{...structuredClone(page),id:result,name:(page.name+' 副本').slice(0,120),children:[]});
    pasteInto(doc,{document:this.store.getSnapshot(),roots:[...page.children]},result,true,true);
    for(const slice of Object.values(this.store.getSnapshot().slices||{}))if(slice.pageId===id){const key=newId('slice');doc.slices??={};doc.slices[key]={...structuredClone(slice),id:key,pageId:result};}
  });return result;}
  align(ids:string[],mode:'left'|'center'|'right'|'top'|'middle'|'bottom'){
    this.commit(doc=>{const {roots,parentId}=siblingSelection(doc,ids,1),boxes=roots.map(id=>nodeBounds(doc.nodes[id])),parent=doc.nodes[parentId];
      if(roots.length===1&&parent?.type!=='frame')throw new Error('单个图层需要位于画板内，才能对齐父容器');
      const all=roots.length===1?{x:0,y:0,width:parent.width,height:parent.height}:unionBounds(boxes);
      roots.forEach((id,i)=>{const n=doc.nodes[id],b=boxes[i];if(mode==='left')n.x+=all.x-b.x;if(mode==='center')n.x+=all.x+all.width/2-b.x-b.width/2;if(mode==='right')n.x+=all.x+all.width-b.x-b.width;if(mode==='top')n.y+=all.y-b.y;if(mode==='middle')n.y+=all.y+all.height/2-b.y-b.height/2;if(mode==='bottom')n.y+=all.y+all.height-b.y-b.height;});
    },true,ids);
  }
  distribute(ids:string[],axis:'x'|'y'){this.commit(doc=>{
    const {roots}=siblingSelection(doc,ids,3),size=axis==='x'?'width':'height';
    const entries=roots.map(id=>({n:doc.nodes[id],b:nodeBounds(doc.nodes[id])})).sort((a,b)=>a.b[axis]-b.b[axis]);
    const first=entries[0].b,last=entries.at(-1)!.b,gap=(last[axis]+last[size]-first[axis]-entries.reduce((sum,e)=>sum+e.b[size],0))/(entries.length-1);
    let cursor=first[axis];for(const {n,b} of entries){n[axis]+=cursor-b[axis];cursor+=b[size]+gap;}
  },true,ids);}
  nudge(ids:string[],x:number,y:number){this.commit(doc=>{const roots=editable(doc,ids),layouts=new Map<string,string[]>();for(const id of roots){
    const parent=autoLayoutParent(doc,id);if(parent){const group=layouts.get(parent.id)||[];group.push(id);layouts.set(parent.id,group);continue;}
    const n=doc.nodes[id],m=invert(worldMatrix(doc,n.parentId));
    n.x+=m[0]*x+m[2]*y;n.y+=m[1]*x+m[3]*y;
  }for(const [id,group]of layouts)nudgeLayout(doc,doc.nodes[id],group,x,y);},true,ids);}
  createComponent(ids:string[]){let result='';this.commit(doc=>{
    const {roots,parentId}=siblingSelection(doc,ids,1);
    if(roots.some(id=>instanceRoot(doc,doc.nodes[id].parentId)))throw new Error('请先分离实例');
    let ancestor=doc.nodes[parentId];while(ancestor){if(ancestor.component)throw new Error('请在组件外创建主组件，再通过实例嵌入');ancestor=doc.nodes[ancestor.parentId];}
    const check=(id:string)=>{if(doc.nodes[id].component)throw new Error('主组件不能直接嵌套，请插入它的实例');doc.nodes[id].children.forEach(check);};roots.forEach(check);
    if(roots.length===1&&['frame','group'].includes(doc.nodes[roots[0]].type)&&!doc.nodes[roots[0]].instance){doc.nodes[roots[0]].component=true;result=roots[0];return;}
    const siblings=childrenOf(doc,parentId),ordered=siblings.filter(id=>roots.includes(id)),at=Math.min(...ordered.map(id=>siblings.indexOf(id)));
    const main=makeNode('group',parentId,unionBounds(ordered.map(id=>nodeBounds(doc.nodes[id]))));main.name='组件';main.component=true;
    for(const id of ordered){unlink(doc,id);const child=doc.nodes[id];child.parentId=main.id;child.x-=main.x;child.y-=main.y;}
    main.children=ordered;doc.nodes[main.id]=main;siblings.splice(at,0,main.id);result=main.id;
  });return result;}
  placeInstance(mainId:string,pageId:string,point:{x:number;y:number}){
    let id='';
    this.commit(doc=>{
      const {parentId,position,before}=componentPlacement(doc,mainId,pageId,point);
      if(isLocked(doc,parentId))throw new Error('目标容器已锁定');
      id=instantiateComponent(doc,mainId,parentId,newId);
      Object.assign(doc.nodes[id],position);
      const siblings=childrenOf(doc,parentId);
      siblings.splice(before?siblings.indexOf(before):siblings.length,0,id);
    });
    return id;
  }
  insertInstance(mainId:string,parentId:string,click?:{viewport?:Bounds}){
    let id='';
    this.commit(doc=>{
      if(isLocked(doc,parentId))throw new Error('目标容器已锁定');
      id=instantiateComponent(doc,mainId,parentId,newId);
      if(click)Object.assign(doc.nodes[id],componentClickPosition(doc,id,click.viewport));
      childrenOf(doc,parentId).push(id);
    });
    return id;
  }
  detachInstance(id:string){this.commit(doc=>{const root=instanceRoot(doc,id);if(root){editable(doc,[root.id]);delete root.instance;}});}
  resetLayerOverrides(id:string,field?:OverrideField){
    this.commit(doc=>{
      const root=instanceRoot(doc,id);
      if(!root?.instance)throw new Error('请选择实例内的图层');
      editable(doc,[id]);
      for(const ref of componentReferences(root.instance)){
        for(const [source,target] of Object.entries(ref.mapping)){
          if(target!==id||!ref.overrides[source])continue;
          if(!field)delete ref.overrides[source];
          else if(ref.overrides[source].includes(field))resetOverride(doc,ref,source,field);
        }
      }
    },false);
  }
  resetInstance(id:string){this.commit(doc=>{const root=instanceRoot(doc,id);if(root?.instance){editable(doc,[root.id]);root.instance.overrides={};delete root.instance.swaps;}});}
  switchInstance(id:string,mainId:string){this.commit(doc=>{const root=instanceRoot(doc,id);if(root){editable(doc,[root.id]);switchComponent(doc,root,mainId);}});}
  setComponentInfo(id:string,description:string,link:string){
    this.commit(doc=>{
      editable(doc,[id]);
      const n=doc.nodes[id];if(!n?.component||n.library)throw new Error('请编辑本地的主组件');
      const info:NonNullable<DesignNode['componentInfo']>={};
      if(description.trim())info.description=description.trim();
      if(link.trim()){
        const url=documentationURL(link.trim());
        if(!url)throw new Error('请使用不含登录信息的 HTTP 或 HTTPS 文档链接');
        if(url.length>2048)throw new Error('文档链接过长，请缩短链接');
        info.url=url;
      }
      if(info.description||info.url)n.componentInfo=info;else delete n.componentInfo;
    });
  }
  setVariant(id:string,variant:DesignNode['componentVariant']){this.commit(doc=>{editable(doc,[id]);if(!doc.nodes[id]?.component)throw new Error('请选择主组件');if(variant)doc.nodes[id].componentVariant=structuredClone(variant);else delete doc.nodes[id].componentVariant;});}
  setComponentProperties(id:string,properties:NonNullable<DesignNode['componentProperties']>){this.commit(doc=>{editable(doc,[id]);const main=doc.nodes[id];if(!main?.component)throw new Error('请选择主组件');for(const p of properties)if(!isDescendant(doc,p.targetId,id))throw new Error('属性目标必须位于主组件内部');main.componentProperties=structuredClone(properties).map(p=>({...p,name:p.name.trim()}));});}
  exposeInstances(id:string,ids:string[]){this.commit(doc=>{editable(doc,[id]);const main=doc.nodes[id];if(!main?.component)throw new Error('请选择主组件');if(ids.some(key=>!isDescendant(doc,key,id)||!doc.nodes[key]?.instance))throw new Error('只能暴露主组件中的嵌套实例');main.exposedInstances=[...new Set(ids)];});}
  switchBatchVariant(ids:string[],axis:string,value:string){
    this.commit(doc=>{
      const batch=batchInstances(doc,ids);
      const choice=batch?.axes.find(a=>a.key===axis)?.choices.find(c=>c.name===value);
      if(!batch||!choice)throw new Error('所选实例没有共同的变体组合');
      editable(doc,ids);
      batch.roots.forEach((root,i)=>{
        if(root.instance!.componentId!==choice.targets[i])switchComponent(doc,root,choice.targets[i]);
      });
    });
  }
  setBatchProperty(ids:string[],name:string,type:'text'|'boolean'|'instance',value?:string|boolean,group=''){
    this.commit(doc=>{
      const batch=batchInstances(doc,ids);
      const p=batch?.properties.find(p=>p.name===name&&p.type===type&&p.group===group);
      if(!batch||!p)throw new Error('所选实例没有共同的组件属性');
      editable(doc,ids);
      if(p.targets.some(id=>isLocked(doc,id)))throw new Error('请先解锁所选实例内的目标图层');
      if(type==='instance'&&value!==undefined&&!p.choices?.some(c=>c.id===value))throw new Error('请选择同类型的嵌套组件');
      batch.roots.forEach((root,i)=>{
        if(value===undefined)this.clearComponentValue(doc,root.id,p.propertyIds[i],p.paths[i]);
        else this.writeComponentValue(doc,root.id,p.propertyIds[i],value,p.paths[i]);
      });
    },value!==undefined);
  }
  setComponentValue(id:string,propertyId:string,value:string|boolean,path:string[]=[]){
    this.commit(doc=>this.writeComponentValue(doc,id,propertyId,value,path));
  }
  private writeComponentValue(doc:DesignDocument,id:string,propertyId:string,value:string|boolean,path:string[]){
    const root=instanceRoot(doc,id),ref=root?.instance&&editableExposedReference(doc,root.instance,path); if(!root||!ref)throw new Error('请选择组件实例');editable(doc,[root.id]);const p=doc.nodes[ref.componentId].componentProperties?.find(p=>p.id===propertyId),target=p&&doc.nodes[ref.mapping[p.targetId]];if(!p||!target)throw new Error('该属性位于已替换的实例内部，请在当前实例中编辑');
    if(p.type==='instance'){if(typeof value!=='string')throw new Error('请选择组件');switchNestedComponent(doc,root,p.id,value,path);return;}
    if(p.type==='boolean'){if(typeof value!=='boolean')throw new Error('显隐属性必须为开或关');target.visible=value;}
    else {if(typeof value!=='string'||!target.text)throw new Error('请输入文本');target.text={...target.text,content:value};delete target.text.runs;}
    const scope=ref.swaps?.[p.targetId]||ref,key=scope===ref?p.targetId:scope.componentId,fields:NonNullable<DesignNode['instance']>['overrides'][string]=[p.type==='text'?'text':'visible'];
    // Content overrides keep typography linked; detach only the content variable.
    if(p.type==='text'&&target.variableBindings?.textContent){delete target.variableBindings.textContent;fields.push('variableBindings');}
    scope.overrides[key]=[...new Set([...(scope.overrides[key]||[]),...fields])];
  }
  resetComponentValue(id:string,propertyId:string,path:string[]=[]){
    this.commit(doc=>this.clearComponentValue(doc,id,propertyId,path),false);
  }
  private clearComponentValue(doc:DesignDocument,id:string,propertyId:string,path:string[]){
    const root=instanceRoot(doc,id),ref=root?.instance&&editableExposedReference(doc,root.instance,path);if(!root||!ref)return;editable(doc,[root.id]);
    const p=doc.nodes[ref.componentId].componentProperties?.find(p=>p.id===propertyId);if(!p)return;
    if(p.type==='instance'){if(ref.swaps)delete ref.swaps[p.targetId];return;}
    const scopes=[{ref,key:p.targetId}],swap=ref.swaps?.[p.targetId];if(swap)scopes.push({ref:swap,key:swap.componentId});
    for(const {ref:scope,key} of scopes){
      resetOverride(doc,scope,key,p.type==='text'?'text':'visible');
    }
  }
  importDesignResources(source:DesignDocument,fileId:string,version:number,kind:ResourceKind,selected?:string[]){let result={ids:[] as string[],detached:0};this.commit(doc=>{result=importDesignResources(doc,source,fileId,version,kind,newId,selected);},false);return result;}
  publishResource(kind:'styles'|'variables',id:string,published:boolean){this.commit(doc=>{const value=kind==='styles'?doc.styles[id]:doc.variables?.items[id];if(!value)throw new Error('Resource missing');if(value.library)throw new Error('Detach the resource before publishing');value.published=published;});}
  detachResource(kind:'styles'|'variables',id:string){this.commit(doc=>{const value=kind==='styles'?doc.styles[id]:doc.variables?.items[id];if(value){delete value.library;delete value.published;}});}
  insertPrototypeWidget(kind:PrototypeWidget['kind'],parentId:string,point={x:40,y:40}){let created='';this.commit(doc=>{if(doc.nodes[parentId])editable(doc,[parentId]);const large=['form','panel','table','chart','tree'].includes(kind),node=makeNode('frame',parentId,{...point,width:large?360:kind==='button'?120:240,height:large?240:kind==='textarea'?100:kind==='radio'?90:40});node.prototypeWidget=defaultWidget(kind);node.name=node.prototypeWidget.label;node.paint={fill:kind==='button'?'#4263EBFF':'#FFFFFFFF',stroke:'#CBD0DCFF',strokeWidth:['checkbox','switch','slider','radio'].includes(kind)?0:1,radius:6};node.clipContent=true;doc.nodes[node.id]=node;childrenOf(doc,parentId).push(node.id);created=node.id;if(kind==='form'){for(const [i,k] of (['input','checkbox','button'] as const).entries()){const child=makeNode('frame',node.id,{x:16,y:45+i*60,width:k==='button'?120:node.width-32,height:40});child.prototypeWidget=defaultWidget(k);child.paint={fill:k==='button'?'#4263EBFF':'#FFFFFFFF',stroke:'#CBD0DCFF',strokeWidth:k==='checkbox'?0:1,radius:6};child.clipContent=true;if(k==='input'){child.prototypeWidget.label='邮箱';child.prototypeWidget.inputType='email';child.prototypeWidget.required=true;}if(k==='checkbox'){child.prototypeWidget.label='同意条款';child.prototypeWidget.required=true;}if(k==='button'){child.prototypeWidget.label='提交';child.prototypeWidget.buttonAction='submit';}child.name=child.prototypeWidget.label;doc.nodes[child.id]=child;node.children.push(child.id);}}if(kind==='panel')for(let i=0;i<2;i++){const state=makeNode('frame',node.id,{width:node.width,height:node.height});state.name='State '+(i+1);state.paint.fill=i?'#EBF7F1FF':'#EFF2FFFF';node.children.push(state.id);doc.nodes[state.id]=state;}});return created;}
  prototypeWidget(id:string,value:PrototypeWidget|undefined){this.commit(doc=>{editable(doc,[id]);const n=doc.nodes[id];if(n.type!=='frame')throw new Error('Prototype controls require a frame');if(value)n.prototypeWidget=structuredClone(value);else delete n.prototypeWidget;});}
  addPanelState(id:string){let created='';this.commit(doc=>{editable(doc,[id]);const n=doc.nodes[id];if(n.prototypeWidget?.kind!=='panel'||n.children.length>=32)throw new Error('A dynamic panel supports up to 32 states');const child=makeNode('frame',id,{width:n.width,height:n.height});child.name='State '+(n.children.length+1);doc.nodes[child.id]=child;n.children.push(child.id);created=child.id;});return created;}
  applyPaintStyle(ids:string[],kind:PaintStyleKind,styleId?:string){
    this.commit(doc=>{
      const key=paintStyleKeys[kind],style=styleId?doc.styles[styleId]:undefined;
      if(styleId&&style?.kind!==kind)throw new Error('请选择可用的样式');
      for(const id of editable(doc,ids)){
        const n=doc.nodes[id];
        if(styleId){
          if(!acceptsPaintStyle(n,style))throw new Error('图层「'+n.name+'」不支持该样式，或已有变量绑定');
          n[key]=styleId;
        }else{
          materializePaintStyle(doc,n,kind);
          delete n[key];
        }
      }
    });
  }
  savePaintStyle(ids:string[],name:string,kind:PaintStyleKind){
    const id=newId('style');
    this.commit(doc=>{
      const targets=editable(doc,ids),label=name.trim();
      if(!targets.length||!label||label.length>120)throw new Error('请选择图层并输入样式名称');
      const paint=resolveNode(doc,targets[0]).paint;
      const style=doc.styles[id]=kind==='effect'?{name:label,kind,value:paint.effects||[]}:{name:label,kind,value:paint.strokes??(paint.strokeWidth?strokeLayers(paint):[])};
      for(const key of targets){
        const n=doc.nodes[key],p=resolveNode(doc,key).paint;
        if(!style.value.length||!sameSceneValue(style.value,kind==='effect'?p.effects??[]:p.strokes??(p.strokeWidth?strokeLayers(p):[])))throw new Error('请选择外观相同的图层');
        if(!acceptsPaintStyle(n,style))throw new Error('图层「'+n.name+'」不支持该样式，或已有变量绑定');
        n[paintStyleKeys[kind]]=id;
      }
    });
    return id;
  }
  applyDesignStyle(ids:string[],kind:'color'|'text'|PaintStyleKind,styleId?:string){if(kind==='stroke'||kind==='effect')return this.applyPaintStyle(ids,kind,styleId);this.commit(doc=>{for(const id of editable(doc,ids))applyStyleToNode(doc,id,kind,styleId);});}
  saveDesignStyle(nodeId:string,name:string,kind:'color'|'text'|PaintStyleKind){if(kind==='stroke'||kind==='effect')return this.savePaintStyle([nodeId],name,kind);const id=newId('style');this.commit(doc=>{editable(doc,[nodeId]);const n=resolveNode(doc,nodeId);if(kind==='text'){if(!n.text)throw new Error('Select a text layer');const {content,runs,...value}=n.text;doc.styles[id]={name:name.trim(),kind,value};}else doc.styles[id]={name:name.trim(),kind,value:n.text?.color||n.paint.fill};applyStyleToNode(doc,nodeId,kind,id);});return id;}
  deleteDesignStyle(id:string){this.commit(doc=>{
    const style=doc.styles[id];
    if(style?.kind==='effect'||style?.kind==='stroke'){
      const key=paintStyleKeys[style.kind];
      for(const n of Object.values(doc.nodes))if(n[key]===id){
        materializePaintStyle(doc,n,style.kind);
        delete n[key];
      }
    }
    for(const n of Object.values(doc.nodes))if(n.colorStyleId===id||n.textStyleId===id){const resolved=resolveNode(doc,n.id);n.paint=resolved.paint;if(n.text)n.text=resolved.text;if(n.colorStyleId===id)delete n.colorStyleId;if(n.textStyleId===id)delete n.textStyleId;}delete doc.styles[id];});}
  editDesignStyle(id:string,patch:Partial<DesignDocument['styles'][string]>){this.commit(doc=>editDesignStyle(doc,id,patch));}
  replaceLibrary(source:DesignDocument,from:string,to:string,version:number,pageId:string,choices:Record<string,string>){let result={replaced:0,kept:0};this.commit(doc=>{result=replaceLibrary(doc,source,from,to,version,pageId,choices,newId);},false);return result;}
  importLibrary(source:DesignDocument,fileId:string,version:number,pageId:string,selected?:string[]){let roots:string[]=[];this.commit(doc=>{roots=importLibrary(doc,source,fileId,version,pageId,newId,selected);},false);return roots;}
  setVariable(id:string,value:DesignVariable){this.commit(doc=>setVariableDefinition(doc,id,value));}
  removeVariable(id:string){this.commit(doc=>removeVariableDefinition(doc,id));}
  variableMode(mode:string,create=false,collectionId='default'){this.commit(doc=>changeVariableMode(doc,mode,create,collectionId));}
  removeVariableMode(mode:string,collectionId='default'){this.commit(doc=>removeVariableMode(doc,mode,collectionId));}
  setVariableCollection(id:string,value:VariableCollection){this.commit(doc=>setCollection(doc,id,value));}
  removeVariableCollection(id:string){this.commit(doc=>removeCollection(doc,id));}
  moveVariable(id:string,collectionId:string){this.commit(doc=>moveVariable(doc,id,collectionId));}
  containerVariableMode(ids:string[],collectionId:string,mode?:string){this.commit(doc=>{for(const id of editable(doc,ids)){const n=doc.nodes[id];if(mode){n.variableModes??={};n.variableModes[collectionId]=mode;}else delete n.variableModes?.[collectionId];}});}
  bindVariable(ids:string[],field:VariableField,id?:string){this.commit(doc=>{for(const key of editable(doc,ids)){const n=doc.nodes[key];if(id){if(field==='fill'||field==='textColor')delete n.colorStyleId;if(field==='stroke'||field==='strokeWidth')delete n.strokeStyleId;if(['fontFamily','fontSize','textColor','lineHeight','letterSpacing','paragraphSpacing'].includes(field)&&n.textStyleId){n.text=resolveNode(doc,key).text;delete n.textStyleId;}n.variableBindings??={};n.variableBindings[field]=id;}else if(n.variableBindings)delete n.variableBindings[field];}});}
  editPath(id:string,value:VectorPath){this.commit(doc=>{editable(doc,[id]);const n=doc.nodes[id];if(n.type!=='path')throw new Error('请选择路径');if(n.connector)throw new Error('请先将连接线转为普通路径');if(n.boolean)throw new Error('请先转为普通路径，或编辑布尔源图形');delete n.shape;const result=splitVectorIntersections(value);if(value.regions||n.path?.regions||result.intersections||result.duplicates)rebuildVectorRegions(result.path,n.path!,fillLayers(n.paint));const {path,x,y,width,height}=normalizePath(result.path),m=multiply(localMatrix(n),[1,0,0,1,x,y]);Object.assign(n,{path,width,height});setNodeMatrix(n,m);});}
  replaceWithPath(ids:string[],value:VectorPath,operation?:BooleanOperation){let id='';this.commit(doc=>{const {roots,parentId}=siblingSelection(doc,ids),list=childrenOf(doc,parentId),ordered=list.filter(id=>roots.includes(id)),at=list.indexOf(ordered[0]);const {path,...bounds}=normalizePath(value),node=makeNode('path',parentId,bounds);const base=resolveNode(doc,ordered[0]);node.paint=structuredClone(base.paint);
      // A painted vector network may have no layer-wide fill. Preserve its
      // leading face paint on the result and retain all faces on the operand.
      const region=base.path?.regions?.find(r=>r.fills.some(f=>f.visible));
      if(region){
        node.paint.fills=structuredClone(region.fills);
        const first=region.fills.find(f=>f.visible);
        if(first?.type==='solid')node.paint.fill=first.color;
      }
      node.path=path;node.name='布尔运算结果';if(operation)node.boolean={operation,operands:ordered.map(id=>{const p=booleanOperand(resolveNode(doc,id));p.x-=bounds.x;p.y-=bounds.y;return p;})};for(const key of ordered){unlink(doc,key);removeTree(doc,key);}doc.nodes[node.id]=node;list.splice(at,0,node.id);id=node.id;});return id;}
  updateBoolean(id:string,value:EditableBoolean,result:VectorPath){this.commit(doc=>{editable(doc,[id]);const n=doc.nodes[id];if(!n.boolean)throw new Error('请选择布尔结果');const normalized=normalizePath(result),m=multiply(localMatrix(n),[1,0,0,1,normalized.x,normalized.y]);n.boolean=structuredClone(value);for(const p of n.boolean.operands){p.x-=normalized.x;p.y-=normalized.y;}Object.assign(n,{width:normalized.width,height:normalized.height,path:normalized.path});setNodeMatrix(n,m);});}
  flattenBoolean(id:string){this.commit(doc=>{editable(doc,[id]);delete doc.nodes[id].boolean;});}
  releaseBoolean(id:string){const ids:string[]=[];this.commit(doc=>{editable(doc,[id]);const n=doc.nodes[id];if(!n.boolean)throw new Error('请选择布尔结果');const siblings=childrenOf(doc,n.parentId),at=siblings.indexOf(id);for(const p of n.boolean.operands){const child=makeNode(p.type,n.parentId);Object.assign(child,structuredClone(p),{id:child.id});setNodeMatrix(child,multiply(localMatrix(n),localMatrix(child)));doc.nodes[child.id]=child;ids.push(child.id);}siblings.splice(at,1,...ids);delete doc.nodes[id];});return ids;}
  outlineText(items:{id:string;ink:Ink[]}[]){
    this.commit(doc=>{
      const ids=editable(doc,items.map(i=>i.id));
      if(ids.length!==items.length)throw new Error('请选择独立文字图层');
      for(const {id,ink} of items){
        if(instanceRoot(doc,id))throw new Error('请先分离组件实例再转曲');
        replaceTextWithInk(doc,id,ink,()=>newId('path'));
      }
    });
  }
  outlineStroke(id:string,paths:{path:VectorPath;color:string}[]){this.commit(doc=>{editable(doc,[id]);const original=resolveNode(doc,id),group=makeNode('group',original.parentId,original);delete group.connector;delete group.strokeStyleId;delete group.path;delete group.shape;delete group.ellipseArc;delete group.boolean;delete group.variableBindings;group.type='group';group.name=original.name+' · 描边轮廓';group.paint={fill:'#00000000',stroke:'#00000000',strokeWidth:0,radius:0,effects:structuredClone(original.paint.effects)};group.children=[];doc.nodes[id]=group;
    const base=structuredClone(original);delete base.connector;base.id=newId(base.type);base.parentId=id;base.x=base.y=base.rotation=0;delete base.flipX;delete base.flipY;base.opacity=1;base.paint.strokeWidth=0;base.paint.strokes=[];delete base.paint.effects;delete base.effectStyleId;delete base.strokeStyleId;delete base.variableBindings;doc.nodes[base.id]=base;group.children.push(base.id);
    for(const result of paths){const normal=normalizePath(result.path),n=makeNode('path',id,normal);n.path=normal.path;n.paint={fill:result.color,stroke:'#00000000',strokeWidth:0,radius:0};n.name='描边轮廓';doc.nodes[n.id]=n;group.children.push(n.id);}
  });}
  addPage(){const id=newId('page');this.commit(doc=>doc.pages.push({id,name:`页面 ${doc.pages.length+1}`,children:[]}));return id;}
  renamePage(id:string,name:string){this.commit(doc=>{const p=doc.pages.find(p=>p.id===id);if(p)p.name=name.trim()||p.name;});}
  removePage(id:string){this.commit(doc=>{if(doc.pages.length===1)throw new Error('至少保留一个页面');const p=doc.pages.find(p=>p.id===id);if(p)p.children.forEach(child=>removeTree(doc,child));doc.pages=doc.pages.filter(p=>p.id!==id);for(const slice of Object.values(doc.slices||{}))if(slice.pageId===id)delete doc.slices![slice.id];});}
}

function resetOverride(doc:DesignDocument,scope:NonNullable<DesignNode['instance']>,key:string,field:OverrideField){
  scope.overrides[key]=(scope.overrides[key]||[]).filter(f=>f!==field);
  const target=doc.nodes[scope.mapping[key]],source=doc.nodes[key];
  if(field==='text'&&target&&source){
    // Older text-property edits also detached typography. Reset restores that
    // inherited link, while retaining an explicitly chosen alternative style.
    if(!target.textStyleId||target.textStyleId===source.textStyleId)scope.overrides[key]=scope.overrides[key].filter(f=>f!=='textStyleId');
    const bindings={...target.variableBindings};if(source.variableBindings?.textContent)bindings.textContent=source.variableBindings.textContent;else delete bindings.textContent;
    target.variableBindings=Object.keys(bindings).length?bindings:undefined;
    const original=source.variableBindings||{},keys=new Set([...Object.keys(bindings),...Object.keys(original)] as VariableField[]);
    if([...keys].every(k=>bindings[k]===original[k]))scope.overrides[key]=scope.overrides[key].filter(f=>f!=='variableBindings');
  }
  if(!scope.overrides[key].length)delete scope.overrides[key];
}
