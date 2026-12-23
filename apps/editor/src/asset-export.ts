import type {DesignDocument,RasterFormat} from '@design/document';
import {exportPlan,selectionSVG,layoutText,exportJobs,resourceBatchJobs,type ResourceBatch,exportArchive,vectorPDF,type ExportRule,type ExportTarget} from '@design/renderer-konva';
import {safeFilename} from './assets';

export async function renderExportSVG(doc:DesignDocument,target:ExportTarget,dataURL:(id:string)=>Promise<string>,check:()=>void){
 const plan=exportPlan(doc,target),ids=new Set<string>();
 const collect=(id:string)=>{const n=doc.nodes[id];if(!n.visible)return;if(n.assetId)ids.add(n.assetId);n.children.forEach(collect);};
 plan.roots.forEach(collect);
 const imageData=Object.fromEntries(await Promise.all([...ids].map(async id=>[id,await dataURL(id)])));
 await document.fonts.ready;check();
 return selectionSVG(doc,target,{imageData,textLayout:layoutText});
}
export const renderExportPDF=vectorPDF;
export async function exportFiles(doc:DesignDocument,targets:ExportTarget[],rules:ExportRule[],zip:boolean,svg:(t:ExportTarget)=>Promise<string>,raster:(t:ExportTarget,s:number,f:RasterFormat)=>Promise<string>,pdf:(t:ExportTarget,s:number)=>Promise<Uint8Array>,check:()=>void){
 return exportPreparedFiles(exportJobs(doc,targets,rules),safeFilename(exportPlan(doc,targets[0]).name)+'-切图.zip',zip,svg,raster,pdf,check);
}
export function exportResourceFiles(doc:DesignDocument,batch:ResourceBatch,svg:(t:ExportTarget)=>Promise<string>,raster:(t:ExportTarget,s:number,f:RasterFormat)=>Promise<string>,pdf:(t:ExportTarget,s:number)=>Promise<Uint8Array>,check:()=>void,progress?:(done:number,total:number)=>void){
 return exportPreparedFiles(resourceBatchJobs(doc,batch),batch.archive,true,svg,raster,pdf,check,progress);
}
async function exportPreparedFiles(jobs:ReturnType<typeof exportJobs>,archiveName:string,zip:boolean,svg:(t:ExportTarget)=>Promise<string>,raster:(t:ExportTarget,s:number,f:RasterFormat)=>Promise<string>,pdf:(t:ExportTarget,s:number)=>Promise<Uint8Array>,check:()=>void,progress?:(done:number,total:number)=>void){
 const files:{name:string;body:Uint8Array}[]=[];let bytes=0;
 for(const {target,rule,name} of jobs){
  check();
  const body=rule.format==='SVG'?new TextEncoder().encode(await svg(target)):rule.format==='PDF'?await pdf(target,rule.scale):Uint8Array.from(atob((await raster(target,rule.scale,rule.format)).split(',')[1]),c=>c.charCodeAt(0));
  if(body.length>50*1024*1024)throw new Error('单个导出文件不能超过 50 MB');
  bytes+=body.length;if(bytes>100*1024*1024)throw new Error('导出文件总大小不能超过 100 MB');
  check();files.push({name,body});progress?.(files.length,jobs.length);
 }
 const archive=zip||files.length>1,name=archive?archiveName:files[0].name;
 const mime={SVG:'image/svg+xml;charset=utf-8',PNG:'image/png',JPG:'image/jpeg',WEBP:'image/webp',PDF:'application/pdf'} as const;
 const blob=archive?exportArchive(files):new Blob([files[0].body],{type:mime[jobs[0].rule.format]});
 check();return {blob,name,count:files.length};
}
