import {fontFamilyCSS} from '@design/document';
import type {Face} from 'fontkit';
import type {DesignNode,TextStyle} from '@design/document';
import {outlineSource} from '../../../packages/shared-ui/src/team-fonts';
import {glyphContours,inkBox,traceInk,type Ink,type Contour} from '../../../packages/editor-core/src/outline-text';
import {layoutText,applyFontOptions,type TextLine} from '../../../packages/renderer-konva/src/text-layout';

type LocalFace={family:string;style:string;postscriptName:string;blob:()=>Promise<Blob>};
const norm=(s:string)=>s.replace(/["'\s-]/g,'').toLowerCase();
const rank=(name:string,t:TextStyle)=>{
 const weight=/black|heavy/i.test(name)?900:/semi.?bold/i.test(name)?600:/bold/i.test(name)?700:/medium/i.test(name)?500:/light/i.test(name)?300:400;
 return Math.abs(weight-t.fontWeight)+(!!t.italic===/italic|oblique/i.test(name)?0:1000);
};
async function openFace(data:Blob|Uint8Array,t:TextStyle,ps?:string){
 if((data instanceof Blob?data.size:data.byteLength)>64*1024*1024)throw new Error('字体文件超过 64 MiB');
 const {create}=await import('fontkit');
 const font=create(data instanceof Blob?new Uint8Array(await data.arrayBuffer()):data);
 if(!('fonts' in font))return font;
 const faces=font.fonts;
 return faces.find(f=>ps&&f.postscriptName===ps)||faces.filter(f=>norm(f.familyName)===norm(t.fontFamily))
  .sort((a,b)=>rank(a.subfamilyName,t)-rank(b.subfamilyName,t))[0];
}
async function getFace(t:TextStyle,local:LocalFace[]){
 const family=norm(t.fontFamily);
 for(const face of [...document.fonts]){
  if(norm(face.family)!==family||Number(face.weight)!==t.fontWeight||!!t.italic!==(face.style==='italic'))continue;
  const bytes=await outlineSource(face);if(bytes)return openFace(bytes,t);
 }
 const source=local.filter(f=>norm(f.family)===family).sort((a,b)=>rank(a.style,t)-rank(b.style,t))[0];
 if(source&&rank(source.style,t)<150)return openFace(await source.blob(),t,source.postscriptName);
}
function exact(line:TextLine,t:TextStyle,font:Face){
 const run=font.layout(line.text,{kern:t.kerning!=='none',liga:t.ligatures!=='none'&&!t.letterSpacing});
 if(!run.advanceWidth||!run.glyphs.length||run.glyphs.some(g=>!g.id))return;
 const h=t.fontSize/font.unitsPerEm,w=(line.width-(run.glyphs.length-1)*t.letterSpacing)/run.advanceWidth;
 if(!Number.isFinite(w)||w<=0)return;
 let x=line.x;const curves:Contour[]=[];
 run.glyphs.forEach((glyph,i)=>{
  const pos=run.positions[i];
  curves.push(...glyphContours(glyph.path.commands,x+pos.xOffset*w,line.y-pos.yOffset*h,w,h));
  x+=pos.xAdvance*w+t.letterSpacing;
 });
 return curves;
}
function fallback(line:TextLine,t:TextStyle){
 const pad=t.fontSize*.65+2,scale=Math.min(12,256/t.fontSize,10000/(line.width+2*pad));
 const w=Math.ceil((line.width+2*pad)*scale),h=Math.ceil((2*pad+t.fontSize)*scale);
 if(w*h>6000000||scale<.5)throw new Error('文字过长或字号过大，请分段转曲');
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
 const ctx=canvas.getContext('2d',{willReadFrequently:true})!;
 ctx.scale(scale,scale);
 ctx.font=(t.italic?'italic ':'')+t.fontWeight+' '+t.fontSize+'px '+fontFamilyCSS(t.fontFamily);
 applyFontOptions(ctx,t);ctx.letterSpacing=t.letterSpacing+'px';
 ctx.fillText(line.text,pad,pad+t.fontSize);
 const contours=traceInk(ctx.getImageData(0,0,w,h).data,w,h,line.x-pad,line.y-pad-t.fontSize,scale);
 canvas.width=canvas.height=0;
 return contours;
}
/** Font files never enter the scene. Work from the renderer's visible fragments and baselines. */
export async function outlineText(node:DesignNode,file?:File){
 if(!node.text||!node.text.content.trim())throw new Error('请选择非空文字');
 if(node.text.content.length>2048)throw new Error('文字过长，请分段转曲');
 let local:LocalFace[]=[];
 if(!file){
  const query=(window as Window&{queryLocalFonts?:()=>Promise<LocalFace[]>}).queryLocalFonts;
  if(query)try{
   const status=await navigator.permissions.query({name:'local-fonts' as PermissionName});
   if(status.state==='granted')local=await query.call(window);
  }catch{/* Browser-resolved outlines remain available without local font permission. */}
 }
 await document.fonts.ready;
 const ink:Ink[]=[],cache=new Map<string,Promise<Face|undefined>>();
 let sampled=false,total=0;
 for(const line of layoutText(node)){
  const t=line.style||node.text;
  if(!line.text.length)continue;
  const key=JSON.stringify([t.fontFamily,t.fontWeight,!!t.italic]);
  if(!cache.has(key))cache.set(key,file?openFace(file,t):getFace(t,local).catch(()=>undefined));
  const font=await cache.get(key);
  let contours=font?exact(line,t,font):undefined;
  if(!contours?.length&&line.text.trim()){
   if(file)throw new Error('字体文件不包含所需字形，请使用对应字体');
   contours=fallback(line,t);sampled=true;
  }
  contours??=[];
  if(t.decoration&&t.decoration!=='none')contours.push(inkBox(line.x,line.y+t.fontSize*(t.decoration==='underline'?.09:-.32),line.width,Math.max(.5,t.fontSize/16)));
  if(!contours.length)continue;
  const count=contours.reduce((n,c)=>n+c.anchors.length,0);
  total+=count;
  if(total>19500)throw new Error('路径节点过多，请分段转曲');
  let part=ink.at(-1);
  if(!part||part.color!==t.color||part.contours.length+contours.length>256||part.contours.reduce((s,c)=>s+c.anchors.length,0)+count>4096){
   part={color:t.color,contours:[]};ink.push(part);
  }
  part.contours.push(...contours);
 }
 return {ink,sampled};
}
