import {DraftLinkDialog} from './DraftLinkDialog';
import {shareView,followView} from '../../../packages/editor-core/src/follow-view';
import {createInlineFormat,InlineFormatContext} from './inline-format';
import {InlineText,type TextSession} from './InlineText';
import {WorkspaceHeader,WorkspaceBody} from '@design/shared-ui';
import {graphicCapacity} from '../../../packages/editor-core/src/tool-graphics';
import {colorPatches,savePalette} from '../../../packages/editor-core/src/tool-colors';
import {translationUpdates} from '../../../packages/editor-core/src/tool-translate';
import {newId} from '../../../packages/editor-core/src/designer-commands';
import {OfficialTools} from './official/OfficialTools';
import type {ImageSource,ToolAction} from './official/common';
import {PluginsDialog} from './PluginsDialog';
import {D2CDialog} from './D2CDialog';
import {PrototypeWidgetPalette,PrototypeWidgetProperties} from './PrototypeWidgetProperties';
import type {PathEditState} from '@design/renderer-konva';
import {useLibraryUpdates} from './useLibraryUpdates';
import {prepareBundledFonts} from '../../../packages/shared-ui/src/font-loading';
import {FontsDialog} from './FontsDialog';
import {availableFont,documentFonts} from '../../../packages/editor-core/src/fonts';
import {BatchRenameDialog,NudgeSettingsDialog} from './BatchEditingDialogs';
import {loadNudgePreferences} from '../../../packages/editor-core/src/batch-editing';
import {CanvasAids,LayoutAidControls,LayoutAidProperties,useLayoutAidVisibility} from '@design/shared-ui';
import {resolveShortcut,isShortcutInput,textInputStart} from '../../../packages/editor-core/src/shortcuts';
import {formatZoom,validCanvasViewport} from '../../../packages/editor-core/src/design-overview';
import {replaceDesignAddress} from '../../../packages/editor-core/src/design-address';
import {clipboardSVG,svgClipboardLayers} from '../../../packages/editor-core/src/clipboard-svg';
import {vectorContainer} from '../../../packages/editor-core/src/vector-container';
import {clipboardImageSources,clipboardImageFile,isClipboardImage} from '../../../packages/editor-core/src/clipboard-images';
import {instanceRoot} from '../../../packages/editor-core/src/components';
import {normalizeImage} from './image-input';
import {drawnShapeGeometry} from '../../../packages/editor-core/src/shape-creation';
import {flushSync} from 'react-dom';
import {commandEnabled,editorMenu} from '../../../packages/editor-core/src/context-menu';
import {ContextMenu} from './ContextMenu';
import {toCSS} from '@design/inspector';
import {selectionTarget,type ClipboardProperties} from '@design/editor-core';
import {canvasSelectionTarget,isPageFrame} from '../../../packages/editor-core/src/selection';
import {captureTransferredLayers,assertTransferredLayers} from '../../../packages/editor-core/src/transfer-layers';
import {clipboardId,clipboardText,saveClipboard,readyClipboard,latestClipboard,type ClipboardEntry} from '../../../packages/editor-core/src/shared-clipboard';
import {useToolPreferences} from './tool-preferences';
import {ShortcutsDialog} from './ShortcutsDialog';
import {textLayerName,automaticLineHeight} from '@design/editor-core';
import {ScrollGroupHeading} from './ScrollGroupHeading';
import {initialLayerExpansion,useLayerFinder} from '../../../packages/shared-ui/src/layer-finder';
import {creationParent} from '@design/editor-core';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent } from 'react';
import { canFillImage,editTextContent, booleanScene, type EditableBoolean, normalizePath, resolveNode, type DesignDocument, type DesignNode, type NodeType, type VectorPath } from '@design/document';
import { DesignerCommands, nodeBounds, invert, isDescendant, isLocked, makeNode, topLevelSelection, transformPoint, worldMatrix, layerAncestors,selectLayerRows,childSelection,siblingSelection,parentSelection,type Bounds,type ClipboardScene, type DocumentStore, type Point } from '@design/editor-core';
import { createDesignerRenderer, selectionSVG, exportPlan,exportArchive,exportJobs,type ExportRule,type ExportTarget,layoutText, measureTextHeight, measureTextWidth, type DesignerRendererOptions, type DesignerTool } from '@design/renderer-konva';
import type { CommentPinInfo, Presence } from '@design/api-client';
import {DevelopmentPanel,useVirtualLayers,copyText,UiIcon,type WorkspaceControls,type WorkspaceMode,type EditorBridge} from '@design/shared-ui';
import {AssetSummary} from './AssetSummary';
import {Destination,useExportDestination} from './ExportDirectory';
import { LocalAssets, download,safeFilename } from './assets';
import { Icon } from './controls';
import { Properties } from './Properties';
import {FramePresets} from './FramePresets';
import {DrawingTools,drawingToolChoices as toolItems} from './DrawingTools';
import {GradientHandles} from './GradientHandles';
import {ComponentDrop,type ComponentDropHandle} from './ComponentDrop';
import {EditorAssets} from './EditorAssets';
import {presetFrame} from '../../../packages/editor-core/src/frame-presets';
import {PrototypeProperties} from './PrototypeProperties';
import {ExportPanel} from './ExportPanel';
import {SavedSlices} from './SavedSlices';
import {renderExportSVG,renderExportPDF,exportFiles} from './asset-export';
import {AllSlicesDialog} from './AllSlicesDialog';
import {PrototypeConnector} from './PrototypeConnector';
import {selectedBoard} from '../../../packages/editor-core/src/handoff';
import {PrototypePreview} from './PrototypePreview';
import {CommentPins} from './CommentPins';
import {CommentsDialog} from './CommentsDialog';
import {LibraryDialog} from './LibraryDialog';
import {vectorTask} from './vector-task';
import {importSource} from './import-source';
import {Modal} from './Modal';
import {ImageCropDialog} from './ImageCropDialog';
import {InspectProperties} from './InspectProperties';
import {SourceFileDialog} from './SourceFileDialog';
import styles from './designer.module.css';

