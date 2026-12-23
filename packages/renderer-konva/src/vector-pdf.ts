import {ellipseGeometry,expandWidgetVisuals,fillLayers,gradientGeometry,isOpenEllipseArc,pathData,pathFillData,regionPath,resolveNode,shapePathData,strokeGeometry,strokeLayers,strokeMaxWidth,type DesignDocument,type DesignNode,type Fill} from '@design/document';
import {localMatrix,invert} from '@design/editor-core';
import {exportPlan,exportScene,localBounds,pixelSize,type ExportTarget} from './export-plan';
import {layoutText} from './text-layout';
import {number,numbers,pdfPath,PDFObjects} from './pdf-objects';
import {PDFText} from './pdf-text';

const rgb=(s:string)=>numbers(...[1,3,5].map(i=>parseInt(s.slice(i,i+2),16)/255));
const alpha=(s:string)=>parseInt(s.slice(7,9),16)/255;
type Gradient=Exclude<Fill,{type:'solid'}>;

export function pdfRasterReason(n:DesignNode){
 if(n.mask?.type==='alpha')return '透明度蒙版';
 if(n.paint.effects?.some(e=>e.visible))return '滤镜或阴影';
 if(n.assetId)return '图片';
 if(n.text&&strokeLayers(n.paint).some(s=>s.visible&&strokeMaxWidth(s)>0))return '文字描边';
 const fills=n.path?.regions?.flatMap(r=>r.fills)??fillLayers(n.paint);
 for(const f of fills){
  if(!f.visible||f.type==='solid')continue;
  if(f.type==='angular')return '角向渐变';
  if(f.stops.some((s,i)=>alpha(s.color)!==alpha(f.stops[0].color)||(i>0&&f.stops[i-1].offset>=s.offset)))return '透明度或硬边渐变';
 }
}

function shade(g:Gradient,n:DesignNode){
 const geo=gradientGeometry(g,n.width,n.height);
 const stops=g.stops.slice();
 if(stops[0].offset>0)stops.unshift({...stops[0],offset:0});
 if(stops.at(-1)!.offset<1)stops.push({...stops.at(-1)!,offset:1});
 const parts=stops.slice(1).map((s,i)=>'<< /FunctionType 2 /Domain [0 1] /C0 ['+rgb(stops[i].color)+'] /C1 ['+rgb(s.color)+'] /N 1 >>');
 const fn=parts.length===1?parts[0]:'<< /FunctionType 3 /Domain [0 1] /Functions ['+parts.join(' ')+'] /Bounds ['+stops.slice(1,-1).map(s=>number(s.offset)).join(' ')+'] /Encode ['+'0 1 '.repeat(parts.length)+'] >>';
 const coords=g.type==='linear'?numbers(geo.start.x,geo.start.y,geo.end.x,geo.end.y):
  numbers(geo.center.x,geo.center.y,0,geo.center.x,geo.center.y,geo.radius);
 return '<< /ShadingType '+(g.type==='linear'?2:3)+' /ColorSpace /DeviceRGB /Coords ['+coords+'] /Function '+fn+' /Extend [true true] >>';
}

/** Rasterize only the isolated appearance that cannot be expressed by our PDF primitives. */
async function fragment(svg:Document,id:string,box:ReturnType<typeof localBounds>,scale:number,paintOnly:boolean){
 const size=pixelSize(box,scale),canvas=document.createElement('canvas');
 canvas.width=size.width;canvas.height=size.height;
 const source=svg.getElementById('pdf_node_'+id);
 if(!source)throw Error('没有找到待导出的图层');
 const clone=source.cloneNode(true) as Element;
 clone.removeAttribute('transform');clone.removeAttribute('opacity');clone.removeAttribute('style');
 if(paintOnly)clone.querySelectorAll('[data-node-id]').forEach(child=>child.remove());
 const xml=new XMLSerializer(),defs=svg.querySelector('defs');
 const data='<svg xmlns="http://www.w3.org/2000/svg" width="'+size.width+'" height="'+size.height+'" preserveAspectRatio="none" viewBox="'+numbers(box.x,box.y,box.width,box.height)+'">'+
  (defs?xml.serializeToString(defs):'')+xml.serializeToString(clone)+'</svg>';
 const image=new Image();image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(data);
 await image.decode();
 const c=canvas.getContext('2d')!;c.drawImage(image,0,0);
 const pixels=c.getImageData(0,0,size.width,size.height).data;
 canvas.width=canvas.height=0;
 return {pixels,...size};
}

