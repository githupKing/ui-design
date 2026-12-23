import {sameSceneValue,type DesignDocument} from '@design/document';
import {publishedResources,type ResourceKind} from './design-system';

type Kind=ResourceKind|'components';
function snapshot(doc:DesignDocument,kind:Kind){
 const items=new Map<string,{name:string;data:unknown}>();
 if(kind!=='components'){
  for(const {id,name} of publishedResources(doc,kind))items.set(id,{name,data:kind==='variables'?doc.variables?.items[id]:doc.styles[id]});
 }else{
  const collect=(id:string):string[]=>[id,...doc.nodes[id].children.flatMap(collect)];
  for(const n of Object.values(doc.nodes))if(n.component){
   const data=collect(n.id).map(id=>doc.nodes[id]);
   items.set(n.id,{name:n.name,data});
  }
 }
 return items;
}
/** Compare published definitions by stable source id, independent of local overrides. */
export function releaseChanges(before:DesignDocument,after:DesignDocument,kind:Kind){
 const old=snapshot(before,kind),next=snapshot(after,kind);
 const changes:{id:string;name:string;kind:'新增'|'移除'|'修改'}[]=[];
 for(const [id,item] of next){
  const previous=old.get(id);
  if(!previous||!sameSceneValue(previous.data,item.data))changes.push({id,name:item.name,kind:previous?'修改':'新增'});
 }
 for(const [id,item] of old)if(!next.has(id))changes.push({id,name:item.name,kind:'移除'});
 return changes;
}
