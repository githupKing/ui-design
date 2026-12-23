import {resolveNode,assertDocument,defaultCollectionId,isVariableAlias,variableCollection,variableDependencies,type DesignDocument,type DesignNode,type VariableCollection,type DesignStyle} from '@design/document';
export type ResourceKind='styles'|'variables'|'grids';
export function publishedResources(doc:DesignDocument,kind:ResourceKind){return Object.entries(kind==='variables'?doc.variables?.items||{}:doc.styles).filter(([,v])=>v.published&&!v.library&&(kind!=='grids'||'kind' in v&&v.kind==='grid')&&(kind!=='styles'||'kind' in v&&v.kind!=='grid')).map(([id,v])=>({id,name:v.name}));}
/** Stable IDs make a release update a single undoable change and retain consumer bindings. */
export function importResources(doc:DesignDocument,source:DesignDocument,fileId:string,version:number,idFactory:(prefix:string)=>string,selection:{styles?:string[];variables?:string[];collections?:string[]}){
 const styles=new Map<string,string>(),variables=new Map<string,string>(),collections=new Map<string,string>();
 for(const id of selection.styles||[]){const value=source.styles[id];if(!value)continue;const old=Object.entries(doc.styles).find(([,s])=>s.library?.fileId===fileId&&s.library.sourceId===id),key=old?.[0]||idFactory('style');styles.set(id,key);doc.styles[key]={...structuredClone(value),published:false,library:{fileId,sourceId:id,version}};}
 const sourceVars=source.variables;if(sourceVars){
  const ids=variableDependencies(sourceVars,selection.variables||[]),cids=new Set(selection.collections||[]);for(const id of ids){const v=sourceVars.items[id];if(!v)throw new Error('共享变量的依赖不存在');cids.add(v.collectionId||defaultCollectionId);}
  if(cids.size){const target=doc.variables??={modes:['默认'],mode:'默认',items:{}};target.collections??={};
   for(const cid of cids){const value=variableCollection(sourceVars,cid);if(!value)throw new Error('共享变量集合不存在');const old:[string,VariableCollection]|undefined=Object.entries(target.collections).find(([,c])=>c.library?.fileId===fileId&&c.library.sourceId===cid);const key=old?.[0]||idFactory('collection');collections.set(cid,key);target.collections[key]={...structuredClone(value),mode:old&&value.modes.includes(old[1].mode)?old[1].mode:value.mode,library:{fileId,sourceId:cid,version}};
    // New/removed source modes also apply to local variables a user placed in this collection.
    for(const v of Object.values(target.items))if(v.collectionId===key){const fallback=v.values[old?.[1].mode||value.mode]??Object.values(v.values)[0];v.values=Object.fromEntries(value.modes.map(m=>[m,structuredClone(v.values[m]??fallback)]));}
    for(const n of Object.values(doc.nodes))if(n.variableModes?.[key]&&!value.modes.includes(n.variableModes[key]))delete n.variableModes[key];
   }
   for(const id of ids)variables.set(id,Object.entries(target.items).find(([,v])=>v.library?.fileId===fileId&&v.library.sourceId===id)?.[0]||idFactory('variable'));
   for(const id of ids){const value=structuredClone(sourceVars.items[id]);value.collectionId=collections.get(value.collectionId||defaultCollectionId)!;for(const [mode,v] of Object.entries(value.values))if(isVariableAlias(v))value.values[mode]={alias:variables.get(v.alias)!};value.published=false;value.library={fileId,sourceId:id,version};target.items[variables.get(id)!]=value;}
  }
 }
 return {styles,variables,collections};
}
export function remapNodeResources(node:DesignNode,maps:ReturnType<typeof importResources>){
 if(node.prototypeWidget?.variableId)node.prototypeWidget.variableId=maps.variables.get(node.prototypeWidget.variableId)!;
 for(const key of ['colorStyleId','textStyleId','gridStyleId','effectStyleId','strokeStyleId'] as const)if(node[key])node[key]=maps.styles.get(node[key]!);
 if(node.variableBindings)for(const [field,id] of Object.entries(node.variableBindings))Object.assign(node.variableBindings,{[field]:maps.variables.get(id)});
 if(node.variableModes)node.variableModes=Object.fromEntries(Object.entries(node.variableModes).map(([id,mode])=>[maps.collections.get(id)!,mode]));
}
export function importDesignResources(doc:DesignDocument,source:DesignDocument,fileId:string,version:number,kind:ResourceKind,idFactory:(prefix:string)=>string,selected?:string[]){
 assertDocument(source);const available=publishedResources(source,kind).filter(v=>!selected||selected.includes(v.id)),sourceIds=kind==='variables'&&source.variables?variableDependencies(source.variables,available.map(v=>v.id)):new Set(available.map(v=>v.id));
 const existing=kind==='variables'?doc.variables?.items||{}:doc.styles;let detached=0;
 for(const resource of Object.values(existing))if(resource.library?.fileId===fileId&&(!selected||selected.includes(resource.library.sourceId))&&!sourceIds.has(resource.library.sourceId)&&(kind==='variables'||'kind' in resource&&(kind==='grids'?resource.kind==='grid':resource.kind!=='grid'))){delete resource.library;delete resource.published;detached++;}
 const result=importResources(doc,source,fileId,version,idFactory,{[kind==='variables'?'variables':'styles']:available.map(v=>v.id)});return {ids:[...(kind==='variables'?result.variables:result.styles).values()],detached};
}
export function resourceUsage(doc:DesignDocument,kind:'styles'|'variables',id:string){const ids=new Set(kind==='variables'?Object.keys(doc.variables?.items||{}).filter(key=>variableDependencies(doc.variables!,[key]).has(id)):[id]);return Object.values(doc.nodes).filter(n=>kind==='variables'?Object.values(n.variableBindings||{}).some(v=>ids.has(v)):[n.colorStyleId,n.textStyleId,n.gridStyleId,n.effectStyleId,n.strokeStyleId].includes(id)).length;}
export function editDesignStyle(doc:DesignDocument,id:string,patch:Partial<DesignStyle>){const value=doc.styles[id];if(!value)throw new Error('样式不存在');if(value.library)throw new Error('请先转为本地样式，或到源文件编辑');Object.assign(value,structuredClone(patch));}
export function applyStyleToNode(doc:DesignDocument,nodeId:string,kind:'color'|'text',styleId?:string){
 if(styleId&&doc.styles[styleId]?.kind!==kind)throw new Error('样式类型不匹配');const n=doc.nodes[nodeId],current=resolveNode(doc,nodeId);if(kind==='text'&&!n.text)throw new Error('文字样式只能应用到文本图层');n.paint=current.paint;if(current.text)n.text=current.text;const key=kind==='text'?'textStyleId':'colorStyleId';if(styleId){n[key]=styleId;for(const field of Object.keys(n.variableBindings||{}))if(kind==='text'?['fontFamily','fontSize','textColor','lineHeight','letterSpacing','paragraphSpacing'].includes(field):field===(n.text?'textColor':'fill'))delete (n.variableBindings as Record<string,string>)[field];}else delete n[key];
}
