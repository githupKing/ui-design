import type { ComponentInstance, ComponentSwap, DesignDocument } from './types';
export const componentTree=(doc:DesignDocument,id:string):string[]=>[id,...(doc.nodes[id]?.children||[]).flatMap(child=>componentTree(doc,child))];
export interface ComponentSegment {slot?:string;parent?:ComponentSegment;path:string[];ref:ComponentSwap;sources:string[]}
export function referenceAt(ref:ComponentSwap,path:string[]):ComponentSwap|undefined{let value:ComponentSwap|undefined=ref;for(const id of path)value=value?.swaps?.[id];return value;}
export function componentReferences(ref:ComponentSwap):ComponentSwap[]{return [ref,...Object.values(ref.swaps||{}).flatMap(componentReferences)];}
/** Each nested replacement owns its mapping, even when several slots use the same main. */
export function componentSegments(doc:DesignDocument,ref:ComponentInstance):ComponentSegment[]{
 const result:ComponentSegment[]=[];
 const add=(r:ComponentSwap,path:string[],parent?:ComponentSegment,slot?:string)=>{
  if(path.length>16)throw new Error('组件替换嵌套最多 16 层');
  const segment:ComponentSegment={ref:r,path,parent,slot,sources:[]};result.push(segment);
  const visit=(id:string)=>{segment.sources.push(id);const swap=r.swaps?.[id];if(swap){add(swap,[...path,id],segment,id);return;}doc.nodes[id]?.children.forEach(visit);};visit(r.componentId);
 };add(ref,[]);return result;
}
export function allowsComponentSlot(doc:DesignDocument,mainId:string,slot:string){const main=doc.nodes[mainId];return !!doc.nodes[slot]?.instance&&!!(main?.exposedInstances?.includes(slot)||main?.componentProperties?.some(p=>p.type==='instance'&&p.targetId===slot));}
/** Project a nested main's source mapping through its placement into the outer instance. */
export function nestedReference(doc:DesignDocument,ref:ComponentSwap,slot:string):ComponentSwap|undefined {
 if(ref.swaps?.[slot])return ref.swaps[slot];const original=doc.nodes[slot]?.instance;if(!original)return;
 const project=(r:ComponentSwap):ComponentSwap=>({componentId:r.componentId,mapping:Object.fromEntries(Object.entries(r.mapping).map(([source,copy])=>[source,ref.mapping[copy]])),overrides:structuredClone(r.overrides),...(r.textFields?{textFields:structuredClone(r.textFields)}:{}),...(r.swaps?{swaps:Object.fromEntries(Object.entries(r.swaps).map(([key,v])=>[key,project(v)]))}:{})});return project(original);
}
export function exposedPropertyGroups(doc:DesignDocument,ref:ComponentSwap){
 const result:{path:string[];name:string;ref:ComponentSwap}[]=[];
 const visit=(r:ComponentSwap,path:string[],name:string)=>{if(path.length>16)return;result.push({ref:r,path,name});for(const id of doc.nodes[r.componentId]?.exposedInstances||[]){const nested=nestedReference(doc,r,id);if(nested)visit(nested,[...path,id],name?name+' / '+doc.nodes[id].name:doc.nodes[id].name);}};visit(ref,[],'组件属性');return result;
}
export function componentOrder(doc:DesignDocument):string[]{
 const order:string[]=[],active=new Set<string>(),done=new Set<string>();
 const visit=(id:string,depth=0)=>{
  if(active.has(id))throw new Error('组件不能循环嵌套引用');if(depth>16)throw new Error('组件嵌套最多 16 层');
  if(done.has(id))return;active.add(id);
  const scan=(key:string)=>{const n=doc.nodes[key];if(n.instance){visit(n.instance.componentId,depth+1);componentReferences(n.instance).slice(1).forEach(s=>visit(s.componentId,depth+1));}else n.children.forEach(scan);};
  doc.nodes[id]?.children.forEach(scan);active.delete(id);done.add(id);order.push(id);
 };
 Object.values(doc.nodes).filter(n=>n.component).forEach(n=>visit(n.id));return order;
}
export function componentIssues(doc:DesignDocument):string[]{
 const issues:string[]=[],owned=new Set<string>(),variants=new Set<string>();
 for(const n of Object.values(doc.nodes)){
  const tree=componentTree(doc,n.id);
  if(n.component||n.instance)for(const id of tree.slice(1))if(doc.nodes[id].component||(n.instance&&doc.nodes[id].instance)||(doc.schemaVersion<3&&doc.nodes[id].instance))issues.push('Invalid nested component: '+id);
  if(n.exposedInstances&&(!n.component||new Set(n.exposedInstances).size!==n.exposedInstances.length||n.exposedInstances.some(id=>!tree.includes(id)||!doc.nodes[id]?.instance)))issues.push('Invalid exposed instance: '+n.id);
  if(n.componentProperties){
   if(!n.component)issues.push('Properties require a main component: '+n.id);
   const ids=new Set<string>(),names=new Set<string>();
   for(const p of n.componentProperties){const target=doc.nodes[p.targetId];
    if(ids.has(p.id)||names.has(p.name.trim())||!p.name.trim()||!tree.includes(p.targetId)||p.targetId===n.id||!target||p.type==='text'&&target.type!=='text'||p.type==='instance'&&!target.instance)issues.push('Invalid component property: '+p.id);
    if(p.preferredValues&&(p.type!=='instance'||p.preferredValues.some(id=>!doc.nodes[id]?.component||doc.nodes[id].type!==target?.type)))issues.push('Invalid preferred component: '+p.id);
    ids.add(p.id);names.add(p.name.trim());
   }
  }
  if(n.componentVariant){if(!n.component)issues.push('Variant must be a main component: '+n.id);const key=JSON.stringify([n.componentVariant.setId,Object.entries(n.componentVariant.values).sort(([a],[b])=>a.localeCompare(b))]);if(variants.has(key))issues.push('Duplicate component variant: '+n.id);variants.add(key);}
  const ref=n.instance;if(!ref)continue;const main=doc.nodes[ref.componentId];
  if(!main?.component){issues.push('Missing main component: '+n.id);continue;}
  const segments=componentSegments(doc,ref),copySet=new Set(tree),used=new Set<string>();
  if(ref.mapping[main.id]!==n.id)issues.push('Invalid instance root: '+n.id);
  for(const segment of segments){
   const {sources}=segment,{mapping,overrides}=segment.ref;
   for(const [slot,swap] of Object.entries(segment.ref.swaps||{})){
    const target=doc.nodes[slot],alternative=doc.nodes[swap.componentId];
    if(!sources.includes(slot)||!allowsComponentSlot(doc,segment.ref.componentId,slot)||!alternative?.component||alternative.type!==target?.type||swap.mapping[swap.componentId]!==mapping[slot])issues.push('Invalid instance swap: '+slot);
   }
   if(sources.length!==Object.keys(mapping).length)issues.push('Invalid instance mapping: '+n.id);
   for(const source of sources){
    if(segment.ref.swaps?.[source])continue;
    const id=mapping[source],copy=doc.nodes[id],original=doc.nodes[source];
    if(!copy||!original||!copySet.has(id)||owned.has(id)||copy.type!==original.type){issues.push('Invalid instance node: '+source);continue;}
    owned.add(id);used.add(id);
    const parent=segment.slot&&source===segment.ref.componentId?segment.parent!.ref.mapping[doc.nodes[segment.slot].parentId]:mapping[original.parentId];
    if(id!==n.id&&copy.parentId!==parent)issues.push('Invalid instance parent: '+id);
    if(JSON.stringify(copy.children)!==JSON.stringify(original.children.map(child=>mapping[child])))issues.push('Invalid instance children: '+id);
   }
   for(const id of Object.keys(segment.ref.textFields||{})){
    if(doc.nodes[id]?.type!=='text'||!overrides[id]?.includes('text'))issues.push('Invalid text override: '+id);
   }
   for(const id of Object.keys(overrides))if(!sources.includes(id))issues.push('Invalid override source: '+id);
  }
  if(used.size!==copySet.size)issues.push('Invalid instance copies: '+n.id);
 }
 try{componentOrder(doc);}catch(error){issues.push((error as Error).message);}return issues;
}
