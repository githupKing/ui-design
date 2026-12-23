import {componentReferences} from '@design/document';
import {cleanConnectorPorts,assertDocument,cleanPrototype,variableDependencies,variableContext,isVariableAlias,defaultCollectionId,type DesignDocument,type DesignNode} from '@design/document';
import {childrenOf,invert,isLocked,multiply,nodeBounds,setNodeMatrix,topLevelSelection,unionBounds,worldMatrix,type Point} from './geometry';
import {instanceRoot,remapComponents} from './components';

export interface TransferredLayers {document:DesignDocument;roots:string[];dependencies:string[]}
/** A self-contained selection; never put unrelated pages or assets on the clipboard. */
export function captureTransferredLayers(source:DesignDocument,selection:string[]):TransferredLayers{
 const selected=new Set(topLevelSelection(source,selection)),roots:string[]=[],keep=new Set<string>();
 const ordered=(id:string)=>{if(selected.has(id))roots.push(id);else source.nodes[id].children.forEach(ordered);};
 source.pages.forEach(p=>p.children.forEach(ordered));if(!roots.length)throw new Error('请先选择需要复制的图层');
 const collect=(id:string)=>{if(keep.has(id))return;keep.add(id);source.nodes[id].children.forEach(collect);};roots.forEach(collect);
 // Include nested main components and their variant family, without importing unrelated components.
 for(const id of keep){const n=source.nodes[id];if(n.instance){collect(n.instance.componentId);componentReferences(n.instance).slice(1).forEach(s=>collect(s.componentId));}
  for(const p of n.componentProperties||[])p.preferredValues?.forEach(collect);
  if(n.componentVariant)for(const candidate of Object.values(source.nodes))if(candidate.componentVariant?.setId===n.componentVariant.setId)collect(candidate.id);
 }
 const dependencies=[...keep].filter(id=>!selected.has(id)&&!keep.has(source.nodes[id].parentId));
 let pageId='clipboard_page';while(keep.has(pageId))pageId+='_';
 const document:DesignDocument={schemaVersion:3,pages:[{id:pageId,name:'复制的图层',children:[...roots,...dependencies]}],nodes:{},styles:{}};
 const variables=new Set<string>();
 for(const id of keep){const n=structuredClone(source.nodes[id]);document.nodes[id]=n;
  delete n.library;delete n.developmentStatus;delete n.developmentAssignee;delete n.developmentDueDate;delete n.developmentRevision;
  for(const key of [n.colorStyleId,n.textStyleId,n.gridStyleId,n.effectStyleId,n.strokeStyleId])if(key)document.styles[key]=structuredClone(source.styles[key]);
  Object.values(n.variableBindings||{}).forEach(key=>variables.add(key));if(n.prototypeWidget?.variableId)variables.add(n.prototypeWidget.variableId);
  for(const action of n.interactions||[])for(const v of [action.condition,action.assignment])if(v)variables.add(v.variableId);
 }
 for(const id of [...roots,...dependencies]){const context=variableContext(source,id);if(Object.keys(context).length)document.nodes[id].variableModes=context;}
 if(source.variables&&(variables.size||Object.values(document.nodes).some(n=>n.variableModes))){
  const needed=variableDependencies(source.variables,variables),collections=new Set<string>();
  for(const id of needed){const cid=source.variables.items[id]?.collectionId;if(cid&&cid!==defaultCollectionId)collections.add(cid);}
  for(const n of Object.values(document.nodes))for(const cid of Object.keys(n.variableModes||{}))if(cid!==defaultCollectionId)collections.add(cid);
  document.variables={modes:[...source.variables.modes],mode:source.variables.mode,items:Object.fromEntries([...needed].map(id=>[id,structuredClone(source.variables!.items[id])]))};
  if(collections.size)document.variables.collections=Object.fromEntries([...collections].map(id=>[id,structuredClone(source.variables!.collections![id])]));
 }
 // A selected descendant may also be required inside a copied component dependency.
 // Keep its dependency placement and give the standalone selection its own IDs.
 for(let i=0;i<roots.length;i++){const root=roots[i];if(!keep.has(source.nodes[root].parentId))continue;
  const mapping=new Map<string,string>();const collectCopy=(id:string)=>{mapping.set(id,'copy_'+crypto.randomUUID().replaceAll('-',''));source.nodes[id].children.forEach(collectCopy);};collectCopy(root);
  for(const [old,next] of mapping){const n=structuredClone(document.nodes[old]);n.id=next;n.parentId=old===root?pageId:mapping.get(n.parentId)!;n.children=n.children.map(id=>mapping.get(id)!);document.nodes[next]=n;}
  remapComponents(document,source,mapping);roots[i]=mapping.get(root)!;setNodeMatrix(document.nodes[roots[i]],worldMatrix(source,root));
 }
 document.pages[0].children=[...roots,...dependencies];
 for(const id of [...roots,...dependencies]){const n=document.nodes[id];if(source.nodes[id])setNodeMatrix(n,worldMatrix(source,id));n.parentId=pageId;}
 cleanConnectorPorts(document);cleanPrototype(document);assertTransferredLayers({document,roots,dependencies});return {document,roots,dependencies};
}
export function assertTransferredLayers(value:TransferredLayers){
 assertDocument(value.document);
 const {document,roots,dependencies}=value;
 if(!Array.isArray(roots)||!roots.length||!Array.isArray(dependencies)||document.pages.length!==1)throw new Error('无效的图层剪贴板');
 const ids=[...roots,...dependencies],children=document.pages[0].children;
 if(ids.length!==new Set(ids).size||ids.length!==children.length||ids.some(id=>typeof id!=='string'||!children.includes(id))||dependencies.some(id=>!document.nodes[id]?.component))throw new Error('剪贴板图层引用不完整');
}
/** Preserve variables and styles as independent definitions, without colliding with destination IDs. */
function importReferences(target:DesignDocument,source:DesignDocument,id:(prefix:string)=>string){
 const styles=new Map<string,string>(),variables=new Map<string,string>(),variants=new Map<string,string>();
 for(const [key,style] of Object.entries(source.styles)){const next=id('style');styles.set(key,next);target.styles[next]=structuredClone(style);delete target.styles[next].library;delete target.styles[next].published;}
 if(source.variables){
  const from=source.variables;
  if(!target.variables)target.variables={modes:[...from.modes],mode:from.mode,items:{}};
  const to=target.variables,modeMap=new Map<string,string>([[from.mode,to.mode]]);
  for(const mode of from.modes){if(mode===from.mode)continue;let name=mode;
   if(name===to.mode){let i=1;while(to.modes.includes(name)||[...modeMap.values()].includes(name))name=mode.slice(0,65)+' · 粘贴 '+i++;}
   modeMap.set(mode,name);if(!to.modes.includes(name)){if(to.modes.length>=16)throw new Error('目标文件已达到 16 个变量模式上限，请先整理模式');to.modes.push(name);for(const item of Object.values(to.items))if(!item.collectionId||item.collectionId===defaultCollectionId)item.values[name]=structuredClone(item.values[to.mode]);}
  }
  const collections=new Map<string,string>();
  for(const [key,col] of Object.entries(from.collections||{})){const next=id('collection');collections.set(key,next);(to.collections??={})[next]=structuredClone(col);delete to.collections[next].library;}
  for(const key of Object.keys(from.items))variables.set(key,id('variable'));
  for(const [key,item] of Object.entries(from.items)){
   let values=structuredClone(item.values);
   if(!item.collectionId||item.collectionId===defaultCollectionId){values=Object.fromEntries(to.modes.map(mode=>[mode,structuredClone(item.values[from.mode])]));for(const [old,mode] of modeMap)values[mode]=structuredClone(item.values[old]);}
   for(const value of Object.values(values))if(isVariableAlias(value))value.alias=variables.get(value.alias)!;
   to.items[variables.get(key)!]={...structuredClone(item),...(item.collectionId&&item.collectionId!==defaultCollectionId?{collectionId:collections.get(item.collectionId)!}:{collectionId:undefined}),values};delete to.items[variables.get(key)!].library;delete to.items[variables.get(key)!].published;
  }
  for(const n of Object.values(source.nodes))if(n.variableModes)n.variableModes=Object.fromEntries(Object.entries(n.variableModes).map(([key,mode])=>[key===defaultCollectionId?key:collections.get(key)!,key===defaultCollectionId?modeMap.get(mode)!:mode]));
 }
 for(const n of Object.values(source.nodes)){
  if(n.prototypeWidget?.variableId)n.prototypeWidget.variableId=variables.get(n.prototypeWidget.variableId)!;
  if(n.effectStyleId)n.effectStyleId=styles.get(n.effectStyleId)!;
  if(n.strokeStyleId)n.strokeStyleId=styles.get(n.strokeStyleId)!;
  if(n.gridStyleId)n.gridStyleId=styles.get(n.gridStyleId)!;if(n.colorStyleId)n.colorStyleId=styles.get(n.colorStyleId)!;if(n.textStyleId)n.textStyleId=styles.get(n.textStyleId)!;
  if(n.variableBindings)for(const key of Object.keys(n.variableBindings) as (keyof NonNullable<DesignNode['variableBindings']>)[])n.variableBindings[key]=variables.get(n.variableBindings[key]!)!;
  for(const action of n.interactions||[])for(const v of [action.condition,action.assignment])if(v)v.variableId=variables.get(v.variableId)!;
  if(n.componentVariant){const old=n.componentVariant.setId;if(!variants.has(old))variants.set(old,(old.slice(0,75)+' · '+id('set')).slice(0,120));n.componentVariant.setId=variants.get(old)!;}
 }
}
export function transferLayers(target:DesignDocument,value:TransferredLayers,options:{parentId:string;point?:Point;center?:Point;inPlace?:boolean},id:(prefix:string)=>string):string[]{
 assertTransferredLayers(value);const {parentId}=options,parent=target.nodes[parentId];childrenOf(target,parentId);
 if(parent&&!['frame','group'].includes(parent.type)||isLocked(target,parentId)||instanceRoot(target,parentId))throw new Error('不能粘贴到锁定图层或组件实例内部');
 const source=structuredClone(value.document);importReferences(target,source,id);
 const mapping=new Map(Object.values(source.nodes).map(n=>[n.id,id(n.type)]));
 let dependencyPage:string|undefined;
 if(value.dependencies.length){let page=target.pages.find(p=>p.name==='粘贴组件');if(!page){page={id:id('page'),name:'粘贴组件',children:[]};target.pages.push(page);}dependencyPage=page.id;}
 const roots=value.roots.map(key=>mapping.get(key)!);
 const rootSet=new Set(value.roots),dependencySet=new Set(value.dependencies);
 for(const original of Object.values(source.nodes)){const n=structuredClone(original),root=rootSet.has(n.id),dependency=dependencySet.has(n.id);
  n.id=mapping.get(original.id)!;n.parentId=root?parentId:dependency?dependencyPage!:mapping.get(original.parentId)!;n.children=n.children.map(key=>mapping.get(key)!);
  if(root){n.locked=false;setNodeMatrix(n,multiply(invert(worldMatrix(target,parentId)),worldMatrix(source,original.id)));}
  target.nodes[n.id]=n;
 }
 remapComponents(target,source,mapping);
 childrenOf(target,parentId).push(...roots);
 if(dependencyPage){const children=childrenOf(target,dependencyPage);let x=children.length?Math.max(...children.map(key=>nodeBounds(target.nodes[key]).x+nodeBounds(target.nodes[key]).width))+80:0;
  for(const key of value.dependencies){const n=target.nodes[mapping.get(key)!];n.x=x;n.y=0;x+=n.width+80;children.push(n.id);}
 }
 const bounds=unionBounds(roots.map(key=>nodeBounds(target.nodes[key],worldMatrix(target,key))));
 const point=options.point|| (options.center?{x:options.center.x-bounds.width/2,y:options.center.y-bounds.height/2}:undefined);
 const dx=point?point.x-bounds.x:options.inPlace?0:24,dy=point?point.y-bounds.y:options.inPlace?0:24,relative=invert(worldMatrix(target,parentId));
 for(const key of roots){target.nodes[key].x+=relative[0]*dx+relative[2]*dy;target.nodes[key].y+=relative[1]*dx+relative[3]*dy;}
 cleanConnectorPorts(target);cleanPrototype(target);return roots;
}
