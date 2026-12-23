import {sha256} from '@noble/hashes/sha256';
import {bytesToHex} from '@noble/hashes/utils';
import type {PluginPackage} from '../../../packages/editor-core/src/plugin-package';

export const lanhuOrigin='https://lanhuapp.com';
const hash=(value:string)=>bytesToHex(sha256(new TextEncoder().encode(value)));

// Identify the two executable parts independently of the ZIP name and manifest.
export function isLanhuV37(pkg:PluginPackage){
  return pkg.target==='mastergo'&&hash(pkg.main)==='057c29a929604a6066925c543f51309ffb4abf8bb07afc1eca63c79d0ffa6340'
    &&hash(pkg.ui)==='bf22aae6f3d68506d1033e7691b0d38f29cb705b1fe7809eb2dd794909d3d0ac';
}
export async function readLanhuOriginal(file:File):Promise<PluginPackage>{
  const invalid=()=>new Error('未识别蓝湖 v37 原版文件，请检查版本或导入含 manifest.json 的 ZIP');
  if(file.size!==3200376)throw invalid();
  const bytes=new Uint8Array(await file.arrayBuffer());
  if(bytesToHex(sha256(bytes))!=='265ec8d0ee53bbe74a8d154d6416440434e3640e280e4c7767c243e1609ca6fa')throw invalid();
  // Decode the embedded JSON string as data. Never evaluate the bundle in the host.
  const source=new TextDecoder().decode(bytes),separator=source.lastIndexOf('";!function(t)')+1;
  return {name:'蓝湖',target:'mastergo',api:'1.0.0',origins:[lanhuOrigin],
    ui:JSON.parse(source.slice('const __html__ = '.length,separator)),main:source.slice(separator+1)};
}

// Exact route and parameter order emitted by this build. No redirects or extra fields.
export function isLanhuLogin(url:unknown):url is string{
  return typeof url==='string'&&url.length<256&&/^https:\/\/lanhuapp\.com\/web\/#\/user\/plug-bind-account\?uselocal=true&pluginuuid=[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}&pluginType=Master(?:&tid=[A-Za-z0-9_-]{1,80})?$/.test(url);
}

export const lanhuStorageId='lanhu:v37';

export function verifiedLanhu(pkg:PluginPackage):PluginPackage{
  if(!isLanhuV37(pkg))throw new Error('无法核对蓝湖 v37 的入口和面板，请使用原版文件。');
  // Do not inherit identity, network declarations or extra fields from the archive.
  return {name:'蓝湖',target:'mastergo',api:'1.0.0',origins:[lanhuOrigin],main:pkg.main,ui:pkg.ui};
}
