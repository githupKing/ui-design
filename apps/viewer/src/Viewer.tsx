import type {ManifestResp} from '@design/api-client';
import {TextSnapshot} from '../../editor/src/TextSnapshot';
import {SnippetDownload} from './SnippetDownload';
import {replaceDesignAddress} from '../../../packages/editor-core/src/design-address';
import {WorkspaceHeader,WorkspaceBody} from '@design/shared-ui';
import {Icon} from '../../editor/src/controls';
import editorStyles from '../../editor/src/designer.module.css';
import {CanvasAids,LayoutAidControls,LayoutAidProperties,useLayoutAidVisibility} from '@design/shared-ui';
import {resolveShortcut,isShortcutInput} from '../../../packages/editor-core/src/shortcuts';
import {ContextMenu} from '../../editor/src/ContextMenu';
import type {MenuItem} from '../../../packages/editor-core/src/context-menu';
import {renderExportSVG} from '../../editor/src/asset-export';
import {Destination,namedResources,useExportDestination} from '../../editor/src/ExportDirectory';
import {useToolPreferences} from '../../editor/src/tool-preferences';
import {ShortcutsDialog} from '../../editor/src/ShortcutsDialog';
import {useEffect,useLayoutEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {organizeIcons} from '../../../packages/editor-core/src/icon-resources';
import {handoffIndex,selectedBoard,type HandoffResource} from '../../../packages/editor-core/src/handoff';
import {AllSlicesDialog} from '../../editor/src/AllSlicesDialog';
import {ResourcePanel,useResourceSelection,type ResourceListState} from '../../editor/src/ResourcePanel';
import {renderExportPDF} from '../../editor/src/asset-export';
import {ScrollGroupHeading} from '../../editor/src/ScrollGroupHeading';
import {initialLayerExpansion,LayerHeading,useLayerFinder} from '../../../packages/shared-ui/src/layer-finder';
import {resolveNode} from '@design/document';
import type {CommentPinInfo} from '@design/api-client';
import {CommentPins} from '../../editor/src/CommentPins';
import type {Bounds,CommentAnchor,ReadonlyDocumentStore} from '@design/editor-core';
import {createDesignerRenderer} from '@design/renderer-konva';
import {ComponentHandoff} from './ComponentHandoff';
import {UnitPicker,useInspectUnits} from './UnitPicker';
import {handoffText,textSegments,textStyleCSS,webPlatform,lengthValue,appearanceParameters,displayNumber,effectiveOpacity,inspectNode,measureBetween,toCSS,generateCode,type CodePlatform} from '@design/inspector';
import {DevelopmentPanel,DevelopmentList,type UpdateDevelopment,useVirtualLayers,copyText,UiIcon,type WorkspaceControls,type ImageCache,type ViewerBridge} from '@design/shared-ui';
import {PrototypePreview} from '../../editor/src/PrototypePreview';
import {BoardColors} from './BoardColors';
import styles from './viewer.module.css';
import {ViewerExports} from './ViewerExports';
import {AssetSummary} from '../../editor/src/AssetSummary';
import {CSSLayoutSelect,useInspectOptions} from '../../editor/src/InspectProperties';
import {DesignOverview} from '../../editor/src/DesignOverview';
import {formatZoom,validCanvasViewport,validDesignFocus} from '../../../packages/editor-core/src/design-overview';
import {DraftLinkDialog} from '../../editor/src/DraftLinkDialog';
function ReleaseDetails({release}:{release:ManifestResp}){
 const ref=useRef<HTMLDetailsElement>(null);
 useEffect(()=>{
   const close=(e:PointerEvent)=>{if(ref.current?.open&&!ref.current.contains(e.target as Node))ref.current.open=false;};
   const escape=(e:KeyboardEvent)=>{
     if(ref.current?.open&&e.key==='Escape'){
       e.preventDefault();e.stopPropagation();ref.current.open=false;
       ref.current.querySelector('summary')?.focus();
     }
   };
   window.addEventListener('pointerdown',close);
   window.addEventListener('keydown',escape,true);
   return ()=>{window.removeEventListener('pointerdown',close);window.removeEventListener('keydown',escape,true);};
 },[]);
 return <details className={styles.release} ref={ref}>
   <summary aria-label={'固定交付 v'+release.version+'，查看交付详情'}><span>固定交付 </span>v{release.version}<UiIcon name="down" size={13}/></summary>
   <div>
     <strong>固定交付 v{release.version}</strong>
     <p>{release.releaseArea||'整个文件'}</p>
     {release.releaseNote&&<p>{release.releaseNote}</p>}
     <small>此链接保留发布时的版本。{release.releaseExpiresAt&&<><br/>{new Date(release.releaseExpiresAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})} 到期（北京时间）</>}</small>
   </div>
 </details>;
}