export async function vectorPDF(doc:DesignDocument,target:ExportTarget,scale:number,svg:()=>Promise<string>){
 const plan=exportPlan(doc,target),{scene:raw,rootId}=exportScene(doc,plan);
 const scene=expandWidgetVisuals(raw),pdf=new PDFObjects(),text=new PDFText(pdf);
 const states=new Map<string,string>(),shades:string[]=[],images:string[]=[];
 let source:Document|undefined,ops='',visited=0;
 const matrix=(m:number[])=>numbers(...m)+' cm\n';
 const state=(a:number,blend='Normal')=>{
  const key=number(a)+'/'+blend;
  if(!states.has(key))states.set(key,'/G'+states.size);
  return states.get(key)+' gs\n';
 };
 const paint=(node:DesignNode,d:string,f:Fill,opacity:number,even=false)=>{
  if(!f.visible||!d)return;
  const path=pdfPath(d);
  if(f.type==='solid'){
   ops+='q\n'+state(alpha(f.color)*opacity)+rgb(f.color)+' rg\n'+path+(even?' f*\n':' f\n')+'Q\n';
  }else{
   const name='/S'+shades.length;
   shades.push(name+' '+pdf.add(shade(f,node)));
   ops+='q\n'+state(opacity*alpha(f.stops[0].color))+path+(even?' W* n\n':' W n\n')+name+' sh\nQ\n';
  }
 };
 async function bitmap(n:DesignNode,opacity:number,paintOnly:boolean){
  if(!source){
   source=new DOMParser().parseFromString(await svg(),'image/svg+xml');
   if(source.querySelector('parsererror'))throw Error('PDF 外观解析失败');
   source.querySelectorAll('svg > g[data-node-id],svg > g [data-node-id]').forEach(e=>e.id='pdf_node_'+e.getAttribute('data-node-id'));
  }
  const b=localBounds(scene,n.id);
  if(b.width<=0||b.height<=0)return;
  const {pixels,width,height}=await fragment(source,n.id,b,scale,paintOnly);
  const colors=new Uint8Array(width*height*3),mask=new Uint8Array(width*height);
  for(let i=0,j=0;i<pixels.length;i+=4){
   colors[j++]=pixels[i];colors[j++]=pixels[i+1];colors[j++]=pixels[i+2];mask[i/4]=pixels[i+3];
  }
  const common='/Type /XObject /Subtype /Image /Width '+width+' /Height '+height+' /BitsPerComponent 8 ';
  const soft=mask.some(a=>a!==255)?' /SMask '+await pdf.compressed(mask,common+'/ColorSpace /DeviceGray'):'';
  const name='/Im'+images.length;
  images.push(name+' '+await pdf.compressed(colors,common+'/ColorSpace /DeviceRGB'+soft));
  ops+='q\n'+state(opacity)+numbers(b.width,0,0,-b.height,b.x,b.y+b.height)+' cm\n'+name+' Do\nQ\n';
 }
 async function visit(id:string,parentAlpha:number){
  const n=ellipseGeometry(resolveNode(scene,id));
  if(!n.visible||!n.opacity)return;
  if(++visited%128===0)await new Promise<void>(resolve=>setTimeout(resolve,0));
  const opacity=parentAlpha*n.opacity;
  ops+='q\n'+matrix(localMatrix(n));
  if(n.type==='frame'&&n.clipContent)ops+=pdfPath(shapePathData(n))+' W n\n';
  if(n.mask?.type==='vector'){
   const m=ellipseGeometry(resolveNode(scene,n.mask.sourceId)),mat=localMatrix(m);
   if(!m.visible){ops+='Q\n';return;}
   const d=m.path?.regions?m.path.regions.filter(r=>r.fills.some(f=>f.visible)).map(r=>pathData(regionPath(m.path!,r))).join(' '):shapePathData(m);
   if(!d){ops+='Q\n';return;}
   ops+=matrix(mat)+pdfPath(d)+(m.path?.fillRule==='evenodd'?' W* n\n':' W n\n')+matrix(invert(mat));
  }
  const fallback=pdfRasterReason(n);
  if(fallback){
   const all=n.mask?.type==='alpha'||n.paint.effects?.some(e=>e.visible);
   await bitmap(n,opacity,!all);
   if(all){ops+='Q\n';return;}
  }else if(n.text){
   if(n.text.runs?.length||n.textList||n.textEllipsis)ops+=pdfPath(shapePathData(n))+' W n\n';
   for(const line of layoutText(n)){
    const c=(line.style||n.text).color;
    ops+=state(opacity*alpha(c))+rgb(c)+' rg\n'+text.line(line,n.text);
   }
  }else if(n.type!=='group'){
   if(n.path?.regions){
    for(const r of n.path.regions)for(const f of r.fills)paint(n,pathData(regionPath(n.path,r)),f,opacity,true);
   }else if(n.type!=='line'&&!isOpenEllipseArc(n)){
    const d=n.path?pathFillData(n.path):shapePathData(n);
    for(const f of fillLayers(n.paint))paint(n,d,f,opacity,n.path?.fillRule==='evenodd');
   }
   for(const s of strokeLayers(n.paint))if(s.visible&&strokeMaxWidth(s)>0){
    for(const part of strokeGeometry(n,s)){
     ops+='q\n'+state(alpha(s.color)*opacity);
     if(part.clip)ops+=pdfPath(part.clip)+' W* n\n';
     if(part.filled)ops+=rgb(s.color)+' rg\n'+pdfPath(part.data)+(part.evenOdd?' f*\n':' f\n');
     else{
      ops+=rgb(s.color)+' RG\n'+number(part.width)+' w\n'+(s.cap==='round'?1:s.cap==='square'?2:0)+' J\n'+(s.join==='round'?1:s.join==='bevel'?2:0)+' j\n'+number(s.miterLimit||10)+' M\n';
      if(s.dash?.length&&!part.solid)ops+='['+numbers(...s.dash)+'] '+number((s.dashOffset||0)+(part.dashOffset||0))+' d\n';
      ops+=pdfPath(part.data)+' S\n';
     }
     ops+='Q\n';
    }
   }
  }
  for(const child of n.children)if(child!==n.mask?.sourceId)await visit(child,opacity);
  ops+='Q\n';
 }
 await document.fonts.ready;
 for(const id of scene.nodes[rootId].children)await visit(id,1);
 const gs=[...states].map(([key,name])=>{
  const [a,mode]=key.split('/');
  return name+' << /Type /ExtGState /ca '+a+' /CA '+a+' /BM /'+mode+' >>';
 }).join(' ');
 const resources='/Font << '+text.resources()+' >> /ExtGState << '+gs+' >> /Shading << '+shades.join(' ')+' >> /XObject << '+images.join(' ')+' >>';
 return pdf.finish(plan.bounds.width,plan.bounds.height,resources,'q\n1 0 0 -1 0 '+number(plan.bounds.height)+' cm\n'+ops+'Q\n');
}

export function pdfAppearanceReport(doc:DesignDocument,target:ExportTarget){
 const notes:string[]=[],visit=(id:string)=>{
  const n=resolveNode(doc,id);if(!n.visible||n.opacity===0)return;
  const reason=pdfRasterReason(n);
  if(reason)notes.push(n.name+' · '+reason+'按所选倍率栅格化');
  if(n.blendMode&&n.blendMode!=='normal'&&n.blendMode!=='pass-through')notes.push(n.name+' · 混合模式按普通叠加近似');
  if(n.children.length&&n.opacity<1)notes.push(n.name+' · 透明度按子层叠加');
  if(n.mask?.type==='alpha'||n.paint.effects?.some(e=>e.visible))return;
  n.children.filter(k=>k!==n.mask?.sourceId).forEach(visit);
 };
 exportPlan(doc,target).roots.forEach(visit);return notes;
}
