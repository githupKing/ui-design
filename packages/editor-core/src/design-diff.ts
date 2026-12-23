import {resolveNode,type DesignDocument,type DesignNode} from '@design/document';
export interface DesignDifference {id:string;name:string;pageId:string;kind:'added'|'removed'|'changed';fields:string[];before?:DesignNode;after?:DesignNode}
const labels:Record<string,string>={name:'名称',type:'类型',parentId:'所属容器',children:'子图层顺序',x:'X',y:'Y',width:'宽度',height:'高度',rotation:'旋转',paint:'填充 / 描边 / 效果',text:'文字',opacity:'透明度',visible:'可见性',locked:'锁定',layout:'自动布局',assetId:'图片',path:'矢量路径',developmentStatus:'开发状态',developmentAssignee:'负责人',developmentDueDate:'截止日期',exportSettings:'导出配置'};
export function stableValue(value:unknown):string {if(value===undefined)return 'undefined';if(Array.isArray(value))return '['+value.map(stableValue).join(',')+']';if(value&&typeof value==='object')return '{'+Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>JSON.stringify(k)+':'+stableValue(v)).join(',')+'}';return JSON.stringify(value);}
export function nodePage(doc:DesignDocument,id:string){let parent=doc.nodes[id]?.parentId;for(let d=0;parent&&doc.nodes[parent]&&d<32;d++)parent=doc.nodes[parent].parentId;return parent||'';}
function subtree(doc:DesignDocument,id:string,set:Set<string>){if(set.has(id)||!doc.nodes[id])return;set.add(id);for(const child of doc.nodes[id].children)subtree(doc,child,set);}
export function compareDesigns(before:DesignDocument,after:DesignDocument,scope?:string):DesignDifference[]{
 const ids=new Set<string>();if(scope){subtree(before,scope,ids);const later=new Set<string>();subtree(after,scope,later);for(const id of later)ids.add(id);}else for(const id of [...Object.keys(before.nodes),...Object.keys(after.nodes)])ids.add(id);
 const result:DesignDifference[]=[];
 for(const id of ids){const a=before.nodes[id],b=after.nodes[id],n=b||a,fields:string[]=[];
  if(a&&b){const aa=resolveNode(before,id),bb=resolveNode(after,id);for(const key of new Set([...Object.keys(aa),...Object.keys(bb)])){if(key==='developmentRevision'||key==='id')continue;if(stableValue((aa as unknown as Record<string,unknown>)[key])!==stableValue((bb as unknown as Record<string,unknown>)[key]))fields.push(labels[key]||key);}}
  if(!a||!b||fields.length)result.push({id,name:n.name,pageId:nodePage(b?after:before,id),kind:!a?'added':!b?'removed':'changed',fields,before:a,after:b});
 }
 if(!scope)for(const key of ['pages','styles','slices','variables','prototype'] as const){if(stableValue(before[key])!==stableValue(after[key]))result.push({id:'document:'+key,name:({pages:'页面与根图层顺序',styles:'共享样式',slices:'切片',variables:'变量',prototype:'原型入口'})[key],pageId:'',kind:'changed',fields:['文档设置']});}
 return result;
}
