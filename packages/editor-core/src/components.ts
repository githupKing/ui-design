import { textLayerName, referenceAt,allowsComponentSlot,nestedReference,componentOrder, componentSegments, componentTree, resolveNode, type ComponentSwap, type DesignDocument, type DesignNode, type OverrideField } from '@design/document';
import {applyTextFields,recordTextFields} from './component-text';
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
// Derived mode changes must not become overrides, but a bound colour must not
// suppress edits to an unrelated radius, stroke, or text string.
function variableDerived(old:DesignNode,n:DesignNode,field:OverrideField){
 const b=n.variableBindings;
 if(field==='text'&&n.text&&old.text){
  const t={...old.text};
  if(b?.textContent){t.content=n.text.content;t.runs=n.text.runs;}
  if(b?.textColor||n.colorStyleId)t.color=n.text.color;
  for(const key of ['fontSize','fontFamily','lineHeight','letterSpacing','paragraphSpacing'] as const)
   if(b?.[key])Object.assign(t,{[key]:n.text[key]});
  return same(t,n.text);
 }
 if(field==='paint'){
  const p=structuredClone(old.paint),next=n.paint;
  if(b?.fill||n.colorStyleId){p.fill=next.fill;if(p.fills?.length&&next.fills?.length)p.fills[0]=next.fills[0];}
  if(b?.stroke){p.stroke=next.stroke;if(p.strokes?.length&&next.strokes?.length)p.strokes[0].color=next.strokes[0].color;}
  if(b?.strokeWidth){p.strokeWidth=next.strokeWidth;if(p.strokes?.length&&next.strokes?.length)p.strokes[0].width=next.strokes[0].width;}
  if(b?.radius){p.radius=next.radius;p.cornerRadii=next.cornerRadii;}
  return same(p,next);
 }
 if(field==='layout'&&n.layout&&old.layout){
  const l=structuredClone(old.layout);
  if(b?.gap)l.gap=n.layout.gap;if(b?.lineGap)l.lineGap=n.layout.lineGap;
  (['paddingTop','paddingRight','paddingBottom','paddingLeft'] as const).forEach((k,i)=>{if(b?.[k])l.padding[i]=n.layout!.padding[i];});
  return same(l,n.layout);
 }
 return !!b&&Object.hasOwn(b,field);
}
const fields:OverrideField[]=['connector','ellipseArc','shape','blendMode','text','paint','visible','x','y','width','height','rotation','opacity','path','layout','layoutItem','constraints','textAutoHeight','textAutoWidth','textAutoName','textAutoLineHeight','textList','textEllipsis','clipContent','imageFit','imageCrop','imageTile','imageAdjustments','mask','variableBindings','variableModes','boolean','interactions','prototypeScroll','prototypePosition','exportAlias','exportSettings','constrainProportions','flipX','flipY','guides','layoutGrids','gridStyleId','effectStyleId','strokeStyleId','colorStyleId','textStyleId','prototypeWidget'];
export function instanceRoot(doc:DesignDocument,id:string):DesignNode|undefined{
 let n=doc.nodes[id];while(n){if(n.instance)return n;n=doc.nodes[n.parentId];}return undefined;
}
export function containingComponent(doc:DesignDocument,id:string):DesignNode|undefined{
 let n=doc.nodes[id];while(n){if(n.component)return n;n=doc.nodes[n.parentId];}return undefined;
}
export function synchronizeComponents(doc:DesignDocument,before:DesignDocument,idFactory:(type:string)=>string){
 for(const main of Object.values(doc.nodes).filter(n=>n.component)){
  if(main.exposedInstances)main.exposedInstances=main.exposedInstances.filter(id=>doc.nodes[id]?.instance&&componentTree(doc,main.id).includes(id));if(!main.componentProperties)continue;
  const descendants=new Set(componentTree(doc,main.id));main.componentProperties=main.componentProperties.filter(p=>descendants.has(p.targetId)&&doc.nodes[p.targetId]);
  for(const p of main.componentProperties)if(p.preferredValues)p.preferredValues=p.preferredValues.filter(id=>doc.nodes[id]?.component);
 }
 // Capture only edits to existing placements. Structure changes remain main-only.
 for(const root of Object.values(doc.nodes)){
  const ref=root.instance;if(!ref)continue;
  if(!doc.nodes[ref.componentId]?.component){delete root.instance;continue;}
  const previous=before.nodes[root.id];
  if(previous?.instance&&previous.instance.componentId===ref.componentId){
   for(const segment of componentSegments(before,previous.instance)){
    const nowRef=referenceAt(ref,segment.path);if(!nowRef||nowRef.componentId!==segment.ref.componentId)continue;
    for(const [source,id] of Object.entries(segment.ref.mapping)){
     if(segment.ref.swaps?.[source])continue;
     const old=before.nodes[id],now=doc.nodes[id];
     if(!now)throw new Error('请先分离实例，再删除它的内部图层');
     if(!same(old.children,now.children)||(id!==root.id&&old.parentId!==now.parentId))throw new Error('请先分离实例，再调整内部结构');
     const allowed=new Set<string>([...fields,'pluginData','developmentStatus','developmentAssignee','developmentDueDate','developmentRevision','colorStyleId','textStyleId',...(id===root.id?['name','parentId','locked','instance']:[])]);
     if(id!==root.id&&now.text&&now.name!==old.name){
       allowed.add('name');
       // The local naming rule and its label must reset together. Do not
       // turn the text itself into an override when only the name changed.
       if(!now.textAutoName||now.name!==textLayerName(now.text.content)){
         now.textAutoName=false;
         nowRef.overrides[source]=[...new Set<OverrideField>([...(nowRef.overrides[source]||[]),'textAutoName'])];
       }
     }
     for(const key of Object.keys(now) as (keyof DesignNode)[])if(!allowed.has(key)&&!same(old[key],now[key]))throw new Error('此属性需在主组件中修改，或先分离实例');
     const detached=!!old.gridStyleId&&!now.gridStyleId,deletedInheritedStyle=detached&&!doc.styles[old.gridStyleId!]&&!segment.ref.overrides[source]?.includes('gridStyleId');
     if(now.text&&old.text&&!same(old.text,now.text)&&!variableDerived(old,now,'text')){
       const prior=segment.ref.overrides[source]?.includes('text')?resolveNode(before,source):undefined;
       recordTextFields(nowRef,source,old,now,prior);
     }
     for(const field of fields)if(!same(old[field],now[field])&&!variableDerived(old,now,field)&&!(id===root.id&&['x','y','rotation'].includes(field))&&!(deletedInheritedStyle&&['gridStyleId','layoutGrids'].includes(field)))nowRef.overrides[source]=[...new Set([...(nowRef.overrides[source]||[]),field])];
     if(detached&&!deletedInheritedStyle)nowRef.overrides[source]=[...new Set<OverrideField>([...(nowRef.overrides[source]||[]),'layoutGrids'])];
    }
   }
  }
 }
 const order=componentOrder(doc),rank=new Map(order.map((id,i)=>[id,i]));
 let nodeCount=Object.keys(doc.nodes).length;
 const roots=Object.values(doc.nodes).filter(n=>n.instance).sort((a,b)=>(rank.get(a.instance!.componentId)||0)-(rank.get(b.instance!.componentId)||0)).map(n=>n.id);
 for(const rootId of roots){
  const root=doc.nodes[rootId],ref=root?.instance;if(!ref)continue;
  const oldIds=componentTree(doc,rootId);
  const clean=(r:ComponentSwap,depth=0)=>{if(depth>16)throw new Error('组件替换嵌套最多 16 层');const tree=new Set(componentTree(doc,r.componentId));for(const [slot,swap] of Object.entries(r.swaps||{})){if(!tree.has(slot)||!allowsComponentSlot(doc,r.componentId,slot)||!doc.nodes[swap.componentId]?.component)delete r.swaps![slot];else clean(swap,depth+1);}};clean(ref);
  const segments=componentSegments(doc,ref);
  for(const segment of segments){
   const {sources}=segment,r=segment.ref,set=new Set(sources);
   for(const key of Object.keys(r.mapping))if(!set.has(key)){delete r.mapping[key];delete r.overrides[key];}
   if(r.textFields){
     for(const key of Object.keys(r.textFields))if(!r.overrides[key]?.includes('text'))delete r.textFields[key];
     if(!Object.keys(r.textFields).length)delete r.textFields;
   }
   for(const key of sources)if(!r.mapping[key])r.mapping[key]=idFactory(doc.nodes[key].type);
   if(segment.slot)r.mapping[r.componentId]=segment.parent!.ref.mapping[segment.slot];
  }
  const keep=new Set(segments.flatMap(s=>Object.values(s.ref.mapping)));
  for(const id of oldIds)if(!keep.has(id)&&doc.nodes[id]){delete doc.nodes[id];nodeCount--;}
  for(const id of keep)if(!doc.nodes[id])nodeCount++;
  if(nodeCount>10000)throw new Error('实例展开后超过 10000 个图层');
  for(const segment of segments)for(const source of segment.sources){
   if(segment.ref.swaps?.[source])continue;
   const r=segment.ref,id=r.mapping[source],old=doc.nodes[id],copy=resolveNode(doc,source);
   delete copy.component;delete copy.componentInfo;delete copy.componentVariant;delete copy.componentProperties;delete copy.exposedInstances;delete copy.library;delete copy.instance;
   for(const key of ['developmentStatus','developmentAssignee','developmentDueDate','developmentRevision'] as const){delete copy[key];if(old?.[key])Object.assign(copy,{[key]:old[key]});}
   // Local layer bindings must survive master edits and instance reconciliation.
   if(old?.pluginData)copy.pluginData=structuredClone(old.pluginData);
   copy.id=id;copy.parentId=source===ref.componentId&&!segment.slot?root.parentId:segment.slot&&source===r.componentId?segment.parent!.ref.mapping[doc.nodes[segment.slot].parentId]:r.mapping[copy.parentId];copy.children=copy.children.map(key=>r.mapping[key]);
   if(copy.mask)copy.mask.sourceId=r.mapping[copy.mask.sourceId];
   for(const action of copy.interactions||[])if(action.action==='scrollTo'&&action.targetId)action.targetId=r.mapping[action.targetId]||action.targetId;
   for(const port of [copy.connector?.start,copy.connector?.end])if(port)port.nodeId=r.mapping[port.nodeId]||port.nodeId;
   if(segment.slot&&source===r.componentId){const slot=resolveNode(doc,segment.slot);for(const key of ['x','y','width','height','rotation','layoutItem','constraints','visible'] as const){if(slot[key]===undefined)delete copy[key];else Object.assign(copy,{[key]:structuredClone(slot[key])});}copy.name=slot.name;}
   const local=r.overrides[source]||[];
   for(const field of local)if(old&&field!=='text'&&fields.includes(field))Object.assign(copy,{[field]:structuredClone(old[field])});
   if(old&&local.includes('text')){
     const prior=!r.textFields?.[source]&&before.nodes[source]?resolveNode(before,source):undefined;
     applyTextFields(r,source,copy,old,prior);
   }
   // Use the final instance text, not the master's label before overrides.
   if(copy.textAutoName&&copy.text)copy.name=textLayerName(copy.text.content);
   else if(copy.text&&old?.textAutoName===false&&local.includes('textAutoName'))copy.name=old.name;
   if(source===ref.componentId&&!segment.slot)Object.assign(copy,{x:root.x,y:root.y,rotation:root.rotation,name:root.name,locked:root.locked,instance:ref});
   doc.nodes[id]=copy;
  }
 }
}
export function instantiateComponent(doc:DesignDocument,mainId:string,parentId:string,idFactory:(type:string)=>string){
 const main=doc.nodes[mainId];if(!main?.component)throw new Error('请选择主组件');if(instanceRoot(doc,parentId))throw new Error('请先分离实例，再插入组件');
 let ancestor=doc.nodes[parentId];while(ancestor){if(ancestor.id===mainId)throw new Error('组件不能嵌套自身');ancestor=doc.nodes[ancestor.parentId];}
 const root=resolveNode(doc,mainId);root.id=idFactory(main.type);root.parentId=parentId;root.x=parentId===main.parentId?main.x+main.width+32:0;root.y=parentId===main.parentId?main.y:0;root.name=main.name+' 实例';root.children=[];delete root.component;delete root.componentInfo;delete root.componentVariant;delete root.componentProperties;delete root.exposedInstances;delete root.library;
 delete root.developmentStatus;delete root.developmentAssignee;delete root.developmentDueDate;delete root.developmentRevision;root.instance={componentId:mainId,mapping:{[mainId]:root.id},overrides:{}};doc.nodes[root.id]=root;return root.id;
}
/** Match names, types and occurrence within each parent; keep compatible overrides. */
function signatures(doc:DesignDocument,id:string){const result=new Map<string,string>();const visit=(key:string,path:string)=>{result.set(path,key);const counts=new Map<string,number>();for(const childId of doc.nodes[key].children){const n=doc.nodes[childId],key=JSON.stringify([n.type,n.name]),count=counts.get(key)||0;counts.set(key,count+1);visit(childId,path+'/'+key+':'+count);}};visit(id,'');return result;}
function rematched(doc:DesignDocument,oldId:string,nextId:string,old:ComponentSwap,rootId:string):ComponentSwap{
 const previous=signatures(doc,oldId),next=signatures(doc,nextId);
 // Matched paths win. Reparented layers can retain overrides across a new wrapper
 // only if the remaining type + name pair has a single candidate on each side.
 const unique=(entries:Map<string,string>,other:Map<string,string>)=>{
  const pairs=new Map<string,string|null>();
  for(const [path,id] of entries){
   if(other.has(path))continue;
   const n=doc.nodes[id],key=JSON.stringify([n.type,n.name]);
   pairs.set(key,pairs.has(key)?null:path);
  }
  return pairs;
 };
 const from=unique(previous,next),to=unique(next,previous);
 for(const [key,path] of to){const oldPath=from.get(key);if(path&&oldPath)previous.set(path,previous.get(oldPath)!);}
 const mapping:Record<string,string>={[nextId]:rootId},overrides:Record<string,OverrideField[]>={};
 for(const [key,source] of next){const oldSource=previous.get(key),id=oldSource&&old.mapping[oldSource];if(!id)continue;mapping[source]=id;if(old.overrides[oldSource!])overrides[source]=structuredClone(old.overrides[oldSource!]);}
 const textFields:NonNullable<ComponentSwap['textFields']>={};
 if(old.textFields)for(const [path,source] of next){
   const from=previous.get(path);
   if(from&&old.textFields[from]&&overrides[source]?.includes('text'))textFields[source]=[...old.textFields[from]];
 }
 const swaps:Record<string,ComponentSwap>={};for(const [key,source] of next){const before=previous.get(key);if(before&&old.swaps?.[before]&&allowsComponentSlot(doc,nextId,source))swaps[source]=structuredClone(old.swaps[before]);}return {componentId:nextId,mapping,overrides,...(Object.keys(textFields).length?{textFields}:{}),...(Object.keys(swaps).length?{swaps}:{})};
}
export function retargetComponent(doc:DesignDocument,ref:ComponentSwap,mainId:string){const next=rematched(doc,ref.componentId,mainId,ref,ref.mapping[ref.componentId]);return {...next,swaps:next.swaps};}
export function switchComponent(doc:DesignDocument,root:DesignNode,mainId:string){
 const ref=root.instance,main=doc.nodes[mainId];if(!ref||!main?.component)throw new Error('请选择实例和主组件');if(main.type!==root.type)throw new Error('切换的组件容器类型必须相同');
 root.instance=rematched(doc,ref.componentId,mainId,ref,root.id);
}
export function switchNestedComponent(doc:DesignDocument,root:DesignNode,propertyId:string,mainId:string,path:string[]=[]){ const ref=root.instance&&editableExposedReference(doc,root.instance,path),main=ref&&doc.nodes[ref.componentId],p=main?.componentProperties?.find(p=>p.id===propertyId&&p.type==='instance'),slot=p&&doc.nodes[p.targetId],next=doc.nodes[mainId];
 if(!ref||!p||!slot?.instance||!next?.component||next.type!==slot.type||!ref.mapping[slot.id])throw new Error('请选择可替换的嵌套实例和同类型组件');
 ref.swaps??={};const old=ref.swaps[slot.id],base=old||{...ref,componentId:slot.id};
 // synchronizeComponents validates the dependency graph once per transaction.
 if(old?.componentId===mainId||(!old&&slot.instance.componentId===mainId))return;
 ref.swaps[slot.id]=rematched(doc,base.componentId,mainId,base,ref.mapping[slot.id]);
}
export function remapComponents(doc:DesignDocument,source:DesignDocument,mapping:Map<string,string>){
 for(const [oldId,newId] of mapping){
  const n=doc.nodes[newId];if(n.mask)n.mask.sourceId=mapping.get(source.nodes[oldId].mask!.sourceId)!;
  if(n.exposedInstances)n.exposedInstances=n.exposedInstances.map(id=>mapping.get(id)||id);
  if(n.componentProperties)n.componentProperties=n.componentProperties.map(p=>({...p,targetId:mapping.get(p.targetId)||p.targetId,...(p.preferredValues?{preferredValues:p.preferredValues.map(id=>mapping.get(id)||id)}:{})}));
  for(const port of [n.connector?.start,n.connector?.end])if(port)port.nodeId=mapping.get(port.nodeId)||port.nodeId;
  if(n.interactions)n.interactions=n.interactions.map(a=>({...a,...(a.targetId?{targetId:mapping.get(a.targetId)||a.targetId}:{}),...(a.elseTargetId?{elseTargetId:mapping.get(a.elseTargetId)||a.elseTargetId}:{})}));
  const ref=source.nodes[oldId].instance;if(!ref)continue;const main=mapping.get(ref.componentId)||ref.componentId;
  if(!doc.nodes[main]?.component){delete n.instance;continue;}
  const remap=(r:ComponentSwap):ComponentSwap=>{const result:ComponentSwap={componentId:mapping.get(r.componentId)||r.componentId,mapping:{},overrides:{}};for(const [key,value] of Object.entries(r.mapping)){const copy=mapping.get(value);if(!copy)throw new Error('实例复制不完整');result.mapping[mapping.get(key)||key]=copy;}for(const [key,value] of Object.entries(r.overrides))result.overrides[mapping.get(key)||key]=structuredClone(value);if(r.textFields)result.textFields=Object.fromEntries(Object.entries(r.textFields).map(([key,value])=>[mapping.get(key)||key,[...value]]));if(r.swaps)result.swaps=Object.fromEntries(Object.entries(r.swaps).map(([key,value])=>[mapping.get(key)||key,remap(value)]));return result;};
  n.instance=remap(ref);
 }
}

/** Promote only explicitly exposed slots; edits remain scoped to this outer instance. */
export function editableExposedReference(doc:DesignDocument,ref:ComponentSwap,path:string[]):ComponentSwap{
 if(path.length>16)throw new Error('组件嵌套最多 16 层');let current=ref;
 for(const slot of path){if(!doc.nodes[current.componentId]?.exposedInstances?.includes(slot))throw new Error('该嵌套属性尚未暴露');const nested=nestedReference(doc,current,slot);if(!nested)throw new Error('嵌套组件已移除');current.swaps??={};current=current.swaps[slot]??=structuredClone(nested);}
 return current;
}
