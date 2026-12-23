import type {DesignNode, Fill, Paint, Stroke, TextRun, TextStyle} from './types';

export const fillLayers=(paint:Paint):Fill[]=>paint.fills??[{type:'solid',color:paint.fill,visible:true}];
export const strokeLayers=(paint:Paint):Stroke[]=>paint.strokes??[{color:paint.stroke,width:paint.strokeWidth,visible:true}];
export const strokeWidths=(stroke:Stroke):[number,number,number,number]=>stroke.sides||[stroke.width,stroke.width,stroke.width,stroke.width];
export const strokeMaxWidth=(stroke:Stroke)=>Math.max(...strokeWidths(stroke));
export const strokeOutsets=(stroke:Stroke)=>strokeWidths(stroke).map(v=>v*(stroke.align==='inside'?0:stroke.align==='outside'?1:.5)) as [number,number,number,number];
export const strokeOutset=(stroke:Stroke)=>strokeMaxWidth(stroke)*(stroke.align==='inside'?0:stroke.align==='outside'?1:.5);
/** Clockwise: top-left, top-right, bottom-right, bottom-left. Keep authored values on resize. */
export const cornerRadii=(paint:Paint):[number,number,number,number]=>paint.cornerRadii||[paint.radius,paint.radius,paint.radius,paint.radius];
export function effectiveCorners(n:Pick<DesignNode,'width'|'height'|'paint'>):[number,number,number,number]{
 const r=cornerRadii(n.paint),[a,b,c,d]=r,ratios=[1];
 for(const [length,sum] of [[n.width,a+b],[n.width,c+d],[n.height,a+d],[n.height,b+c]])if(sum>0)ratios.push(length/sum);
 const factor=Math.max(0,Math.min(...ratios));return r.map(v=>v*factor) as [number,number,number,number];
}
export function setCornerRadius(paint:Paint,value:number,corner?:number):Paint{
 const next={...paint};if(corner===undefined){next.radius=value;delete next.cornerRadii;}
 else{next.cornerRadii=[...cornerRadii(paint)];next.cornerRadii[corner]=value;next.radius=next.cornerRadii[0];}return next;
}
/** Cubic arcs keep the same boundary in Canvas, SVG, booleans and outlines. */
export function roundedRectPath(n:Pick<DesignNode,'width'|'height'|'paint'>,insets:[number,number,number,number]=[0,0,0,0]):string{
 const [top,right,bottom,left]=insets,x=left,y=top,w=n.width-left-right,h=n.height-top-bottom;if(w<=0||h<=0)return '';
 const raw=effectiveCorners(n),rx=raw.map((r,i)=>r?Math.max(0,r-(i===0||i===3?left:right)):0),ry=raw.map((r,i)=>r?Math.max(0,r-(i<2?top:bottom)):0);
 const factor=Math.min(1,...[[w,rx[0]+rx[1]],[w,rx[2]+rx[3]],[h,ry[0]+ry[3]],[h,ry[1]+ry[2]]].filter(([,s])=>s>0).map(([l,s])=>l/s));
 for(let i=0;i<4;i++){rx[i]*=factor;ry[i]*=factor;}const X=x+w,Y=y+h,k=.5522847498307936;
 return `M ${x+rx[0]} ${y} H ${X-rx[1]} C ${X-rx[1]+rx[1]*k} ${y} ${X} ${y+ry[1]-ry[1]*k} ${X} ${y+ry[1]} V ${Y-ry[2]} C ${X} ${Y-ry[2]+ry[2]*k} ${X-rx[2]+rx[2]*k} ${Y} ${X-rx[2]} ${Y} H ${x+rx[3]} C ${x+rx[3]-rx[3]*k} ${Y} ${x} ${Y-ry[3]+ry[3]*k} ${x} ${Y-ry[3]} V ${y+ry[0]} C ${x} ${y+ry[0]-ry[0]*k} ${x+rx[0]-rx[0]*k} ${y} ${x+rx[0]} ${y} Z`;
}
/** A rounded border ring, with independent top/right/bottom/left widths. */
export function boxStrokePath(n:Pick<DesignNode,'width'|'height'|'paint'>,stroke:Stroke){
 const s=strokeWidths(stroke),out=stroke.align==='inside'?0:stroke.align==='outside'?1:.5;
 return roundedRectPath(n,s.map(v=>-v*out) as typeof s)+' '+roundedRectPath(n,s.map(v=>v*(1-out)) as typeof s);
}
export function gradientGeometry(fill:Exclude<Fill,{type:'solid'}>,width:number,height:number){
  const radians=fill.angle*Math.PI/180,dx=Math.cos(radians),dy=Math.sin(radians),length=Math.abs(width*dx)+Math.abs(height*dy);
  const center={x:width*fill.center[0],y:height*fill.center[1]},half=length*fill.radius;
  // Linear gradients use half the projected box by default. Off-centre or shorter
  // handles must affect the canvas, SVG and inspected CSS in the same way.
  const shift=((center.x-width/2)*dx+(center.y-height/2)*dy)/(length||1);
  return {start:{x:center.x-dx*half,y:center.y-dy*half},end:{x:center.x+dx*half,y:center.y+dy*half},center,radius:Math.max(width,height)*fill.radius,
    linearOffset:(offset:number)=>.5+shift+(offset-.5)*2*fill.radius};
}
export function textStyleAt(text:NonNullable<DesignNode['text']>,offset:number):TextStyle&{href?:string}{
  const {content,runs,...base}=text,style=runs?.find(run=>run.start<=offset&&run.end>offset)?.style;
  return {...base,...style,...(style?.href&&!style.decoration?{decoration:'underline' as const}:{})};
}
export function normalizeTextRuns(runs:TextRun[],length:number):TextRun[]{
  const result:TextRun[]=[];
  for(const input of [...runs].sort((a,b)=>a.start-b.start)){
    const run={start:Math.max(0,input.start),end:Math.min(length,input.end),style:{...input.style}};
    if(run.style.href===undefined)delete run.style.href;
    if(run.end<=run.start||!Object.keys(run.style).length)continue;
    const previous=result.at(-1);
    if(previous&&run.start<previous.end)throw new Error('文字样式范围不能重叠');
    if(previous&&previous.end===run.start&&JSON.stringify(previous.style)===JSON.stringify(run.style))previous.end=run.end;else result.push(run);
  }
  return result;
}
/** UTF-16 offsets match textarea selections; never split a surrogate pair. */
export function validTextBoundary(content:string,offset:number){return Number.isInteger(offset)&&offset>=0&&offset<=content.length&&!(offset>0&&offset<content.length&&/[\uD800-\uDBFF]/.test(content[offset-1])&&/[\uDC00-\uDFFF]/.test(content[offset]));}
export function formatTextRange(text:NonNullable<DesignNode['text']>,start:number,end:number,style:TextRun['style']):TextRun[]{
  if(!validTextBoundary(text.content,start)||!validTextBoundary(text.content,end)||end<=start)throw new Error('请先选择要设置样式的文字');
  const points=[...new Set([0,text.content.length,start,end,...(text.runs||[]).flatMap(r=>[r.start,r.end])])].sort((a,b)=>a-b),runs:TextRun[]=[];
  for(let i=0;i<points.length-1;i++){const a=points[i],b=points[i+1],old=text.runs?.find(r=>r.start<=a&&r.end>=b)?.style||{};runs.push({start:a,end:b,style:a>=start&&b<=end?{...old,...style}:{...old}});}
  return normalizeTextRuns(runs,text.content.length);
}
/** Preserve unaffected styles when a textarea edit replaces one contiguous range. */
export function editTextContent(text:NonNullable<DesignNode['text']>,content:string):NonNullable<DesignNode['text']>{
  if(content===text.content)return {...text};
  let start=0,end=text.content.length,nextEnd=content.length;
  while(start<end&&start<nextEnd&&text.content[start]===content[start])start++;
  while(start>0&&(!validTextBoundary(content,start)||!validTextBoundary(text.content,start)))start--;
  while(end>start&&nextEnd>start&&text.content[end-1]===content[nextEnd-1]){end--;nextEnd--;}
  while(end<text.content.length&&(!validTextBoundary(text.content,end)||!validTextBoundary(content,nextEnd))){end++;nextEnd++;}
  const delta=nextEnd-end,runs:TextRun[]=[];
  for(const run of text.runs||[]){if(run.start<start)runs.push({...run,end:Math.min(run.end,start)});if(run.end>end)runs.push({...run,start:Math.max(run.start,end)+delta,end:run.end+delta});}
  const inherited=text.runs?.find(r=>r.start<=start&&r.end>=end);
  if(nextEnd>start&&inherited){
    const style={...inherited.style};
    if(start===end&&(start===inherited.start||end===inherited.end))delete style.href;
    runs.push({start,end:nextEnd,style});
  }
  return {...text,content,runs:normalizeTextRuns(runs,content.length)};
}
