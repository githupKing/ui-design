import {unzip} from './import/unzip';

export type PluginTarget='mastergo'|'figma';
export interface PluginPackage {
  target:PluginTarget;
  name:string;
  api:string;
  main:string;
  ui:string;
  origins:string[];
}
const prefix='// jiezhou-package:v1\n';
const bytes=(s:string)=>new TextEncoder().encode(s).length;
export const targetLabel={mastergo:'MasterGo',figma:'Figma'};
export function pluginOrigins(input:unknown):string[]{
  if(!Array.isArray(input)||input.length>12)throw new Error('最多声明 12 个 HTTPS 域名');
  const origins=new Set<string>();
  for(const raw of input){
    if(raw==='none')continue;
    if(typeof raw!=='string'||!/^https:\/\/[a-z\d.-]+(:\d{1,5})?\/?$/i.test(raw))
      throw new Error('仅支持具体的 HTTPS 域名，不允许通配符、路径或凭据');
    const url=new URL(raw);
    if(!url.hostname.includes('.')||/^\d+(\.\d+){3}$/.test(url.hostname)||url.hostname.endsWith('.localhost'))
      throw new Error('请使用完整的 HTTPS 域名');
    if(/(^|\.)mastergo\.com\.*$/i.test(url.hostname))
      throw new Error('界舟插件不连接 MasterGo 服务，请移除该域名并使用本地 mg 接口');
    origins.add(url.origin);
  }
  return [...origins];
}
export function readPluginPackage(source:string):PluginPackage|undefined{
  if(!source.startsWith(prefix))return;
  if(bytes(source)>4*1024*1024)throw new Error('插件包超过 4 MB');
  const p=JSON.parse(source.slice(prefix.length));
  if(!p||!['mastergo','figma'].includes(p.target)||typeof p.name!=='string'||!p.name.trim()||p.name.length>120||
    typeof p.main!=='string'||!p.main.trim()||typeof p.ui!=='string'||typeof p.api!=='string'||p.api.length>40)
    throw new Error('插件包格式无效');
  return {target:p.target,name:p.name,main:p.main,ui:p.ui,api:p.api,origins:pluginOrigins(p.origins)};
}
export function packageSource(p:PluginPackage){
  const source=prefix+JSON.stringify(p);
  readPluginPackage(source);
  return source;
}
export function checkPublishSize(source:string){
  const pkg=readPluginPackage(source);
  if(bytes(source)>(pkg?1024:128)*1024||bytes(JSON.stringify(source))>2000000)
    throw new Error(pkg?'发布包限 1 MB，较大的包可在编辑器本地试运行':'插件源码最多 128 KB');
}
function path(value:unknown){
  if(typeof value!=='string'||!value||/[\\:\0-\x1f]/.test(value))throw new Error('插件文件路径无效');
  const parts=value.replace(/^\.\//,'').split('/');
  if(parts.some(v=>!v||v==='.'||v==='..'))throw new Error('插件文件路径越界或无效');
  return parts.join('/');
}
export interface NativeScript {name:string;source:string}
export type PluginInput=PluginPackage|NativeScript;
export function nativeScript(name:string,source:string):NativeScript{
  if(typeof name!=='string'||!name.trim()||name.length>120||typeof source!=='string'||!source.trim()||source.startsWith(prefix))throw new Error('界舟脚本名称或内容无效');
  checkPublishSize(source);
  return {name,source};
}

// Some compiled packages inline the UI as a JSON string followed by the entry.
// Decode just that literal, never evaluate imported code in the editor.
function splitEntry(source:string){
  const declaration=/^\s*(?:const|let|var)\s+__html__\s*=\s*(?=")/.exec(source);
  if(!declaration)return {main:source,ui:''};
  const start=declaration[0].length;
  for(let i=start+1;i<source.length;i++){
    if(source[i]==='\\'){i++;continue;}
    if(source[i]!=='"')continue;
    const end=/^\s*;/.exec(source.slice(i+1));
    if(!end)break;
    return {ui:JSON.parse(source.slice(start,i+1)) as string,main:source.slice(i+1+end[0].length)};
  }
  throw new Error('内嵌 HTML 格式无效，请使用带清单的插件包');
}
export async function importPlugin(files:File[]):Promise<PluginInput>{
  if(!files.length||files.length>512||files.reduce((s,f)=>s+f.size,0)>8*1024*1024)
    throw new Error('请选择不超过 8 MB 的插件 ZIP 或文件组');
  if(files.length===1&&/\.[cm]?js$/i.test(files[0].name)){
    const file=files[0],name=file.name.replace(/\.[cm]?js$/i,'').trim();
    const source=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
    const {main,ui}=splitEntry(source);
    const mg=/\bmg\s*\./.test(main),figma=/\bfigma\s*\./.test(main);
    if(!mg&&!figma)return nativeScript(name,source);
    const pkg:PluginPackage={target:mg?'mastergo':'figma',api:'1.0.0',name,main,ui,origins:[]};
    packageSource(pkg);
    return pkg;
  }
  const entries=files.length===1&&/\.zip$/i.test(files[0].name)?
    await unzip(new Uint8Array(await files[0].arrayBuffer()),'插件',8):new Map<string,Uint8Array>();
  if(!entries.size)for(const f of files){
    const key=path(f.webkitRelativePath||f.name);
    if(entries.has(key))throw new Error('文件名重复，请使用 ZIP 保留目录结构');
    entries.set(key,new Uint8Array(await f.arrayBuffer()));
  }
  for(const key of entries.keys())path(key.replace(/\/$/,''));
  const manifests=[...entries.keys()].filter(k=>/(^|\/)manifest\.json$/.test(k));
  if(manifests.length!==1)throw new Error('插件包需要且只能包含一份 manifest.json');
  const read=(key:string)=>{
    const b=entries.get(key);
    if(!b)throw new Error('缺少 '+key+'，请一起选择 manifest.json 和编译后的 JS、HTML 文件');
    return new TextDecoder('utf-8',{fatal:true}).decode(b);
  };
  const manifest=manifests[0],root=manifest.slice(0,-'manifest.json'.length);
  const m=JSON.parse(read(manifest));
  if(!m||typeof m.name!=='string'||!m.name.trim()||typeof m.main!=='string')throw new Error('manifest.json 需要 name 和 main');
  if(!/\.[cm]?js$/i.test(m.main))throw new Error('请提供已打包的 JavaScript 入口');
  const main=read(root+path(m.main)),ui=m.ui===undefined?'':read(root+path(m.ui));
  if(m.editorType?.includes?.('jiezhou')){
    if(m.ui!==undefined||m.networkAccess?.allowedDomains?.length)throw new Error('界舟脚本请内嵌面板，暂不支持单独的 UI 和网络声明');
    return nativeScript(m.name.trim(),main);
  }
  const target=m.editorType?.includes?.('figma')||(/\bfigma\s*\./.test(main)&&!/\bmg\s*\./.test(main))?'figma':'mastergo';
  const p:PluginPackage={name:m.name.trim(),main,ui,target,api:String(m.api||'1.0.0'),origins:pluginOrigins(m.networkAccess?.allowedDomains??[])};
  packageSource(p);
  return p;
}
export async function importPackage(files:File[]):Promise<PluginPackage>{
  const result=await importPlugin(files);
  if('source' in result)throw new Error('请选择兼容插件包');
  return result;
}
const supported=new Set(['apiVersion','loadFontAsync','withoutUndo','commitUndo','createComponent','createStar','createPen','createNodeFromSvgAsync','group','documentId','viewport','getStyleById','document','currentPage','getNodeById','getNodeByIdAsync','ui','notify','showUI','closePlugin','clientStorage','on','off','createRectangle','createFrame','createText','createEllipse','createLine','mixed','command']);
export function packageWarnings(p:PluginPackage){
  const warnings=new Set<string>();
  for(const match of p.main.matchAll(/\b(mg|figma)\s*\.\s*(\w+)/g)){
    if(!supported.has(match[2]))warnings.add(match[1]+'.'+match[2]);
    if(warnings.size>=12)break;
  }
  if(/\.createNodeFromSvgAsync\s*\(/.test(p.main))warnings.add('SVG 包含图案填充或复杂滤镜时，显示效果可能有差异');
  if(/\.export\s*\(/.test(p.main))warnings.add('仅简单矢量路径可同步导出 SVG，其他导出需异步调用');
  if(/^\s*(?:import|export)\s/m.test(p.main))warnings.add('ES 模块（请打包为单文件脚本）');
  if(/\b(?:fetch|XMLHttpRequest)\b/.test(p.ui)&&!p.origins.length)warnings.add('面板未声明联网域名');
  return [...warnings];
}