export function Viewer({directoryKey,access,release,localDraft=false,onExportLocal,store,images,name,version,status,bridge,refresh,onHistory,onShare,onMembers,onlineCount,onComments,commentPins=[],onCommentPin,commentLocation,initialFocus,onFocus,onMode,canEdit=false,updateDevelopment}:{directoryKey?:string;access?:ManifestResp;release?:ManifestResp;localDraft?:boolean;onExportLocal?:()=>void;store:ReadonlyDocumentStore;images:Pick<ImageCache,'load'|'dataURL'>;name:string;version:number;status:string;bridge:Pick<ViewerBridge,'navigate'>;onHistory?:()=>void;onShare?:()=>void;onMembers?:()=>void;onlineCount?:number;onComments?:(anchor:CommentAnchor)=>void;commentPins?:CommentPinInfo[];commentLocation?:CommentAnchor;onCommentPin?:(id:string)=>void;refresh:()=>void;updateDevelopment?:UpdateDevelopment}&WorkspaceControls){
 const canCopy=!access?.disableCopy,canDownload=!access?.disableDownload;
 function allowed(action:string){
   if(action==='copyPNG'||action==='copySVG')return canCopy&&canDownload;
   if(action==='export'||action==='allSlices'||action==='slice')return canDownload;
   return canCopy||!action.startsWith('copy');
 }
 const doc=useSyncExternalStore(store.subscribe,store.getSnapshot),[pageId,setPage]=useState(initialFocus?.pageId||doc.pages[0].id),[selected,setSelected]=useState<string[]>(initialFocus?.selection||[]),[zoom,setZoom]=useState(()=>validCanvasViewport(initialFocus?.viewport)?.zoom??1),[inspect,setInspect]=useState(initialFocus?.panels?.right??true),[message,setMessage]=useState(''),[manual,setManual]=useState('');
 const [,setViewportRevision]=useState(0),[overview,setOverview]=useState(false),[collapsed,setCollapsed]=useState(()=>initialLayerExpansion(store,pageId,doc));
 const [aidVisibility,setAidVisibility]=useLayoutAidVisibility();
 const {cssLayout,setCSSLayout,codePlatform,setCodePlatform}=useInspectOptions(store);
 const inspectorContent=useRef<HTMLDivElement>(null);
 const {units,change:changeUnits}=useInspectUnits();
 const length=(v:number,font=false)=>lengthValue(v,codePlatform,units,font);
 const layerTree=useRef<HTMLDivElement>(null);
 const controls=useRef({onMode,canEdit});controls.current={onMode,canEdit};
 const [tab,setTab]=useState<'inspect'|'export'|'resources'>('inspect'),[sliceId,setSliceId]=useState<string>(),[region,setRegion]=useState<Bounds>();
 const select=(ids:string[])=>{setSelected(ids);setSliceId(undefined);setRegion(undefined);};
 const [draftLink,setDraftLink]=useState('');
 const [locating,setLocating]=useState<HandoffResource>();
 // Save the lightweight list state only. Leaving the tab still releases the thumbnails.
 const resourceOrigin=useRef<{focus:ReturnType<typeof currentFocus>;list:ResourceListState;top:number;target:HandoffResource;board?:string}>();
 const restoringList=useRef(false);
 const destination=useExportDestination(store,undefined,directoryKey);
 const index=useMemo(()=>handoffIndex(doc),[doc]);
 const [showParts,setShowParts]=useState(false);
 const icons=useMemo(()=>organizeIcons(doc,namedResources(doc,index.resources,destination.aliases),destination.aliases),[doc,index,destination.aliases]);
 const handoff=useMemo(()=>({...index,resources:showParts?icons.parts:icons.whole}),[index,icons,showParts]);
 const basket=useResourceSelection(store,handoff.resources);
 const {deepSelection}=useToolPreferences();
 const [shortcuts,setShortcuts]=useState(false),[leftOpen,setLeftOpen]=useState(()=>initialFocus?.panels?.left??window.innerWidth>900),[pagesOpen,setPagesOpen]=useState(initialFocus?.pagesOpen??true),[leftTab,setLeftTab]=useState<'layers'|'development'>('layers'),[tool,setTool]=useState<'select'|'hand'|'slice'>('select');
 const panelState=useRef({left:true,right:true});
 const [allSlices,setAllSlices]=useState(false);
 const [preview,setPreview]=useState(false);
 const [menu,setMenu]=useState<{x:number;y:number;ids:string[];targets:string[]}>();
 const openMenu=useRef<(ids:string[],p:{x:number;y:number},hitId?:string)=>void>();
 openMenu.current=(ids,p,hitId)=>{
   const targets=hitId?(selected.length>1&&selected.includes(hitId)?selected:[hitId]):[];
   select(targets);
   setMenu({...p,ids,targets});
 };
 useEffect(()=>{if(!menu)return;const close=(e:PointerEvent)=>{if(!(e.target as Element).closest('[data-layer-menu]'))setMenu(undefined);};window.addEventListener('pointerdown',close);return()=>window.removeEventListener('pointerdown',close);},[menu]);
 useEffect(()=>setMenu(undefined),[pageId,overview]);
 function togglePanels(){
  if(leftOpen||inspect){panelState.current={left:leftOpen,right:inspect};setLeftOpen(false);setInspect(false);}
  else{setLeftOpen(panelState.current.left);setInspect(panelState.current.right);}
 }
 const platforms:CodePlatform[]=['Less','Sass','Android','iOS','React','Flutter'];
 function menuItems():MenuItem[]{
  const ids=menu?.targets||[];
  const target=ids.length===1&&doc.nodes[ids[0]]?.text?resolveNode(doc,ids[0]):undefined;
  const textItems=!target?[]:handoffText(target)?.content===target.text?.content?
    [{id:'copyText',label:'复制文本内容'}]:[{id:'copyText',label:'复制原文'},{id:'copyDisplayText',label:'复制显示文字'}];
  return [...(ids.length?[...textItems,{id:'copyCSS',label:'复制 CSS 代码',disabled:ids.length!==1},{id:'copyCode',label:'复制为其他平台代码',disabled:ids.length!==1,children:platforms.map(p=>({id:'copyCode:'+p,label:'复制 '+p+' 代码'}))},{id:'copyParams',label:'复制图层参数',disabled:ids.length!==1},{id:'copySVG',label:'复制 SVG 代码'},{id:'copyPNG',label:'复制 PNG 图片'},{id:'copyLink',label:localDraft?'复制图层链接（仅本机）':'复制图层链接',disabled:ids.length!==1},{id:'export',label:'导出选中图层'},{id:'fitSelection',label:'缩放到选区',shortcut:'Shift+2'}]:[]),{id:'fit',label:'适应全部图层',shortcut:'Shift+1'},{id:'panels',label:'显示 / 隐藏面板',shortcut:'Tab'},...(menu?.ids.length?[{id:'hits',label:'选择此处图层',children:menu.ids.filter(id=>doc.nodes[id]).map(id=>({id:'select:'+id,label:doc.nodes[id].name}))}]:[])].filter(item=>allowed(item.id));}
 function menuAction(action:string){if(!allowed(action))return;const ids=menu?.targets||[];setMenu(undefined);canvas.current?.focus({preventScroll:true});const snapshot=store.getSnapshot();
  void(async()=>{try{
   if(action.startsWith('select:'))select([action.slice(7)]);
   if(action==='fit')renderer.current?.fit();
   if(action==='fitSelection'&&ids.length)renderer.current?.fit(ids,true);
   if(action==='panels')togglePanels();
   if(action==='export'){setTab('export');setInspect(true);}
   if((action==='copyText'||action==='copyDisplayText')&&ids.length===1&&snapshot.nodes[ids[0]]?.text){
    const node=resolveNode(snapshot,ids[0]);
    if(action==='copyDisplayText')await copy(handoffText(node)!.content,'显示文字');
    else await copy(node.text!.content,'文本');
   }
   if(action==='copyCSS'&&ids.length===1)await copy(toCSS(snapshot,ids[0],cssLayout,units),'CSS');
   if(action.startsWith('copyCode:')&&ids.length===1){
     const platform=platforms.find(p=>action==='copyCode:'+p);
     if(platform){
       const result=generateCode(snapshot,ids[0],platform,cssLayout,units);
       if(!result.code)throw Error(result.warnings[0]||'该图层没有可复制的代码');
       setCodePlatform(platform);setTab('inspect');setInspect(true);
       await copy(result.code,platform);
     }
   }
   if(action==='copyParams'&&ids.length===1)await copy(JSON.stringify(inspectNode(snapshot,ids[0]),null,2),'图层参数');
   if(action==='copyLink'){const url=new URL(window.location.href);url.searchParams.set('page',pageId);url.searchParams.set('node',ids[0]);if(localDraft)setDraftLink(url.href);else await copy(url.href,'链接');}
   if(action==='copySVG')await copy(await renderExportSVG(snapshot,{ids},id=>images.dataURL(id),()=>{if(store.getSnapshot()!==snapshot)throw new Error('文档已变化，请重新复制');}),'SVG');
   if(action==='copyPNG'){if(!navigator.clipboard?.write||typeof ClipboardItem==='undefined')throw new Error('当前浏览器不支持复制 PNG，请使用切图导出');const image=renderer.current!.exportPNG({ids},1).then(data=>fetch(data)).then(r=>r.blob());await navigator.clipboard.write([new ClipboardItem({'image/png':image})]);setMessage('PNG 图片已复制');}
  }catch(error){setMessage(error instanceof Error?error.message:'操作失败');}})();
 }
 const canvas=useRef<HTMLDivElement>(null),renderer=useRef<ReturnType<typeof createDesignerRenderer>>();const page=doc.pages.find(p=>p.id===pageId)||doc.pages[0];
 const layerSearch=useRef<HTMLInputElement>(null);
 const finder=useLayerFinder({owner:store,doc,pageId:page.id,collapsed,setCollapsed,selection:selected,activeId:selected.at(-1),tree:layerTree,canvas,renderer,input:layerSearch,select,label:'搜索研发图层',total:handoff.layerCounts.get(page.id)??0});
 const {rows}=finder;
 const selection=validDesignFocus(doc,{pageId:page.id,selection:selected}).selection;
 // Shift-select retains both measurement endpoints. All single-layer outputs
 // must follow the last valid endpoint, including after a mode or page change.
 const activeId=selection.at(-1),node=activeId?resolveNode(doc,activeId):undefined;
 const boardId=selectedBoard(doc,selection);
 const display=useMemo(()=>node?.text?handoffText(node):undefined,[doc,activeId]);
 const transformed=display&&display.content!==node?.text?.content;
 const segments=useMemo(()=>display?textSegments(display):[],[display]);
 const origin=resourceOrigin.current;
 const inspectorKind=tab==='resources'?'list':selection.length>1?'multi':node?.type||'empty';
 const previewingResource=!!origin&&page.id===origin.target.pageId&&
   ('ids' in origin.target.target?selection.join()===origin.target.target.ids.join():!!sliceId&&sliceId===origin.target.sliceId);
 function previewResource(target:HandoffResource,list:ResourceListState){
   resourceOrigin.current={focus:currentFocus(),list,top:inspectorContent.current?.scrollTop||0,target,board:boardId};
   setPage(target.pageId);setLocating(target);
 }
 function showResources(back=false){if(!canDownload)return;
   if(origin&&previewingResource){
     restoringList.current=true;
     if(back||page.id!==origin.focus.pageId||origin.board!==boardId){
       const prior=validDesignFocus(doc,origin.focus);
       setPage(prior.pageId);select(prior.selection);
     }
   }
   setTab('resources');
 }
 useEffect(()=>setManual(''),[activeId,codePlatform,cssLayout,units]);
 const snippet=useMemo(()=>{
   if(!activeId||!canCopy)return;
   try{return generateCode(doc,activeId,codePlatform,cssLayout,units);}
   catch(error){return {code:'',warnings:[error instanceof Error?error.message:'无法生成代码'],assets:[]};}
 },[doc,activeId,codePlatform,cssLayout,units,canCopy]);
 useLayoutEffect(()=>{if(!canvas.current)return;renderer.current=createDesignerRenderer(canvas.current!,{readonly:true,deepSelection,onContextMenu:(ids,p,_,hitId)=>openMenu.current?.(ids,p,hitId),onSelection:select,onSlice:bounds=>{setSelected([]);setSliceId(undefined);setRegion(bounds);setTab('export');setInspect(true);renderer.current?.setTool('select');setTool('select');},onViewport:v=>{setZoom(v);setViewportRevision(n=>n+1);},loadImage:images.load,onGeometry:()=>{},onScaleGeometry:()=>{},onCreate:()=>{},onTextEdit:()=>{},onError:setMessage});return()=>{renderer.current?.destroy();renderer.current=undefined;};},[store,images,overview]);
 useLayoutEffect(()=>{renderer.current?.render(doc,page.id);},[doc,page.id,store,images,overview]);
 useLayoutEffect(()=>{if(initialFocus?.viewport)renderer.current?.restoreViewport(initialFocus.viewport);else if(selected.length)renderer.current?.fit(selected);},[store,images,overview]);
 const lastInspector=useRef('');
 useLayoutEffect(()=>{
   const nextInspector=JSON.stringify([tab,page.id,inspectorKind]);
   const resetInspector=lastInspector.current!==nextInspector||!!locating;
   lastInspector.current=nextInspector;
   const saved=resourceOrigin.current;
   if(tab==='resources'&&restoringList.current&&saved){
     if(inspectorContent.current)inspectorContent.current.scrollTop=saved.top;
     if(saved.focus.viewport&&page.id===saved.focus.pageId&&selection.join()===saved.focus.selection.join())
       renderer.current?.restoreViewport(saved.focus.viewport);
     restoringList.current=false;
     resourceOrigin.current=undefined;
   }else{
     if(inspectorContent.current&&resetInspector)inspectorContent.current.scrollTop=0;
     if(!locating&&!previewingResource)resourceOrigin.current=undefined;
   }
 },[activeId,selection.length,tab,page.id,locating,sliceId,inspectorKind]);
 function currentFocus(){return {pageId:page.id,selection:finder.previewing?finder.committed:selection,viewport:renderer.current?.getViewport(),panels:{left:leftOpen,right:inspect},pagesOpen};}
 const beforeSlice=useRef<{tab:typeof tab;open:boolean}>();
 function chooseTool(next:typeof tool){if(!allowed(next))return;
   if(next==='slice'&&tool!=='slice')beforeSlice.current={tab,open:inspect};
   setTool(next);renderer.current?.setTool(next);if(next==='slice'){setInspect(true);setTab('export');}}
 useEffect(()=>{onFocus?.(currentFocus());},[page.id,selected,doc,leftOpen,inspect,pagesOpen,finder.previewing]);
 useEffect(()=>{
   if(!finder.previewing&&!locating)replaceDesignAddress({pageId:page.id,selection},onMode?'dev':undefined);
 },[page.id,selected,doc,finder.previewing,locating]);
 useLayoutEffect(()=>{renderer.current?.setSelection(selection);},[selected,doc,overview]);
 useEffect(()=>{if(commentLocation&&!doc.pages.some(p=>p.id===commentLocation.pageId)){setMessage('原页面已删除');return;}if(commentLocation&&doc.pages.some(p=>p.id===commentLocation.pageId)){setPage(commentLocation.pageId);setSelected(commentLocation.nodeId&&doc.nodes[commentLocation.nodeId]?[commentLocation.nodeId]:[]);}},[commentLocation]);
 useEffect(()=>{if(commentLocation?.pageId===page.id){if(doc.nodes[commentLocation.nodeId])renderer.current?.fit([commentLocation.nodeId]);else renderer.current?.focus(commentLocation);}},[commentLocation,page.id]);
 useEffect(()=>{setSliceId(undefined);setRegion(undefined);},[page.id]);
 useEffect(()=>{renderer.current?.setSlice(region||doc.slices?.[sliceId||'']);},[region,sliceId,doc]);
 useEffect(()=>{const key=(e:KeyboardEvent)=>{
  if(menu||overview||e.defaultPrevented||isShortcutInput(e.target)||document.querySelector('[role="dialog"]'))return;
  const action=resolveShortcut(e);if(!action)return;
  if(action==='panels'&&e.target instanceof Element&&e.target.closest('button,a,summary,[role="button"]'))return;
  const handled=['allSlices','findLayers','fit','fitSelection','actualSize','zoomIn','zoomOut','help','select','hand','slice','escape','panels'];if(!handled.includes(action)&&!(action==='mode'&&controls.current.canEdit))return;
  e.preventDefault();
  if(!allowed(action))return;
  if(action==='allSlices'){setAllSlices(true);return;}
  if(action==='findLayers'){
      setLeftOpen(true);setLeftTab('layers');
      requestAnimationFrame(()=>{layerSearch.current?.focus();layerSearch.current?.select();});
      return;
    }
  if(action==='mode')controls.current.onMode?.('edit',currentFocus());
  if(action==='help')setShortcuts(true);
  if(action==='fit')renderer.current?.fit();if(action==='fitSelection'&&selected.length)renderer.current?.fit(selected,true);
  if(action==='actualSize')renderer.current?.zoom(1);if(action==='zoomIn'||action==='zoomOut')renderer.current?.zoom(zoom*(action==='zoomIn'?1.2:1/1.2));
  if(action==='slice')chooseTool('slice');
  if(action==='hand'||action==='select')chooseTool(action);
  if(action==='escape'){
    if(tool==='select'&&(finder.open||finder.active)){finder.cancel();return;}
    chooseTool('select');
    if(tool==='slice'){setTab(beforeSlice.current?.tab||'inspect');setInspect(beforeSlice.current?.open??true);}
    else{setSliceId(undefined);setRegion(undefined);setSelected([]);}
  }
  if(action==='panels')togglePanels();
 };window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[page.id,selected,overview,zoom,leftOpen,inspect,pagesOpen,menu,tool,tab,finder.active,finder.open]);
 useEffect(()=>{if(!locating||locating.pageId!==page.id)return;setRegion(undefined);setSelected('ids' in locating.target?locating.target.ids:[]);setSliceId(locating.sliceId);setTab('export');setInspect(true);if('ids' in locating.target)renderer.current?.fit(locating.target.ids);else if('region' in locating.target){const b=locating.target.region;renderer.current?.focus({x:b.x+b.width/2,y:b.y+b.height/2});}setLocating(undefined);},[locating,page.id]);
 function updateStatus(ids:string[],status:Parameters<UpdateDevelopment>[1]){try{updateDevelopment?.(ids,status);setMessage('开发状态已更新，将随文档保存');}catch(e){setMessage((e as Error).message);}}
 async function copy(text:string,label:string){if(!canCopy)return;if(await copyText(text)){setMessage(label+'已复制');setManual('');}else{setManual(text);setMessage('请选择下方内容手动复制');}}
 function layer(id:string,depth:number,top:number):React.ReactNode{const n=doc.nodes[id],label=finder.label(n);const expanded=finder.active||!collapsed.has(id);return <div key={id} style={{position:'absolute',top,left:0,right:0,height:35}} data-layer-id={id} onContextMenu={e=>{e.preventDefault();openMenu.current?.([id],{x:e.clientX,y:e.clientY},id);}}><div className={`${styles.layerRow} ${selection.includes(id)?styles.selected:''}`} style={{paddingLeft:10+depth*14,opacity:n.visible?1:.5}}>{n.children.length?<button aria-label={(expanded?'折叠 ':'展开 ')+n.name} disabled={finder.active} aria-expanded={expanded} className={styles.disclosure} title="按住 Option / Alt 同时展开或收拢所有子层" onClick={e=>finder.toggle(id,e.altKey)}><UiIcon name={expanded?'down':'chevron'} size={12}/></button>:<span className={styles.leafSpace}/>}<button className={styles.layerSelect} aria-label={'选择 '+label.name} aria-description={label.description} aria-pressed={selection.includes(id)} onDoubleClick={()=>renderer.current?.fit([id])} onClick={e=>{finder.commit();select(e.shiftKey?(selected.includes(id)?selected.filter(k=>k!==id):[...selected,id]):[id]);}}><Icon name={n.component||n.instance?'component':n.type} size={14}/>{label.caption}</button></div></div>;}
 const virtualLayers=useVirtualLayers(layerTree,rows,35,activeId,[],!overview,finder.revealRequest);
 const row=(label:string,value:string|number)=> <div className={styles.row} key={label}><span>{label}</span>{canCopy?<button title={'复制 '+label} aria-label={'复制 '+label} onClick={()=>void copy(String(value),label)}>{value}<small>⧉</small></button>:<output>{value}</output>}</div>;
 const distance=selection.length===2?measureBetween(doc,selection[0],selection[1]):undefined;
 if(overview&&!onMode)return <DesignOverview store={store} images={images} title={name} status={status} canEdit={false} navigate={bridge.navigate} change={()=>setOverview(false)} open={focus=>{setPage(focus.pageId);setSelected(focus.selection);setOverview(false);}}/>;
 const changeMode=(mode:'overview'|'edit'|'dev')=>{if(onMode)onMode(mode,currentFocus());else if(mode==='overview')setOverview(true);};
 return <Destination.Provider value={destination}><div className={styles.viewer}>
  {draftLink&&<DraftLinkDialog url={draftLink} close={()=>setDraftLink('')} message={setMessage} exportSource={onExportLocal}/>}
  {menu&&<ContextMenu x={menu.x} y={menu.y} items={menuItems()} execute={menuAction} close={()=>{setMenu(undefined);canvas.current?.focus();}}/>}
  {shortcuts&&<ShortcutsDialog readOnly canEdit={canEdit} close={()=>setShortcuts(false)}/>}
  {canDownload&&allSlices&&<AllSlicesDialog doc={doc} images={images} resources={handoff.resources} pageId={page.id} boardId={boardId}
    exportPNG={(t,s,f)=>renderer.current!.exportPNG(t,s,f)} close={()=>setAllSlices(false)}/>}
  {preview&&<PrototypePreview initial={boardId} scene={doc} images={images} close={()=>setPreview(false)}/>}
  <WorkspaceHeader name={name} status={`${status} · 版本 ${version}`} mode="dev" onHome={()=>void bridge.navigate('/files')} onShare={onShare} onPreview={()=>setPreview(true)} onSwitchMode={onMode?()=>changeMode('edit'):undefined} canSwitch={canEdit}
   menu={<><button onClick={()=>void bridge.navigate('/files')}>返回工作台</button><button onClick={()=>changeMode('overview')}>全部设计图</button><button aria-label="切换图层面板" onClick={()=>setLeftOpen(v=>!v)}>{leftOpen?'隐藏':'显示'}图层面板</button><button aria-label="切换属性面板" onClick={()=>setInspect(v=>!v)}>{inspect?'隐藏':'显示'}属性面板</button>{onMode&&<button disabled={!canEdit} onClick={()=>changeMode('edit')}>切换编辑模式</button>}{onMembers&&<button onClick={onMembers}>协作成员</button>}{onComments&&<button onClick={()=>onComments({pageId:page.id,nodeId:selection[0]||'',...renderer.current?.center()||{x:0,y:0}})}>评论</button>}{onHistory&&<button onClick={onHistory}>历史版本</button>}{canDownload&&<button onClick={()=>setAllSlices(true)}>导出所有切图</button>}<button onClick={refresh}>刷新云端文件</button><button onClick={()=>setShortcuts(true)}>键盘快捷键 <small>?</small></button></>}
   tools={<nav className={styles.tools} aria-label="研发工具">{([['select','选择','V'],['hand','平移','H'],['slice','切图','S']] as const).filter(([v])=>allowed(v)).map(([value,label,key])=><button key={value} aria-label={label+'工具'} title={`${label} (${key})`} aria-pressed={tool===value} onClick={()=>chooseTool(value)}><Icon name={value} size={20}/></button>)}<span className={styles.modeBadge}>研发模式</span></nav>}
   leadingActions={<>{release&&<ReleaseDetails release={release}/>}{onlineCount!==undefined&&<span data-online className={styles.online} title={`${onlineCount} 人在线 · 同一账号只计一次`}>{onlineCount}<UiIcon name="users" size={15}/></span>}{onComments&&<button data-compact-hide aria-label="评论" title="评论" onClick={()=>onComments({pageId:page.id,nodeId:selection[0]||'',...renderer.current?.center()||{x:0,y:0}})}><UiIcon name="users" size={17}/></button>}</>}
   zoom={<LayoutAidControls label={formatZoom(zoom)} value={aidVisibility} change={setAidVisibility} readonly zoomTo={v=>renderer.current?.zoom(v)} fit={()=>renderer.current?.fit()}/>}/>
  <WorkspaceBody leftOpen={leftOpen} rightOpen={inspect}>
   <aside className={styles.layers} hidden={!leftOpen} aria-label="页面和图层">
    <div className={styles.sidebarTabs} role="tablist" aria-label="左侧面板"><button role="tab" aria-selected={leftTab==='layers'} onClick={()=>setLeftTab('layers')}>图层</button><button role="tab" aria-selected={leftTab==='development'} onClick={()=>setLeftTab('development')}>开发</button></div>
    <div className={styles.pageHeading}><strong>页面</strong><button aria-label={pagesOpen?'收起页面列表':'展开页面列表'} aria-expanded={pagesOpen} onClick={()=>setPagesOpen(v=>!v)}><UiIcon name={pagesOpen?'down':'chevron'} size={16}/></button></div>
    {pagesOpen&&<div className={styles.pageList}>{doc.pages.map(p=><button key={p.id} aria-label={'查看页面 '+p.name} aria-current={page.id===p.id?'page':undefined} onClick={()=>{setPage(p.id);select([]);}}><span>{page.id===p.id?'✓':'·'}</span><span>{p.name}</span></button>)}</div>}
    <div className={styles.layerPanel} hidden={leftTab!=='layers'}>
     {finder.controls}
     <div ref={layerTree} className={styles.tree}><div style={{height:virtualLayers.height,position:'relative'}}>{virtualLayers.items.map(row=>row.heading?<ScrollGroupHeading key={row.id} row={row}/>:layer(row.id,row.depth,row.top))}</div></div>
    </div>
    {leftTab==='development'&&<div className={styles.developmentList}><DevelopmentList items={handoff.containers.filter(i=>i.pageId===page.id)} selected={selection} locate={id=>{select([id]);renderer.current?.fit([id]);setTab('inspect');setInspect(true);}}/></div>}
   </aside>
   <section className={styles.canvasArea} aria-label="画布工作区" data-rulers={aidVisibility.rulers}>
    <div ref={canvas} tabIndex={0} onPointerDown={e=>e.currentTarget.focus({preventScroll:true})} className={styles.canvas} aria-label="只读设计画布"/>
    <CommentPins scene={doc} pageId={page.id} items={commentPins} project={renderer.current?.project} open={id=>onCommentPin?.(id)}/>
    <CanvasAids doc={doc} pageId={page.id} selection={selection} renderer={renderer.current} value={aidVisibility} active={tool==='select'&&!menu&&!preview&&!shortcuts&&!allSlices} hoverMeasure formatDistance={length}/>
    <button className={styles.canvasHelp} aria-label="键盘快捷键" title="键盘快捷键 (?)" onClick={()=>setShortcuts(true)}>?</button>
   </section>
   <aside className={styles.inspector} hidden={!inspect}>
    <div className={styles.inspectorTabs} role="tablist" aria-label="研发面板"><button role="tab" aria-selected={tab==='inspect'} onClick={()=>setTab('inspect')}>标注</button>{canDownload&&<><button role="tab" aria-selected={tab==='resources'} onClick={()=>showResources()}>资源</button><button role="tab" aria-selected={tab==='export'} onClick={()=>setTab('export')}>导出</button></>}</div>
    <div ref={inspectorContent} className={styles.inspectorContent} data-readonly={!canCopy||undefined} onCopy={canCopy?undefined:e=>e.preventDefault()}>
     {(!canCopy||!canDownload)&&<div className={styles.accessHint}>
       {!canCopy&&<span>此链接未开放参数复制</span>}
       {!canDownload&&<span>此链接未开放切图下载</span>}
     </div>}
     {canDownload&&tab==='resources'?<ResourcePanel canCopy={canCopy} showParts={showParts} setShowParts={icons.canSplit?setShowParts:undefined} initial={restoringList.current?origin?.list:undefined} basket={basket} key={boardId||page.id} boardId={boardId} resources={handoff.resources} doc={doc} pageId={page.id} images={images} exportPNG={(t,s,f)=>renderer.current!.exportPNG(t,s,f)} pdf={(t,s)=>renderExportPDF(doc,t,s,()=>renderExportSVG(doc,t,id=>images.dataURL(id),()=>{}))} locate={previewResource} message={setMessage}/>:canDownload&&tab==='export'?<div className={`${editorStyles.inspectorExport} ${styles.exports}`}>{previewingResource&&<button type="button" className={styles.returnList} onClick={()=>showResources(true)}><span aria-hidden="true">← </span>返回资源列表</button>}<ViewerExports canCopy={canCopy} resourceName={previewingResource&&'ids' in origin.target.target?origin.target.target.name:undefined} resourceRules={previewingResource?origin.target.rules:selection.length===1&&!region&&!sliceId?handoff.resources.find(r=>r.nodeId===selection[0])?.rules:undefined} doc={doc} pageId={page.id} selection={selection} sliceId={sliceId} region={region} onSliceTool={()=>chooseTool('slice')} onSlice={id=>{setSelected([]);setRegion(undefined);setSliceId(id);const s=doc.slices?.[id];if(s)renderer.current?.focus({x:s.x+s.width/2,y:s.y+s.height/2});}} onRegion={value=>{setRegion(value);if(!value)setSliceId(undefined);}} renderer={renderer} images={images} message={setMessage}/></div>:<>{node?<><div className={styles.copyHeader}>
      {selection.length>1&&<small>已选 {selection.length} 层 · {canCopy?'当前复制对象':'当前图层'}</small>}
      <LayerHeading node={node}/>
      {distance&&<section><h3>两图层测距</h3>{distance.approximate&&<p>包含旋转，按{distance.common?'共同容器':'页面'}坐标轴上的包围盒测量。</p>}{row('水平间隙',length(distance.horizontalGap))}{row('垂直间隙',length(distance.verticalGap))}{row('左侧偏移',length(distance.leftOffset))}{row('顶部偏移',length(distance.topOffset))}
       {distance.insets&&<><h3>距容器边缘</h3><p>按容器内的图层包围盒计算，负值表示超出容器。</p>
        {row('左边距',length(distance.insets.left))}{row('右边距',length(distance.insets.right))}
        {row('上边距',length(distance.insets.top))}{row('下边距',length(distance.insets.bottom))}</>}
      </section>}
      {canCopy&&<div className={styles.codeOptions}><select aria-label="代码平台" value={codePlatform} onChange={e=>setCodePlatform(e.target.value as CodePlatform)}><option>CSS</option><option>Less</option><option>Sass</option><option>Android</option><option>iOS</option><option>React</option><option>Flutter</option></select>
        {webPlatform(codePlatform)&&<CSSLayoutSelect value={cssLayout} change={setCSSLayout}/>}
      </div>}
      <UnitPicker units={units} change={changeUnits} platform={codePlatform}/>
      {canCopy&&<div className={styles.copyActions}><button disabled={!snippet?.code} onClick={()=>void copy(snippet!.code,codePlatform)}>复制 {codePlatform}</button><button onClick={()=>void copy(JSON.stringify(inspectNode(doc,node.id),null,2),'参数 JSON')}>复制参数 JSON</button></div>}
    </div>
    {canCopy&&canDownload&&selection.length===1&&!node.text&&<AssetSummary doc={doc} id={node.id} images={images} editName onExport={()=>setTab('export')}/>}
    {node.text&&<TextSnapshot text={node.text} content={display?.content??node.text.content} length={length} copy={canCopy?copy:undefined}/>}
    <section><p>相对父容器{canCopy?' · 点击数值复制':' · 只读标注'}</p><div className={styles.metrics}>{row('X',length(node.x))}{row('Y',length(node.y))}{row('宽度',length(node.width))}{row('高度',length(node.height))}{row('旋转',displayNumber(node.rotation)+'deg')}{row('图层透明度',Math.round(node.opacity*100)+'%')}{row('合成透明度',Math.round(effectiveOpacity(doc,node.id)*100)+'%')}</div></section>{canCopy&&boardId&&<BoardColors key={boardId} doc={doc} boardId={boardId} copy={copy} locate={id=>{select([id]);renderer.current?.fit([id]);}}/>}{canCopy&&<ComponentHandoff doc={doc} id={node.id} copy={copy}/>}<section><h3>外观</h3>{appearanceParameters(node,v=>length(v)).map(p=>row(p.label,p.value))}</section>{node.text&&<section><h3>文字排版</h3>{row('字距',length(node.text.letterSpacing,true))}{row('对齐',node.text.align)}
    {row('垂直对齐',node.textAutoHeight||node.textAutoWidth?'自动':({top:'顶部',middle:'居中',bottom:'底部'}[node.text.verticalAlign||'top']))}
    {node.text.textCase&&row('字母大小写',({upper:'全部大写',lower:'全部小写',title:'单词首字母大写',original:'原样'}[node.text.textCase]))}
    {node.text.textWidth&&row('全半角',({normal:'原样',full:'全角',half:'半角'}[node.text.textWidth]))}
    {node.text.kerning&&row('字偶距',node.text.kerning)}
    {node.text.ligatures&&row('标准连笔',node.text.ligatures)}
      {transformed&&<p>显示文字包含编号或排版转换。片段和 CSS 按显示文字的 UTF-16 区间标注，结束位置不计入。</p>}
      {segments.length>0&&<div className={styles.segments}>
        <h3>局部文字样式</h3>
        {canCopy&&display?.runs?.filter(r=>r.style.href).map(r=><button key={'link-'+r.start} title={r.style.href} onClick={()=>void copy(r.style.href!,'文字链接')}>复制「{display.content.slice(r.start,r.end)}」链接</button>)}
        {segments.map(segment=>!canCopy?<div key={segment.start}>
          <strong>{segment.content}</strong>
          {row('字体',segment.style.fontFamily)}{row('字号',length(segment.style.fontSize,true))}
          {row('字重',segment.style.fontWeight)}{row('行高',length(segment.style.lineHeight,true))}
          {row('颜色',segment.style.color)}
        </div>:<div key={segment.start}><button aria-label={'复制片段 '+segment.content.trim()+' 的参数'} onClick={()=>void copy(JSON.stringify(transformed?{...segment,rangeSource:'displayText',offsetUnit:'UTF-16'}:segment,null,2),'片段参数')}>
          <strong>{segment.content}</strong><small>{transformed?'显示文字 · ':''}{segment.start}–{segment.end} · 复制参数</small>
          <span>{segment.style.fontFamily} · {length(segment.style.fontSize,true)} · {segment.style.fontWeight}</span>
          <span><i style={{background:segment.style.color}}/>{segment.style.color} · 行高 {length(segment.style.lineHeight,true)}</span>
        </button><button aria-label={'复制片段 '+segment.content.trim()+' 的 CSS'} onClick={()=>void copy(textStyleCSS(segment.style,units),'片段 CSS')}>复制片段 CSS</button></div>)}
      </div>}
    </section>}{node.layout&&node.layout.mode!=='none'&&<section><h3>自动布局</h3>{row('方向',node.layout.mode)}{row('间距',length(node.layout.gap))}{row('内边距',node.layout.padding.map(n=>length(n)).join(' '))}{row('对齐',node.layout.align)}{row('宽度模式',node.layout.widthMode)}{row('高度模式',node.layout.heightMode)}</section>}<section><h3>布局</h3><div className={styles.boxModel}><span>{length(node.layout?.mode!=='none'?node.layout?.padding[0]||0:0)}</span><div><span>{length(node.layout?.mode!=='none'?node.layout?.padding[3]||0:0)}</span><strong>{length(node.width)} × {length(node.height)}</strong><span>{length(node.layout?.mode!=='none'?node.layout?.padding[1]||0:0)}</span></div><span>{length(node.layout?.mode!=='none'?node.layout?.padding[2]||0:0)}</span></div><p>图层尺寸与内边距</p></section>{canCopy&&<section><h3>代码</h3>{canDownload&&!!snippet?.assets.length&&(codePlatform==='React'||codePlatform==='Flutter')&&<SnippetDownload key={node.id+codePlatform} snippet={snippet} platform={codePlatform} images={images} name={node.name} current={()=>store.getSnapshot()===doc} render={id=>renderer.current!.exportPNG(id,1,'PNG',true)}/>}{snippet?.warnings.map(w=><p key={w}>{w}</p>)}<pre>{snippet?.code}</pre></section>}</>:<section><p>选择图层查看{canCopy?'尺寸、样式与代码':'尺寸和样式'}。按住 Shift 选择两个图层可测量间距。</p></section>}<details className={styles.extraSection}><summary>开发交付信息</summary><DevelopmentPanel doc={doc} selection={selection} update={canEdit&&updateDevelopment?updateStatus:undefined}/></details><details className={styles.extraSection}><summary>网格与参考线</summary><LayoutAidProperties doc={doc} ownerId={node?.type==='frame'?node.id:page.id}/></details>{canCopy&&manual&&<section><textarea aria-label="手动复制参数" readOnly value={manual} onFocus={e=>e.currentTarget.select()}/></section>}</>}</div>
   </aside>
  </WorkspaceBody>
  {message&&<div className={styles.toast} role="status">{message}<button aria-label="关闭提示" onClick={()=>setMessage('')}>×</button></div>}
 </div></Destination.Provider>;
}
