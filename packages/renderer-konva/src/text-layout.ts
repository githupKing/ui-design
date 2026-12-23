import {fontFamilyCSS} from '@design/document';
import Konva from 'konva';
import {displayText,textStyleAt,type DesignNode,type TextStyle} from '@design/document';
import {layoutRichText,listIndent,type MeasureRichText} from './rich-text-layout';

export interface TextLine {text:string;x:number;y:number;width:number;style?:TextStyle&{href?:string}}
export function textConfig(n:DesignNode){
  const t=n.text!;
  return {width:n.width,height:n.height,text:t.content,wrap:n.textAutoWidth?'none':'word',fontFamily:fontFamilyCSS(t.fontFamily),fontSize:t.fontSize,fontStyle:(t.italic?'italic ':'')+t.fontWeight,textDecoration:t.decoration==='none'?'':t.decoration,lineHeight:t.lineHeight/t.fontSize,letterSpacing:t.letterSpacing,align:t.align};
}

export function applyFontOptions(ctx:CanvasRenderingContext2D,style:TextStyle){
  ctx.textRendering=style.ligatures==='none'?'optimizeSpeed':'auto';
  ctx.fontKerning=style.kerning||'auto';
}

let measurement:CanvasRenderingContext2D|undefined;
export const measureRichText:MeasureRichText=(value,style)=>{
  measurement??=document.createElement('canvas').getContext('2d')!;
  measurement.font=`${style.italic?'italic ':''}${style.fontWeight} ${style.fontSize}px ${fontFamilyCSS(style.fontFamily)}`;
  applyFontOptions(measurement,style);
  const metrics=measurement.measureText(value||'M');
  return {width:value?measurement.measureText(value).width+Math.max(0,[...new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(value)].length-1)*style.letterSpacing:0,ascent:metrics.fontBoundingBoxAscent??style.fontSize*.8,descent:metrics.fontBoundingBoxDescent??style.fontSize*.2};
};
export const measureListIndent=(n:DesignNode)=>listIndent(n,measureRichText);
export function styleBaseline(style:TextStyle){const m=measureRichText('M',style);return style.lineHeight/2+(m.ascent-m.descent)/2;}

const heights=new Map<string,number>();
export function clearTextMeasurementCache(){heights.clear();}
export const needsRichLayout=(n:DesignNode)=>!!(n.text&&(n.textList||n.textEllipsis&&!n.textAutoHeight&&!n.textAutoWidth||n.text.runs?.length||n.text.paragraphSpacing||n.text.align==='justify'||n.text.verticalAlign||n.text.textCase||n.text.textWidth||n.text.kerning||n.text.ligatures));
/** Intrinsic width follows explicit newlines and rich-style ranges, never the current wrapping box. */
export function measureTextWidth(n:DesignNode):number{
  if(!n.text)return n.width;
  const t=displayText(n.text);let widest=0,start=0;
  for(const value of t.content.split(/\r\n|\r|\n/)){
    const end=start+value.length,bounds=[start,...(t.runs||[]).flatMap(r=>[r.start,r.end]).filter(i=>i>start&&i<end),end].sort((a,b)=>a-b);
    let width=0;for(let i=0;i<bounds.length-1;i++)width+=measureRichText(t.content.slice(bounds[i],bounds[i+1]),textStyleAt(t,bounds[i])).width;
    widest=Math.max(widest,width);start=end+(t.content.slice(end,end+2)==='\r\n'?2:1);
  }
  // Avoid a floating-point wrap at the end of a measured line.
  return Math.max(.01,Math.ceil((widest+listIndent(n,measureRichText))*1000)/1000);
}
export function measureTextHeight(n:DesignNode):number{
  if(!n.text)return n.height;
  const key=JSON.stringify([n.width,!!n.textAutoWidth,n.textList,n.text]);
  if(heights.has(key))return heights.get(key)!;
  if(needsRichLayout(n)){const height=layoutRichText(n,measureRichText,true).height;if(heights.size>=512)heights.clear();heights.set(key,height);return height;}
  const text=new Konva.Text({...textConfig(n),height:undefined});
  try{
    const height=Math.max(n.text.lineHeight,text.height());
    if(heights.size>=512)heights.clear();heights.set(key,height);return height;
  }finally{text.destroy();}
}

/** Share Konva's wrapping and font metrics with vector export. */
export function layoutText(n:DesignNode):TextLine[]{
  if(!n.text)return [];
  if(needsRichLayout(n))return layoutRichText(n,measureRichText).segments;
  const text=new Konva.Text(textConfig(n));
  try{
    const t=n.text,metrics=text.measureSize('M');
    const baseline=t.lineHeight/2+((metrics.fontBoundingBoxAscent??metrics.actualBoundingBoxAscent)-(metrics.fontBoundingBoxDescent??metrics.actualBoundingBoxDescent))/2;
    return text.textArr.map((line,i)=>({text:line.text,width:line.width,x:t.align==='center'?(n.width-line.width)/2:t.align==='right'?n.width-line.width:0,y:baseline+i*t.lineHeight}));
  }finally{text.destroy();}
}
