import {hasBooleanArea,strokeLayers,strokeMaxWidth,type DesignDocument} from '@design/document';
import {instanceRoot} from './components';
import {isLocked,topLevelSelection} from './geometry';
import {arrangementSelection} from './smart-arrangement';
import {vectorContainer} from './vector-container';

export interface MenuItem {id:string;label:string;shortcut?:string;disabled?:boolean;children?:MenuItem[];separator?:boolean}
export function editorMenu(doc:DesignDocument,selection:string[],options:{canEdit:boolean;clipboard:boolean;properties:boolean;recentClipboard?:boolean;localDraft?:boolean;pageId?:string;hits?:string[];canvas?:boolean}):MenuItem[]{
 const ids=topLevelSelection(doc,selection),nodes=ids.map(id=>doc.nodes[id]),n=nodes.length===1?nodes[0]:undefined;
 const edit=options.canEdit,mutable=edit&&nodes.length>0&&ids.every(id=>!isLocked(doc,id));
 const parent=nodes[0]?.parentId,siblings=nodes.every(n=>n.parentId===parent),free=!doc.nodes[parent]?.layout||doc.nodes[parent].layout!.mode==='none';
 const structural=mutable&&siblings&&free&&!nodes.some(n=>instanceRoot(doc,n.parentId));
 const item=(id:string,label:string,enabled=true,shortcut?:string):MenuItem=>({id,label,disabled:!enabled,shortcut});
 const sep:MenuItem={id:'separator',label:'',separator:true};
 if(options.pageId)return [item('pageLink',options.localDraft?'复制页面链接（仅本机）':'复制页面链接'),item('duplicatePage','创建页面副本',edit),item('renamePage','重命名页面',edit),sep,item('deletePage','删除页面',edit&&doc.pages.length>1)];
 const recent=options.recentClipboard?[item('pasteRecent','粘贴最近复制的图层',edit)]:[];
 const paste=[item('paste','粘贴',edit&&options.clipboard,'Mod+V'),item('pasteInPlace','原位粘贴',edit&&options.clipboard,'Mod+Shift+V')];
 if(!nodes.length)return [item('pasteHere','粘贴到这里',edit&&options.clipboard),...paste,...recent,item('selectAll','全选',true,'Mod+A'),sep,item('panels','显示 / 隐藏面板',true,'Tab'),item('comments','显示 / 隐藏评论'),item('fit','适应全部图层',true,'Shift+1')];
 const result:MenuItem[]=[item('copy','复制',true,'Mod+C'),item('cut','剪切',mutable,'Mod+X'),...paste,item('duplicate','创建副本',mutable,'Mod+D'),item('pasteReplace','粘贴并替换',mutable&&options.clipboard&&!nodes.some(n=>instanceRoot(doc,n.parentId)),'Mod+Shift+R')];
 if(options.canvas)result.push(item('pasteHere','粘贴到这里',edit&&options.clipboard));
 result.push(...recent);
 result.push({id:'copyAs',label:'复制 / 粘贴为',children:[...(n?.text?[item('copyText','复制文本内容')]:[]),item('copyCSS','复制 CSS 代码',!!n),item('copySVG','复制 SVG 代码'),item('copyPNG','复制 PNG 图片'),item('copyLink',options.localDraft?'复制图层链接（仅本机）':'复制图层链接',!!n),sep,item('copyProperties','复制图层属性',!!n,'Mod+Alt+C'),item('pasteProperties','粘贴图层属性',mutable&&options.properties,'Mod+Alt+V')]},item('rename',nodes.length>1?'批量重命名':'重命名',mutable,'Mod+R'),sep);
 result.push({id:'order',label:'调整层级',disabled:!mutable,children:[item('up','上移一层',mutable,'Mod+]'),item('down','下移一层',mutable,'Mod+['),item('front','移到顶层',mutable,'Mod+Shift+]'),item('back','移到底层',mutable,'Mod+Shift+[')]});
 if(nodes.length>=3)result.push(item('tidy','整理',mutable&&!!arrangementSelection(doc,ids)));
 result.push(item('group','创建编组',structural&&nodes.length>1,'Mod+G'),item('wrap','创建容器',structural),item('ungroup','取消编组',mutable&&nodes.every(n=>(n.type==='group'||n.type==='frame')&&!n.mask&&!n.instance&&!n.component),'Mod+Shift+G'),item('autoLayout',n?.layout?.mode&&n.layout.mode!=='none'?'移除自动布局':'添加自动布局',mutable&&(n?.type==='frame'||structural),'Shift+A'));
 const vector=n&&mutable?vectorContainer(doc,n.id):undefined;
 if(vector)result.push({id:'vectorContent',label:'矢量内容',children:[
  item('selectVectorPaths','选择全部路径'),
  ...(vector.viewport?[item('trimVector','裁去留白',vector.viewport.padding)]:[]),
  item('ungroupVector','解除全部编组',!vector.releaseBlocked,'Mod+Alt+Shift+G')
 ]});
 if(n?.instance)result.push(item('detachInstance','解绑实例',mutable),item('resetInstance','重置实例覆盖',mutable),item('mainComponent','编辑主组件'));
 else if(n?.component)result.push(item('insertInstance','创建组件实例',mutable));
 else result.push(item('component','创建组件',structural,'Mod+Alt+K'));
 if(n?.text)result.push(item('editText','编辑文字',mutable,'Enter'));
 if(nodes.length&&nodes.every(n=>n.text))result.push(item('outlineText','文字转曲',mutable&&!nodes.some(n=>instanceRoot(doc,n.id)),'Mod+Shift+O'));
 if(n?.assetId)result.push(item('crop','裁剪图片',mutable));
 if(n?.path&&!n.boolean&&!n.connector)result.push(item('editPath','编辑矢量路径',mutable));
 if(n?.boolean)result.push(item('flattenBoolean','拼合为普通路径',mutable),item('releaseBoolean','还原布尔源图形',mutable));
 if(n&&['rect','ellipse','line','path'].includes(n.type))result.push(item('outline','轮廓化描边',mutable&&strokeLayers(n.paint).some(s=>s.visible&&strokeMaxWidth(s)>0)));
 if(nodes.length>1){const vector=structural&&nodes.length<=32&&nodes.every(n=>['rect','ellipse','path'].includes(n.type)&&n.ellipseArc?.mode!=='arc'&&n.ellipseArc?.sweep!==0&&hasBooleanArea(n.path));result.push({id:'boolean',label:'布尔运算',disabled:!vector,children:['unite','subtract','intersect','exclude'].map((id,i)=>item(id,['并集','减去顶层','交集','差集'][i],vector))});}
 if(n?.mask)result.push(item('unmask','解除蒙版',mutable));
 else if(nodes.length>1)result.push({id:'mask',label:'设为蒙版',disabled:!structural,children:[item('vectorMask','轮廓蒙版',structural),item('alphaMask','透明蒙版',structural)]});
 result.push(sep,{id:'transform',label:'变换',disabled:!mutable,children:[item('flipX','水平翻转',mutable,'Shift+H'),item('flipY','垂直翻转',mutable,'Shift+V'),sep,item('roundSize','宽高对齐为整数',mutable&&nodes.every(n=>n.type!=='group'&&!n.textAutoHeight)),item('roundPosition','位置对齐为整数',mutable&&free)]},item('visibility',nodes.every(n=>!n.visible)?'显示图层':'隐藏图层',mutable,'Mod+Shift+H'),item('lock',nodes.every(n=>n.locked)?'解锁图层':'锁定图层',edit&&nodes.every(n=>!isLocked(doc,n.parentId)),'Mod+Shift+L'),sep,item('fitSelection','缩放到选区',true,'Shift+2'),item('exportAssets','导出选中图层'),item('delete','删除',mutable,'Delete'));
 if(options.hits?.length)result.push(sep,{id:'hitLayers',label:'选择此处图层',children:options.hits.filter(id=>doc.nodes[id]).map(id=>item('select:'+id,doc.nodes[id].name+(isLocked(doc,id)?' · 已锁定':'')))});
 return result;
}

/** Keyboard and browser clipboard events use the same availability rules, including disabled submenus. */
export function commandEnabled(items:MenuItem[],action:string):boolean{
 return items.some(item=>!item.separator&&!item.disabled&&(item.id===action||!!item.children&&commandEnabled(item.children,action)));
}
