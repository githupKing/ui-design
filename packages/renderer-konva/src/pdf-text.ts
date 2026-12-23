import {fontFamilyCSS} from '@design/document';
import type {TextStyle} from '@design/document';
import {PDFObjects,number,numbers} from './pdf-objects';
import type {TextLine} from './text-layout';

type Vertex=[number,number];
const hex=(n:number)=>n.toString(16).toUpperCase().padStart(2,'0');
const utf16=(value:string)=>value.split('').map(s=>hex(s.charCodeAt(0)).padStart(4,'0')).join('');

/** Trace the 50% alpha contour of a large browser glyph. The resulting Type 3
 * glyphs are paths, not images. This also works with local fonts the browser
 * can draw but will not expose as font bytes. */
export function contours(pixels:Uint8ClampedArray,w:number,h:number){
 const points=new Map<number,Vertex>(),links=new Map<number,number[]>();
 const alpha=(i:number)=>pixels[i*4+3];
 const cross=(id:number)=>{
  const i=id>>1,vertical=id%2,a=alpha(i),b=alpha(i+(vertical?w:1));
  if((a>=128)===(b>=128))return false;
  const t=(127.5-a)/(b-a);
  points.set(id,[i%w+.5+(vertical?0:t),Math.floor(i/w)+.5+(vertical?t:0)]);
  return true;
 };
 const join=(a:number,b:number)=>{
  if(!links.has(a))links.set(a,[]);
  if(!links.has(b))links.set(b,[]);
  links.get(a)!.push(b);links.get(b)!.push(a);
 };
 for(let y=0;y<h-1;y++)for(let x=0;x<w-1;x++){
  const i=y*w+x,k=i*2;
  const mask=+(alpha(i)>=128)+2*+(alpha(i+1)>=128)+4*+(alpha(i+w)>=128)+8*+(alpha(i+w+1)>=128);
  if(mask===0||mask===15)continue;
  const edges=[k,k+3,k+w*2,k+1].filter(cross);
  join(edges[0],edges[1]);if(edges.length===4)join(edges[2],edges[3]);
 }
 const out:Vertex[][]=[];
 for(const id of links.keys()){
  const polygon:Vertex[]=[];
  let p=id;
  while(links.has(p)){
   const v=points.get(p)!;
   polygon.push(v);
   const adjacent=links.get(p)!;
   links.delete(p);p=adjacent.find(key=>links.has(key))??id;
  }
  if(polygon.length>=3)out.push(simplify(polygon));
 }
 return out;
}
function simplify(points:Vertex[]){
 const keep=new Set([0,points.length-1]),ranges=[[0,points.length-1]];
 while(ranges.length){
  const [i,j]=ranges.pop()!,[x,y]=points[i],dx=points[j][0]-x,dy=points[j][1]-y;
  let max=.24*Math.hypot(dx,dy),index=0;
  for(let k=i+1;k<j;k++){
   const area=Math.abs((points[k][0]-x)*dy-(points[k][1]-y)*dx);
   if(area>max){max=area;index=k;}
  }
  if(index){keep.add(index);ranges.push([i,index],[index,j]);}
 }
 return points.filter((_,i)=>keep.has(i));
}
type Glyph={text:string;code:number;font:number;width:number;body:string};
const em=160;
export class PDFText{
 private known=new Map<string,Glyph>();
 private fonts:Glyph[][]=[];
 private ctx=document.createElement('canvas').getContext('2d',{willReadFrequently:true})!;
 constructor(private pdf:PDFObjects){}
 private glyph(text:string,t:TextStyle){
  const family=(t.italic?'italic ':'')+t.fontWeight+' '+em+'px '+fontFamilyCSS(t.fontFamily);
  const key=family+'\n'+text,existing=this.known.get(key);if(existing)return existing;
  const c=this.ctx;c.font=family;
  const m=c.measureText(text),width=Math.round(m.width/em*1000);
  const left=Math.ceil(m.actualBoundingBoxLeft)+3,baseline=Math.ceil(m.actualBoundingBoxAscent)+3;
  const w=Math.max(6,left+Math.ceil(m.actualBoundingBoxRight)+3),h=Math.max(6,baseline+Math.ceil(m.actualBoundingBoxDescent)+3);
  if(w*h>2_000_000||this.known.size>=12000)throw Error('文字过多，请分画板导出 PDF');
  c.canvas.width=w;c.canvas.height=h;c.font=family;c.fillText(text,left,baseline);
  const paths=contours(c.getImageData(0,0,w,h).data,w,h);
  const cmd=paths.map(p=>p.map(([x,y],i)=>numbers(Math.round((x-left)*1000/em),Math.round((baseline-y)*1000/em))+(i?' l':' m')).join('\n')+'\nh').join('\n');
  if(!this.fonts.length||this.fonts.at(-1)!.length===255)this.fonts.push([]);
  const font=this.fonts.length-1,bucket=this.fonts[font];
  const glyph={text,width,code:bucket.length+1,font,body:this.pdf.stream(width+' 0 d0\n'+cmd+'\nf*\n')};
  this.known.set(key,glyph);bucket.push(glyph);return glyph;
 }
 line(line:TextLine,base:TextStyle){
  if(!line.text)return '';
  const style=line.style||base,tokens=[...new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(line.text)];
  const glyphs=tokens.map(g=>this.glyph(g.segment,style));
  const nominal=glyphs.reduce((s,g)=>s+g.width*style.fontSize/1000,0);
  const tracking=style.letterSpacing,ratio=nominal&&line.width>0?Math.max(.01,(line.width-(glyphs.length-1)*tracking)/nominal):1;
  let x=line.x,commands='BT\n',font=-1;
  for(const glyph of glyphs){
   if(glyph.font!==font){font=glyph.font;commands+='/F'+font+' '+number(style.fontSize)+' Tf\n';}
   commands+=numbers(ratio,0,0,-1,x,line.y)+' Tm <'+hex(glyph.code)+'> Tj\n';
   x+=glyph.width*style.fontSize/1000*ratio+tracking;
  }
  commands+='ET\n';
  if(style.decoration&&style.decoration!=='none'){
   const y=line.y+style.fontSize*(style.decoration==='underline'?.1:-.3);
   commands+=numbers(line.x,y,line.width,style.fontSize/18)+' re f\n';
  }
  return commands;
 }
 resources(){
  return this.fonts.map((glyphs,index)=>{
   let cm='/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /JZ'+index+' def\n/CMapType 2 def\n1 begincodespacerange\n<00> <FF>\nendcodespacerange\n';
   for(let i=0;i<glyphs.length;i+=100){
    const batch=glyphs.slice(i,i+100);
    cm+=batch.length+' beginbfchar\n'+batch.map(g=>'<'+hex(g.code)+'> <'+utf16(g.text)+'>').join('\n')+'\nendbfchar\n';
   }
   const unicode=this.pdf.stream(cm+'endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n');
   const dictionary='<< /Type /Font /Subtype /Type3 /FontBBox [-1500 -1500 4000 3000] /FontMatrix [0.001 0 0 0.001 0 0] /Resources << >> /FirstChar 1 /LastChar '+glyphs.length+' /Widths ['+glyphs.map(g=>g.width).join(' ')+'] /CharProcs << '+glyphs.map(g=>'/g'+g.code+' '+g.body).join(' ')+' >> /Encoding << /Type /Encoding /Differences [1 '+glyphs.map(g=>'/g'+g.code).join(' ')+'] >> /ToUnicode '+unicode+' >>';
   return '/F'+index+' '+this.pdf.add(dictionary);
  }).join('\n');
 }
}
