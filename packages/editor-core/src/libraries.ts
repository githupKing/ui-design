import {componentReferences} from '@design/document';
import {importResources,remapNodeResources} from './design-system';
import {assertDocument,componentOrder,resolveNode,type DesignDocument} from '@design/document';
import {remapComponents} from './components';
import {childrenOf} from './geometry';
/** Required component definitions travel together with a selected component. */
export function libraryDependencies(source:DesignDocument,selected:string[]):Set<string>{
 const result=new Set<string>();
 const collect=(id:string)=>{const n=source.nodes[id];if(!n)return;if(n.component){if(result.has(id))return;result.add(id);}if(n.instance){collect(n.instance.componentId);componentReferences(n.instance).slice(1).forEach(s=>collect(s.componentId));}for(const p of n.componentProperties||[])p.preferredValues?.forEach(collect);n.children.forEach(collect);};
 selected.filter(id=>source.nodes[id]?.component).forEach(collect);return result;
}
/** Import authorized source snapshots. Existing IDs survive updates so consumer overrides remain valid. */
export function importLibrary(doc:DesignDocument,source:DesignDocument,fileId:string,version:number,pageId:string,idFactory:(type:string)=>string,selected?:string[]){
 assertDocument(source);
 const chosen=selected?libraryDependencies(source,selected):undefined,mains=componentOrder(source).filter(id=>source.nodes[id]?.component&&(!chosen||chosen.has(id)));if(!mains.length&&!selected?.length)throw new Error('所选文件尚未创建主组件');
 const mapping=new Map<string,string>(),existing=new Map(Object.values(doc.nodes).filter(n=>n.library?.fileId===fileId).map(n=>[n.library!.sourceId,n]));
 const collect=(id:string):string[]=>[id,...source.nodes[id].children.flatMap(collect)];
 // Stable ids always win. If a designer recreated an exposed target, use its
 // unique property binding as a migration key. Never guess by layer name, or
 // alias two new targets to the same old layer.
 for(const main of mains){
  const prior=existing.get(main),ids=collect(main),used=new Set<string>();
  if(prior&&prior.type!==source.nodes[main].type)throw new Error('主组件类型已变化，请先替换关联实例');
  for(const id of ids){
   const old=prior?.library?.mapping[id];
   if(old&&doc.nodes[old]?.type===source.nodes[id].type){mapping.set(id,old);used.add(old);}
  }
  if(prior){
   const oldProps=prior.componentProperties||[],candidates=new Map<string,Set<string>>(),consumers=new Map<string,Set<string>>();
   for(const prop of source.nodes[main].componentProperties||[]){
    if(mapping.has(prop.targetId))continue;
    const prev=oldProps.find(p=>p.id===prop.id&&p.type===prop.type)
     ??oldProps.find(p=>p.name===prop.name&&p.type===prop.type);
    if(!prev||used.has(prev.targetId)||doc.nodes[prev.targetId]?.type!==source.nodes[prop.targetId]?.type)continue;
    const choices=candidates.get(prop.targetId)??new Set<string>();
    candidates.set(prop.targetId,choices.add(prev.targetId));
    const owners=consumers.get(prev.targetId)??new Set<string>();
    consumers.set(prev.targetId,owners.add(prop.targetId));
   }
   for(const [id,options] of candidates){
    const [old]=options;
    if(options.size===1&&consumers.get(old)?.size===1)mapping.set(id,old);
   }
  }
  for(const id of ids)if(!mapping.has(id))mapping.set(id,idFactory(source.nodes[id].type));
 }
 const resourceNodes=[...new Set(mains.flatMap(collect))].map(id=>source.nodes[id]),styleIds=new Set<string>(),variableIds=new Set<string>(),collectionIds=new Set<string>();
 for(const n of resourceNodes){for(const key of [n.colorStyleId,n.textStyleId,n.gridStyleId,n.effectStyleId,n.strokeStyleId])if(key)styleIds.add(key);Object.values(n.variableBindings||{}).forEach(id=>variableIds.add(id));if(n.prototypeWidget?.variableId)variableIds.add(n.prototypeWidget.variableId);Object.keys(n.variableModes||{}).forEach(id=>collectionIds.add(id));for(const a of n.interactions||[])for(const v of [a.assignment,a.condition])if(v)variableIds.add(v.variableId);}
 const resources=importResources(doc,source,fileId,version,idFactory,{styles:[...styleIds],variables:[...variableIds],collections:[...collectionIds]});
 const keep=new Set(mapping.values()),imported=new Set(mains);
 for(const [sourceId,old] of existing){if(selected&&!imported.has(sourceId)&&!selected.includes(sourceId))continue;if(!imported.has(sourceId)){delete old.library;continue;}const prune=(id:string)=>{doc.nodes[id]?.children.forEach(prune);if(!keep.has(id))delete doc.nodes[id];};old.children.forEach(prune);}
 const roots:string[]=[];
 mains.forEach((main,index)=>{
  const previous=existing.get(main),root=mapping.get(main)!,parent=previous?.parentId||pageId,ids=collect(main);
  for(const id of ids){const n=resolveNode(source,id);n.id=mapping.get(id)!;const local=doc.nodes[n.id];for(const key of ['developmentStatus','developmentAssignee','developmentDueDate','developmentRevision'] as const){delete n[key];if(local?.[key])Object.assign(n,{[key]:local[key]});}n.parentId=id===main?parent:mapping.get(n.parentId)!;n.children=n.children.map(id=>mapping.get(id)!);delete n.library;remapNodeResources(n,resources);for(const a of n.interactions||[])for(const v of [a.assignment,a.condition])if(v)v.variableId=resources.variables.get(v.variableId)!;
   if(id===main){n.x=previous?.x??index*320;n.y=previous?.y??0;n.library={fileId,sourceId:main,version,mapping:Object.fromEntries(ids.map(id=>[id,mapping.get(id)!]))};if(n.componentVariant)n.componentVariant.setId=('库 '+fileId.slice(0,8)+' / '+n.componentVariant.setId).slice(0,120);}
   doc.nodes[n.id]=n;
  }
  if(!previous)childrenOf(doc,parent).push(root);roots.push(root);
 });
 remapComponents(doc,source,mapping);return roots;
}
