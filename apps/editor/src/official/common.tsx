import {useEffect,useRef,useState} from 'react';
import type {DesignDocument} from '@design/document';
import type {RenameOptions} from '../../../../packages/editor-core/src/batch-editing';
import type {TranslationRow} from '../../../../packages/editor-core/src/tool-translate';
import type {SampleOptions} from '../../../../packages/editor-core/src/sample-fill';
import {download,type LocalAssets} from '../assets';
import s from './official.module.css';

export type ImageSource=File|{assetId:string;name:string};
export type ToolAction={kind:'file';file:ImageSource;targets?:string[]}|{kind:'samples';options:SampleOptions}
 |{kind:'graphic';scene:DesignDocument}
 |{kind:'rename';ids:string[];options:RenameOptions;expected:Record<string,string>}
 |{kind:'translate';rows:TranslationRow[]}
 |{kind:'color';color:string}
 |{kind:'styles';colors:string[];prefix:string};
export type ActionSource=ToolAction|(()=>Promise<ToolAction>);
export interface ToolProps{
  doc:DesignDocument;pageId:string;locate:(id:string)=>void;selection:string[];assets:LocalAssets;canEdit:boolean;targets:string[];
  apply:(source:ActionSource)=>void;svgFor:()=>Promise<string>;
}
export function message(error:unknown){return error instanceof Error?error.message:'操作失败，请重新选择';}
export function bytes(n:number){return n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KB':(n/1048576).toFixed(2)+' MB';}
export function saving(before:number,after:number){
  const change=Math.round(1000*(1-after/before))/10;
  return change>0?'减少 '+change+'%':change<0?'增加 '+(-change)+'%':'大小不变';
}
export function useObjectURL(blob?:Blob){
  const [state,setState]=useState<{blob:Blob;url:string}>();
  useEffect(()=>{
    if(!blob){setState(undefined);return;}
    const url=URL.createObjectURL(blob);setState({blob,url});
    return ()=>URL.revokeObjectURL(url);
  },[blob]);
  return state?.blob===blob?state?.url:undefined;
}
export function Picker({label,svg,onFile}:{label:string;svg?:boolean;onFile:(f:File)=>void}){
  const input=useRef<HTMLInputElement>(null);
  return <><input hidden type="file" ref={input} aria-label={label+'文件'} accept={svg?'.svg,image/svg+xml':'image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif'} onChange={e=>{
    const file=e.currentTarget.files?.[0];e.currentTarget.value='';if(file)onFile(file);
  }}/><button type="button" onClick={()=>input.current?.click()}>{label}</button></>;
}
export async function decode(src:string){
  const img=new Image();img.src=src;
  try{await img.decode();}catch{throw Error('图片解码失败，请换一张图片');}
  if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>20_000_000)throw Error('图片不能超过 2000 万像素');
  return img;
}
export async function encode(canvas:HTMLCanvasElement,type:string,quality:number,name:string){
  try{
    const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,type,quality));
    if(!blob||blob.type!==type)throw Error('浏览器不支持该格式或尺寸，请改用 PNG、JPEG 或缩小长边');
    return new File([blob],name+'.'+(type==='image/jpeg'?'jpg':type.slice(6)),{type});
  }finally{canvas.width=canvas.height=0;}
}
export function ImageActions({tools,getFile,downloadable,disabled=false}:{tools:ToolProps;getFile:()=>Promise<ImageSource>;downloadable?:File;disabled?:boolean}){
  const {canEdit,targets,apply}=tools;
  const blocked=disabled||!canEdit||(downloadable?.size??0)>5*1024*1024;
  const insert=(replace:boolean)=>apply(async()=>({kind:'file',file:await getFile(),targets:replace?targets:undefined}));
  return <>
    {downloadable&&<button onClick={()=>download(downloadable,downloadable.name)}>下载</button>}
    <button className={targets.length?'':s.primary} disabled={blocked} onClick={()=>insert(false)}>{downloadable?'插入副本':'插入画布'}</button>
    {!!targets.length&&<button className={s.primary} disabled={blocked} onClick={()=>insert(true)}>{downloadable?'替换原图':'填充选中'}{targets.length>1?' · '+targets.length:''}</button>}
  </>;
}
