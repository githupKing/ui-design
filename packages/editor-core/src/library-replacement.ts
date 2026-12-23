import {assertDocument,componentReferences,isVariableAlias,type DesignDocument,type ComponentSwap} from '@design/document';
import {importLibrary} from './libraries';
import {importDesignResources} from './design-system';
import {retargetComponent} from './components';
import {childrenOf} from './geometry';
export interface LibraryMatch {id:string;kind:'component'|'style'|'variable';name:string;candidates:{id:string;name:string}[];targetId?:string}
const variant=(values?:Record<string,string>)=>JSON.stringify(Object.entries(values||{}).sort(([a],[b])=>a.localeCompare(b)));
/** No fuzzy matches: ambiguity is visible and requires an explicit choice. */
export function libraryReplacementPlan(doc:DesignDocument,source:DesignDocument,from:string):LibraryMatch[]{
 const result:LibraryMatch[]=[];
 for(const n of Object.values(doc.nodes))if(n.library?.fileId===from&&n.component){const candidates=Object.values(source.nodes).filter(v=>v.component&&v.type===n.type&&v.name===n.name&&variant(v.componentVariant?.values)===variant(n.componentVariant?.values)).map(v=>({id:v.id,name:v.name}));result.push({id:n.id,kind:'component',name:n.name,candidates,targetId:candidates.length===1?candidates[0].id:undefined});}
 for(const [id,s] of Object.entries(doc.styles))if(s.library?.fileId===from){const candidates=Object.entries(source.styles).filter(([,v])=>v.published&&!v.library&&v.name===s.name&&v.kind===s.kind).map(([id,v])=>({id,name:v.name}));result.push({id,kind:'style',name:s.name,candidates,targetId:candidates.length===1?candidates[0].id:undefined});}
 for(const [id,v] of Object.entries(doc.variables?.items||{}))if(v.library?.fileId===from){const candidates=Object.entries(source.variables?.items||{}).filter(([,s])=>s.published&&!s.library&&s.name===v.name&&s.type===v.type).map(([id,s])=>({id,name:s.name}));result.push({id,kind:'variable',name:v.name,candidates,targetId:candidates.length===1?candidates[0].id:undefined});}
 return result;
}
export function replaceLibrary(doc:DesignDocument,source:DesignDocument,from:string,to:string,version:number,pageId:string,choices:Record<string,string>,idFactory:(type:string)=>string){
 if(from===to)throw new Error('请选择不同的共享库');assertDocument(source);
 const plan=libraryReplacementPlan(doc,source,from),selected=plan.filter(r=>choices[r.id]);
 if(!selected.length)throw new Error('请选择至少一个已匹配的资源');
 for(const r of selected)if(!r.candidates.some(c=>c.id===choices[r.id]))throw new Error('匹配结果已变化，请重新检查替换预览');
 const mains=selected.filter(r=>r.kind==='component').map(r=>choices[r.id]);
 if(mains.length)importLibrary(doc,source,to,version,pageId,idFactory,mains);
 for(const kind of ['styles','grids','variables'] as const){const ids=selected.filter(r=>kind==='variables'?r.kind==='variable':r.kind==='style'&&(source.styles[choices[r.id]].kind==='grid')===(kind==='grids')).map(r=>choices[r.id]);if(ids.length)importDesignResources(doc,source,to,version,kind,idFactory,ids);}
 const components=new Map<string,string>(),styles=new Map<string,string>(),variables=new Map<string,string>();
 for(const r of selected){const collection=r.kind==='component'?doc.nodes:r.kind==='style'?doc.styles:doc.variables!.items,id=Object.entries(collection).find(([,v])=>v.library?.fileId===to&&v.library.sourceId===choices[r.id])?.[0];if(!id)throw new Error('目标资源导入失败');(r.kind==='component'?components:r.kind==='style'?styles:variables).set(r.id,id);}
 // Match each instance independently so overrides and nested replacements do not leak.
 for(const n of Object.values(doc.nodes)){
  const update=(ref:ComponentSwap)=>{const next=components.get(ref.componentId);if(next)Object.assign(ref,retargetComponent(doc,ref,next));Object.values(ref.swaps||{}).forEach(update);};if(n.instance)update(n.instance);
  for(const p of n.componentProperties||[])if(p.preferredValues)p.preferredValues=[...new Set(p.preferredValues.map(id=>components.get(id)||id))];
  for(const key of ['colorStyleId','textStyleId','gridStyleId','effectStyleId','strokeStyleId'] as const)if(n[key]&&styles.has(n[key]!))n[key]=styles.get(n[key]!);
  if(n.variableBindings)for(const [key,id] of Object.entries(n.variableBindings))if(variables.has(id))Object.assign(n.variableBindings,{[key]:variables.get(id)});
  if(n.prototypeWidget?.variableId&&variables.has(n.prototypeWidget.variableId))n.prototypeWidget.variableId=variables.get(n.prototypeWidget.variableId);
  for(const action of n.interactions||[])for(const v of [action.condition,action.assignment])if(v&&variables.has(v.variableId))v.variableId=variables.get(v.variableId)!;
  if(n.variableModes)for(const [old,next] of variables){const a=doc.variables!.items[old].collectionId,b=doc.variables!.items[next].collectionId;if(a&&b&&n.variableModes[a]&&doc.variables?.collections?.[b]?.modes.includes(n.variableModes[a]))n.variableModes[b]=n.variableModes[a];}
 }
 for(const v of Object.values(doc.variables?.items||{}))for(const [mode,value] of Object.entries(v.values))if(isVariableAlias(value)&&variables.has(value.alias))v.values[mode]={alias:variables.get(value.alias)!};
 const remove=(id:string)=>{doc.nodes[id]?.children.forEach(remove);delete doc.nodes[id];};
 for(const id of components.keys()){const n=doc.nodes[id];if(n){const siblings=childrenOf(doc,n.parentId),at=siblings.indexOf(id);if(at>=0)siblings.splice(at,1);remove(id);}}
 for(const id of styles.keys())delete doc.styles[id];for(const id of variables.keys())delete doc.variables!.items[id];
 return {replaced:selected.length,kept:plan.length-selected.length};
}