type Renderer=ReturnType<typeof createDesignerRenderer>;
// Mode switches remount the editor. Entries expire with the store's immutable snapshots.
const historyFocus=new WeakMap<DesignDocument,{pageId:string;selection:string[]}>();
export function Designer({store,assets,title,onTitle,onSave,status,bridge,cloud=false,fileId,localDraftId,initialComments=false,initialThread,commentPins=[],commentsChanged,commentError,onThumbnail,thumbnailVersion,onHistory,onShare,onMembers,canRename=true,peers=[],onPresence,initialFocus,onFocus,onMode,canEdit=true}:{store:DocumentStore;assets:LocalAssets;title:string;onTitle:(title:string)=>void;onSave?:()=>Promise<void>;status:string;bridge:EditorBridge;cloud?:boolean;fileId?:string;localDraftId?:string;initialComments?:boolean;initialThread?:string;commentPins?:CommentPinInfo[];commentsChanged?:()=>void;commentError?:string;thumbnailVersion?:number;onThumbnail?:(data:string,version:number)=>Promise<void>;onHistory?:()=>void;onShare?:()=>void;onMembers?:()=>void;canRename?:boolean;peers?:Presence[];onPresence?:(value:Omit<Presence,"clientId"|"userId"|"displayName">)=>void}&WorkspaceControls){
  const doc=useSyncExternalStore(store.subscribe,store.getSnapshot),commands=useRef(new DesignerCommands(store,measureTextHeight,measureTextWidth)).current;
  const libraryUpdates=useLibraryUpdates(doc,bridge);
  const [pageId,setPageId]=useState(initialFocus?.pageId||doc.pages[0].id),[selection,setSelection]=useState<string[]>(initialFocus?.selection||[]),[tool,setTool]=useState<DesignerTool>('select');
  const [zoom,setZoom]=useState(()=>validCanvasViewport(initialFocus?.viewport)?.zoom??1),[snap,setSnap]=useState(true),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[leftOpen,setLeftOpen]=useState(()=>initialFocus?.panels?.left??window.innerWidth>900),[rightOpen,setRightOpen]=useState(initialFocus?.panels?.right??true);
  const [leftTab,setLeftTab]=useState<'layers'|'assets'>('layers'),[pagesOpen,setPagesOpen]=useState(initialFocus?.pagesOpen??true);
  const [collapsed,setCollapsed]=useState(()=>initialLayerExpansion(store,pageId,doc)),[rename,setRename]=useState<string>(),[textEdit,setTextEdit]=useState<TextSession>();
  const [rotationPivot,setRotationPivot]=useState<Point>();
  useEffect(()=>setRotationPivot(undefined),[selection.join('|'),pageId]);
  useLayoutEffect(()=>renderer.current?.setRotationPivot(rotationPivot),[rotationPivot]);
  const destination=useExportDestination(store,canEdit?(id,value)=>commands.exportAlias(id,value):undefined,bridge.getUserId?.()&&fileId?JSON.stringify([bridge.getUserId(),fileId]):undefined);
  const {compatible,deepSelection,typeFirst}=useToolPreferences();
  const componentSearch=useRef<HTMLInputElement>(null);
  const [shortcuts,setShortcuts]=useState(false),[pluginsOpen,setPluginsOpen]=useState<'official'|'installed'|false>(false),[d2cOpen,setD2cOpen]=useState(false);
  const [renameBatch,setRenameBatch]=useState<string[]>(),[nudgeSettings,setNudgeSettings]=useState(false),[fontDialog,setFontDialog]=useState(false);
  const [titleEdit,setTitleEdit]=useState<{id:string;value:string;original:string}>(),titleInput=useRef<HTMLInputElement>(null),titleCancelled=useRef(false);
  const panelState=useRef({left:true,right:true});
  const [aidVisibility,setAidVisibility]=useLayoutAidVisibility();
  const layerAnchor=useRef<string>();
  const [draftLink,setDraftLink]=useState('');
  const [sourceExport,setSourceExport]=useState<{scene:DesignDocument;title:string}>();
  const [pasteReport,setPasteReport]=useState<{source:string;warnings:string[];count:number}>();
  const [importReport,setImportReport]=useState<{source:string;warnings:string[];count:number}>();
  const [allSlices,setAllSlices]=useState(false);
  const [preview,setPreview]=useState(false),[links,setLinks]=useState(false);
  const [libraryOpen,setLibraryOpen]=useState<'components'|'grids'>(),[comments,setComments]=useState(initialComments);
  const [commentThread,setCommentThread]=useState(initialThread),[pinsVisible,setPinsVisible]=useState(true),[,setViewportRevision]=useState(0);
  const [propertyTab,setPropertyTab]=useState<'design'|'prototype'|'inspect'|'export'>('design'),[sliceId,setSliceId]=useState<string>();
  const [pathEditing,setPathEditing]=useState<PathEditState>();
  const [layerMenu,setLayerMenu]=useState<{ids:string[];targets:string[];x:number;y:number;point?:Point;pageId?:string}>();
  const propertyClipboard=useRef<ClipboardProperties>(),clipboardToken=useRef<string>();
  const [cropNode,setCropNode]=useState<DesignNode>();
  const [svgCode,setSVGCode]=useState<string>();
  const [exportDownload,setExportDownload]=useState<{document:DesignDocument;signature:string;url:string;name:string;size:number}>();
  useEffect(()=>()=>{if(exportDownload?.url.startsWith('blob:'))URL.revokeObjectURL(exportDownload.url);},[exportDownload]);
  type DropTarget={id:string;position:'before'|'after'|'inside'};
  const [dropTarget,setDropTarget]=useState<DropTarget>();
  const layerDrag=useRef<{ids:string[];start:Point;point:Point;pointerId:number;handle:HTMLElement;active:boolean}>(),dropRef=useRef<DropTarget>(),suppressClick=useRef(false),layerTree=useRef<HTMLDivElement>(null);
  const canvas=useRef<HTMLDivElement>(null),renderer=useRef<Renderer>(),imageInput=useRef<HTMLInputElement>(null),replaceImageInput=useRef<HTMLInputElement>(null),replaceImageIds=useRef<string[]>([]),sourceInput=useRef<HTMLInputElement>(null),clipboard=useRef<ClipboardScene>(),alive=useRef(true);
  const activeText=useRef<TextSession>();
  const inlineFormat=useMemo(createInlineFormat,[]);
  // Programmatic focus after a command accepts shortcuts. Pointer selection on the
  // actual canvas or a layer row still accepts direct typing, including IME starts.
  const shortcutSurface=useRef<HTMLElement>(null);
  function focusTools(){shortcutSurface.current?.focus({preventScroll:true});}
  const pointer=useRef({x:0,y:0,active:false});
  const actionRef=useRef<DesignerRendererOptions>({} as DesignerRendererOptions),busyRef=useRef(false);
  const page=doc.pages.find(p=>p.id===pageId)||doc.pages[0];
  const pageNodeCount=useMemo(()=>Object.values(doc.nodes).filter(n=>isDescendant(doc,n.id,page.id)).length,[doc,page.id]);
  const layerSearch=useRef<HTMLInputElement>(null);
 const finder=useLayerFinder({owner:store,doc,pageId:page.id,collapsed,setCollapsed,selection,activeId:selection[0],tree:layerTree,canvas,renderer,input:layerSearch,select:setSelection,label:'搜索图层',total:pageNodeCount});
  const {rows,selectable}=finder;
  // View state follows immutable history entries, without entering the file or the collaboration stream.
  useLayoutEffect(()=>{if(!textEdit?.pending)historyFocus.set(doc,{pageId:page.id,selection});},[doc,page.id,selection,textEdit?.pending]);
  function navigateHistory(direction:'undo'|'redo'){
    if(!canEdit||busyRef.current)return;
    const before=store.getSnapshot();
    store[direction]();
    const next=store.getSnapshot();if(next===before)return;
    const target=historyFocus.get(next);
    if(target&&next.pages.some(p=>p.id===target.pageId)){
      setPageId(target.pageId);
      setSelection(target.selection.filter(id=>next.nodes[id]&&isDescendant(next,id,target.pageId)));
    }
    setTool('select');focusTools();
  }
  const [gradient,setGradient]=useState<{id:string;index:number}>();
  const gradientNode=gradient&&selection.length===1&&selection[0]===gradient.id&&doc.nodes[gradient.id]&&canEdit&&rightOpen&&
    propertyTab==='design'&&tool==='select'&&!pathEditing&&!busy&&!isLocked(doc,gradient.id)?resolveNode(doc,gradient.id):undefined;
  const gradientFill=gradient&&gradientNode?.visible&&!gradientNode.assetId?gradientNode.paint.fills?.[gradient.index]:undefined;
  const activeGradient=gradientFill?.visible&&gradientFill.type!=='solid'?gradientFill:undefined;
  useEffect(()=>{if(gradient&&!activeGradient)setGradient(undefined);},[gradient,activeGradient]);
  const dropPreview=useRef<ComponentDropHandle>(null);
  function placeAsset(id:string,client?:Point,commit=false){
    const bounds=canvas.current?.getBoundingClientRect(),view=renderer.current?.getViewport();
    if(!client||!view||!bounds||!canEdit||busyRef.current||client.x<bounds.left||client.x>=bounds.right||client.y<bounds.top||client.y>=bounds.bottom){
      dropPreview.current?.show();return;
    }
    const point={x:(client.x-bounds.left-view.x)/view.zoom,y:(client.y-bounds.top-view.y)/view.zoom};
    if(!commit){dropPreview.current?.show({id,view,point});return;}
    dropPreview.current?.show();
    run(()=>{const created=commands.placeInstance(id,page.id,point);setTool('select');setSelection([created]);canvas.current?.focus({preventScroll:true});});
  }
  const clipboardContext=useRef({page:page.id,canEdit});clipboardContext.current={page:page.id,canEdit};
  const savedSlice=sliceId?doc.slices?.[sliceId]:undefined,slice=savedSlice?.pageId===page.id?savedSlice:undefined;
  function setSlice(value?:Bounds){if(value&&slice)commands.updateSlice(slice.id,value);else setSliceId(undefined);}
  function run(task:()=>void){try{task();}catch(error){setMessage(error instanceof Error?error.message:'操作失败');}}
  async function task(work:()=>Promise<void>){if(busyRef.current)return false;busyRef.current=true;setBusy(true);try{await work();return true;}catch(error){if(alive.current)setMessage(error instanceof Error?error.message:'操作失败');return false;}finally{busyRef.current=false;if(alive.current)setBusy(false);}}
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  useEffect(()=>{if(!selection.length||finder.previewing)return;setSlice(undefined);},[selection,finder.previewing]);
  useEffect(()=>{setSlice(undefined);setLayerMenu(undefined);},[page.id]);
  useEffect(()=>{if(!layerMenu)return;const close=(e:PointerEvent)=>{if(!(e.target as Element).closest('[data-layer-menu]'))setLayerMenu(undefined);};window.addEventListener('pointerdown',close);return()=>window.removeEventListener('pointerdown',close);},[layerMenu]);
  function currentFocus(){return {pageId:page.id,selection:finder.committed,viewport:renderer.current?.getViewport(),panels:{left:leftOpen,right:rightOpen},pagesOpen};}
  function switchMode(mode:WorkspaceMode){if(busyRef.current)return;finishText();onMode?.(mode,currentFocus());}
  function openExport(){finishText();setPropertyTab('export');setRightOpen(true);}
  function togglePanels(){
    if(leftOpen||rightOpen){panelState.current={left:leftOpen,right:rightOpen};setLeftOpen(false);setRightOpen(false);}
    else{setLeftOpen(panelState.current.left);setRightOpen(panelState.current.right);}
  }
  function closeMenu(){setLayerMenu(undefined);canvas.current?.focus({preventScroll:true});}
  function openLayerMenu(ids:string[],position:Point,point?:Point){
    finishText();const picked=ids.length?(canEdit&&!isPageFrame(doc,ids[0])?canvasSelectionTarget(doc,ids[0],selection):selectionTarget(doc,ids[0],selection)):undefined;
    const targets=point?(ids.some(id=>selection.includes(id))?selection:picked?[picked]:[]):selection.includes(ids[0])?selection:ids;
    setSelection(targets);setLayerMenu({ids,targets,...position,point});
  }
  function copyLink(nodeId?:string,targetPage=page.id){const url=new URL(window.location.href);url.searchParams.set('page',targetPage);if(nodeId)url.searchParams.set('node',nodeId);else url.searchParams.delete('node');if(!cloud){setDraftLink(url.href);return;}void copyText(url.href).then(ok=>setMessage(ok?'链接已复制':'浏览器未允许复制链接'));}
  function copyLayers(ids:string[],cut=false,event?:ClipboardEvent,properties=false){
    if(!ids.length||busyRef.current||cut&&!canEdit)return;
    void task(async()=>{
      const owner=bridge.getUserId?.();if(!owner)throw new Error('请登录后复制图层');
      const snapshot=store.getSnapshot(),captured=commands.capture(ids),value=properties?commands.captureProperties(ids[0]):captureTransferredLayers(snapshot,ids);
      const entry:ClipboardEntry={id:crypto.randomUUID(),owner,createdAt:Date.now(),sourceScope:assets.clipboardScope,kind:properties?'properties':'layers',status:'pending'};
      const text=clipboardText(entry.id);event?.clipboardData?.setData('text/plain',text);
      const written=event?Promise.resolve(true):copyText(text);setMessage('正在复制图层与图片…');
      try{
        await saveClipboard(entry);
        if(properties)entry.properties=value;
        else{const layers=value as ReturnType<typeof captureTransferredLayers>;entry.roots=layers.roots;entry.dependencies=layers.dependencies;entry.data=await assets.native(layers.document,'复制的图层');}
        if(!alive.current||bridge.getUserId?.()!==owner)throw new Error('登录或文件状态已变化，请重新复制');
        entry.status='ready';await saveClipboard(entry);
        clipboardToken.current=entry.id;if(properties)propertyClipboard.current=value as ClipboardProperties;else clipboard.current=captured;
        if(cut){if(store.getSnapshot()!==snapshot||!clipboardContext.current.canEdit)throw new Error('复制已完成，但文件已变化，未删除原图层；请重新剪切');commands.remove(ids);setSelection([]);}
        setMessage(await written?(properties?'图层属性已复制，可在其他文件粘贴':'图层已复制，可在其他文件或标签页粘贴'):'已复制到本机剪贴板；请在目标文件右键使用“粘贴最近复制的图层”');
      }catch(error){if(entry.status!=='ready'){entry.status='failed';entry.data=undefined;entry.properties=undefined;entry.error='复制未完成，请在源文件重试';await saveClipboard(entry).catch(()=>{});}await written;throw error;}
    });
  }
  function pasteClipboard(action:string,ids=selection,context?:{text?:string;point?:Point;parentId?:string;recent?:boolean}){
    if(!canEdit||busyRef.current)return;
    const snapshot=store.getSnapshot(),currentPage=page.id,parentId=context?.parentId||targetParent('rect'),center=renderer.current?.center()||{x:0,y:0};
    void task(async()=>{
      const owner=bridge.getUserId?.();if(!owner)throw new Error('请登录后粘贴');
      let entry:ClipboardEntry|undefined;
      if(context?.recent)entry=await latestClipboard(owner,action==='pasteProperties'?'properties':'layers');
      else{
        let text=context?.text,html='',svgMime='';const images:File[]=[];
        if(text===undefined){
          try{
            if(navigator.clipboard.read){for(const item of await navigator.clipboard.read()){
              const imageType=item.types.find(type=>type.startsWith('image/')&&type!=='image/svg+xml');
              for(const type of item.types){
              if(type==='text/plain')text=await (await item.getType(type)).text();
              else if(type==='text/html')html=await (await item.getType(type)).text();
              else if(type==='image/svg+xml')svgMime=await (await item.getType(type)).text();
              else if(type===imageType)images.push(new File([await item.getType(type)],'粘贴的图片',{type}));
            }}}else text=await navigator.clipboard.readText();
          }catch{try{text=await navigator.clipboard.readText();}catch{throw new Error('浏览器未允许读取剪贴板，请按 ⌘/Ctrl+V，或右键“粘贴最近复制的图层”');}}
        }
        text??='';
        const id=clipboardId(text);
        if(!id&&['paste','pasteHere','pasteInPlace'].includes(action)){
          const insertion={snapshot,currentPage,parentId,center:context?.point||insertionCenter(snapshot,parentId,center),owner};
          const svg=clipboardSVG(text,html,svgMime);if(svg){await insertSVG(new File([svg],'粘贴的 SVG.svg',{type:'image/svg+xml'}),insertion);return;}
          const sources=images.length?images:clipboardImageSources(text,html);if(sources.length){await insertImages(sources,insertion,action==='paste'?ids:[]);return;}
        }
        if(!id)throw new Error('剪贴板中没有可粘贴的图层或图片，请先复制需要插入的内容');
        entry=await readyClipboard(owner,id);
      }
      if(!entry)throw new Error('没有最近复制的图层，请先在源文件复制');
      const valid=()=>{if(!alive.current||bridge.getUserId?.()!==owner||!clipboardContext.current.canEdit||clipboardContext.current.page!==currentPage||store.getSnapshot()!==snapshot)throw new Error('粘贴期间文件或权限已变化，请重新粘贴');};
      valid();
      if(action==='pasteProperties'){
        if(entry.kind!=='properties'||!entry.properties||typeof entry.properties!=='object')throw new Error('请先复制图层属性');
        commands.pasteProperties(ids,entry.properties as ClipboardProperties);setMessage('已粘贴图层属性');return;
      }
      if(entry.kind!=='layers'||!entry.data||!entry.roots||!entry.dependencies)throw new Error('请先复制图层，而非图层属性');
      // Keep existing same-editor semantics, while every durable record is self-contained.
      if(entry.id===clipboardToken.current&&entry.sourceScope===assets.clipboardScope&&clipboard.current){
        const copy=clipboard.current,first=copy.document.nodes[copy.roots[0]],samePage=first&&(first.parentId===page.id||isDescendant(doc,first.parentId,page.id));
        const created=action==='pasteReplace'?commands.pasteReplace(copy,ids):action==='pasteHere'?commands.pasteAt(copy,parentId,context?.point||center):commands.paste(copy,samePage?undefined:page.id,action==='pasteInPlace');setSelection(created);return;
      }
      setMessage('正在粘贴图层并准备目标文件图片…');
      const imported=await assets.importNative(new File([entry.data],'clipboard.design'));
      const value={document:imported.scene,roots:entry.roots,dependencies:entry.dependencies};assertTransferredLayers(value);
      if(Object.keys(snapshot.nodes).length+Object.keys(value.document.nodes).length>10000)throw new Error('目标文件将超过 10000 个图层，请减少选区后重试');
      valid();value.document=await assets.prepare(value.document);valid();
      const created=commands.pasteTransferred(value,{parentId,...(action==='pasteHere'?{point:context?.point||center}:action==='pasteInPlace'?{inPlace:true}:{center}),...(action==='pasteReplace'?{replace:ids}:{})});
      setSelection(created);setTool('select');setMessage(`已粘贴 ${created.length} 个图层${value.dependencies.length?'，依赖主组件已保存到“粘贴组件”页面':''}`);
    });
  }
  /** Menus and shortcuts use the same commands and permission gate. */
  function available(action:string,ids:string[]){
    return commandEnabled(editorMenu(store.getSnapshot(),ids,{canEdit:canEdit&&!busyRef.current,clipboard:true,properties:true,recentClipboard:true}),action);
  }
  function editAction(action:string,ids=selection):boolean{
    const actions=['copy','copyProperties','cut','paste','pasteRecent','pasteInPlace','pasteReplace','pasteProperties','duplicate','group','wrap','ungroup','ungroupVector','selectVectorPaths','trimVector','component','autoLayout','visibility','lock','flipX','flipY','roundSize','roundPosition','rename','delete','up','down','front','back','tidy'];
    if(action!=='selectAll'&&!actions.includes(action))return false;
    if(action==='delete'&&slice){if(canEdit&&!busyRef.current){commands.removeSlice(slice.id);setSliceId(undefined);}return true;}
    ids=topLevelSelection(doc,ids);
    if(action!=='selectAll'&&!available(action,ids))return true;
    if(action==='copy'){copyLayers(ids);return true;}
    if(action==='copyProperties'){if(ids.length===1)copyLayers(ids,false,undefined,true);return true;}
    if(action==='cut'){copyLayers(ids,true);return true;}
    if(['paste','pasteInPlace','pasteReplace','pasteProperties'].includes(action)){pasteClipboard(action,ids);return true;}
    if(action==='pasteRecent'){pasteClipboard('paste',ids,{recent:true});return true;}
    if(action==='selectAll'){setSelection(page.children.filter(id=>doc.nodes[id].visible&&!isLocked(doc,id)));return true;}
    if(action==='duplicate'&&ids.length)setSelection(commands.duplicate(ids));
    if(action==='group'&&ids.length)setSelection([commands.group(ids)]);
    if(action==='wrap'&&ids.length)setSelection([commands.wrap(ids)]);
    if(action==='ungroup'&&ids.length)setSelection(commands.ungroup(ids));
    if(action==='ungroupVector')setSelection(commands.ungroupVector(ids[0]));
    if(action==='trimVector')commands.fitVectorContent(ids[0]);
    if(action==='selectVectorPaths')setSelection(vectorContainer(doc,ids[0])?.paths??ids);
    if(action==='component'&&ids.length)setSelection([commands.createComponent(ids)]);
    if(action==='autoLayout'&&ids.length)setSelection([commands.autoLayout(ids)]);
    if(action==='tidy')commands.arrange(ids,{kind:'tidy'});
    if(action==='visibility'&&ids.length)commands.setFlag(ids,'visible',ids.every(id=>!doc.nodes[id].visible));
    if(action==='lock'&&ids.length)commands.setFlag(ids,'locked',!ids.every(id=>doc.nodes[id].locked));
    if(action==='flipX'||action==='flipY')commands.flip(ids,action==='flipX'?'x':'y');
    if(action==='roundSize'||action==='roundPosition')commands.roundGeometry(ids,action==='roundSize'?'size':'position');
    if(action==='rename'&&ids.length&&ids.every(id=>!isLocked(doc,id))){if(ids.length>1)setRenameBatch([...ids]);else{finder.clear();setLeftOpen(true);setRename(ids[0]);}}
    if(['up','down','front','back'].includes(action))commands.reorder(ids,action as 'up'|'down'|'front'|'back');
    if(action==='delete'){commands.remove(ids);setSelection([]);}
    return true;
  }
  function menuAction(action:string){const context=layerMenu;if(!context)return;closeMenu();run(()=>{
    const ids=context.targets,n=ids.length===1?store.getSnapshot().nodes[ids[0]]:undefined;
    if(action.startsWith('select:')){setSelection([action.slice(7)]);setTool('select');return;}
    if(editAction(action,ids))return;
    if(action==='copyLink'){copyLink(n?.id);return;}
    if(action==='pageLink'){copyLink(undefined,context.pageId);return;}
    if(action==='copyText'){if(n?.text)void copyText(resolveNode(doc,n.id).text!.content).then(ok=>setMessage(ok?'文本已复制':'浏览器未允许复制'));return;}
    if(action==='copyCSS'){if(n)void copyText(toCSS(doc,n.id,'positioned')).then(ok=>setMessage(ok?'CSS 已复制':'浏览器未允许复制'));return;}
    if(action==='copySVG'){void task(async()=>{const code=await svgFor({ids},store.getSnapshot());if(!await copyText(code))setSVGCode(code);else setMessage('SVG 代码已复制');});return;}
    if(action==='copyPNG'){void task(async()=>{if(!navigator.clipboard?.write||typeof ClipboardItem==='undefined')throw new Error('当前浏览器不支持复制 PNG，请使用导出');const output=renderer.current!.exportPNG({ids},1).then(data=>fetch(data)).then(response=>response.blob());await navigator.clipboard.write([new ClipboardItem({'image/png':output})]);setMessage('PNG 图片已复制');});return;}
    if(action==='exportAssets'){openExport();return;}
    if(action==='panels'){togglePanels();return;}
    if(action==='comments'){setPinsVisible(v=>!v);return;}
    if(action==='fit'){renderer.current?.fit();return;}
    if(action==='fitSelection'){renderer.current?.fit(ids,true);return;}
    if(action==='mainComponent'&&n?.instance){locateNode(n.instance.componentId);return;}
    if(!canEdit||busyRef.current)return;
    if(action==='pasteHere'){const point=context.point||renderer.current?.center()||{x:0,y:0};const parent=context.ids.find(id=>doc.nodes[id]?.type==='frame'&&!isLocked(doc,id)&&!doc.nodes[id].instance)||page.id;pasteClipboard(action,ids,{point,parentId:parent});}
    if(action==='duplicatePage'&&context.pageId)changePage(commands.duplicatePage(context.pageId));
    if(action==='renamePage'&&context.pageId){const input=document.querySelector<HTMLInputElement>(`[data-page-name="${context.pageId}"]`);input?.focus();input?.select();}
    if(action==='deletePage'&&context.pageId)commands.removePage(context.pageId);
    if(action==='detachInstance'&&n)commands.detachInstance(n.id);
    if(action==='resetInstance'&&n)commands.resetInstance(n.id);
    if(action==='insertInstance'&&n)setSelection([commands.insertInstance(n.id,n.parentId)]);
    if(action==='editText'&&n)beginText(n.id);
    if(action==='crop'&&n)setCropNode(structuredClone(n));
    if(action==='editPath'&&n)renderer.current?.editPath(n.id);
    if(action==='flattenBoolean'&&n)commands.flattenBoolean(n.id);
    if(action==='releaseBoolean'&&n)setSelection(commands.releaseBoolean(n.id));
    if(action==='outlineText')outlineLetters(ids);
    if(action==='outline'&&n)outlineStroke(n.id);
    if(action==='unmask'&&n)commands.setMask(n.id);
    if(action==='vectorMask'||action==='alphaMask')setSelection([commands.createMask(ids,action==='vectorMask'?'vector':'alpha')]);
    if(['unite','subtract','intersect','exclude'].includes(action))boolean(action as 'unite'|'subtract'|'intersect'|'exclude');
  });}
  const beforeSlice=useRef<{tab:typeof propertyTab;open:boolean}>();
  function sliceTool(){
    if(tool!=='slice')beforeSlice.current={tab:propertyTab,open:rightOpen};
    openExport();setTool('slice');
  }
  function chooseTool(value:DesignerTool){if(value==='scale'&&!canEdit)return;finishText();focusTools();if(value==='slice'){sliceTool();return;}if(value==='frame'){setPropertyTab('design');setRightOpen(true);}setTool(value);}
  function acceptSlice(bounds:Bounds){run(()=>setSliceId(commands.createSlice(page.id,bounds)));setSelection([]);setPropertyTab('export');setRightOpen(true);setTool('select');}

  useEffect(()=>{if(!message)return;const timer=setTimeout(()=>setMessage(''),6500);return()=>clearTimeout(timer);},[message]);
  useEffect(()=>{if(!doc.pages.some(p=>p.id===pageId)){setPageId(doc.pages[0].id);setSelection([]);}else setSelection(ids=>{const valid=ids.filter(id=>doc.nodes[id]&&isDescendant(doc,id,pageId));return valid.length===ids.length?ids:valid;});},[doc,pageId]);
  useEffect(()=>bridge.registerLeaveGuard(async()=>{if(busyRef.current){setMessage('文件正在处理，请稍候再离开');return false;}return true;}),[bridge]);
  useEffect(()=>{const guard=(e:BeforeUnloadEvent)=>{if(busyRef.current||textEdit||titleEdit){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',guard);return()=>window.removeEventListener('beforeunload',guard);},[textEdit,titleEdit]);
  function targetParent(_type:NodeType,hit?:string){return creationParent(doc,page.id,selection,hit);}
  function create(choice:Parameters<DesignerRendererOptions['onCreate']>[0],start:Point,end:Point,hit?:string){
    if(choice==='connector'){const id=commands.connect(page.id,start,end,{routing:'elbow'},hit);setSelection([id]);setTool('select');return;}
    const type=choice==='region'?'frame':choice==='triangle'?'polygon':choice;
    const parametric=type==='polygon'||type==='star',parent=targetParent(parametric?'path':type,hit),inverse=invert(worldMatrix(doc,parent)),a=transformPoint(inverse,start),b=transformPoint(inverse,end),click=Math.hypot(end.x-start.x,end.y-start.y)*zoom<4;
    const geometry=drawnShapeGeometry(type,a,b,click),n=makeNode(parametric?'path':type,parent,geometry);n.rotation=geometry.rotation;if(parametric){n.shape={kind:type,count:choice==='triangle'?3:5,innerRatio:.5,cornerRadius:0};n.name=type==='star'?'星形':choice==='triangle'?'三角形':'多边形';n.paint.fill='#D9D9D9FF';n.paint.strokeWidth=0;}
    if(choice==='region'){n.name='区域';n.clipContent=false;n.paint.fill='#00000000';}
    setTool('select');
    if(type==='text'){
      n.textAutoWidth=click;n.textAutoName=true;n.textAutoLineHeight=true;
      const fontFamily=['Source Han Sans CN','思源黑体','PingFang SC','Microsoft YaHei','Noto Sans CJK SC'].find(availableFont)||'Arial';
      n.text={...n.text!,content:'',fontFamily,fontSize:12,lineHeight:automaticLineHeight(12)};
      const [a,b,c,d,x,y]=worldMatrix(doc,parent),origin=renderer.current!.project({x:x+a*n.x+c*n.y,y:y+b*n.x+d*n.y});
      // Draft only. An abandoned box must never reach history, autosave or collaborators.
      setSelection([]);
      startText({node:n,pending:true,previousSelection:selection,draft:n.text!,matrix:[a*zoom,b*zoom,c*zoom,d*zoom,origin.x,origin.y],selectAll:false});
      return;
    }
    commands.add(n);setSelection([n.id]);
  }
  function createPath(value:VectorPath,hit?:string){run(()=>{
    const parent=targetParent('path',hit),matrix=invert(worldMatrix(doc,parent)),path=structuredClone(value);
    for(const c of path.contours)for(const a of c.anchors){const point=transformPoint(matrix,a),inc=transformPoint(matrix,{x:a.x+a.inX,y:a.y+a.inY}),out=transformPoint(matrix,{x:a.x+a.outX,y:a.y+a.outY});Object.assign(a,{...point,inX:inc.x-point.x,inY:inc.y-point.y,outX:out.x-point.x,outY:out.y-point.y});}
    const normalized=normalizePath(path),n=makeNode('path',parent,normalized);n.path=normalized.path;if(path.contours.every(c=>c.closed))n.paint.fill='#7565EBFF';commands.add(n);setSelection([n.id]);setTool('select');
  });}
  function boolean(operation:'unite'|'subtract'|'intersect'|'exclude'){void task(async()=>{
    const snapshot=store.getSnapshot(),ids=[...selection],result=await vectorTask<{path:VectorPath}>({document:snapshot,ids,operation});
    if(!alive.current)return;if(store.getSnapshot()!==snapshot)throw new Error('运算期间文档已变化，请重新执行');setSelection([commands.replaceWithPath(ids,result.path,operation)]);setTool('select');
  });}
  function updateBoolean(id:string,value:EditableBoolean){return task(async()=>{
    const snapshot=store.getSnapshot(),scene=booleanScene(value),result=await vectorTask<{path:VectorPath}>({document:scene,ids:scene.pages[0].children,operation:value.operation});
    if(!alive.current)return;if(store.getSnapshot()!==snapshot)throw new Error('运算期间文档已变化，请重新执行');commands.updateBoolean(id,value,result.path);
  });}
  function outlineLetters(ids:string[],file?:File){void task(async()=>{
    const snapshot=store.getSnapshot(),items=[];
    if(!ids.length||ids.some(id=>!snapshot.nodes[id]?.text))throw new Error('请先选择文字图层');
    const {outlineText}=await import('./outline-text');
    let sampled=false;
    for(const id of ids){
      const result=await outlineText(resolveNode(snapshot,id),file);
      sampled||=result.sampled;items.push({id,ink:result.ink});
    }
    if(!alive.current)return;
    if(store.getSnapshot()!==snapshot)throw new Error('转曲期间文档已变化，请重新操作');
    commands.outlineText(items);setSelection(ids);setTool('select');
    setMessage(sampled?'已生成可编辑路径。部分字形按显示轮廓描摹，使用对应字体文件可精确转曲。':'已从字体生成可编辑路径');
  });}
  function outlineStroke(id:string){void task(async()=>{
    const snapshot=store.getSnapshot(),result=await vectorTask<{outlines:{path:VectorPath;color:string}[]}>({kind:'outline',node:resolveNode(snapshot,id)});
    if(!alive.current)return;if(store.getSnapshot()!==snapshot)throw new Error('运算期间文档已变化，请重新执行');commands.outlineStroke(id,result.outlines);setSelection([id]);
  });}
  function createFrame(width:number,height:number,name?:string){run(()=>{const n=presetFrame(store.getSnapshot(),page.id,{width,height,name:name||`画板 ${width} × ${height}`},renderer.current?.center()||{x:0,y:0},selection);commands.add(n);setSelection([n.id]);setTool('select');requestAnimationFrame(()=>renderer.current?.fit([n.id]));});}
  function startText(session:TextSession){activeText.current=session;setTextEdit(session);}
  function beginText(id:string,initial?:string){
    const current=store.getSnapshot();
    if(!canEdit||!current.nodes[id]?.text||isLocked(current,id))return;
    const node=resolveNode(current,id),matrix=renderer.current?.editText(id);
    setSelection([id]);
    if(matrix)startText({node,matrix,selectAll:initial===undefined,draft:initial===undefined?node.text!:editTextContent(node.text!,initial)});
  }
  function finishText(save=true){
    finishTitle(save);
    const session=activeText.current;
    if(!session)return;
    activeText.current=undefined;setTextEdit(undefined);
    const {node,pending,draft}=session;
    if(!pending)renderer.current?.editText();
    // Restore keyboard focus on explicit confirmation/cancel. Do not steal focus on an inspector click.
    if(document.activeElement?.closest('[data-inline-text]'))focusTools();
    if(pending&&(!save||!draft.content.trim())){
      const current=store.getSnapshot();
      setSelection((session.previousSelection||[]).filter(id=>current.nodes[id]&&isDescendant(current,id,page.id)));
      return;
    }
    if(!save||!canEdit)return;
    run(()=>{
      const snapshot=store.getSnapshot();
      if(pending){
        if(!draft.content.trim())return;
        if(!snapshot.nodes[node.parentId]&&!snapshot.pages.some(p=>p.id===node.parentId))throw new Error('文字所在容器已移除');
        commands.add({...node,name:textLayerName(draft.content),text:draft});setSelection([node.id]);
      }else if(JSON.stringify(draft)!==JSON.stringify(node.text)){
        if(!snapshot.nodes[node.id]||JSON.stringify(resolveNode(snapshot,node.id).text)!==JSON.stringify(node.text))throw new Error('文字已被其他人修改，本次编辑未覆盖新内容');
        commands.patch([node.id],{text:draft});
      }
    });
  }
  useEffect(()=>{if(textEdit&&!textEdit.pending&&(!doc.nodes[textEdit.node.id]||isLocked(doc,textEdit.node.id)))finishText(false);},[doc,textEdit]);
  function beginTitle(id:string){finishText();const n=store.getSnapshot().nodes[id];if(!n||isLocked(store.getSnapshot(),id))return;titleCancelled.current=false;setTitleEdit({id,value:n.name,original:n.name});}
  function finishTitle(save=true){if(!titleEdit)return;const {id,value,original}=titleEdit,n=store.getSnapshot().nodes[id];if(save&&!titleCancelled.current&&n&&!isLocked(store.getSnapshot(),id)&&n.name===original){const name=value.trim();if(name&&name!==original)run(()=>commands.patch([id],{name}));}setTitleEdit(undefined);}
  useEffect(()=>{if(titleEdit){titleInput.current?.focus();titleInput.current?.select();}},[titleEdit?.id]);
  useEffect(()=>{if(titleEdit){const n=doc.nodes[titleEdit.id];if(!n||n.name!==titleEdit.original||isLocked(doc,n.id)||!isDescendant(doc,n.id,page.id)){titleCancelled.current=true;setTitleEdit(undefined);}}},[doc,page.id]);

  actionRef.current={onPointer:p=>{pointer.current={...p,active:true};broadcastView();},onSelection:setSelection,onRotationPivot:setRotationPivot,onRotate:(ids,degrees,p)=>commands.rotateSelection(ids,degrees,p),onSlice:acceptSlice,onContextMenu:openLayerMenu,onGeometry:updates=>commands.geometry(updates),onArrange:(ids,action)=>commands.arrange(ids,action),onLayout:(id,layout)=>commands.patch([id],{layout}),onPaint:(id,paint)=>commands.patch([id],{paint}),onEllipseArc:(id,arc)=>commands.setEllipseArc(id,arc),onDrag:(updates,options)=>commands.drag(updates,options),onScaleGeometry:updates=>commands.scaleGeometry(updates),onCreate:create,onConnection:g=>run(()=>{
      if(g.kind==='create'){const id=commands.connect(page.id,g.start,g.end,g.connector,g.container);setSelection([id]);setTool('select');}
      else commands.reconnect(g.id,g.key,g.point,g.port);
    }),onPathCreate:createPath,onPathEdit:(id,path)=>commands.editPath(id,path),onPathRemove:id=>{commands.remove([id]);setSelection([]);},onPathState:setPathEditing,onTextEdit:beginText,onImageEdit:id=>setCropNode(structuredClone(doc.nodes[id])),onRenameTitle:beginTitle,onViewport:v=>{broadcastView();setZoom(v);setViewportRevision(n=>n+1);},loadImage:assets.load,onError:setMessage};
  useLayoutEffect(()=>{
    const forward:DesignerRendererOptions={readonly:!canEdit,deepSelection,
      onLayerHover:id=>{
        const tree=layerTree.current;
        tree?.querySelector('[data-highlighted]')?.removeAttribute('data-highlighted');
        if(id)tree?.querySelector('[data-layer-id="'+CSS.escape(id)+'"]')?.setAttribute('data-highlighted','');
      },onPointer:p=>actionRef.current.onPointer?.(p),onSelection:ids=>actionRef.current.onSelection(ids),onRotationPivot:p=>actionRef.current.onRotationPivot?.(p),onRotate:(ids,degrees,p)=>actionRef.current.onRotate?.(ids,degrees,p),onSlice:bounds=>actionRef.current.onSlice?.(bounds),onContextMenu:(ids,p,w)=>actionRef.current.onContextMenu?.(ids,p,w),onGeometry:value=>actionRef.current.onGeometry(value),onArrange:(ids,action)=>actionRef.current.onArrange?.(ids,action),onLayout:(id,layout)=>actionRef.current.onLayout?.(id,layout),onPaint:(id,paint)=>actionRef.current.onPaint?.(id,paint),onEllipseArc:(id,arc)=>actionRef.current.onEllipseArc?.(id,arc),onDrag:(updates,options)=>actionRef.current.onDrag!(updates,options),onScaleGeometry:value=>actionRef.current.onScaleGeometry(value),onCreate:(...args)=>actionRef.current.onCreate(...args),onConnection:g=>actionRef.current.onConnection?.(g),onPathCreate:(...args)=>actionRef.current.onPathCreate?.(...args),onPathEdit:(...args)=>actionRef.current.onPathEdit?.(...args),onPathRemove:id=>actionRef.current.onPathRemove?.(id),onPathState:state=>actionRef.current.onPathState?.(state),onTextEdit:id=>actionRef.current.onTextEdit(id),onImageEdit:id=>actionRef.current.onImageEdit?.(id),onRenameTitle:id=>actionRef.current.onRenameTitle?.(id),onViewport:value=>actionRef.current.onViewport(value),loadImage:id=>actionRef.current.loadImage(id),onError:value=>actionRef.current.onError(value)};
    renderer.current=createDesignerRenderer(canvas.current!,forward);return()=>{renderer.current?.destroy();renderer.current=undefined;};
  },[]);
  useLayoutEffect(()=>renderer.current?.render(doc,page.id),[doc,page.id]);
  useLayoutEffect(()=>{
    if(initialFocus?.viewport)renderer.current?.restoreViewport(initialFocus.viewport);
    else if(initialFocus?.selection.length)renderer.current?.fit(initialFocus.selection);
    if(initialFocus?.selection.length&&document.activeElement===document.body)canvas.current?.focus({preventScroll:true});
  },[]);
  const thumbnailHandler=useRef(onThumbnail);thumbnailHandler.current=onThumbnail;
  useEffect(()=>{if(!cloud||!thumbnailVersion||!status.startsWith('已保存到云端')||!thumbnailHandler.current)return;let cancelled=false;const snapshot=doc,version=thumbnailVersion,save=thumbnailHandler.current;const timer=setTimeout(()=>{void(async()=>{try{const frame=page.children.map(id=>snapshot.nodes[id]).find(n=>n.type==='frame'&&n.visible&&n.width>0&&n.height>0);if(!frame)return;let size=320,data='';for(let attempt=0;attempt<4;attempt++){data=await renderer.current!.exportPNG(frame.id,Math.min(1,size/frame.width,size/frame.height));if(data.length<=87000)break;size*=.7;}if(!cancelled&&store.getSnapshot()===snapshot&&data.length<=87000)await save(data,version);}catch{/* Thumbnail failure never blocks saving the design. */}})();},1800);return()=>{cancelled=true;clearTimeout(timer);};},[doc,status,thumbnailVersion,page.id,cloud]);
  useEffect(()=>renderer.current?.setSlice(slice),[slice]);
  useEffect(()=>renderer.current?.setSelection(selection),[selection]);useEffect(()=>renderer.current?.setTool(tool),[tool]);useEffect(()=>renderer.current?.setSnap(snap),[snap]);
  useEffect(()=>renderer.current?.setGuideSnap(aidVisibility.guides),[aidVisibility.guides]);
  const [following,setFollowing]=useState('');
  const leader=peers.find(p=>p.userId===following);
  function broadcastView(){
    if(!onPresence)return;
    const view=renderer.current?.getViewport();
    onPresence({pageId:page.id,...pointer.current,selection:selection.slice(0,100),
      ...(!following&&view&&canvas.current?shareView(view,canvas.current):{})});
  }
  useLayoutEffect(()=>{
    if(!following||!canvas.current)return;
    const target=leader&&followView(leader,canvas.current);
    if(!leader||!target||!doc.pages.some(p=>p.id===leader.pageId)){
      setFollowing('');setMessage('对方已退出或暂停共享视角');return;
    }
    if(page.id!==leader.pageId){changePage(leader.pageId);return;}
    renderer.current?.restoreViewport(target);
  },[following,leader?.viewX,leader?.viewY,leader?.zoom,leader?.pageId,page.id,leftOpen,rightOpen]);
  useEffect(()=>{renderer.current?.setPeers(peers);},[peers]);
  useEffect(()=>{renderer.current?.setPrototypeLinks(links||propertyTab==='prototype');},[links,propertyTab]);
  useEffect(()=>{broadcastView();onFocus?.(currentFocus());},[selection,page.id,leftOpen,rightOpen,pagesOpen,following,finder.previewing]);
  useEffect(()=>{
    if(!finder.previewing&&!following)replaceDesignAddress({pageId:page.id,selection},'edit');
  },[page.id,selection,finder.previewing,following]);
  async function addSVG(file:File){
    if(!canEdit)return;
    const context={snapshot:store.getSnapshot(),currentPage:page.id,parentId:targetParent('rect'),center:renderer.current?.center()||{x:0,y:0},owner:bridge.getUserId?.()};
    context.center=insertionCenter(context.snapshot,context.parentId,context.center);
    await task(()=>insertSVG(file,context));
  }
  function insertionCenter(snapshot:DesignDocument,parentId:string,fallback:Point){const parent=snapshot.nodes[parentId];return parent?transformPoint(worldMatrix(snapshot,parentId),{x:parent.width/2,y:parent.height/2}):fallback;}
  async function insertSVG(file:File,{snapshot,currentPage,parentId,center,owner}:{snapshot:DesignDocument;currentPage:string;parentId:string;center:Point;owner:string|null|undefined}){
      const imported=await importSource(file,assets),value=svgClipboardLayers(imported.scene);
      const valid=()=>{if(!alive.current||bridge.getUserId?.()!==owner||!clipboardContext.current.canEdit||clipboardContext.current.page!==currentPage||store.getSnapshot()!==snapshot)throw new Error('插入期间文件或权限已变化，请重新粘贴 SVG');};
      valid();if(Object.keys(snapshot.nodes).length+Object.keys(value.document.nodes).length>10000)throw new Error('目标文件将超过 10000 个图层，请减少 SVG 内容');
      value.document=await assets.prepare(value.document);valid();
      const created=commands.pasteTransferred(value,{parentId,center});setSelection(created);setTool('select');
      if(imported.warnings.length){
        const count=Object.keys(value.document.nodes).length;
        setPasteReport(previous=>({source:'SVG 粘贴',count:(previous?.count||0)+count,
          warnings:[...new Set([...imported.warnings,...(previous?.warnings||[])])].slice(0,100)}));
      }
      const padded=created.length===1&&vectorContainer(store.getSnapshot(),created[0])?.viewport?.padding;
      setMessage(imported.warnings.length?'SVG 已插入，部分效果需核对':padded?'已保留 SVG 原尺寸，可在右侧「矢量内容」裁去留白或按内容缩放':'SVG 已插入为可编辑图层，可撤销');
  }
  async function addImage(file:File){if(file.type==='image/svg+xml'||/\.svg$/i.test(file.name)){await addSVG(file);return;}await addImages([file]);}
  async function addImages(sources:(File|string)[],targets:string[]=[]){
    if(!canEdit)return;
    const snapshot=store.getSnapshot(),parentId=targetParent('image');
    await task(()=>insertImages(sources,{snapshot,parentId,currentPage:page.id,center:insertionCenter(snapshot,parentId,renderer.current?.center()||{x:0,y:0}),owner:bridge.getUserId?.()},targets));
  }
  async function imageItem(file:ImageSource,snapshot:DesignDocument){
    if('assetId' in file){
      if(!Object.values(snapshot.nodes).some(n=>n.assetId===file.assetId))throw Error('文件中已没有这张图片');
      const img=await assets.load(file.assetId);
      return {id:file.assetId,width:img.naturalWidth,height:img.naturalHeight,name:file.name,converted:false};
    }
    const normalized=await normalizeImage(file);
    const converted=normalized.type!==file.type&&/gif|bmp|avif/i.test(file.type+' '+file.name);
    return {...await assets.add(normalized),name:normalized.name,converted};
  }
  async function insertImages(sources:(ImageSource|string)[],{snapshot,currentPage,parentId,center,owner}:{snapshot:DesignDocument;currentPage:string;parentId:string;center:Point;owner:string|null|undefined},targets:string[]=[]){
    const shape=targets.length===1&&sources.length===1?snapshot.nodes[targets[0]]:undefined;
    const fill=shape&&canFillImage(shape)?shape:undefined;
    if(fill&&isLocked(snapshot,fill.id))throw new Error('请先解锁图层');
    if(sources.length>20)throw new Error('一次最多粘贴 20 张图片');
    if(!fill&&Object.keys(snapshot.nodes).length+sources.length>10000)throw new Error('目标文件将超过 10000 个图层');
    const valid=()=>{if(!alive.current||bridge.getUserId?.()!==owner||!clipboardContext.current.canEdit||clipboardContext.current.page!==currentPage||store.getSnapshot()!==snapshot)throw new Error('插入期间文件或权限已变化，请重新粘贴图片');};
    const local=transformPoint(invert(worldMatrix(snapshot,parentId)),center),parent=snapshot.nodes[parentId],nodes:DesignNode[]=[];let converted=false;
    for(const source of sources){
      valid();const file=typeof source==='string'?await clipboardImageFile(source):source;
      if(!('assetId' in file)&&(file.type==='image/svg+xml'||/\.svg$/i.test(file.name))){if(sources.length!==1)throw new Error('SVG 请单独粘贴，以保留矢量图层');await insertSVG(file,{snapshot,currentPage,parentId,center,owner});return;}
      const item=await imageItem(file,snapshot);valid();converted||=item.converted;
      if(fill){
        const prepared=await assets.prepare({...snapshot,nodes:{[fill.id]:{...fill,assetId:item.id,imageFit:fill.imageFit||'cover'}}});valid();
        commands.replaceImage(fill.id,prepared.nodes[fill.id].assetId!,item);
        setSelection([fill.id]);setTool('select');setMessage('已用图片填充「'+fill.name+'」');
        return;
      }
      const ratio=Math.min(1,600/item.width,600/item.height,...(parent&&parent.width>0&&parent.height>0?[parent.width/item.width,parent.height/item.height]:[]));
      const width=Math.max(1,Math.round(item.width*ratio)),height=Math.max(1,Math.round(item.height*ratio)),offset=nodes.length*24;
      const n=makeNode('image',parentId,{x:Math.round(local.x-width/2)+offset,y:Math.round(local.y-height/2)+offset,width,height});
      n.assetId=item.id;n.imageFit='cover';n.name=item.name.slice(0,120)||'粘贴的图片';nodes.push(n);
    }
    const prepared=await assets.prepare({...snapshot,nodes:Object.fromEntries(nodes.map(n=>[n.id,n]))});valid();
    const created=commands.addMany(nodes.map(n=>prepared.nodes[n.id]));setSelection(created);setTool('select');
    setMessage(`已插入 ${created.length} 张图片${converted?'（转换为静态 PNG）':''}，可调整尺寸、裁剪或替换`);
  }
  function openTools(){if(!busyRef.current){finishText();setPluginsOpen('official');}}
  async function applyOfficialTool(action:ToolAction){
    if(!alive.current||!canEdit||!clipboardContext.current.canEdit||clipboardContext.current.page!==page.id||store.getSnapshot()!==doc)
      throw new Error('文件或编辑权限已变化，请重新选择图层');
    if(busyRef.current)throw new Error('正在处理其他操作，请稍后再试');
    busyRef.current=true;setBusy(true);
    try{
      if(action.kind==='samples'){
        const created=commands.fillSamples(selection,action.options);
        setSelection(created);setTool('select');setMessage('已填充模拟数据，可一次撤销');
      }else if(action.kind==='rename'){
        commands.renameMany(action.ids,action.options,action.expected);
        setMessage('已批量重命名，可一次撤销');
      }else if(action.kind==='translate'||action.kind==='color'){
        const patches=action.kind==='translate'?translationUpdates(doc,action.rows):colorPatches(doc,selection,action.color);
        if(!patches.length)throw Error('没有可更新的图层，请检查选区');
        commands.patchMany(patches);
        setMessage('已更新 '+patches.length+' 个图层，可一次撤销');
      }else if(action.kind==='styles'){
        commands.commit(next=>savePalette(next,action.prefix,action.colors,newId));
        setMessage('已保存 '+action.colors.length+' 个颜色样式，可一次撤销');
      }else if(action.kind==='file'&&action.targets?.length){
        await replaceSelectedImages([action.file],action.targets);
      }else{
        const selected=selection.length===1?doc.nodes[selection[0]]:undefined;
        const parentId=selected&&vectorContainer(doc,selected.id)?.viewport?selected.parentId:targetParent('image');
        if(instanceRoot(doc,parentId))throw new Error('无法向组件实例中新增图层，请选中其他容器');
        const center=insertionCenter(doc,parentId,renderer.current?.center()||{x:0,y:0});
        if(action.kind==='graphic'){
          const scene=action.scene,warning=graphicCapacity(doc,scene);
          if(warning)throw Error(warning);
          const ids=commands.pasteTransferred({document:scene,roots:scene.pages[0].children,dependencies:[]},{parentId,center});
          setSelection(ids);setTool('select');setMessage('已插入可编辑图层，可一次撤销');
        }else await insertImages([action.file],{snapshot:doc,currentPage:page.id,parentId,center,owner:bridge.getUserId?.()});
      }
      setPluginsOpen(false);
    }finally{busyRef.current=false;if(alive.current)setBusy(false);}
  }
  async function replaceImages(files:File[],ids:string[]){
    if(!canEdit||busyRef.current)return;
    await task(()=>replaceSelectedImages(files,ids));
  }
  async function replaceSelectedImages(files:ImageSource[],ids:string[]){
      const snapshot=store.getSnapshot(),owner=bridge.getUserId?.(),currentPage=page.id;
      if(files.length!==1&&files.length!==ids.length)throw new Error('请选择一张图片，或与所选图层数量一致的图片');
      if(files.length>20)throw new Error('一次最多导入 20 张不同的图片');
      for(const id of ids){
        const n=snapshot.nodes[id];
        if(!n||!isDescendant(snapshot,id,currentPage)||!n.assetId&&!canFillImage(n))throw new Error('请先选择图片或可填充的图形');
        if(isLocked(snapshot,id))throw new Error('请先解锁图片或所属容器');
        if(instanceRoot(snapshot,id))throw new Error('请先分离组件实例，再替换图片');
      }
      const valid=()=>{
        if(!alive.current||bridge.getUserId?.()!==owner||!clipboardContext.current.canEdit||clipboardContext.current.page!==currentPage||store.getSnapshot()!==snapshot)
          throw new Error('文件或权限已变化，请重新替换图片');
      };
      const items:Awaited<ReturnType<typeof assets.add>>[]=[];
      for(const file of files){
        valid();items.push(await imageItem(file,snapshot));
      }
      valid();
      const changes=ids.map((id,index)=>({id,size:items[items.length===1?0:index]}));
      const prepared=await assets.prepare({...snapshot,nodes:Object.fromEntries(changes.map(({id,size})=>[id,{...snapshot.nodes[id],assetId:size.id}]))});
      valid();
      commands.replaceImages(changes.map(({id,size})=>({id,size,assetId:prepared.nodes[id].assetId!})));
      setSelection(ids);setTool('select');canvas.current?.focus({preventScroll:true});
      setMessage(ids.length===1?'图片已替换，位置、尺寸和样式已保留':'已替换 '+ids.length+' 张图片，可一次撤销');
  }
  function imageDrag(e:React.DragEvent<HTMLElement>,commit:boolean){
    if(!e.dataTransfer.types.includes('Files'))return;
    e.preventDefault();
    const view=renderer.current,rect=canvas.current?.getBoundingClientRect();
    if(!canEdit||busyRef.current||!view||!rect||textEdit||titleEdit){e.dataTransfer.dropEffect='none';return;}
    const hit=view.dropTarget({x:e.clientX-rect.left,y:e.clientY-rect.top}),n=doc.nodes[hit.id||''];
    const files=Array.from(e.dataTransfer.files),items=Array.from(e.dataTransfer.items).filter(i=>i.kind==='file');
    const svg=commit?files.some(file=>file.type==='image/svg+xml'||/\.svg$/i.test(file.name)):items.some(i=>i.type==='image/svg+xml');
    const replace=!svg&&!e.shiftKey&&n&&(n.assetId||canFillImage(n)&&selection.includes(n.id));
    const targets=replace?(selection.includes(n.id)&&selection.every(id=>doc.nodes[id]?.assetId)?selection:[n.id]):[];
    view.highlightLayer(commit?undefined:targets.length?n.id:undefined);
    if(!commit){e.dataTransfer.dropEffect='copy';return;}
    if(!files.length)return;
    if(targets.length){void replaceImages(files,targets);return;}
    // Derive the container and local coordinates from the pointer, never the previous selection.
    let parent=n;
    while(parent&&parent.type!=='frame')parent=doc.nodes[parent.parentId];
    if(parent&&(isLocked(doc,parent.id)||instanceRoot(doc,parent.id))){setMessage('请拖放到可编辑的容器内');return;}
    void task(()=>insertImages(files,{snapshot:doc,parentId:parent?.id||page.id,currentPage:page.id,center:hit.point,owner:bridge.getUserId?.()}));
  }
  function exportSource(){finishText();setSourceExport({scene:store.getSnapshot(),title});}
  async function svgFor(target:ExportTarget,snapshot:DesignDocument){
    return renderExportSVG(snapshot,target,id=>assets.dataURL(id),()=>{if(!alive.current||store.getSnapshot()!==snapshot)throw new Error('文档已变化，请重新导出');});
  }
  function exportAssets(targets:ExportTarget[],rules:ExportRule[],zip:boolean){void task(async()=>{
    const snapshot=store.getSnapshot(),check=()=>{if(!alive.current||store.getSnapshot()!==snapshot)throw new Error('文档已变化，请重新导出');};
    const {blob,name,count}=await exportFiles(snapshot,targets,rules,zip,t=>svgFor(t,snapshot),(t,s,f)=>renderer.current!.exportPNG(t,s,f),(t,s)=>renderExportPDF(snapshot,t,s,()=>svgFor(t,snapshot)),check);
    const url=URL.createObjectURL(blob);setExportDownload({document:snapshot,signature:JSON.stringify([targets,rules]),url,name,size:blob.size});
    setMessage(await destination.save(blob,name,url)||`已生成 ${count} 个文件，可使用右侧下载入口再次保存`);
  });}

  function viewSVG(target:ExportTarget){void task(async()=>{const code=await svgFor(target,store.getSnapshot());if(code.length>2_000_000)throw new Error('源码预览上限为 2 MB，请下载 SVG 或 ZIP');setSVGCode(code);});}
  async function saveNow(){finishText();await task(async()=>{if(!onSave)throw new Error('当前文件暂不支持保存');await onSave();setMessage(cloud?'已保存到云端':'已保存到本机草稿箱');});}
  const hotkeys=useRef<(event:KeyboardEvent)=>void>();
  const typing=useRef<(event:KeyboardEvent)=>void>();
  typing.current=event=>{
    if(event.defaultPrevented||textEdit||titleEdit||tool!=='select'||busyRef.current||!canEdit||selection.length!==1||layerMenu||document.querySelector('[role="dialog"]')||isShortcutInput(event.target))return;
    const target=event.target;if(!(target instanceof Element)||!canvas.current?.contains(target)&&!target.closest('[data-layer-handle]'))return;
    const node=doc.nodes[selection[0]];if(!node?.text||isLocked(doc,node.id))return;
    const start=textInputStart(event,compatible,typeFirst);if(!start)return;
    // Focus before the browser dispatches IME/dead-key composition; never cancel composition.
    if(start.kind==='text')event.preventDefault();
    flushSync(()=>beginText(node.id,start.kind==='text'?start.value:undefined));
  };
  useEffect(()=>{const listener=(e:KeyboardEvent)=>typing.current?.(e);window.addEventListener('keydown',listener,true);return()=>window.removeEventListener('keydown',listener,true);},[]);
  hotkeys.current=event=>{
    if(event.defaultPrevented||event.isComposing||event.keyCode===229||document.querySelector('[role="dialog"]'))return;
    if(following&&event.key==='Escape'){event.preventDefault();setFollowing('');return;}
    const onCanvas=event.target===shortcutSurface.current||event.target instanceof Node&&canvas.current?.contains(event.target);
    if(event.key==='Tab'&&(!onCanvas||textEdit||titleEdit||pathEditing))return;
    const action=resolveShortcut(event,false,compatible&&canEdit,!!onCanvas&&canEdit&&selection.length>0);
    if(!action)return;
    // Saving also commits inline text; other commands leave native text editing alone.
    if(action==='save'){event.preventDefault();if(!busyRef.current)void saveNow();return;}
    if(isShortcutInput(event.target)||busyRef.current)return;
    // Native clipboard events carry the current OS contents, including external images.
    if(['copy','cut','paste'].includes(action))return;
    if(layerMenu&&action!=='escape')return;
    if(action==='outlineText'){
      if(canEdit&&onCanvas&&selection.length&&selection.every(id=>doc.nodes[id]?.text)){event.preventDefault();outlineLetters(selection);}
      return;
    }
    if(action==='panels'&&event.target instanceof Element&&event.target.closest('button,a,summary,[role="button"]'))return;
    if(action==='editText'){
      if(event.target instanceof Element&&event.target.closest('button,a,summary,[role="button"]')&&!event.target.closest('[data-layer-handle]'))return;
      const current=selection.length===1?doc.nodes[selection[0]]:undefined;
      if(current?.path&&!current.connector&&!current.boolean&&canEdit&&!isLocked(doc,current.id)){
        event.preventDefault();setPropertyTab('design');setRightOpen(true);setTool('select');
        renderer.current?.editPath(current.id);canvas.current?.focus({preventScroll:true});return;
      }
      if(!current?.text&&!childSelection(doc,selection).length)return;
    }
    event.preventDefault();
    run(()=>{
      if(action==='findLayers'){
      setLeftOpen(true);setLeftTab('layers');
      requestAnimationFrame(()=>{layerSearch.current?.focus();layerSearch.current?.select();});
      return;
    }
      if(action==='help'){setShortcuts(true);return;}
      if(action==='allSlices'){finishText();setAllSlices(true);return;}
      if(action==='export'){exportSource();return;}
      if(action==='mode'){switchMode('dev');return;}
      if(action==='fit'){renderer.current?.fit();return;}
      if(action==='fitSelection'){if(selection.length)renderer.current?.fit(selection,true);return;}
      if(action==='actualSize'){renderer.current?.zoom(1);return;}
      if(action==='zoomIn'||action==='zoomOut'){renderer.current?.zoom(zoom*(action==='zoomIn'?1.2:1/1.2));return;}
      if(action==='panels'){togglePanels();return;}
      if(action==='nextSibling'||action==='previousSibling'){
        setSelection(siblingSelection(doc,selection,action==='previousSibling'));
        return;
      }
      if(action==='parentSelection'){setSelection(parentSelection(doc,selection));return;}
      if(action==='escape'){if((finder.active||finder.open)&&!layerMenu&&tool==='select'){finder.cancel();return;}if(layerMenu){setLayerMenu(undefined);return;}if(tool==='slice'){
        setTool('select');setPropertyTab(beforeSlice.current?.tab||'design');setRightOpen(beforeSlice.current?.open??true);return;
      }if(slice)setSlice(undefined);else{const parent=selection.length===1?doc.nodes[selection[0]]?.parentId:undefined;setSelection(parent&&doc.nodes[parent]?[parent]:[]);}setTool('select');return;}
      if(action==='assets'){
        chooseTool('select');setLeftOpen(true);setLeftTab('assets');
        requestAnimationFrame(()=>{componentSearch.current?.focus();componentSearch.current?.select();});
        return;
      }
      const item=toolItems.find(([tool])=>tool===action);if(item){chooseTool(item[0]);return;}
      if(editAction(action))return;
      if(!canEdit)return;
      if(action==='undo')navigateHistory('undo');if(action==='redo')navigateHistory('redo');
      if(action==='editText'){
        if(selection.length===1&&doc.nodes[selection[0]]?.text){
          if(available(action,selection))beginText(selection[0]);
        }else setSelection(childSelection(doc,selection));
        return;
      }
      if(action==='nudge'||action==='resizeNudge'){const key=event.key.toLowerCase(),steps=loadNudgePreferences(),d=event.shiftKey?steps.large:steps.small,x=key==='arrowright'?d:key==='arrowleft'?-d:0,y=key==='arrowdown'?d:key==='arrowup'?-d:0;if(action==='nudge')commands.nudge(selection,x,y);else commands.resizeNudge(selection,x,y);}
    });
  };
  useEffect(()=>{const listener=(e:KeyboardEvent)=>hotkeys.current?.(e);window.addEventListener('keydown',listener);return()=>window.removeEventListener('keydown',listener);},[]);
  useEffect(()=>{
    const blocked=(e:ClipboardEvent)=>isShortcutInput(e.target)||!!document.querySelector('[role="dialog"]')||busyRef.current;
    const copy=(e:ClipboardEvent)=>{if(blocked(e)||!selection.length||!available(e.type,selection))return;e.preventDefault();copyLayers(topLevelSelection(doc,selection),e.type==='cut',e);};
    const paste=(e:ClipboardEvent)=>{if(blocked(e)||!available('paste',selection))return;const text=e.clipboardData?.getData('text/plain')||'';
      if(clipboardId(text)){e.preventDefault();pasteClipboard('paste',selection,{text});return;}
      const files=Array.from(e.clipboardData?.files||[]);if(!files.length)for(const item of Array.from(e.clipboardData?.items||[])){const file=item.kind==='file'?item.getAsFile():null;if(file)files.push(file);}
      const svgFile=files.find(f=>f.type==='image/svg+xml'||/\.svg$/i.test(f.name));
      if(svgFile){e.preventDefault();void addSVG(svgFile);return;}
      try{const svg=clipboardSVG(text,e.clipboardData?.getData('text/html')||'',e.clipboardData?.getData('image/svg+xml')||'');if(svg){e.preventDefault();void addSVG(new File([svg],'粘贴的 SVG.svg',{type:'image/svg+xml'}));return;}
        const images=files.filter(isClipboardImage),sources=images.length?images:clipboardImageSources(text,e.clipboardData?.getData('text/html')||'',e.clipboardData?.getData('text/uri-list')||'');
        if(sources.length){e.preventDefault();void addImages(sources,selection);}
      }catch(error){e.preventDefault();setMessage(error instanceof Error?error.message:'图片粘贴失败');return;}
    };
    window.addEventListener('copy',copy);window.addEventListener('cut',copy);window.addEventListener('paste',paste);
    return()=>{window.removeEventListener('copy',copy);window.removeEventListener('cut',copy);window.removeEventListener('paste',paste);};
  });
  function changePage(id:string){if(following&&id!==leader?.pageId)setFollowing('');finishText();setPageId(id);setSelection([]);}
  function insertAsset(id:string){
    run(()=>{
      const selected=doc.nodes[selection[0]],bounds=canvas.current?.getBoundingClientRect(),view=renderer.current?.getViewport();
      const container=selected&&['frame','group'].includes(selected.type)&&!selected.instance&&!selected.component&&!isLocked(doc,selected.id)&&!isDescendant(doc,selected.id,id);
      const parent=container?selected.id:selected?.instance?.componentId===id?selected.parentId:page.id;
      const viewport=view&&bounds?{x:(24-view.x)/view.zoom,y:(32-view.y)/view.zoom,width:(bounds.width-48)/view.zoom,height:(bounds.height-64)/view.zoom}:undefined;
      const created=commands.insertInstance(id,parent,{viewport});
      const current=store.getSnapshot(),box=nodeBounds(current.nodes[created],worldMatrix(current,created));
      setTool('select');setSelection([created]);finder.clear();
      canvas.current?.focus({preventScroll:true});
      if(view&&viewport){
        const delta=(a:number,b:number,start:number,size:number)=>b>size?start+(size-b)/2-a:Math.max(start-a,Math.min(0,start+size-a-b));
        const x=delta(box.x,box.width,viewport.x,viewport.width),y=delta(box.y,box.height,viewport.y,viewport.height);
        if(x||y)renderer.current?.restoreViewport({...view,x:view.x+x*view.zoom,y:view.y+y*view.zoom});
      }
    });
  }
  function locateNode(id:string){
    const current=store.getSnapshot(),target=current.pages.find(p=>isDescendant(current,id,p.id));if(!target)return;
    changePage(target.id);setSelection([id]);finder.clear();
    setCollapsed(previous=>{const next=new Set(previous);let parent=current.nodes[id]?.parentId;while(parent&&current.nodes[parent]){next.delete(parent);parent=current.nodes[parent].parentId;}return next;});
    requestAnimationFrame(()=>renderer.current?.fit([id]));
  }
  function startLayerDrag(event:ReactPointerEvent<HTMLDivElement>,id:string){
    if(event.button!==0||event.shiftKey||event.metaKey||event.ctrlKey||!(event.target as Element).closest('[data-layer-handle]'))return;
    const current=store.getSnapshot(),ids=topLevelSelection(current,selection.includes(id)?selection:[id]);
    if(ids.some(key=>isLocked(current,key)))return;
    layerDrag.current={ids,start:{x:event.clientX,y:event.clientY},point:{x:event.clientX,y:event.clientY},pointerId:event.pointerId,handle:layerTree.current!,active:false};
  }
  useEffect(()=>{
    let scrollFrame=0,clickTimer:ReturnType<typeof setTimeout>|undefined;
    const locate=()=>{
      const g=layerDrag.current;if(!g)return;
      const el=document.elementFromPoint(g.point.x,g.point.y)?.closest<HTMLElement>('[data-layer-id],[data-layer-page]');
      let next:DropTarget|undefined;
      if(el){const id=el.dataset.layerId||el.dataset.layerPage!,n=doc.nodes[id],bounds=el.getBoundingClientRect(),ratio=(g.point.y-bounds.top)/bounds.height;
        next={id,position:!n||(['frame','group'].includes(n.type)&&ratio>.25&&ratio<.75)?'inside':ratio<.5?'before':'after'};
      }
      dropRef.current=next;setDropTarget(current=>current?.id===next?.id&&current?.position===next?.position?current:next);
    };
    const autoScroll=()=>{
      const g=layerDrag.current,tree=layerTree.current;if(!g?.active||!tree)return;
      const bounds=tree.getBoundingClientRect();
      if(g.point.x>=bounds.left&&g.point.x<=bounds.right){
        const delta=g.point.y<bounds.top+24?-8:g.point.y>bounds.bottom-24?8:0;
        if(delta){tree.scrollTop+=delta;locate();}
      }
      scrollFrame=requestAnimationFrame(autoScroll);
    };
    const cancel=()=>{
      const g=layerDrag.current;layerDrag.current=undefined;dropRef.current=undefined;setDropTarget(undefined);cancelAnimationFrame(scrollFrame);
      if(g?.handle.hasPointerCapture(g.pointerId))g.handle.releasePointerCapture(g.pointerId);
    };
    const move=(event:PointerEvent)=>{
      const g=layerDrag.current;if(!g||event.pointerId!==g.pointerId)return;g.point={x:event.clientX,y:event.clientY};
      if(!g.active){if(Math.hypot(g.point.x-g.start.x,g.point.y-g.start.y)<5)return;g.active=true;setSelection(g.ids);g.handle.setPointerCapture(g.pointerId);scrollFrame=requestAnimationFrame(autoScroll);}
      event.preventDefault();locate();
    };
    const up=(event:PointerEvent)=>{
      const g=layerDrag.current;if(!g||event.pointerId!==g.pointerId)return;
      if(g.active){
        event.preventDefault();suppressClick.current=true;clickTimer=setTimeout(()=>{suppressClick.current=false;},0);
        const target=dropRef.current;
        if(target)run(()=>{commands.dropLayers(g.ids,target.id,target.position);if(target.position==='inside')setCollapsed(current=>{const next=new Set(current);next.delete(target.id);return next;});});
      }
      cancel();
    };
    const click=(event:MouseEvent)=>{if(suppressClick.current){event.preventDefault();event.stopPropagation();suppressClick.current=false;}};
    const key=(event:KeyboardEvent)=>{if(event.key==='Escape')cancel();};
    window.addEventListener('pointermove',move,{passive:false});window.addEventListener('pointerup',up);window.addEventListener('pointercancel',cancel);window.addEventListener('blur',cancel);window.addEventListener('keydown',key);window.addEventListener('click',click,true);
    return()=>{window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',cancel);window.removeEventListener('blur',cancel);window.removeEventListener('keydown',key);window.removeEventListener('click',click,true);cancelAnimationFrame(scrollFrame);if(clickTimer)clearTimeout(clickTimer);suppressClick.current=false;};
  },[doc,commands]);
  function layer(id:string,depth:number,top:number):React.ReactNode {
    const n=doc.nodes[id],label=finder.label(n),isCollapsed=collapsed.has(id)&&!finder.active;
    return <div key={id} style={{position:'absolute',top,left:0,right:0,height:35}}><div className={`${styles.layerRow} ${selection.includes(id)?styles.selected:''} ${!n.visible?styles.hiddenLayer:''} ${dropTarget?.id===id?styles['drop_'+dropTarget.position]:''}`} style={{paddingLeft:10+depth*14}} data-layer-id={id} onMouseEnter={()=>renderer.current?.highlightLayer(id)} onMouseLeave={()=>renderer.current?.highlightLayer()} onContextMenu={e=>{e.preventDefault();openLayerMenu([id],{x:e.clientX,y:e.clientY});}} onPointerDown={e=>startLayerDrag(e,id)} title="Shift 连续选择，Ctrl / ⌘ 追加选择；拖动排序，拖到容器中部移入">
      <button className={styles.disclosure} aria-label={isCollapsed?'展开 '+n.name:'折叠 '+n.name} disabled={finder.active||!n.children.length} title="按住 Option / Alt 同时展开或收拢所有子层" onClick={e=>finder.toggle(id,e.altKey)}>{n.children.length>0&&<span style={{display:'flex',transform:isCollapsed?'':'rotate(90deg)'}}><Icon name="chevron" size={12}/></span>}</button>
      {rename===id?<input className={styles.layerRename} aria-label="重命名图层" autoFocus maxLength={120} defaultValue={label.name} onClick={e=>e.stopPropagation()} onBlur={e=>{const value=e.currentTarget.value;if(value!==e.currentTarget.defaultValue)run(()=>commands.patch([id],{name:value}));setRename(undefined);}} onKeyDown={e=>{e.stopPropagation();if(e.nativeEvent.isComposing)return;if(e.key==='Enter')e.currentTarget.blur();if(e.key==='Escape'){e.currentTarget.value=e.currentTarget.defaultValue;setRename(undefined);}}}/>:<button className={styles.layerSelect} data-layer-handle={id} aria-label={'选择 '+label.name} aria-description={label.description} aria-pressed={selection.includes(id)} onClick={e=>{finder.commit();const next=selectLayerRows(finder.active&&e.shiftKey&&finder.matches.has(id)?selectable.filter(row=>finder.matches.has(row.id)):selectable,id,selection,layerAnchor.current,e);layerAnchor.current=next.anchor;setSelection(next.selection);}} onDoubleClick={()=>{if(canEdit&&!busy&&!isLocked(store.getSnapshot(),id))setRename(id);}}><Icon name={n.component||n.instance?'component':n.type} size={14}/>{label.caption}{doc.nodes[n.parentId]?.mask?.sourceId===id&&<small title="蒙版来源">蒙版</small>}</button>}
      <button className={styles.layerAction} disabled={!canEdit||busy||isLocked(doc,id)} title={n.visible?'隐藏 '+n.name:'显示 '+n.name} aria-label={n.visible?'隐藏 '+n.name:'显示 '+n.name} onClick={()=>run(()=>commands.toggle(id,'visible'))}><Icon name={n.visible?'eye':'hide'} size={13}/></button>
      <button className={styles.layerAction} disabled={!canEdit||busy||isLocked(doc,n.parentId)} title={n.locked?'解锁 '+n.name:'锁定 '+n.name} aria-label={n.locked?'解锁 '+n.name:'锁定 '+n.name} onClick={()=>run(()=>commands.toggle(id,'locked'))}><Icon name={n.locked?'lock':'unlock'} size={13}/></button>
    </div></div>;
  }
  const virtualLayers=useVirtualLayers(layerTree,rows,35,selection[0],[...(rename?[rename]:[]),...(layerDrag.current?.ids||[])],true,finder.revealRequest);
  const inspector=useRef<HTMLDivElement>(null);
  const category=selection.length===1?doc.nodes[selection[0]]?.type:selection.length?'multiple':'page';
  useLayoutEffect(()=>{if(inspector.current)inspector.current.scrollTop=0;},[category,propertyTab,tool==='frame',pathEditing?.id]);
  const titlePosition=titleEdit?renderer.current?.titleBounds(titleEdit.id):undefined;
  function renderExportPanel(){return <><SavedSlices doc={doc} pageId={page.id} selected={slice?.id} onSelect={id=>{setSelection([]);setSliceId(id);const s=doc.slices?.[id];if(s)renderer.current?.focus({x:s.x+s.width/2,y:s.y+s.height/2});}} onRename={(id,name)=>run(()=>commands.updateSlice(id,{name}))} onDelete={id=>run(()=>{commands.removeSlice(id);setSliceId(undefined);})}/><ExportPanel doc={doc} download={exportDownload?.document===doc?exportDownload:undefined} savedRules={slice?.exportSettings||doc.nodes[selection[0]]?.exportSettings} onSaveRules={rules=>run(()=>{if(slice)commands.updateSlice(slice.id,{exportSettings:rules});else commands.exportSettings(selection,rules);setMessage('导出配置已更新，将随文档保存');})} target={slice?{region:slice,pageId:page.id,name:slice.name}:{ids:selection}} busy={busy} onPreview={async(target,scale,format)=>format==='SVG'?URL.createObjectURL(new Blob([await svgFor(target,doc)],{type:'image/svg+xml'})):renderer.current!.exportPNG(target,scale,format==='PDF'?'JPG':format)} onExport={exportAssets} onSVG={viewSVG} region={slice} onRegion={value=>run(()=>setSlice(value))} onSliceTool={sliceTool}/></>;}
  return <Destination.Provider value={destination}><div className={styles.editor}>
    <WorkspaceHeader name={title} status={status} mode="edit" onHome={()=>{finishText();void bridge.navigate('/files');}} onRename={canRename?onTitle:undefined} onShare={onShare?()=>{finishText();onShare();}:undefined} onPreview={()=>{finishText();setPreview(true);}} onSwitchMode={onMode?()=>switchMode('dev'):undefined} busy={busy}
      menu={<><button onClick={()=>{finishText();void bridge.navigate('/files');}}>返回工作台</button>{pasteReport&&<button onClick={()=>setImportReport(pasteReport)}>SVG 粘贴兼容详情</button>}{onMode&&<button onClick={()=>switchMode('overview')}>全部设计图</button>}<button aria-label="切换图层面板" onClick={()=>setLeftOpen(v=>!v)}>{leftOpen?'隐藏':'显示'}图层面板</button><button aria-label="切换属性面板" onClick={()=>setRightOpen(v=>!v)}>{rightOpen?'隐藏':'显示'}属性面板</button><button disabled={!store.canUndo||!canEdit} onClick={()=>navigateHistory('undo')}>撤销 <small>⌘ / Ctrl Z</small></button><button disabled={!store.canRedo||!canEdit} onClick={()=>navigateHistory('redo')}>重做 <small>⇧⌘ / Ctrl Y</small></button><button aria-pressed={snap} aria-label="智能吸附" onClick={()=>setSnap(v=>!v)}>{snap?'✓ ':''}智能吸附</button><button disabled={busy} onClick={()=>{finishText();setAllSlices(true);}}>导出所有切图</button><button aria-pressed={links} onClick={()=>setLinks(v=>!v)}>{links?'✓ ':''}原型连线</button>{fileId&&<button aria-pressed={pinsVisible} title={commentError||'显示画布评论'} onClick={()=>setPinsVisible(v=>!v)}>{pinsVisible?'✓ ':''}评论标记</button>}{fileId&&<button onClick={()=>{setCommentThread(undefined);setComments(true);}}>评论</button>}{onMode&&<button onClick={()=>switchMode('dev')}>切换研发模式</button>}{onMembers&&<button onClick={onMembers}>协作成员</button>}{onHistory&&<button onClick={onHistory}>历史版本</button>}<button disabled={busy} onClick={()=>void saveNow()}>保存当前修改 <small>⌘ / Ctrl S</small></button><button onClick={openTools}>插件</button><button onClick={()=>setShortcuts(true)}>键盘快捷键 <small>?</small></button><button onClick={()=>setNudgeSettings(true)}>设置 · 微调</button><button onClick={()=>setFontDialog(true)}>文件字体与替换</button><button onClick={()=>setLibraryOpen('components')}>共享组件与样式</button><button aria-label="导入设计源文件" disabled={busy} onClick={()=>sourceInput.current?.click()}><Icon name="upload" size={16}/>导入源文件</button><button disabled={busy} onClick={exportSource}><Icon name="download" size={16}/>导出源文件</button><button disabled={busy} onClick={()=>setD2cOpen(true)}>生成 React 项目</button></>}
      tools={<DrawingTools tool={tool} choose={chooseTool} canEdit={canEdit} busy={busy} insertImage={()=>imageInput.current?.click()} plugins={openTools} canComponent={selection.length>0&&!selection.some(id=>isLocked(doc,id))} createComponent={()=>run(()=>setSelection([commands.createComponent(selection)]))} undo={()=>navigateHistory('undo')} redo={()=>navigateHistory('redo')} canUndo={store.canUndo} canRedo={store.canRedo}/>}
      leadingActions={<>{cloud&&<label className={styles.followPicker} title={peers.length?`${peers.length+1} 人在线 · 同一账号只计一次 · 跟随协作者视角`:'当前只有你在线 · 同一账号只计一次'}>
        <UiIcon name="users" size={15}/>{peers.length+1}
        <select aria-label="跟随协作者视角" value={following} disabled={!peers.length} onChange={e=>{finishText();setFollowing(e.target.value);}}>
          <option value="">独立视角</option>
          {peers.map(p=><option key={p.userId} value={p.userId} disabled={!p.zoom}>{p.displayName}{!p.zoom?'（暂无视角）':''}</option>)}
        </select></label>}{fileId&&<button data-compact-hide title="评论" aria-label="评论" onClick={()=>{setCommentThread(undefined);setComments(true);}}><UiIcon name="users" size={17}/></button>}{libraryUpdates.length>0&&<button data-compact-hide className={styles.libraryUpdate} disabled={!canEdit} aria-label="共享库更新" title={libraryUpdates.map(r=>r.name+" · v"+r.version).join("、")} onClick={()=>setLibraryOpen("components")}><Icon name="component" size={17}/><span>{libraryUpdates.length}</span></button>}</>}
      zoom={<LayoutAidControls label={formatZoom(zoom)} value={aidVisibility} change={setAidVisibility} zoomTo={v=>renderer.current?.zoom(v)} fit={()=>renderer.current?.fit()}/>}/>
    <WorkspaceBody leftOpen={leftOpen} rightOpen={rightOpen}>
      <aside className={styles.sidebar} aria-label="页面和图层" hidden={!leftOpen}>
        <div className={styles.sidebarTabs} role="tablist" aria-label="左侧面板"><button role="tab" aria-selected={leftTab==='layers'} onClick={()=>setLeftTab('layers')}>图层</button><button role="tab" aria-selected={leftTab==='assets'} onClick={()=>setLeftTab('assets')}>资源</button><button className={styles.sidebarLibrary} aria-label="打开共享资源库" title="共享组件与样式" onClick={()=>setLibraryOpen('components')}><Icon name="component" size={17}/></button></div>
        <div className={styles.layersPanel} hidden={leftTab!=='layers'}>
          <div className={styles.panelTitle}><strong>页面</strong><span className={styles.pageActions}><button aria-label="添加页面" title="添加页面" disabled={!canEdit||busy} onClick={()=>run(()=>{setPagesOpen(true);changePage(commands.addPage());})}><Icon name="plus" size={16}/></button><button aria-label={pagesOpen?'收起页面列表':'展开页面列表'} aria-expanded={pagesOpen} onClick={()=>setPagesOpen(v=>!v)}><UiIcon name={pagesOpen?'down':'chevron'} size={16}/></button></span></div>
          {pagesOpen&&<div className={styles.pages}>{doc.pages.map(p=><div key={p.id} onContextMenu={e=>{e.preventDefault();finishText();setLayerMenu({ids:[],targets:[],x:e.clientX,y:e.clientY,pageId:p.id});}} className={`${styles.pageRow} ${p.id===page.id?styles.currentPage:''}`}><button onClick={()=>changePage(p.id)} aria-label={'打开 '+p.name}><span>{p.id===page.id?'✓':'·'}</span></button><input data-page-name={p.id} aria-label={'页面名称 '+p.name} readOnly={!canEdit} defaultValue={p.name} key={p.id+p.name} onFocus={()=>changePage(p.id)} maxLength={120} onBlur={e=>run(()=>commands.renamePage(p.id,e.target.value))} onKeyDown={e=>{if(e.nativeEvent.isComposing)return;if(e.key==='Enter')e.currentTarget.blur();if(e.key==='Escape'){e.currentTarget.value=p.name;e.currentTarget.blur();}}}/><button disabled={!canEdit||busy||doc.pages.length===1} aria-label={'删除 '+p.name} title="删除页面（可撤销）" onClick={()=>run(()=>commands.removePage(p.id))}><Icon name="close" size={12}/></button></div>)}</div>}
          {finder.controls}
          <div ref={layerTree} className={styles.layerTree}><div style={{height:virtualLayers.height,position:'relative'}}>{virtualLayers.items.map(row=>row.heading?<ScrollGroupHeading key={row.id} row={row}/>:layer(row.id,row.depth,row.top))}</div>{!page.children.length&&<p className={styles.help}>画布还是空的。按 F 创建容器或画板。</p>}</div>
          <div className={`${styles.pageDrop} ${dropTarget?.id===page.id?styles.drop_inside:''}`} data-layer-page={page.id}>{dropTarget?'拖到此处移至页面':''}</div>
        </div>
        {leftTab==='assets'&&<EditorAssets search={componentSearch} place={placeAsset} doc={doc} canCreate={canEdit&&!busy&&selection.length>0&&!selection.some(id=>isLocked(doc,id))} canInsert={canEdit&&!busy} create={()=>run(()=>setSelection([commands.createComponent(selection)]))} openLibrary={()=>setLibraryOpen('components')} insert={insertAsset}/>}
      </aside>
      <section ref={shortcutSurface} tabIndex={-1} className={styles.canvasArea} data-rulers={aidVisibility.rulers} aria-label="画布工作区" onDragOver={e=>imageDrag(e,false)} onDrop={e=>imageDrag(e,true)}
        onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))renderer.current?.highlightLayer();}}>
        {leader&&<button className={styles.exitFollow} onClick={()=>setFollowing('')} title="退出跟随 (Esc)">正在跟随 {leader.displayName} · 退出跟随</button>}
        <div className={styles.canvas} ref={canvas} onWheelCapture={()=>{if(following)setFollowing('');}} tabIndex={0} onPointerDownCapture={e=>{if(following)setFollowing('');e.currentTarget.focus({preventScroll:true});}} aria-label="设计画布"/><div className={styles.canvasBreadcrumb}><button onClick={()=>setSelection([])}>{page.name}</button>{selection.length===1?[...layerAncestors(doc,selection[0]),selection[0]].map(id=><button key={id} title={doc.nodes[id]?.name} onClick={()=>setSelection([id])}><span>/</span>{doc.nodes[id]?.name}</button>):<span>{selection.length?`${selection.length} 个图层已选中`:'设计画布'}</span>}</div>
        <CanvasAids doc={doc} pageId={page.id} selection={selection} renderer={renderer.current} value={aidVisibility} commands={canEdit?commands:undefined} run={run} onSelectGuide={()=>setSelection([])} active={tool==='select'&&!textEdit&&!titleEdit&&!busy}/><CommentPins scene={doc} pageId={page.id} items={pinsVisible?commentPins:[]} project={renderer.current?.project} open={id=>{setCommentThread(id);setComments(true);}}/><button className={styles.canvasHelp} aria-label="键盘快捷键" title="键盘快捷键 (?)" onClick={()=>setShortcuts(true)}>?</button>
        {titleEdit&&titlePosition&&<input ref={titleInput} aria-label="画布图层名称" className={styles.titleOverlay} maxLength={120} value={titleEdit.value} style={{left:titlePosition.x,top:titlePosition.y,width:titlePosition.width,height:titlePosition.height}} onChange={e=>setTitleEdit({...titleEdit,value:e.target.value})} onBlur={()=>finishTitle()} onKeyDown={e=>{e.stopPropagation();if(e.nativeEvent.isComposing)return;if(e.key==='Escape'){e.preventDefault();titleCancelled.current=true;finishTitle(false);}else if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}else if(e.key.toLowerCase()==='s'&&(e.metaKey||e.ctrlKey)){e.preventDefault();void saveNow();}}}/>}
        {propertyTab==='prototype'&&rightOpen&&canEdit&&!busy&&!textEdit&&!titleEdit&&!pathEditing&&tool==='select'&&selection.length===1&&renderer.current&&
          <PrototypeConnector key={selection[0]} doc={doc} pageId={page.id} id={selection[0]} view={renderer.current.getViewport()}
            connect={items=>run(()=>{if(store.getSnapshot()!==doc)throw Error('设计已更新，请重新连线');
              commands.interactions(selection[0],items);setMessage('已更新点击交互');canvas.current?.focus({preventScroll:true});})}
            message={setMessage}/>}
        <ComponentDrop ref={dropPreview} doc={doc} pageId={page.id}/>
        {gradient&&gradientNode&&activeGradient&&renderer.current&&<GradientHandles doc={doc} id={gradient.id} index={gradient.index} paint={gradientNode.paint} fill={activeGradient}
          renderer={renderer.current} commit={paint=>run(()=>{if(store.getSnapshot()===doc)commands.patch([gradient.id],{paint});})} close={()=>setGradient(undefined)}/>}
        {textEdit&&<InlineText channel={inlineFormat} key={textEdit.node.id} session={textEdit} finish={finishText} save={saveNow}/>}
      </section>
      <div ref={inspector} className={styles.propertiesWrap} hidden={!rightOpen}
        onKeyDown={e=>{
          if(e.nativeEvent.isComposing||e.keyCode===229||!(e.target instanceof HTMLInputElement))return;
          if((e.key==='Enter'||e.key==='Escape')&&document.activeElement===document.body){
            e.preventDefault();
            const range=inlineFormat.read();
            if(range&&e.target.closest('[data-inline-format]'))range.restore();else focusTools();
          }
        }}
        onChange={e=>{
          if(e.target instanceof HTMLSelectElement&&!e.target.multiple&&document.activeElement===e.target){
            const range=inlineFormat.read();
            if(range&&e.target.closest('[data-inline-format]'))range.restore();else focusTools();
          }
        }}>
        {tool==='frame'?<FramePresets create={createFrame}/>:<>
        <div className={styles.propertyTabs} role="tablist" aria-label="属性面板"><button role="tab" aria-selected={propertyTab==='design'} onClick={()=>setPropertyTab('design')}>设计</button><button role="tab" aria-selected={propertyTab==='prototype'} onClick={()=>setPropertyTab('prototype')}>原型</button><button role="tab" aria-selected={propertyTab==='inspect'} onClick={()=>{finishText();setPropertyTab('inspect');}}>标注</button>{propertyTab==='export'&&<button role="tab" aria-selected={true} onClick={openExport}>导出</button>}</div>
        {propertyTab==='export'||propertyTab==='inspect'?<>{propertyTab==='inspect'&&<>
          {selection.length===1&&<AssetSummary doc={doc} id={selection[0]} images={assets} onExport={openExport}/>}
          <InspectProperties key={selection.length===1?selection[0]:'multi'} store={store} doc={doc} ids={selection}/>
        </>} {renderExportPanel()}</>:propertyTab==='prototype'?<fieldset disabled={selection.some(id=>isLocked(doc,id))} className={styles.propertyFields}><PrototypeWidgetPalette doc={doc} selected={selection} pageId={page.id} commands={commands} run={run} select={setSelection}/>{selection.length===1&&doc.nodes[selection[0]]?<><PrototypeWidgetProperties doc={doc} node={doc.nodes[selection[0]]} commands={commands} run={run} select={setSelection}/><PrototypeProperties locate={locateNode} doc={doc} node={resolveNode(doc,selection[0])} commands={commands} run={run}/></>:<section className={styles.propertySection}><h3>原型交互</h3><p className={styles.help}>选择画板或图层，设置跳转、滚动和交互。点击顶部“预览”体验原型。</p></section>}</fieldset>:<InlineFormatContext.Provider value={inlineFormat}><Properties activeGradient={gradient?.index} onGradient={pathEditing?undefined:index=>{setTool('select');setGradient(index===undefined?undefined:{id:selection[0],index});}} assets={assets} exportPanel={renderExportPanel()} onReplaceImage={ids=>{replaceImageIds.current=[...ids];replaceImageInput.current?.click();}} pathEditing={pathEditing} configurePath={value=>{renderer.current?.configurePath(value);if(value.exit||value.vertexIds)canvas.current?.focus({preventScroll:true});}} rotationPivot={rotationPivot} onRotationPivot={setRotationPivot} onOpenLibrary={()=>setLibraryOpen('grids')} doc={doc} ids={selection} pageId={page.id} commands={commands} run={run} createFrame={createFrame} onExport={openExport} onSelection={setSelection} onLocate={locateNode} editPath={(id,mode)=>{renderer.current?.editPath(id,mode);canvas.current?.focus({preventScroll:true});}} onBoolean={boolean} onUpdateBoolean={updateBoolean} onOutline={outlineStroke} onOutlineText={outlineLetters} onCrop={id=>setCropNode(structuredClone(doc.nodes[id]))}/></InlineFormatContext.Provider>}
        {propertyTab==='design'&&selection.length===0&&<details className={styles.advancedProperties}><summary>网格与参考线</summary><LayoutAidProperties onOpenLibrary={()=>setLibraryOpen('grids')} doc={doc} ownerId={page.id} commands={canEdit?commands:undefined} run={run}/></details>}
        {propertyTab==='design'&&selection.some(id=>['frame','group'].includes(doc.nodes[id]?.type))&&<details className={styles.handoffDetails}><summary>开发交付信息</summary><DevelopmentPanel doc={doc} selection={selection} update={canEdit?(ids,status)=>run(()=>commands.developmentDetails(ids,status)):undefined}/></details>}
        </>}
      </div>
    </WorkspaceBody>
    {layerMenu&&<ContextMenu x={layerMenu.x} y={layerMenu.y} items={editorMenu(doc,layerMenu.targets,{canEdit:canEdit&&!busy,clipboard:true,properties:true,recentClipboard:true,localDraft:!cloud,pageId:layerMenu.pageId,hits:layerMenu.point?layerMenu.ids:undefined,canvas:!!layerMenu.point})} execute={menuAction} close={closeMenu}/>}
    {message&&<div role="status" className={styles.toast}><span>{message}</span>{pasteReport&&message==='SVG 已插入，部分效果需核对'&&<button className={styles.pasteDetails} onClick={()=>setImportReport(pasteReport)}>查看详情</button>}<button aria-label="关闭提示" onClick={()=>setMessage('')}><Icon name="close" size={14}/></button></div>}{busy&&<div role="status" className={styles.busy}>正在处理文件…</div>}
    <input hidden ref={replaceImageInput} type="file" multiple={selection.length>1} accept="image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif" aria-label="替换图片文件" onChange={e=>{const files=Array.from(e.target.files||[]),ids=replaceImageIds.current;e.target.value='';replaceImageIds.current=[];if(files.length&&ids.length)void replaceImages(files,ids);}}/>
    <input hidden ref={imageInput} type="file" multiple accept="image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif,image/svg+xml,.svg" aria-label="选择图片文件" onChange={e=>{const files=Array.from(e.target.files||[]);e.target.value='';if(files.length===1)void addImage(files[0]);else if(files.length)void addImages(files);}}/>
    {cropNode&&<ImageCropDialog node={cropNode} assets={assets} close={()=>setCropNode(undefined)} apply={crop=>{const current=store.getSnapshot().nodes[cropNode.id];if(!current||JSON.stringify(current)!==JSON.stringify(cropNode))throw new Error('图片图层已变化，请关闭后重新裁剪');commands.cropImage(cropNode.id,crop);setCropNode(undefined);setMessage('裁剪已应用，原图保留，可随时调整');}}/>}
    {draftLink&&<DraftLinkDialog url={draftLink} close={()=>setDraftLink('')} exportSource={exportSource} message={setMessage}/>}
    {sourceExport&&<SourceFileDialog scene={sourceExport.scene} title={sourceExport.title} assets={assets} close={()=>setSourceExport(undefined)}/>}
    {importReport&&<Modal label="导入结果" close={()=>setImportReport(undefined)}><header><h2>{importReport.source} 导入完成</h2><button aria-label="关闭导入结果" onClick={()=>setImportReport(undefined)}>×</button></header><p>已生成 {importReport.count} 个可编辑图层，可撤销恢复之前的画布。</p>{importReport.warnings.length>0?<><h3>需要核对的内容</h3><ul>{importReport.warnings.map(w=><li key={w}>{w}</li>)}</ul></>:<p>转换检查未发现不支持的内容。</p>}</Modal>}
    {shortcuts&&<ShortcutsDialog close={()=>setShortcuts(false)}/>}
    {renameBatch&&<BatchRenameDialog doc={doc} ids={renameBatch} commands={commands} close={()=>setRenameBatch(undefined)}/>}
    {fontDialog&&<FontsDialog locate={locateNode} doc={doc} commands={commands} close={()=>setFontDialog(false)}/>}
    {nudgeSettings&&<NudgeSettingsDialog close={()=>setNudgeSettings(false)}/>}
    {allSlices&&<AllSlicesDialog doc={doc} images={assets} pageId={page.id} boardId={selectedBoard(doc,selection)}
      exportPNG={(t,s,f)=>renderer.current!.exportPNG(t,s,f)} close={()=>setAllSlices(false)}/>}
    {d2cOpen&&<D2CDialog doc={doc} pageId={page.id} assets={assets} title={title} close={()=>setD2cOpen(false)} message={setMessage}/>} {pluginsOpen==='official'&&<OfficialTools doc={doc} pageId={page.id} locate={id=>{setPluginsOpen(false);locateNode(id);}} selection={selection} assets={assets} canEdit={canEdit} onApply={applyOfficialTool} svgFor={()=>svgFor({ids:selection},doc)} installed={()=>setPluginsOpen('installed')} close={()=>setPluginsOpen(false)}/>}
    {pluginsOpen==='installed'&&<PluginsDialog title={title} addImage={async file=>(await assets.add(file)).id} documentKey={JSON.stringify(fileId?['cloud',fileId]:['local',bridge.getUserId?.(),localDraftId])}
      navigate={({selection:ids,focus,zoom})=>{
        if(ids)setSelection(ids);
        if(focus?.length||zoom!==undefined)requestAnimationFrame(()=>{
          if(focus?.length)renderer.current?.fit(focus,true);
          if(zoom!==undefined)renderer.current?.zoom(zoom);
        });
      }}
      getViewport={()=>{
        const {x,y,zoom}=renderer.current!.getViewport(),box=canvas.current!.getBoundingClientRect();
        return {zoom,bound:{x:-x/zoom,y:-y/zoom,width:box.width/zoom,height:box.height/zoom}};
      }} pageId={page.id} bridge={bridge} commands={commands} selection={selection} canEdit={canEdit} exportNode={async(id,format,scale)=>{if(format==='SVG')return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(await svgFor({ids:[id]},doc));return renderer.current!.exportPNG(id,scale,format);}} close={()=>setPluginsOpen(false)}/>} {svgCode!==undefined&&<Modal label="SVG 源码" close={()=>setSVGCode(undefined)}><header><div><h2>SVG 源码</h2><p>可复制并保存为 .svg 文件。</p></div><button aria-label="关闭 SVG 源码" onClick={()=>setSVGCode(undefined)}>×</button></header><textarea aria-label="SVG 源码内容" readOnly value={svgCode} onFocus={e=>e.currentTarget.select()} style={{width:'100%',height:280,fontSize:11,boxSizing:'border-box'}}/><button onClick={()=>void copyText(svgCode).then(ok=>setMessage(ok?'SVG 源码已复制':'请选择源码后手动复制'))}>复制 SVG 源码</button></Modal>} {preview&&<PrototypePreview initial={selectedBoard(doc,selection)} scene={doc} images={assets} close={()=>setPreview(false)}/>} {comments&&fileId&&<CommentsDialog threadId={commentThread} changed={commentsChanged} bridge={bridge} fileId={fileId} scene={doc} role={canRename?'owner':'editor'} anchor={{pageId:page.id,nodeId:selection[0]||'',x:pointer.current.x,y:pointer.current.y}} locate={a=>{if(!doc.pages.some(p=>p.id===a.pageId)){setMessage('原页面已删除');return;}changePage(a.pageId);setSelection(a.nodeId&&doc.nodes[a.nodeId]?[a.nodeId]:[]);requestAnimationFrame(()=>a.nodeId&&doc.nodes[a.nodeId]?renderer.current?.fit([a.nodeId]):renderer.current?.focus(a));}} close={()=>setComments(false)}/>} {libraryOpen&&<LibraryDialog beforePublish={cloud&&canEdit?onSave:undefined} initialTab={libraryOpen} bridge={bridge} commands={commands} assets={assets} pageId={page.id} fileId={fileId} close={()=>setLibraryOpen(undefined)} select={setSelection}/>}
    <input hidden ref={sourceInput} type="file" accept=".design,.sketch,.json,.design.json,.svg,image/svg+xml" aria-label="选择设计源文件" onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void task(async()=>{const imported=await importSource(file,assets);await prepareBundledFonts(imported.scene);setSlice(undefined);setLayerMenu(undefined);if(!alive.current)return;store.execute(draft=>{for(const key of Object.keys(draft))delete (draft as unknown as Record<string,unknown>)[key];Object.assign(draft,imported.scene);});setImportReport({source:imported.source,warnings:imported.warnings,count:Object.keys(imported.scene.nodes).length});onTitle(imported.title);setSelection([]);setPageId(imported.scene.pages[0].id);requestAnimationFrame(()=>renderer.current?.fit());setMessage('源文件已导入，可通过撤销恢复之前的画布');});}}/>
  </div></Destination.Provider>;
}
