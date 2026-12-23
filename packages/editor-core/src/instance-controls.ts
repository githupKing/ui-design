import {componentReferences,type DesignDocument,type DesignNode,type OverrideField} from '@design/document';

/** Do not silently change another dimension to obtain an available variant.
 * Incomplete matrices can still be traversed with the full component picker. */
export function variantAxes(source:DesignNode,candidates:DesignNode[]){
 const variant=source.componentVariant;
 if(!variant)return [];
 const axes=Object.keys(variant.values);
 const rows=candidates.filter(n=>n.type===source.type&&n.componentVariant?.setId===variant.setId);
 return axes.map(key=>{
   const choices=new Map<string,string|undefined>();
   for(const n of rows){
     const values=n.componentVariant!.values;
     if(!Object.hasOwn(values,key))continue;
     if(!choices.has(values[key]))choices.set(values[key],undefined);
     if(Object.keys(values).length===axes.length&&axes.every(k=>k===key||values[k]===variant.values[k]))choices.set(values[key],n.id);
   }
   return {key,choices:[...choices].map(([name,id])=>({name,id}))};
 });
}

export function instanceOverrides(doc:DesignDocument,root:DesignNode){
 const rows:{id:string;field:OverrideField;name:string}[]=[];
 if(!root.instance)return rows;
 for(const ref of componentReferences(root.instance)){
   for(const [key,fields] of Object.entries(ref.overrides)){
     const target=doc.nodes[ref.mapping[key]];
     if(!target||ref.swaps?.[key])continue;
     for(const field of fields)rows.push({id:target.id,field,name:target.name});
   }
 }
 return rows;
}
