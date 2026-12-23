import type {DesignNode,DesignDocument,DevelopmentStatus,ExportSetting} from '@design/document';
import {invert,transformPoint,worldMatrix,type Bounds} from './geometry';
export const developmentLabels={none:'未标记',ready:'准备开发',in_progress:'开发中',done:'已完成'} as const;
export type StatusFilter='all'|'marked'|'none'|DevelopmentStatus;
export function matchesDevelopment(status:DevelopmentStatus|undefined,filter:StatusFilter){return filter==='all'||filter==='marked'&&!!status||(status||'none')===filter;}
export function selectionContainers(doc:DesignDocument,selection:string[]):string[]{
 const ids=new Set<string>();for(const id of selection){let n=doc.nodes[id];while(n&&!['frame','group'].includes(n.type))n=doc.nodes[n.parentId];if(n)ids.add(n.id);}return [...ids];
}
export interface DevelopmentItem {id:string;name:string;pageId:string;path:string;status?:DevelopmentStatus;hidden:boolean;assigneeId?:string;dueDate?:string}
export interface HandoffResource {key:string;nodeId?:string;sliceId?:string;pageId:string;name:string;path:string;source:'configured'|'image'|'slice'|'icon';rules:ExportSetting[];target:{ids:string[];name?:string}|{region:Bounds;pageId:string;name:string};hidden:boolean;status?:DevelopmentStatus}
function boardFor(doc:DesignDocument,id:string){
 let board:string|undefined;
 for(let n=doc.nodes[id];n;n=doc.nodes[n.parentId])if(n.type==='frame')board=n.id;
 return board;
}
export function selectedBoard(doc:DesignDocument,ids:string[]){
 if(!ids.length)return;
 const board=boardFor(doc,ids[0]);
 return board&&ids.every(id=>boardFor(doc,id)===board)?board:undefined;
}
export function boardResources(doc:DesignDocument,resources:HandoffResource[],boardId:string,pageId:string){
 const board=doc.nodes[boardId];if(!board)return [];
 const inverse=invert(worldMatrix(doc,boardId));
 return resources.filter(item=>{
  if(item.pageId!==pageId)return false;
  if(item.nodeId)return boardFor(doc,item.nodeId)===boardId;
  if('ids' in item.target)return item.target.ids.length>0&&item.target.ids.every(id=>boardFor(doc,id)===boardId);
  if(!('region' in item.target))return false;
  // Slices are page coordinates. A region spanning boards stays available at page/file scope.
  const {x,y,width,height}=item.target.region;
  return [x,x+width].every(x=>[y,y+height].every(y=>{
   const p=transformPoint(inverse,{x,y});
   return p.x>=-.001&&p.y>=-.001&&p.x<=board.width+.001&&p.y<=board.height+.001;
  }));
 });
}
export const isConfiguredResource=(r:HandoffResource)=>r.source==='configured'||r.source==='slice';
export function deliveryResources(resources:HandoffResource[],includeHidden=false){
 const hasRules=resources.some(r=>isConfiguredResource(r)&&(includeHidden||!r.hidden));
 return resources.filter(r=>(includeHidden||!r.hidden)&&(!hasRules||isConfiguredResource(r)));
}
// Detect small vector assets once per subtree. A configured node or bitmap is authoritative.
function iconCandidates(doc:DesignDocument,root?:string){
 const candidates=new Set<string>(),composites=new Set<string>();
 type Info={vector:boolean;hasPath:boolean;count:number;explicit:boolean};
 const scan=(id:string):Info=>{
  const n=doc.nodes[id],group=n.type==='frame'||n.type==='group';
  const stats:Info={vector:!n.assetId&&n.type!=='text',hasPath:n.type==='path',count:group?0:1,explicit:!!n.exportSettings?.length};
  for(const child of n.children){
   const part=scan(child);
   stats.explicit||=part.explicit;
   if(!doc.nodes[child].visible)continue;
   stats.vector&&=part.vector;stats.hasPath||=part.hasPath;stats.count+=part.count;
  }
  const size=Math.max(n.width,n.height),min=Math.min(n.width,n.height);
  const named=/(?:^|[ _./-])(?:icon|ic|glyph|symbol)(?:[ _./-]|$)|图标|^icon[A-Z]|Icon$/i.test(n.name);
  // Anonymous artwork needs vector evidence. Named assets may also be composed of simple shapes.
  const compact=size<=64&&size<=min*3&&stats.hasPath&&!n.shape;
  if(stats.vector&&stats.count>0&&stats.count<=64&&min>0&&
      (compact||named&&size<=128)&&!(group&&n.type==='frame'&&!named&&!n.component&&!n.instance&&n.paint.fill.slice(-2)!=='00'))
    {if(!stats.explicit)candidates.add(id);else if(n.exportSettings?.length)composites.add(id);}
  return stats;
 };
 if(root)scan(root);
 else for(const page of doc.pages)page.children.forEach(scan);
 return {candidates,composites};
}
/** Check only the selected subtree in the design inspector. */
export function isHandoffIcon(doc:DesignDocument,id:string){
 const n=doc.nodes[id];
 if(!n||!n.visible||n.assetId||n.text||Math.max(n.width,n.height)>128)return false;
 const result=iconCandidates(doc,id);
 return result.candidates.has(id)||result.composites.has(id);
}
function resourceRules(n:DesignNode,icon:boolean):ExportSetting[]{
 if(n.exportSettings?.length)return n.exportSettings;
 return icon?[{scale:1,suffix:'',format:'SVG'},{scale:2,suffix:'@2x',format:'PNG'}]:[{scale:1,suffix:'',format:'PNG'}];
}
export function handoffIndex(doc:DesignDocument){
 const {candidates:icons,composites}=iconCandidates(doc);
 const layerCounts=new Map<string,number>();
 const containers:DevelopmentItem[]=[],resources:HandoffResource[]=[];
 const visit=(id:string,pageId:string,path:string,hidden:boolean,status?:DevelopmentStatus,covered=false)=>{
  layerCounts.set(pageId,(layerCounts.get(pageId)||0)+1);
  const n=doc.nodes[id];hidden=hidden||!n.visible;status=n.developmentStatus||status;const fullPath=path+' / '+n.name;
  if(n.type==='frame'||n.type==='group')containers.push({id,name:n.name,pageId,path:fullPath,status:n.developmentStatus,hidden,assigneeId:n.developmentAssignee,dueDate:n.developmentDueDate});
  const icon=!covered&&icons.has(id);
  if(n.exportSettings?.length||n.assetId||icon)resources.push({key:'node:'+id,nodeId:id,pageId,name:n.exportAlias||n.name,path:fullPath,source:n.exportSettings?.length?'configured':icon?'icon':'image',rules:resourceRules(n,icon),target:{ids:[id]},hidden,status});
  for(const child of n.children)visit(child,pageId,fullPath,hidden,status,covered||icon||composites.has(id));
 };
 for(const page of doc.pages){for(const id of page.children)visit(id,page.id,page.name,false);for(const slice of Object.values(doc.slices||{}))if(slice.pageId===page.id)resources.push({key:'slice:'+slice.id,sliceId:slice.id,pageId:page.id,name:slice.name,path:page.name+' / '+slice.name,source:'slice',rules:slice.exportSettings,target:{region:{x:slice.x,y:slice.y,width:slice.width,height:slice.height},pageId:page.id,name:slice.name},hidden:false});}
 return {containers,resources,layerCounts};
}
