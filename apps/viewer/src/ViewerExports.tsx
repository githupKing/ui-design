import {useEffect,useRef,useState,type MutableRefObject} from 'react';
import type {DesignDocument} from '@design/document';
import type {Bounds} from '@design/editor-core';
import {type createDesignerRenderer,type ExportTarget,type ExportRule} from '@design/renderer-konva';
import {copyText,type ImageCache} from '@design/shared-ui';
import {ExportPanel} from '../../editor/src/ExportPanel';
import {SavedSlices} from '../../editor/src/SavedSlices';
import {Modal} from '../../editor/src/Modal';
import {useContext} from 'react';
import {Destination} from '../../editor/src/ExportDirectory';
import {exportFiles,renderExportPDF,renderExportSVG} from '../../editor/src/asset-export';

export function ViewerExports({canCopy=true,resourceName,resourceRules,doc,pageId,selection,region,sliceId,onSlice,onRegion,onSliceTool,renderer,images,message}:{canCopy?:boolean;resourceName?:string;resourceRules?:ExportRule[];doc:DesignDocument;pageId:string;selection:string[];region?:Bounds;sliceId?:string;onSlice:(id:string)=>void;onRegion:(b?:Bounds)=>void;onSliceTool?:()=>void;renderer:MutableRefObject<ReturnType<typeof createDesignerRenderer>|undefined>;images:Pick<ImageCache,'load'|'dataURL'>;message:(text:string)=>void}){
 const [busy,setBusy]=useState(false),[download,setDownload]=useState<{document:DesignDocument;signature:string;url:string;name:string;size:number}>(),[code,setCode]=useState<string>();
 const current=useRef(doc),mounted=useRef(true),working=useRef(false);current.current=doc;
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>()=>{if(download)URL.revokeObjectURL(download.url);},[download]);
 const slice=doc.slices?.[sliceId||''],bounds=region||slice,target:ExportTarget=bounds?{region:bounds,pageId,name:slice?.name}:{ids:selection,name:resourceName};
 const check=(snapshot:DesignDocument)=>{if(!mounted.current||current.current!==snapshot)throw new Error('文档已更新，请重新导出');};
 const svg=(target:ExportTarget,snapshot=doc)=>renderExportSVG(snapshot,target,id=>images.dataURL(id),()=>check(snapshot));
 async function run(action:()=>Promise<void>){if(working.current)return;working.current=true;setBusy(true);try{await action();}catch(error){if(mounted.current)message((error as Error).message);}finally{working.current=false;if(mounted.current)setBusy(false);}}
 const destination=useContext(Destination)!;
 function save(targets:ExportTarget[],rules:ExportRule[],zip:boolean){void run(async()=>{const snapshot=doc,{blob,name,count}=await exportFiles(snapshot,targets,rules,zip,t=>svg(t,snapshot),(t,s,f)=>renderer.current!.exportPNG(t,s,f),(t,s)=>renderExportPDF(snapshot,t,s,()=>svg(t,snapshot)),()=>check(snapshot));const url=URL.createObjectURL(blob);setDownload({document:snapshot,signature:JSON.stringify([targets,rules]),url,name,size:blob.size});message(await destination.save(blob,name,url)||`已生成 ${count} 个文件，可在下方再次下载`);});}
 return <><SavedSlices doc={doc} pageId={pageId} selected={sliceId} onSelect={onSlice}/><ExportPanel doc={doc} target={target} savedRules={slice?.exportSettings||resourceRules||doc.nodes[selection[0]]?.exportSettings} region={bounds} onRegion={onRegion} onSliceTool={onSliceTool||(()=>renderer.current?.setTool('slice'))} busy={busy} download={download?.document===doc?download:undefined} onPreview={async(t,s,f)=>f==='SVG'?URL.createObjectURL(new Blob([await svg(t)],{type:'image/svg+xml'})):renderer.current!.exportPNG(t,s,f==='PDF'?'JPG':f)} onExport={save} onSVG={canCopy?target=>void run(async()=>{const value=await svg(target);if(value.length>2_000_000)throw new Error('源码预览上限为 2 MB，请下载 SVG 或 ZIP');setCode(value);}):undefined}/>{code!==undefined&&<Modal label="SVG 源码" close={()=>setCode(undefined)}><header><h2>SVG 源码</h2><button onClick={()=>setCode(undefined)}>关闭</button></header><textarea aria-label="SVG 源码内容" readOnly value={code} onFocus={e=>e.currentTarget.select()}/><button onClick={()=>void copyText(code).then(ok=>message(ok?'SVG 源码已复制':'请选择源码后手动复制'))}>复制 SVG 源码</button></Modal>}</>;
}
