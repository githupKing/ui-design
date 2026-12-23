export interface ShortcutKey {key:string;code?:string;ctrlKey:boolean;metaKey:boolean;shiftKey:boolean;altKey:boolean;isComposing?:boolean;keyCode?:number;repeat?:boolean}
/** Only called for an idle text layer. An active editor owns its own key events. */
export function textInputStart(e:ShortcutKey,compatible=false,typeFirst=false):{kind:'text';value:string}|{kind:'composition'}|undefined{
 if(e.ctrlKey||e.metaKey||e.altKey)return;
 if(e.isComposing||e.keyCode===229||e.key==='Process'||e.key==='Dead')return {kind:'composition'};
 // Reserve held keys too, even when the tool ignores key repeats.
 if(compatible&&!e.shiftKey&&e.key.toLowerCase()==='z')return;
 if((compatible||!typeFirst||e.shiftKey||['?','+','=','-'].includes(e.key))&&resolveShortcut(e,true,compatible))return;
 if(e.key!==' '&&/^.$/u.test(e.key))return {kind:'text',value:e.key};
}
export const shortcutGroups = [
 {title:'文字编辑',items:[['bold','选中文字加粗','Mod+B'],['italic','选中文字倾斜','Mod+I'],['underline','选中文字下划线','Mod+U'],['textLink','为选中文字添加链接','Mod+K'],['outlineText','文字转曲','Mod+Shift+O']]},
 {title:'文件',items:[['save','保存当前修改','Mod+S'],['export','导出源文件','Mod+Shift+S'],['help','快捷键面板','?']]},
 {title:'编辑与图层',items:[['undo','撤销','Mod+Z'],['redo','重做','Mod+Shift+Z'],['cut','剪切图层','Mod+X'],['copy','复制图层','Mod+C'],['paste','粘贴图层','Mod+V'],['pasteInPlace','原位粘贴','Mod+Shift+V'],['pasteReplace','粘贴并替换','Mod+Shift+R'],['copyProperties','复制图层属性','Mod+Alt+C'],['pasteProperties','粘贴图层属性','Mod+Alt+V'],['autoLayout','添加 / 移除自动布局','Shift+A'],['visibility','显示 / 隐藏图层','Mod+Shift+H'],['lock','锁定 / 解锁图层','Mod+Shift+L'],['flipX','水平翻转','Shift+H'],['flipY','垂直翻转','Shift+V'],['duplicate','创建副本','Mod+D'],['dragDuplicate','拖动复制图层','Alt+拖动'],['dragKeepParent','拖动时保留所在容器','Mod+拖动'],['resizeRatio','拖动四角临时锁定比例','Shift+拖动'],['group','编组','Mod+G'],['ungroup','取消编组','Mod+Shift+G'],['ungroupVector','解除矢量全部编组','Mod+Alt+Shift+G'],['component','创建组件','Mod+Alt+K'],['selectAll','选择当前页面全部图层','Mod+A'],['editText','编辑文字 / 进入所选容器和组的下一层','Enter'],['parentSelection','选择父图层','Shift+Enter'],['rename','重命名 / 批量重命名','Mod+R / F2'],['delete','删除选中图层','Delete / Backspace'],['up','上移一层','Mod+]'],['down','下移一层','Mod+['],['front','置于顶层','Mod+Shift+]'],['back','置于底层','Mod+Shift+['],['nudge','移动图层（步长可在微调设置修改）','方向键 / Shift+方向键'],['resizeNudge','调整宽高（Shift 使用大步长）','Mod+方向键']]},
 {title:'画布',items:[['findLayers','搜索图层和文字','Mod+F'],['fit','适应全部图层','Shift+1'],['fitSelection','适应选中图层','Shift+2'],['actualSize','缩放至 100%','Shift+0'],['zoomIn','放大','+'],['zoomOut','缩小','−'],['zoomBox','按住框选放大 / 单击放大','Z'],['zoomBack','按住单击缩小','Alt+Z'],['allSlices','导出所有切图','Mod+Shift+E'],['pan','临时平移','Space+拖动'],['rulers','显示 / 隐藏标尺','Shift+R'],['guideMeasure','测量图层或参考线间距','Alt+悬停图层或参考线'],['layoutGrids','显示 / 隐藏布局网格','Shift+G'],['panels','显示 / 隐藏面板','Tab'],['mode','切换编辑 / 研发模式','Shift+D'],['escape','退出工具 / 返回父图层','Esc']]},
 {title:'矢量编辑（双击或回车）',items:[['vectorEnter','编辑选中路径','Enter'],['vectorMulti','加选或取消锚点','Shift+单击'],['vectorAll','全选当前路径的锚点','Mod+A'],['vectorNudge','微调选中锚点','方向键 / Shift+方向键'],['vectorCurve','切换平滑与尖角','双击锚点'],['vectorHeal','删除锚点并修复','Shift+Delete'],['vectorFill','区域填色 / Option 临时清除','B'],['vectorTrim','修剪 / Option 保留划过线段','X'],['vectorSelect','选择锚点','V'],['vectorBranch','绘制分支','P'],['vectorCancel','取消预览 / 返回选择 / 退出编辑','Esc']]},
 {title:'工具',items:[['select','选择','V'],['scale','等比缩放','K'],['marquee','框选','M'],['hand','平移','H'],['frame','容器尺寸 / 自定义画板','F / A'],['rect','矩形','R'],['ellipse','椭圆','O'],['line','直线','L'],['text','文字','T'],['pen','钢笔','P'],['slice','切图','S']]},
] as const;
export function resolveShortcut(e:ShortcutKey,includeRepeated=false,compatible=false,canvasSelection=false):string|undefined{
 if(e.isComposing||e.keyCode===229)return;
 const key=e.key.toLowerCase(),mod=e.metaKey||e.ctrlKey,code=e.code||'',shift=e.shiftKey;
 let action:string|undefined;
 if(mod){
  if(e.altKey&&shift&&(code==='KeyG'||key==='g'))action='ungroupVector';
  else if(e.altKey&&!shift){const letter=/^Key[A-Z]$/.test(code)?code.slice(3).toLowerCase():key;action=({k:'component',c:'copyProperties',v:'pasteProperties'} as Record<string,string>)[letter];}
  else if(!shift&&!e.altKey&&(code==='Backslash'||key==='\\'))action='panels';
  else if(code==='BracketLeft'||['[','{'].includes(key))action=shift?'back':'down';
  else if(code==='BracketRight'||[']','}'].includes(key))action=shift?'front':'up';
  else if(['=','+'].includes(key))action='zoomIn';
  else if(key==='-')action='zoomOut';
  else if(key==='0'&&!shift)action='actualSize';
  else if(key==='/'&&!shift)action='help';
  else if(!e.altKey&&shift&&key==='o')action='outlineText';
  else if(!e.altKey&&shift&&key==='e')action='allSlices';
  else if(!e.altKey&&!shift&&key==='f')action='findLayers';
  else if(!e.altKey&&key.startsWith('arrow'))action='resizeNudge';
  else action=({r:shift?'pasteReplace':'rename',h:shift?'visibility':undefined,l:shift?'lock':undefined,s:shift?'export':'save',z:shift?'redo':'undo',y:!shift?'redo':undefined,d:!shift?'duplicate':undefined,g:shift?'ungroup':'group',c:!shift?'copy':undefined,x:!shift?'cut':undefined,v:shift?'pasteInPlace':'paste',a:!shift?'selectAll':undefined} as Record<string,string|undefined>)[key];
 }else if(!e.altKey){
  if(key==='tab'&&canvasSelection)action=shift?'previousSibling':'nextSibling';
  else if(compatible&&key==='m')action=shift?'marquee':'assets';
  else if(compatible&&!shift&&key==='q')action='region';
  else if(compatible&&!shift&&key==='x')action='connector';
  else if(shift&&(code==='Digit1'||key==='!'||key==='1'))action='fit';
  else if(shift&&(code==='Digit2'||key==='@'||key==='2'))action='fitSelection';
  else if(shift&&(code==='Digit0'||key===')'||key==='0'))action='actualSize';
  else if(key==='?'||shift&&code==='Slash')action='help';
  else if(key==='a'&&shift)action='autoLayout';
  else if(key==='h'&&shift)action='flipX';
  else if(key==='v'&&shift)action='flipY';
  else if(key==='r'&&shift)action='rulers';
  else if(key==='g'&&shift)action='layoutGrids';
  else if(key==='d'&&shift)action='mode';
  else if(key==='enter'&&shift)action='parentSelection';
  else if(['+','='].includes(key))action='zoomIn';
  else if(key==='-')action='zoomOut';
  else if(key.startsWith('arrow'))action='nudge';
  else if(!shift)action=({v:'select',k:'scale',m:'marquee',h:'hand',f:'frame',a:'frame',r:'rect',o:'ellipse',l:'line',t:'text',p:'pen',s:'slice',f2:'rename',delete:'delete',backspace:'delete',escape:'escape',tab:'panels',enter:'editText'} as Record<string,string>)[key];
 }
 if(!includeRepeated&&e.repeat&&action&&!['nudge','resizeNudge','zoomIn','zoomOut','undo','redo'].includes(action))return;
 return action;
}
export function isShortcutInput(target:EventTarget|null){return target instanceof Element&&!!target.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="combobox"]');}

export function shortcutLabel(keys:string,platform:string){
 const mac=/Mac|iPhone|iPad/.test(platform);
 return keys.replaceAll('Mod',mac?'⌘':'Ctrl').replaceAll('Alt',mac?'⌥':'Alt').replaceAll('Shift',mac?'⇧':'Shift');
}
