import {defaultCollectionId,supportsVariable,variableFields,type DesignDocument,type DesignNode,type DesignVariable,type NodeType,type VariableCollection,type VariableField,type VariableValue} from '@design/document';
import type {ImportedAsset} from './import/types';
import {importSVG} from './import/svg';
import {describe} from './plugin-compat';
import type {PluginDetails} from './plugin-details';
import {DesignerCommands,makeNode,newId} from './designer-commands';
import {isLocked,isDescendant} from './geometry';
export const pluginPermissions={'selection.read':'读取当前选择','document.read':'读取当前设计文档','document.write':'修改图层'} as const;
export type PluginPermission=keyof typeof pluginPermissions;
export type PluginUpdate={id:string;changes:Parameters<DesignerCommands['patch']>[1]&{fillRule?:'evenodd'|'nonzero'}};
const fields=new Set(['name','x','y','width','height','rotation','opacity','paint','text','layout','clipContent','fillRule','layoutItem','textAutoHeight','textAutoWidth']);
const creatable=new Set<NodeType>(['frame','group','rect','ellipse','line','text']);
export function validatePluginUpdates(value:unknown,doc:DesignDocument,extra?:ReadonlyMap<string,DesignNode>):PluginUpdate[]{
 if(!Array.isArray(value)||!value.length||value.length>100)throw new Error('每次运行最多修改 100 个图层');
 return value.map(item=>{
  const target=item&&typeof item==='object'&&typeof item.id==='string'?(doc.nodes[item.id]||extra?.get(item.id)):undefined;
  if(!item||typeof item!=='object'||typeof item.id!=='string'||!target||(!extra?.has(item.id)&&isLocked(doc,item.id)))throw new Error('图层不存在或已锁定');
  if(!item.changes||typeof item.changes!=='object'||Array.isArray(item.changes)||!Object.keys(item.changes).length||Object.keys(item.changes).some(k=>!fields.has(k)))throw new Error('插件不能修改此属性');
  if('fillRule' in item.changes&&(!target.path||target.path.regions?.length||!['evenodd','nonzero'].includes(item.changes.fillRule)))throw Error('仅支持普通矢量路径的填充规则');
  if(('textAutoHeight' in item.changes||'textAutoWidth' in item.changes)&&!target.text)throw Error('仅文本支持自动尺寸');
  if('layout' in item.changes){
   const l=item.changes.layout;
   if(target.type!=='frame'||!l||!['none','horizontal','vertical'].includes(l.mode)||!['fixed','hug'].includes(l.widthMode)||!['fixed','hug'].includes(l.heightMode)||
     !Number.isFinite(l.gap)||!Array.isArray(l.padding)||l.padding.length!==4||!l.padding.every(Number.isFinite))throw Error('插件自动布局参数无效');
  }
  if('clipContent' in item.changes&&(target.type!=='frame'||typeof item.changes.clipContent!=='boolean'))throw Error('画板裁剪参数无效');
  if(JSON.stringify(item.changes).length>32000)throw new Error('单个图层的修改内容过大');
  return {id:item.id,changes:structuredClone(item.changes)};
 });
}
export type PluginNavigation={selection?:string[];focus?:string[];zoom?:number};
export type PluginExportFormat='PNG'|'JPG'|'WEBP'|'SVG';
export function pluginSession(doc:DesignDocument,selection:string[],permissions:readonly string[],canEdit:boolean,options:{pageId?:string;namespace?:string;onUI?:(html:string)=>void;exportNode?:(id:string,format:PluginExportFormat,scale:number)=>Promise<string>}={}){
 let navigation:PluginNavigation|undefined;
 const details:PluginDetails[]=[],svgTemplates=new Map<string,DesignNode>();
 const layerBudget=options.namespace?500:100,operationBudget=options.namespace?1000:100;
 const images=new Map<string,ImportedAsset>();
 let svgSize=0;
 const publicNode=(n:DesignNode)=>{
   if(!n.pluginData)return n;
   const {pluginData,...rest}=n;
   return rest;
 };
 const detached=new Set<string>(),moves=new Map<string,{parentId:string;index:number}>(),order:{id:string;index:number}[]=[];
 const updates:PluginUpdate[]=[],creates:DesignNode[]=[],removes:string[]=[],styleCreates:{id:string;nodeId:string;name:string;kind:'color'|'text'}[]=[],styleApplies:{ids:string[];kind:'color'|'text';styleId:string}[]=[],variableOps:{id:string;value:DesignVariable}[]=[],collectionOps:{id:string;value:VariableCollection}[]=[],modeOps:{collectionId:string;mode:string;create:boolean}[]=[],binds:{ids:string[];field:VariableField;id?:string}[]=[],messages:string[]=[];let output:unknown,shownUI=false;
 const requirePermission=(p:PluginPermission)=>{if(!permissions.includes(p))throw new Error('未授权：'+pluginPermissions[p]);};
 const find=(id:string)=>doc.nodes[id]||creates.find(node=>node.id===id);
 const findCollection=(id:string):VariableCollection|undefined=>id===defaultCollectionId?({name:'默认',modes:doc.variables?.modes||['默认'],mode:doc.variables?.mode||'默认'}):collectionOps.find(op=>op.id===id)?.value||doc.variables?.collections?.[id];
 const created=()=>new Map(creates.map(node=>[node.id,node]));
 const count=()=>details.length+detached.size+order.length+moves.size+creates.length+removes.length+updates.length+styleCreates.length+styleApplies.length+variableOps.length+collectionOps.length+modeOps.length+binds.length;
 const writable=()=>{requirePermission('document.write');if(!canEdit)throw new Error('当前没有编辑权限');};
 const parentOf=(id:string)=>{if(doc.pages.some(page=>page.id===id))return true;const node=find(id);if(!node||!['frame','group'].includes(node.type))throw new Error('目标容器必须是页面、画板或组合');if(doc.nodes[id]&&isLocked(doc,id))throw new Error('目标容器已锁定');return true;};
 return {
  request(method:string,arg:unknown):unknown{
   if(method==='compatNavigation'&&options.pageId){
    if(!arg||typeof arg!=='object'||Array.isArray(arg))throw Error('插件定位参数无效');
    const input=arg as PluginNavigation;
    if(input.selection!==undefined)requirePermission('selection.read');
    if(input.zoom!==undefined&&(!Number.isFinite(input.zoom)||input.zoom<=0))throw Error('缩放倍率无效');
    const allowed=(id:string)=>{
     if(typeof id!=='string'||(!permissions.includes('document.read')&&!(permissions.includes('selection.read')&&selection.includes(id))&&!creates.some(n=>n.id===id)))return false;
     let n=find(id);
     while(n){
      if(removes.includes(n.id))return false;
      if(n.parentId===options.pageId)return true;
      n=find(n.parentId);
     }
     return false;
    };
    for(const ids of [input.selection,input.focus]){
     if(ids!==undefined&&(!Array.isArray(ids)||ids.length>1000||!ids.every(allowed)))throw Error('只能定位当前页已授权的图层');
    }
    navigation={selection:input.selection&&[...new Set(input.selection)],focus:input.focus&&[...new Set(input.focus)],zoom:input.zoom};
    return null;
   }
   if(method==='getSelection'){requirePermission('selection.read');if(selection.length>1000)throw new Error('请选择不超过 1000 个图层');return selection.map(id=>doc.nodes[id]).filter(Boolean).map(publicNode);}
   if(method==='getDocument'){requirePermission('document.read');if(JSON.stringify(doc).length>8*1024*1024)throw new Error('插件读取文档的上限为 8 MB，请改用当前选择');return {...doc,nodes:Object.fromEntries(Object.entries(doc.nodes).map(([id,n])=>[id,publicNode(n)]))};}
   if(method==='showUI'){
    if(shownUI)throw new Error('一次插件运行只能打开一个界面');
    if(typeof arg!=='string'||!arg.trim())throw new Error('插件界面 HTML 无效');
    if(new TextEncoder().encode(arg).length>64*1024)throw new Error('插件界面 HTML 不能超过 64 KB');
    if(!options.onUI)throw new Error('当前宿主不支持插件界面');
    shownUI=true;options.onUI(arg);return null;
   }
   if(method==='getNode'){requirePermission('document.read');if(typeof arg!=='string')throw new Error('图层 ID 无效');const n=find(arg);return n?publicNode(n):null;}
   if(method==='getPages'){requirePermission('document.read');return doc.pages.map(page=>({id:page.id,name:page.name,children:[...page.children]}));}
   if(method==='getStyles'){requirePermission('document.read');if(JSON.stringify(doc.styles).length>4*1024*1024)throw new Error('样式读取的上限为 4 MB');return doc.styles;}
   if(method==='exportNode'){
    requirePermission('document.read');if(!options.exportNode)throw new Error('当前宿主不支持节点导出');
    if(!arg||typeof arg!=='object'||Array.isArray(arg))throw new Error('导出参数无效');
    const input=arg as Record<string,unknown>,id=input.id,format=input.format;
    if(typeof id!=='string')throw new Error('图层 ID 无效');
    if(!['PNG','JPG','WEBP','SVG'].includes(String(format)))throw new Error('导出格式无效');
    if(!find(id))throw new Error('图层不存在：'+id);
    const scale=input.scale??1;
    if(typeof scale!=='number'||!Number.isFinite(scale)||scale<0.1||scale>4)throw new Error('导出倍率应为 0.1–4');
    return options.exportNode(id,format as PluginExportFormat,scale).then(data=>{if(!data.startsWith('data:'))throw new Error('宿主返回了无效的导出数据');if(data.length>8*1024*1024)throw new Error('导出数据超过 8 MB');return data;});
   }
   if(method==='compatSvg'&&options.namespace&&options.pageId){
    writable();
    if(typeof arg!=='string'||(svgSize+=new TextEncoder().encode(arg).length)>2*1024*1024)throw Error('单次插件 SVG 总量超过 2 MB');
    const result=importSVG(arg,'SVG',true);
    for(const asset of result.assets)images.set(asset.id,asset);
    const root=result.scene.nodes[result.scene.pages[0].children[0]];
    if(root.children.length===1){
      const path=result.scene.nodes[root.children[0]];
      if(path.type==='path'){
        const group=makeNode('group',root.id,{x:path.x,y:path.y,width:path.width,height:path.height});
        path.parentId=group.id;path.x=0;path.y=0;
        root.children=[group.id];group.children=[path.id];result.scene.nodes[group.id]=group;
      }
    }
    const list=Object.values(result.scene.nodes);
    if(list.length+svgTemplates.size>layerBudget)throw Error('SVG 展开后超过图层上限');
    for(const n of list)svgTemplates.set(n.id,n);
    for(const warning of result.warnings)if(messages.length<8&&!messages.includes(warning))messages.push(warning);
    return list.map(n=>describe(n,result.scene,true));
   }
   if(method==='compatDetails'&&options.namespace&&options.pageId){
    writable();
    const item=arg as PluginDetails;
    if(!item||typeof item.id!=='string'||!find(item.id)||count()>=operationBudget)throw Error('无效的插件图层或操作超限');
    if(!created().has(item.id)||item.swap||item.instanceText)requirePermission('document.read');
    details.push(structuredClone(item));
    return null;
   }
   if(method==='compatDetach'&&options.pageId){
    writable();requirePermission('document.read');
    if(typeof arg!=='string'||count()>=operationBudget||!doc.nodes[arg]?.instance||isLocked(doc,arg)||!isDescendant(doc,arg,options.pageId))throw Error('只能分离当前页未锁定的实例');
    detached.add(arg);return null;
   }
   if(method==='compatReorder'&&options.pageId){
    writable();requirePermission('document.read');
    const {id,index}=arg as {id:string;index:number};
    const node=typeof id==='string'&&find(id);
    if(!node||count()>=operationBudget||!Number.isSafeInteger(index)||index<0||index>100000||isLocked(doc,id)||
      (doc.nodes[id]&&!isDescendant(doc,id,options.pageId)))throw Error('只能调整当前页未锁定的图层顺序');
    order.push({id,index});return null;
   }
   if(method==='compatMove'&&options.pageId){
    writable();requirePermission('document.read');
    const {id,parentId,index}=arg as {id:string;parentId:string;index:number};
    const source=doc.nodes[id],dest=created().get(parentId);
    if(count()>=operationBudget||!source||source.parentId!==options.pageId||isLocked(doc,id)||moves.has(id)||removes.includes(id)||
       !dest||dest.instance||!['group','frame'].includes(dest.type))throw Error('仅支持将当前页未锁定的顶层图层移入新容器');
    let parent=dest;
    while(parent.parentId!==options.pageId){
      const next=created().get(parent.parentId);
      if(!next)throw Error('新容器不在当前页');
      parent=next;
    }
    if(!Number.isSafeInteger(index)||index<0||index>layerBudget)throw Error('图层顺序超出容器范围');
    moves.set(id,{parentId,index});
    return null;
   }
   if(method==='compatCreate'&&options.pageId){
    writable();
    if(count()>=operationBudget||creates.length>=layerBudget)throw Error('插件创建图层超限');
    const {kind,parentId,sourceId}=arg as {kind:string;parentId:string;sourceId:string};
    if(!options.namespace||!['svg','pen','star','component'].includes(kind))requirePermission('document.read');
    if(typeof parentId!=='string'||(parentId!==options.pageId&&!created().has(parentId)&&!isDescendant(doc,parentId,options.pageId)))throw Error('只能在当前页创建组件和副本');
    parentOf(parentId);
    const source=typeof sourceId==='string'&&find(sourceId);
    let node:DesignNode;
    if(kind==='svg'&&options.namespace&&svgTemplates.has(sourceId)){
      const template=svgTemplates.get(sourceId)!;
      node={...structuredClone(template),id:newId(template.type),parentId,children:[]};
    }else if((kind==='star'||kind==='pen')&&options.namespace){
      node=makeNode('path',parentId);
      if(kind==='star'){
        node.shape={kind:'star',count:5,innerRatio:.5,cornerRadius:0};
        node.paint.fill='#CCCCCCFF';node.paint.strokeWidth=0;node.name='星形';
      }
    }else if(kind==='component'){
      node=makeNode('frame',parentId);node.component=true;node.name='组件';
    }else if(kind==='instance'&&source&&source.component){
      // The same component synchronizer that handles the editor expands the
      // instance after the parent and its children have been staged.
      for(let p=find(parentId);p;p=find(p.parentId)){
        if(p.instance||p.id===source.id)throw Error('不能插入实例内部或循环嵌套组件');
      }
      if(removes.includes(source.id))throw Error('主组件已删除');
      node=makeNode(source.type,parentId,{width:source.width,height:source.height});
      node.name=source.name;
      node.instance={componentId:source.id,mapping:{[source.id]:node.id},overrides:{}};
    }else if(kind==='detached'&&source&&source.component&&doc.nodes[source.id]){
      node={...structuredClone(source),id:newId(source.type),parentId,children:[]};
      delete node.component;delete node.componentInfo;delete node.componentVariant;
      delete node.componentProperties;delete node.exposedInstances;delete node.library;
    }else if(kind==='clone'&&source&&doc.nodes[source.id]){
      if(source.instance||source.component||source.library||source.mask||source.connector)throw Error('暂不支持复制带关联的图层');
      node={...structuredClone(source),id:newId(source.type),parentId,children:[]};
      delete node.developmentRevision;
    }else throw Error('无效的插件副本或主组件');
    creates.push(node);
    return {id:node.id};
   }
   if(method==='createNode'){
    writable();if(count()>=operationBudget||creates.length>=layerBudget)throw new Error('插件创建图层超限');
    if(!arg||typeof arg!=='object'||Array.isArray(arg))throw new Error('图层参数无效');
    const input=arg as Record<string,unknown>,type=input.type as NodeType;
    if(!creatable.has(type))throw new Error('插件只能创建画板、组合、矩形、椭圆、直线或文本');
    if(typeof input.parentId!=='string')throw new Error('必须指定父容器');
    parentOf(input.parentId);
    const number=(value:unknown,min:number,max:number,fallback:number)=>typeof value==='number'&&Number.isFinite(value)?Math.max(min,Math.min(max,value)):fallback;
    const node=makeNode(type,input.parentId,{x:number(input.x,-1e6,1e6,0),y:number(input.y,-1e6,1e6,0),width:number(input.width,0,100000,160),height:number(input.height,0,100000,100)});
    if(type!=='line'&&node.width<=0)throw new Error('图层宽度必须大于 0');
    if(input.name!==undefined){if(typeof input.name!=='string'||!input.name.trim())throw new Error('图层名称无效');node.name=input.name.trim().slice(0,120);}
    creates.push(node);return {...node,children:[...node.children]};
   }
   if(method==='deleteNodes'){
    writable();if(!Array.isArray(arg)||!arg.length||arg.length>100)throw new Error('每次最多删除 100 个图层');
    for(const id of [...new Set(arg)]){if(typeof id!=='string')throw new Error('图层 ID 无效');if(doc.pages.some(page=>page.id===id))throw new Error('不能删除页面');const node=find(id);if(!node)throw new Error('图层不存在：'+id);if(doc.nodes[id]&&isLocked(doc,id))throw new Error('图层已锁定：'+id);if(removes.includes(id))continue;if(count()>=100)throw new Error('每次运行最多创建/删除/修改 100 项');removes.push(id);}
    return {queued:removes.length};
   }
   if(method==='updateNodes'){
    writable();const next=validatePluginUpdates(arg,doc,created());if(count()+next.length>operationBudget)throw new Error('插件操作数量超限');if(next.some(item=>removes.includes(item.id)))throw new Error('图层已计划删除，不能再修改');updates.push(...next);return {queued:next.length};
   }
   if(method==='getVariables'){
    requirePermission('document.read');const vars=doc.variables??{modes:['默认'],mode:'默认',items:{}};if(JSON.stringify(vars).length>4*1024*1024)throw new Error('变量读取的上限为 4 MB');
    const result=structuredClone(vars);for(const op of collectionOps){result.collections??={};result.collections[op.id]=structuredClone(op.value);}for(const op of variableOps)result.items[op.id]=structuredClone(op.value);for(const op of modeOps){
     const isDefault=op.collectionId===defaultCollectionId,collection=isDefault?undefined:result.collections?.[op.collectionId],modes=isDefault?result.modes:collection?.modes,active=isDefault?result.mode:collection?.mode;
     if(!modes||active===undefined)continue;
     if(op.create&&!modes.includes(op.mode)){
      for(const variable of Object.values(result.items))if((variable.collectionId||defaultCollectionId)===op.collectionId&&variable.values[op.mode]===undefined)variable.values[op.mode]=structuredClone(variable.values[active]);
      modes.push(op.mode);
     }
     if(isDefault)result.mode=op.mode;else if(collection)collection.mode=op.mode;
    }return result;
   }
   if(method==='createVariableCollection'){
    writable();if(count()>=100)throw new Error('每次运行最多创建/删除/修改 100 项');
    if(!arg||typeof arg!=='object'||Array.isArray(arg))throw new Error('变量集合参数无效');
    const input=arg as Record<string,unknown>,name=input.name,modes=input.modes;
    if(typeof name!=='string'||!name.trim())throw new Error('集合名称无效');
    if(!Array.isArray(modes)||!modes.length||modes.length>16||modes.some(mode=>typeof mode!=='string'||!mode.trim()||mode.length>80)||new Set(modes).size!==modes.length)throw new Error('集合模式无效');
    const id=newId('collection'),value:VariableCollection={name:name.trim().slice(0,120),modes:(modes as string[]).map(mode=>mode.trim()),mode:(modes[0] as string).trim()};
    collectionOps.push({id,value});return id;
   }
   if(method==='setVariableMode'){
    writable();if(!arg||typeof arg!=='object'||Array.isArray(arg))throw new Error('变量模式参数无效');
    const input=arg as Record<string,unknown>,collectionId=typeof input.collectionId==='string'?input.collectionId:defaultCollectionId,mode=input.mode,create=input.create===true;
    if(typeof mode!=='string'||!mode.trim())throw new Error('变量模式无效');
    const collection=findCollection(collectionId);if(!collection)throw new Error('变量集合不存在');if(collection.library)throw new Error('共享集合的模式不能直接编辑');
    const has=collection.modes.includes(mode);if(!has&&!create)throw new Error('模式不存在：'+mode);if(!has&&collection.modes.length>=16)throw new Error('一个集合最多 16 个模式');
    if(count()>=100)throw new Error('每次运行最多创建/删除/修改 100 项');modeOps.push({collectionId,mode,create:!has});return {created:!has};
   }
   if(method==='createVariable'){
    writable();if(count()>=100)throw new Error('每次运行最多创建/删除/修改 100 项');
    if(!arg||typeof arg!=='object'||Array.isArray(arg))throw new Error('变量参数无效');
    const input=arg as Record<string,unknown>,name=input.name,type=input.type as DesignVariable['type'],collectionId=typeof input.collectionId==='string'?input.collectionId:defaultCollectionId;
    if(typeof name!=='string'||!name.trim())throw new Error('变量名称无效');
    if(!['color','number','string','boolean'].includes(type))throw new Error('变量类型无效');
    const vars=doc.variables,collection=collectionId===defaultCollectionId?undefined:findCollection(collectionId),modes=collection?collection.modes:vars?.modes||['默认'];
    if(!modes?.length)throw new Error('变量集合不存在');if(collection?.library)throw new Error('共享集合不能直接新增变量');
    if(input.values!==undefined&&(typeof input.values!=='object'||!input.values||Array.isArray(input.values)))throw new Error('变量值无效');
    const supplied=input.values as Record<string,VariableValue>|undefined,defaults={color:'#000000FF',number:0,string:'',boolean:false} as const;
    const values:Record<string,VariableValue>={};
    for(const mode of modes){const value=supplied?.[mode]??defaults[type];if(value===undefined)throw new Error('变量缺少模式值：'+mode);if(typeof value==='number'&&!Number.isFinite(value))throw new Error('变量数值无效');if(typeof value==='object'&&value!==null&&!('alias' in value&&typeof (value as {alias?:unknown}).alias==='string'))throw new Error('变量值无效');values[mode]=value;}
    if(supplied)for(const key of Object.keys(supplied))if(!modes.includes(key))throw new Error('变量模式不存在：'+key);
    const id=newId('variable'),value:DesignVariable={name:name.trim().slice(0,120),type,values,...(collectionId===defaultCollectionId?{}:{collectionId})};variableOps.push({id,value});return id;
   }
   if(method==='updateVariable'){
    writable();if(!arg||typeof arg!=='object'||Array.isArray(arg))throw new Error('变量参数无效');
    const input=arg as Record<string,unknown>,id=input.id,values=input.values;
    if(typeof id!=='string'||!values||typeof values!=='object'||Array.isArray(values))throw new Error('变量参数无效');
    const existing=variableOps.find(op=>op.id===id)?.value||doc.variables?.items[id];if(!existing)throw new Error('变量不存在：'+id);if(doc.variables?.items[id]?.library)throw new Error('共享变量不能直接编辑');
    const vars=doc.variables,collection=existing.collectionId?vars?.collections?.[existing.collectionId]:undefined,modes=collection?collection.modes:vars?.modes||['默认'];
    for(const [mode,value] of Object.entries(values)){if(!modes.includes(mode))throw new Error('变量模式不存在：'+mode);if(typeof value==='number'&&!Number.isFinite(value))throw new Error('变量数值无效');if(typeof value==='object'&&value!==null&&!('alias' in value&&typeof (value as {alias?:unknown}).alias==='string'))throw new Error('变量值无效');}
    if(count()>=100)throw new Error('每次运行最多创建/删除/修改 100 项');const next={...existing,values:{...existing.values,...values}};variableOps.push({id,value:next});return {queued:Object.keys(values).length};
   }
   if(method==='bindVariable'){
    writable();if(!arg||typeof arg!=='object'||Array.isArray(arg))throw new Error('变量绑定参数无效');
    const input=arg as Record<string,unknown>,ids=input.ids,field=input.field,variableId=input.variableId;
    if(!Array.isArray(ids)||!ids.length||ids.length>100||typeof field!=='string'||!(field in variableFields))throw new Error('变量绑定参数无效');
    if(variableId!==undefined&&variableId!==null&&typeof variableId!=='string')throw new Error('变量 ID 无效');
    if(variableId){const variable=doc.variables?.items[variableId]||variableOps.find(op=>op.id===variableId)?.value;if(!variable)throw new Error('变量不存在：'+variableId);if(variableFields[field as VariableField].type!==variable.type)throw new Error('变量类型与字段不匹配');}
    for(const id of new Set(ids)){if(typeof id!=='string')throw new Error('图层 ID 无效');const node=find(id);if(!node)throw new Error('图层不存在：'+id);if(!supportsVariable(node,field as VariableField))throw new Error('图层不支持此变量字段：'+field);}
    if(count()>=100)throw new Error('每次运行最多创建/删除/修改 100 项');binds.push({ids:[...new Set(ids)] as string[],field:field as VariableField,...(typeof variableId==='string'?{id:variableId}:{})});return {queued:[...new Set(ids)].length};
   }
   if(method==='saveStyle'){
    writable();if(count()>=100)throw new Error('每次运行最多创建/删除/修改 100 项');
    if(!arg||typeof arg!=='object'||Array.isArray(arg))throw new Error('样式参数无效');
    const input=arg as Record<string,unknown>,nodeId=input.nodeId,kind=input.kind;
    if(typeof nodeId!=='string'||(kind!=='color'&&kind!=='text'))throw new Error('样式参数无效');
    const node=find(nodeId);if(!node)throw new Error('图层不存在：'+nodeId);if(kind==='text'&&!node.text)throw new Error('文字样式只能从文本图层保存');
    if(typeof input.name!=='string'||!input.name.trim())throw new Error('样式名称无效');
    const id=newId('style');styleCreates.push({id,nodeId,name:input.name.trim().slice(0,120),kind});return id;
   }
   if(method==='applyStyle'){
    writable();if(!arg||typeof arg!=='object'||Array.isArray(arg))throw new Error('样式应用参数无效');
    const value=arg as Record<string,unknown>,ids=value.ids,kind=value.kind,styleId=value.styleId;
    if(!Array.isArray(ids)||!ids.length||ids.length>100||(kind!=='color'&&kind!=='text')||typeof styleId!=='string')throw new Error('样式应用参数无效');
    const target=doc.styles[styleId]||styleCreates.find(style=>style.id===styleId);
    if(!target||target.kind!==kind)throw new Error('样式类型不匹配或不存在');
    for(const id of new Set(ids)){if(typeof id!=='string')throw new Error('图层 ID 无效');const node=find(id);if(!node)throw new Error('图层不存在：'+id);if(kind==='text'&&!node.text)throw new Error('文字样式只能应用到文本图层');}
    if(count()>=100)throw new Error('每次运行最多创建/删除/修改 100 项');styleApplies.push({ids:[...new Set(ids)],kind,styleId});return {queued:[...new Set(ids)].length};
   }
   if(method==='notify'){if(messages.length>=10)throw new Error('提示次数过多');messages.push(String(arg).slice(0,1000));return null;}
   if(method==='result'){if(JSON.stringify(arg??null).length>64000)throw new Error('输出内容过大');output=arg;return null;}
   throw new Error('不支持的插件操作');
  },
  async prepareImages(add:(file:Blob)=>Promise<string>){
   const saved=new Map<string,string>();
   for(const n of creates){
    if(!n.assetId)continue;
    const image=images.get(n.assetId);
    if(!image)continue;
    if(!saved.has(image.id))saved.set(image.id,await add(new Blob([image.bytes],{type:image.type})));
    n.assetId=saved.get(image.id)!;
   }
  },
  finish(commands:DesignerCommands){
   if(creates.some(n=>n.assetId&&images.has(n.assetId)))throw Error('请先处理 SVG 内嵌图片');
   if(commands.store.getSnapshot()!==doc)throw new Error('文件在插件运行期间发生变化，请重新运行');
   for(let i=0;i<updates.length;i+=100)validatePluginUpdates(updates.slice(i,i+100),doc,created());
   // Imported diagrams can be large. The extra capacity is for new
   // layers only, not for bulk changes to the user's existing objects.
   if(options.namespace){
     const existing=new Set([...updates,...details,...order].map(x=>x.id).concat([...moves.keys()],removes,[...detached]).filter(id=>doc.nodes[id]));
     if(existing.size>100)throw Error('单次最多修改 100 个已有图层');
   }
   // A single instance may expand into many linked layers. Limit the
   // expanded result as well as the number of explicit worker operations.
   let expanded=creates.length;
   function measureInstance(id:string){
     const children=doc.nodes[id]?.children??[];
     const added=creates.filter(n=>n.parentId===id).map(n=>n.id);
     for(const [moved,{parentId}] of moves)if(parentId===id)added.push(moved);
     expanded+=children.length+added.length;
     if(expanded>layerBudget)throw Error('生成的组件实例包含过多图层，每次最多新增 '+layerBudget+' 个图层');
     for(const child of children)measureInstance(child);
     for(const child of added)measureInstance(child);
   }
   for(const node of creates){
     if(node.instance){
       const source=node.instance.componentId;
       measureInstance(source);
       if(removes.some(id=>id===source||isDescendant(doc,source,id)))throw Error('主组件已删除');
     }
   }
   if(count())commands.applyPluginOperations({add:creates,layerBudget,details:details.length?{namespace:options.namespace!,pageId:options.pageId!,items:details}:undefined,detached,moves,order,remove:removes,updates,styles:{create:styleCreates,apply:styleApplies},variables:variableOps,collections:collectionOps,modes:modeOps,binds});
   return {changed:count(),messages,output,...(navigation?{navigation}:{})};
  },
 };
}
