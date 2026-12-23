import type {DesignDocument,DesignNode} from '@design/document';
import {resolveLayout} from '../layout';

// Import runs in a worker without the editor's installed fonts. Keep CJK
// characters at full em and respect tspan styles until canvas metrics arrive.
export function initialSVGTextSize(text:NonNullable<DesignNode['text']>){
 let width=0,lineWidth=0,height=0,lineHeight=text.lineHeight,offset=0,run=0;
 const runs=text.runs||[];
 for(const char of text.content){
  while(run<runs.length&&runs[run].end<=offset)run++;
  const style=runs[run]?.start<=offset?runs[run].style:undefined;
  offset+=char.length;
  if(char==='\n'){
   width=Math.max(width,lineWidth);lineWidth=0;
   height+=lineHeight;lineHeight=text.lineHeight;continue;
  }
  if(lineWidth)lineWidth+=style?.letterSpacing??text.letterSpacing;
  const em=style?.fontSize??text.fontSize;
  lineWidth+=em*(/^[\x00-\x7f]$/.test(char)?.6:1);
  lineHeight=Math.max(lineHeight,style?.lineHeight??text.lineHeight);
 }
 return {width:Math.max(.01,width,lineWidth),height:height+lineHeight};
}

/** Apply actual glyph metrics before placing the scene, keeping the SVG
 * text-anchor fixed in the parent's coordinate space, even after rotation. */
export function measureSVGText(doc:DesignDocument,widthOf:(n:DesignNode)=>number,heightOf:(n:DesignNode)=>number){
 let changed=false;
 for(const n of Object.values(doc.nodes)){
  if(!n.text||!n.textAutoWidth)continue;
  const anchor=n.text.align==='center'?.5:n.text.align==='right'?1:0;
  const width=widthOf(n),shift=(n.width-width)*anchor,angle=n.rotation*Math.PI/180;
  n.x+=Math.cos(angle)*shift;n.y+=Math.sin(angle)*shift;n.width=width;
  n.height=heightOf(n);
  changed=true;
 }
 if(changed)resolveLayout(doc);
}
