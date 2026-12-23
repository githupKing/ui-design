import {assertDocument,type DesignDocument} from '@design/document';
import type {ImportResult} from '../../../packages/editor-core/src/import/types';
import {measureSVGText} from '../../../packages/editor-core/src/import/svg-text';
import {importSketch} from '../../../packages/editor-core/src/import/sketch';
import {importFigmaJson} from '../../../packages/editor-core/src/import/figma';
import type {LocalAssets} from './assets';
export async function importSource(file:File,assets:LocalAssets):Promise<Pick<ImportResult,'scene'|'title'|'warnings'|'source'>>{
 if(file.size>50*1024*1024)throw new Error('源文件不能超过 50 MB');
 if(/\.(fig|mg|mxgp)$/i.test(file.name))throw new Error('私有 .fig 暂不支持；可使用 Figma REST/插件导出的 JSON、Sketch 或本软件的 .design 文件');
 if(/\.sketch$/i.test(file.name)){
  const result=await importSketch(new Uint8Array(await file.arrayBuffer()),file.name);
  assertDocument(result.scene);const mapping=new Map<string,string>();
  for(const asset of result.assets){const added=await assets.add(new Blob([new Uint8Array(asset.bytes)],{type:asset.type}));mapping.set(asset.id,added.id);}
  for(const n of Object.values(result.scene.nodes))if(n.assetId)n.assetId=mapping.get(n.assetId)!;
  return result;
 }
 const header=new Uint8Array(await file.slice(0,4).arrayBuffer());
 if(/\.design$/i.test(file.name)||header[0]===80&&header[1]===75&&header[2]===3&&header[3]===4)return {...await assets.importNative(file),warnings:[],source:'Design 源文件'};
 if(/\.svg$/i.test(file.name)||file.type==='image/svg+xml'){
  const worker=new Worker(new URL('./import.worker.ts',import.meta.url));let timer:ReturnType<typeof setTimeout>|undefined;
  try{const text=await file.text(),result=await new Promise<ImportResult>((resolve,reject)=>{timer=setTimeout(()=>reject(new Error('SVG 转换超过 5 秒，请简化文件后重试')),5000);worker.onmessage=({data})=>data.error?reject(new Error(data.error)):resolve(data.result);worker.onerror=()=>reject(new Error('无法加载导入模块'));worker.postMessage({text,title:file.name.replace(/\.svg$/i,'').slice(0,120)});});
   if(Object.values(result.scene.nodes).some(n=>n.text)){
    // Workspace file imports share this path with editor paste. Keep Konva
    // out of the workspace's ordinary (non-SVG) import bundle.
    const {measureTextWidth,measureTextHeight}=await import('../../../packages/renderer-konva/src/text-layout');
    measureSVGText(result.scene,measureTextWidth,measureTextHeight);
   }
   assertDocument(result.scene);const mapping=new Map<string,string>();for(const asset of result.assets){const added=await assets.add(new Blob([new Uint8Array(asset.bytes)],{type:asset.type}));mapping.set(asset.id,added.id);}for(const n of Object.values(result.scene.nodes))if(n.assetId)n.assetId=mapping.get(n.assetId)!;
   return result;
  }finally{if(timer)clearTimeout(timer);worker.terminate();}
 }
 const value:unknown=JSON.parse(await file.text());
 if(value&&typeof value==='object'&&((value as Record<string,any>).document?.type==='DOCUMENT'||['CANVAS','FRAME','SECTION'].includes((value as Record<string,any>).type)&&Array.isArray((value as Record<string,any>).children))){const result=importFigmaJson(value,file.name);assertDocument(result.scene);return result;}
 if(value&&typeof value==='object'&&'schemaVersion' in value){assertDocument(value);const scene:DesignDocument=structuredClone(value);for(const node of Object.values(scene.nodes)){delete node.developmentAssignee;delete node.developmentRevision;}if(Object.values(scene.nodes).some(n=>n.assetId))throw new Error('裸 JSON 缺少图片资源，请使用包含图片的 .design 源文件');return {scene,title:file.name.replace(/\.json$/i,'').slice(0,120),warnings:[],source:'文档 JSON'};}
 return {...await assets.import(file),warnings:[],source:'项目 JSON'};
}
