import {useEffect,useMemo,useState} from 'react';
import type {DesignNode,TextLayoutOptions} from '@design/document';
import {layoutText} from '@design/renderer-konva';
import {availableFont} from '../../../packages/editor-core/src/fonts';
import styles from './text-layout-settings.module.css';

type Text=NonNullable<DesignNode['text']>;
function fontOptions(family:string,weight:number,italic:boolean){
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
 if(!ctx||!availableFont(family))return {kerning:false,ligatures:false};
 canvas.width=440;canvas.height=78;
 ctx.font=(italic?'italic ':'')+weight+' 52px '+(/^(sans-serif|serif|monospace|system-ui)$/.test(family)?family:JSON.stringify(family));
 // Only offer features the current font and the canvas renderer actually distinguish.
 const sample=(value:string)=>{
  ctx.clearRect(0,0,440,78);
  ctx.fillText(value,2,60);
  return ctx.getImageData(0,0,440,78).data;
 };
 const different=(a:Uint8ClampedArray,b:Uint8ClampedArray)=>a.some((v,i)=>v!==b[i]);
 ctx.fontKerning='normal';
 const pairs=sample('AV To Wa Yo');
 ctx.fontKerning='none';
 const kerning=different(pairs,sample('AV To Wa Yo'));
 const joined=sample('fi fl ffi ffl');
 ctx.textRendering='optimizeSpeed';
 return {kerning,ligatures:different(joined,sample('fi fl ffi ffl'))};
}

export function TextLayoutSettings({node,onChange}:{node:DesignNode;onChange:(text:Text)=>void}){
 const t=node.text!,fixed=!node.textAutoWidth&&!node.textAutoHeight;
 const [version,setVersion]=useState(0);
 useEffect(()=>{
  const refresh=()=>setVersion(v=>v+1);
  window.addEventListener('design-fonts-changed',refresh);
  return ()=>window.removeEventListener('design-fonts-changed',refresh);
 },[]);
 const support=useMemo(()=>fontOptions(t.fontFamily,t.fontWeight,!!t.italic),[t.fontFamily,t.fontWeight,t.italic,version]);
 const lines=useMemo(()=>layoutText(node),[node,version]);
 function field<K extends keyof TextLayoutOptions>(key:K,label:string,items:[NonNullable<TextLayoutOptions[K]>,string][],hint=''){
  const initial=items[0][0];
  return <label title={hint}><span>{label}</span>
   <select aria-label={label} value={t[key]||initial} disabled={!!hint&&!t[key]} onChange={e=>{
    const next={...t};
    if(e.target.value===initial)delete next[key];
    else next[key]=e.target.value as Text[K];
    onChange(next);
   }}>
    {items.map(([value,name])=><option key={value} disabled={!!hint&&value!==initial} value={value}>{name}</option>)}
   </select>
  </label>;
 }
 return <div className={styles.settings}>
  <div className={styles.caption}>文字预览 · 整个文本框</div>
  <svg className={styles.preview} aria-label="文字排版预览" role="img" viewBox={'0 0 '+Math.max(1,node.width)+' '+Math.max(1,node.height)}>
   {lines.map((line,i)=>{
    const style=line.style||t;
    return <text key={i} xmlSpace="preserve" x={line.x} y={line.y} fill={style.color} fontFamily={style.fontFamily} fontWeight={style.fontWeight}
     fontSize={style.fontSize} letterSpacing={style.letterSpacing} textDecoration={style.decoration} fontStyle={style.italic?'italic':'normal'}
     style={{fontKerning:t.kerning,fontVariantLigatures:t.ligatures==='none'?'none':'normal'}}>{line.text}</text>;
   })}
  </svg>
  {field('verticalAlign','垂直对齐',[['top','顶部对齐'],['middle','垂直居中'],['bottom','底部对齐']],fixed?'':'切换到固定宽高后可用')}
  {!fixed&&<small>固定宽高时可设置垂直对齐</small>}
  {field('textCase','字母大小写',[['original','原样'],['upper','全部大写'],['lower','全部小写'],['title','单词首字母大写']])}
  {field('textWidth','全半角',[['normal','原样'],['full','全角'],['half','半角']])}
  {field('kerning','字偶距',[['auto','自动'],['normal','开启'],['none','关闭']],support.kerning?'':'当前字体或浏览器未检测到字偶距变化')}
  {field('ligatures','标准连笔',[['auto','自动'],['none','关闭']],support.ligatures?'':'当前字体或浏览器未检测到连笔变化')}
  <small>大小写及英数符号全半角仅影响显示。灰色选项取决于字体与浏览器支持。</small>
 </div>;
}
