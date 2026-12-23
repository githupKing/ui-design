import {componentReferences,defaultCollectionId,variableCollection,variableContext,variableFields,resolveVariable,type DesignDocument,type DesignNode,type VariableField} from '@design/document';
import {instanceRoot,containingComponent} from './components';

export function documentationURL(raw?:string){
 if(!raw)return;
 try{
  const parsed=new URL(raw);
  if((parsed.protocol==='https:'||parsed.protocol==='http:')&&!parsed.username&&!parsed.password)return parsed.href;
 }catch{/* Invalid imported metadata remains inert. */}
}

export function componentHandoff(doc:DesignDocument,id:string){
 const selected=doc.nodes[id];if(!selected)return;
 const instance=instanceRoot(doc,id);
 const main=instance?.instance?doc.nodes[instance.instance.componentId]:containingComponent(doc,id);
 const root=instance||main||selected;
 const ref=instance?.instance;
 const overrides=ref?componentReferences(ref).flatMap(r=>Object.entries(r.overrides).flatMap(([source,fields])=>{
  const node=doc.nodes[r.mapping[source]];
  return !node||!fields.length?[]:[{name:node.name,id:node.id,fields}];
 })):[];
 const parameters=main?.componentProperties?.map(p=>{
  const actual=doc.nodes[ref?ref.mapping[p.targetId]:p.targetId];
  const target=ref?.swaps?.[p.targetId]?.componentId||actual?.instance?.componentId||doc.nodes[p.targetId]?.instance?.componentId;
  const value=p.type==='text'?actual?.text?.content:p.type==='boolean'?!!actual?.visible:target?doc.nodes[target]?.name:undefined;
  return {name:p.name,type:p.type,value};
 })||[];
 const tokens:{layer:string;field:string;name:string;codeName?:string;collection:string;mode:string;value:string|boolean|number}[]=[];
 const vars=doc.variables;
 if(vars){
  const scan=(n:DesignNode)=>{
   if(n.variableBindings){
    const modes=variableContext(doc,n.id);
    for(const [key,variable] of Object.entries(n.variableBindings)){
     const item=vars.items[variable];if(!item)continue;
     const cid=item.collectionId||defaultCollectionId,collection=variableCollection(vars,cid);
     if(collection)tokens.push({layer:n.name,field:variableFields[key as VariableField].label,name:item.name,codeName:item.codeName,
      collection:collection.name,mode:modes[cid]||collection.mode,value:resolveVariable(doc,variable,n.id,modes)});
    }
   }
   if(main)for(const child of n.children)scan(doc.nodes[child]);
  };
  scan(root);
 }
 if(!main&&!tokens.length)return;
 return {componentId:main?.id,name:main?.name,instanceId:instance?.id,variant:main?.componentVariant,
   description:main?.componentInfo?.description,url:documentationURL(main?.componentInfo?.url),overrides,parameters,tokens};
}
