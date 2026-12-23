import {displayText,verticalTextOffset,textStyleAt,type DesignNode,type TextStyle} from '@design/document';
export interface TextMetricsValue {width:number;ascent:number;descent:number}
export interface RichTextSegment {text:string;x:number;y:number;width:number;style:TextStyle}
export type MeasureRichText=(text:string,style:TextStyle)=>TextMetricsValue;
const breaker=new Intl.Segmenter(undefined,{granularity:'grapheme'});
export const listMarker=(kind:DesignNode['textList'],index:number)=>kind==='ordered'?String(index)+'.':'•';
export function listIndent(node:DesignNode,measure:MeasureRichText){
 if(!node.textList||!node.text)return 0;
 const t=node.text,count=node.textList==='ordered'?t.content.split(/\r\n|\r|\n/).length:1;
 const marker=node.textList==='ordered'?'8'.repeat(String(count).length)+'.':'•';
 return Math.ceil(measure(marker,t).width+t.fontSize*.5);
}
type Part={text:string;style:TextStyle;metrics:TextMetricsValue};
/** Shorten just the last visible row, retaining style boundaries and whole graphemes. */
function ellipsize(row:Part[],limit:number,base:TextStyle,measure:MeasureRichText){
 const style=row.at(-1)?.style||base,metrics=measure('…',style);
 if(metrics.width>limit)return [];
 const out:Part[]=[];
 let available=limit-metrics.width;
 for(const part of row){
  if(part.metrics.width<=available){out.push(part);available-=part.metrics.width;continue;}
  const ends=[...breaker.segment(part.text)].map(g=>g.index+g.segment.length);
  let lo=0,hi=ends.length;
  while(lo<hi){
   const mid=Math.ceil((lo+hi)/2);
   if(measure(part.text.slice(0,ends[mid-1]),part.style).width<=available)lo=mid;
   else hi=mid-1;
  }
  const text=lo?part.text.slice(0,ends[lo-1]).trimEnd():'';
  if(text)out.push({text,style:part.style,metrics:measure(text,part.style)});
  break;
 }
 while(out.length&&/^\s+$/u.test(out.at(-1)!.text))out.pop();
 out.push({text:'…',style,metrics});
 return out;
}

/** Wrap text at whitespace, then at grapheme boundaries when a token exceeds the box. */
export function layoutRichText(node:DesignNode,measure:MeasureRichText,unlimited=false):{segments:RichTextSegment[];height:number}{
 const text=displayText(node.text!),segments:RichTextSegment[]=[],indent=listIndent(node,measure);
 const limit=Math.max(0,node.width-indent),wrapLimit=node.textAutoWidth?Infinity:limit;
 const truncate=node.textEllipsis&&!node.textAutoWidth&&!node.textAutoHeight&&!unlimited;
 let row:Part[]=[],rowWidth=0,top=0,paragraph=1,first=true;
 // Delay painting a single row until we know whether the next row fits.
 let pendingRow:((ellipsis:boolean)=>void)|undefined;
 const flush=(paragraphEnd=false)=>{
  let height=text.lineHeight,ascent=0,descent=0;
  for(const part of row){
   height=Math.max(height,part.style.lineHeight);
   ascent=Math.max(ascent,part.metrics.ascent);descent=Math.max(descent,part.metrics.descent);
  }
  const visible=unlimited||top+height<=node.height+.001;
  if(!visible&&truncate){pendingRow?.(true);pendingRow=undefined;return false;}
  pendingRow?.(false);
  const original=row,y=top,marker=node.textList&&first?listMarker(node.textList,paragraph):'';
  const draw=(ellipsis:boolean)=>{
   const partsToDraw=ellipsis?ellipsize(original,limit,text,measure):original;
   const width=partsToDraw.reduce((sum,p)=>sum+p.metrics.width,0);
   let x=indent+(text.align==='center'?(limit-width)/2:text.align==='right'?limit-width:0);
   const base=original.length?{ascent,descent}:measure('M',text);
   const baseline=y+height/2+(base.ascent-base.descent)/2;
   if(marker){
    const w=measure(marker,text).width;
    segments.push({text:marker,style:text,x:Math.max(0,x-text.fontSize*.5-w),y:baseline,width:w});
   }
   // Expand only soft-wrapped rows. Keep paragraph ends and ellipses together.
   let parts=partsToDraw,extra=0,spaceMode=false;
   if(text.align==='justify'&&!paragraphEnd&&!ellipsis&&width<limit){
    parts=parts.flatMap(part=>[...breaker.segment(part.text)].map(g=>({text:g.segment,style:part.style,metrics:measure(g.segment,part.style)})));
    const spaces=parts.reduce((sum,p,i)=>sum+(i>0&&i<parts.length-1&&/^\s+$/u.test(p.text)?1:0),0);
    spaceMode=spaces>0;const slots=spaces||Math.max(0,parts.length-1);
    const splitWidth=parts.reduce((sum,p)=>sum+p.metrics.width,0);extra=slots?Math.max(0,limit-splitWidth)/slots:0;
   }
   parts.forEach((part,i)=>{
    segments.push({text:part.text,style:part.style,x,y:baseline,width:part.metrics.width});
    x+=part.metrics.width;
    if(i<parts.length-1&&(!spaceMode||i>0&&/^\s+$/u.test(part.text)))x+=extra;
   });
  };
  if(visible&&truncate)pendingRow=draw;
  else if(visible)draw(false);
  top+=height;row=[];rowWidth=0;first=paragraphEnd;
  if(paragraphEnd)paragraph++;
  return true;
 };
 const append=(value:string,style:TextStyle)=>{const metrics=measure(value,style);row.push({text:value,style,metrics});rowWidth+=metrics.width;};
 const chunks=text.content.matchAll(/\r\n|\n|\r|[^\S\r\n]+|[^\s]+/gu);
 tokens:for(const token of chunks){
  let offset=token.index!,value=token[0];
  if(/^[\r\n]+$/.test(value)){if(!flush(true))break;top+=text.paragraphSpacing||0;continue;}
  const styleRanges=[offset,...(text.runs||[]).flatMap(r=>[r.start,r.end]).filter(i=>i>offset&&i<offset+value.length),offset+value.length].sort((a,b)=>a-b);
  for(let part=0;part<styleRanges.length-1;part++){
   offset=styleRanges[part];const word=text.content.slice(offset,styleRanges[part+1]),style=textStyleAt(text,offset);
   if(!word)continue;
   const size=measure(word,style).width;
   if(row.length&&rowWidth+size>wrapLimit+.001&&!flush())break tokens;
   if(size<=wrapLimit+.001){append(word,style);continue;}
   const ends=[0,...Array.from(breaker.segment(word),g=>g.index+g.segment.length)];
   for(let start=0;start<ends.length-1;){
    let low=start+1,high=low;
    while(high<ends.length-1&&measure(word.slice(ends[start],ends[high]),style).width<=limit)high=Math.min(ends.length-1,start+2*(high-start));
    while(low<high){
     const middle=Math.ceil((low+high)/2);
     if(measure(word.slice(ends[start],ends[middle]),style).width<=limit)low=middle;else high=middle-1;
    }
    append(word.slice(ends[start],ends[low]),style);start=low;
    if(start<ends.length-1&&!flush())break tokens;
   }
  }
 }
 if(row.length||!text.content||/[\r\n]$/.test(text.content))flush(true);
 pendingRow?.(false);
 const height=Math.max(text.lineHeight,top);
 const offset=unlimited?0:verticalTextOffset(node,height);
 if(offset)for(const segment of segments)segment.y+=offset;
 return {segments,height};
}
