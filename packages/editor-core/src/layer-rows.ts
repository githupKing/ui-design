import {displayLayerName,type DesignDocument,type DesignNode} from '@design/document';
import {layerAncestors} from './selection';

export function collapsedBranches(doc:DesignDocument){
 return new Set(Object.keys(doc.nodes).filter(id=>doc.nodes[id].children.length));
}

export function collapsePage(doc:DesignDocument,pageId:string,previous:Set<string>){
 const next=new Set(previous);
 const stack=[...(doc.pages.find(p=>p.id===pageId)?.children||[])];
 while(stack.length){
  const id=stack.pop()!,children=doc.nodes[id]?.children;
  if(!children?.length)continue;
  next.add(id);
  for(const child of children)stack.push(child);
 }
 return next;
}

export function toggleLayerBranch(doc:DesignDocument,current:Set<string>,id:string,recursive=false){
 const next=new Set(current),expand=current.has(id),stack=[id];
 while(stack.length){
  const key=stack.pop()!,node=doc.nodes[key];
  if(!node?.children.length)continue;
  if(expand)next.delete(key);else next.add(key);
  if(recursive)for(const child of node.children)stack.push(child);
 }
 return next;
}

/** Preserve unrelated branches and avoid cloning the set when the path is already visible. */
export function revealLayers(doc:DesignDocument,collapsed:Set<string>,ids:readonly string[]){
 let next=collapsed;
 if(!next.size)return next;
 for(const id of ids)for(const parent of layerAncestors(doc,id)){
   if(!next.has(parent))continue;
   if(next===collapsed)next=new Set(collapsed);
   next.delete(parent);
 }
 return next;
}

export interface LayerRow {id:string;depth:number;heading?:'fixed'|'sticky'|'scroll';size?:number}
export const layerTypes={all:'全部类型',shape:'形状',text:'文字',image:'图片',export:'导出项',mask:'蒙版',group:'组',frame:'容器',component:'组件',instance:'实例'};
export const layerStates={all:'全部状态',locked:'锁定',hidden:'隐藏'};
type Choice<T extends string>=T|readonly T[];
export type LayerFilter={type?:Choice<keyof typeof layerTypes>;state?:Choice<keyof typeof layerStates>};
function choices<T extends string>(value?:Choice<T>):readonly T[]{
 const items=value===undefined?[]:typeof value==='string'?[value]:value;
 return items.some(key=>key==='all')?[]:items;
}

function matchesType(doc:DesignDocument,n:DesignNode,type:keyof typeof layerTypes){
 switch(type){
  case 'shape':return ['rect','ellipse','line','path'].includes(n.type);
  case 'image':return !!n.assetId||n.type==='image';
  case 'mask':return !!n.mask||doc.nodes[n.parentId]?.mask?.sourceId===n.id;
  case 'component':return !!n.component;
  case 'instance':return !!n.instance;
  case 'export':return !!n.exportSettings?.length;
  case 'frame':case 'group':case 'text':return n.type===type;
  default:return true;
 }
}

export type LayerMatch='name'|'content'|'both';
export function layerIdentity(node:DesignNode){
 const name=displayLayerName(node)||'未命名图层';
 const content=node.text?.content.trim().replace(/\s+/g,' ');
 const summary=content!==undefined&&!node.textAutoName&&content!==name?(content||'空文本'):undefined;
 return {name,summary};
}
function searchSource(n:DesignNode,needle:string):LayerMatch|undefined{
 const name=displayLayerName(n).toLocaleLowerCase().includes(needle);
 const body=n.text?.content.toLocaleLowerCase().includes(needle);
 return name?(body?'both':'name'):body?'content':undefined;
}

/** Ancestors provide context. Only direct matches participate in result navigation. */
export function layerSearchResult(doc:DesignDocument,pageId:string,collapsed:ReadonlySet<string>,query='',filter:LayerFilter={}){
 const roots=doc.pages.find(p=>p.id===pageId)?.children||[],needle=query.trim().toLocaleLowerCase();
 const types=choices(filter.type),states=choices(filter.state);
 const active=!!(needle||types.length||states.length);
 const matches=new Set<string>(),ancestors=new Set<string>();
 const sources=new Map<string,LayerMatch>();
 const search=(id:string):boolean=>{
  const n=doc.nodes[id];
  const eligible=(!types.length||types.some(type=>matchesType(doc,n,type)))
   &&(!states.length||states.some(state=>state==='hidden'?!n.visible:n.locked));
  const source=eligible&&needle?searchSource(n,needle):undefined;
  if(source)sources.set(id,source);
  const hit=eligible&&(!needle||!!source);
  if(hit)matches.add(id);
  let found=hit;
  for(const child of n.children)if(search(child))found=true;
  if(found)ancestors.add(id);
  return found;
 };
 if(active)roots.forEach(search);
 const rows:LayerRow[]=[],results:string[]=[];
 const visit=(id:string,depth:number)=>{
  if(active&&!ancestors.has(id))return;
  rows.push({id,depth});
  if(active&&matches.has(id))results.push(id);
  if(!active&&collapsed.has(id))return;
  const parent=doc.nodes[id],children=parent.children;
  // Group the visible layer list only. The document order and exported art stay unchanged.
  if(children.length&&(parent.prototypeScroll||children.some(key=>{
   const mode=doc.nodes[key].prototypePosition?.mode;return mode==='fixed'||mode==='sticky';
  }))){
   for(const heading of ['fixed','sticky','scroll'] as const){
    const ids=children.filter(key=>(!active||ancestors.has(key))&&(doc.nodes[key].prototypePosition?.mode||'scroll')===heading);
    if(!ids.length)continue;
    rows.push({id:'section/'+id+'/'+heading,heading,size:ids.length,depth:depth+1});
    for(let i=ids.length-1;i>=0;i--)visit(ids[i],depth+1);
   }
  }else for(let i=children.length-1;i>=0;i--)visit(children[i],depth+1);
 };
 for(let i=roots.length-1;i>=0;i--)visit(roots[i],0);
 const selectable=rows.some(r=>r.heading)?rows.filter(r=>!r.heading):rows;
 return {rows,selectable,matchCount:active?results.length:selectable.length,results,active,matches,sources};
}
export function layerRows(doc:DesignDocument,pageId:string,collapsed:ReadonlySet<string>,query=''):LayerRow[]{
 return layerSearchResult(doc,pageId,collapsed,query).selectable;
}
