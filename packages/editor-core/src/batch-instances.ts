import {exposedPropertyGroups,type ComponentProperty,type DesignDocument} from '@design/document';
import {variantAxes} from './instance-controls';

/** Resolve each axis against every selected main. Property ids are local to a main. */
export function batchInstances(doc:DesignDocument,ids:string[]){
 const roots=[...new Set(ids)].map(id=>doc.nodes[id]);
 if(roots.length<2||!roots.every(n=>n?.instance))return;
 const mains=roots.map(n=>doc.nodes[n.instance!.componentId]);
 if(!mains.every(n=>n?.component))return;
 const first=mains[0],set=first.componentVariant?.setId;
 const axes:{key:string;value?:string;choices:{name:string;targets:string[]}[]}[]=[];
 if(set&&mains.every(m=>m.componentVariant?.setId===set)){
   const candidates=Object.values(doc.nodes).filter(n=>n.component&&n.componentVariant?.setId===set);
   const matrix=new Map([...new Set(mains)].map(m=>[m,variantAxes(m,candidates)]));
   for(const {key,choices} of matrix.get(first)!){
     const value=first.componentVariant!.values[key];
     const common=choices.flatMap(({name})=>{
       const targets=mains.map(m=>matrix.get(m)!.find(a=>a.key===key)?.choices.find(c=>c.name===name)?.id);
       return targets.every((id):id is string=>!!id)?[{name,targets}]:[];
     });
     if(common.length)axes.push({key,value:mains.every(m=>m.componentVariant!.values[key]===value)?value:undefined,choices:common});
   }
 }
 // Different variants can expose the same instance under different local
 // ids. Match by unambiguous slot paths, never by selection order.
 const groups=roots.map(root=>{
   const index=new Map<string,ReturnType<typeof exposedPropertyGroups>[number]|null>();
   for(const g of exposedPropertyGroups(doc,root.instance!)){
     const key=g.path.length?JSON.stringify(g.path.map(id=>doc.nodes[id].name)):'';
     index.set(key,index.has(key)?null:g);
   }
   return index;
 });
 const properties:{
   name:string;type:ComponentProperty['type'];group:string;label:string;
   value?:string|boolean;propertyIds:string[];paths:string[][];targets:string[];
   choices?:{id:string;name:string;preferred:boolean}[];
 }[]=[];
 let components:typeof roots|undefined;
 for(const [group,head] of groups[0]){
   if(!head)continue;
   const entries=groups.map(index=>index.get(group));
   if(!entries.every((g):g is NonNullable<typeof g>=>!!g))continue;
   for(const {name,type} of doc.nodes[head.ref.componentId].componentProperties||[]){
     const rows=entries.map(({path,ref})=>{
       const matches=doc.nodes[ref.componentId]?.componentProperties?.filter(p=>p.name===name&&p.type===type);
       if(matches?.length!==1)return;
       const p=matches[0],target=doc.nodes[ref.mapping[p.targetId]],source=doc.nodes[p.targetId];
       if(!target||type==='text'&&!target.text||type==='instance'&&!source?.instance)return;
       const value=type==='text'?target.text!.content:type==='boolean'?target.visible:
         ref.swaps?.[p.targetId]?.componentId??source.instance!.componentId;
       return {p,target,path,value};
     });
     if(!rows.every((r):r is NonNullable<typeof r>=>!!r))continue;
     const prop:typeof properties[number]={
       name,type,group,label:group?[...head.path.map(id=>doc.nodes[id].name),name].join(' / '):name,
       paths:rows.map(r=>r.path),targets:rows.map(r=>r.target.id),propertyIds:rows.map(r=>r.p.id),
       value:rows.every(r=>r.value===rows[0].value)?rows[0].value:undefined
     };
     if(type==='instance'){
       const slotType=rows[0].target.type;
       if(rows.some(row=>row.target.type!==slotType))continue;
       components??=Object.values(doc.nodes).filter(n=>n.component);
       const preferred=new Set(rows[0].p.preferredValues?.filter(id=>rows.every(row=>row.p.preferredValues?.includes(id))));
       prop.choices=components.filter(n=>n.type===slotType).map(n=>({
         id:n.id,name:n.name,preferred:preferred.has(n.id)
       })).sort((a,b)=>Number(b.preferred)-Number(a.preferred));
     }
     properties.push(prop);
   }
 }
 return {roots,axes,properties};
}
