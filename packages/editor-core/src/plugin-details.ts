import {type DesignDocument,type DesignNode,type OverrideField} from '@design/document';
import {isLocked,isDescendant} from './geometry';
import {switchComponent} from './components';
import {pathFromPenNetwork} from './plugin-pen';

export interface PluginDetails {
 id:string;
 data?:Record<string,string>;
 variant?:{setId:string;values:Record<string,string>};
 swap?:string;
 instanceText?:{source:string;content:string}[];
 pen?:Parameters<typeof pathFromPenNetwork>[0];
}
export type PluginChanges={namespace:string;pageId:string;items:PluginDetails[]};
function strings(value:Record<string,string>,max:number){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length>max||
    Object.entries(value).some(([k,v])=>!k||['__proto__','prototype','constructor'].includes(k)||typeof v!=='string'))throw Error('插件属性格式无效');
 return Object.fromEntries(Object.entries(value));
}

// Run after moves and ordinary patches, before the component synchronizer.
// All edits are applied to the same draft and the caller verifies it before publication.
export function applyPluginDetails(doc:DesignDocument,changes:PluginChanges,created:Set<string>,freshId:()=>string){
 const {pageId,namespace,items}=changes;
 if(!/^[0-9a-f]{64}$/.test(namespace))throw Error('无效的插件数据标识');
 for(const item of items){
   const n=doc.nodes[item.id];
   if(!n||isLocked(doc,n.id)||!isDescendant(doc,n.id,pageId))throw Error('目标图层不存在或已锁定');
   if(item.data!==undefined){
     const value=strings(item.data,64);
     if(JSON.stringify(value).length>16384)throw Error('单层插件数据超过 16 KB');
     if(Object.keys(value).length)(n.pluginData??={})[namespace]=value;
     else if(n.pluginData){delete n.pluginData[namespace];if(!Object.keys(n.pluginData).length)delete n.pluginData;}
   }
   if(item.variant){
     const {setId,values}=item.variant;
     if(!n.component||n.library)throw Error(n.name+' 不是可编辑的主组件');
     if(typeof setId!=='string'||(n.componentVariant?.setId!==setId&&
        (n.parentId!==setId||doc.nodes[setId]?.type!=='frame')))throw Error('主组件必须位于对应的组件集内');
     n.componentVariant={setId,values:strings(values,16)};
   }
   if(item.swap){
     if(typeof item.swap!=='string'||!n.instance||!doc.nodes[item.swap]?.component)throw Error('替换目标必须是主组件');
     switchComponent(doc,n,item.swap);
   }
   if(item.pen){
     if(!n.path||n.connector||n.boolean)throw Error('请选择可编辑的普通路径');
     n.path=pathFromPenNetwork(item.pen,n);delete n.shape;
   }
   if(item.instanceText){
     const ref=n.instance;
     if(!ref||!created.has(n.id)||!Array.isArray(item.instanceText)||item.instanceText.length>500)throw Error('无效的实例文本');
     for(const {source,content} of item.instanceText){
       const main=doc.nodes[source];
       if(typeof source!=='string'||typeof content!=='string'||content.length>32000||!main?.text||!isDescendant(doc,source,ref.componentId)||ref.mapping[source])throw Error('无效的实例文本来源');
       // Seed only the local text override. The normal synchronizer creates
       // its actual placement in the instance and inherits the other fields.
       const id=freshId();
       doc.nodes[id]={...structuredClone(main),id,parentId:n.id,text:{...main.text,content}};
       delete doc.nodes[id].text!.runs;
       ref.mapping[source]=id;
       ref.overrides[source]=['text'];
       (ref.textFields??={})[source]=['content'];
     }
   }
 }
}

export function preservePlacementEdits(node:DesignNode,patch:object){
 const ref=node.instance;
 if(!ref)return;
 const allowed:OverrideField[]=['paint','layoutItem','layout','width','height','opacity','clipContent'];
 const overrides=allowed.filter(key=>Object.hasOwn(patch,key));
 if(overrides.length)ref.overrides[ref.componentId]=overrides;
}
