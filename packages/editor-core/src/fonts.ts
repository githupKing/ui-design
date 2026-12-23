import {isBundledFont,resolveNode,type DesignDocument} from '@design/document';
export function documentFonts(doc:DesignDocument){
 const result=new Map<string,Set<string>>();const add=(family:string|undefined,id:string)=>{if(!family)return;const ids=result.get(family)||new Set<string>();ids.add(id);result.set(family,ids);};
 for(const source of Object.values(doc.nodes)){if(!source.text)continue;const n=resolveNode(doc,source.id);add(n.text!.fontFamily,n.id);n.text!.runs?.forEach(r=>add(r.style.fontFamily,n.id));}
 return result;
}
export const commonFonts=['Arial','Helvetica','PingFang SC','Microsoft YaHei','Noto Sans CJK SC','Noto Sans SC','Source Han Sans SC','Source Han Serif SC','Songti SC','SimSun','KaiTi','SimHei','PingFang TC','Microsoft JhengHei','Noto Sans JP','Noto Sans KR','Consolas','Menlo','Georgia','Times New Roman','Courier New','sans-serif','serif','monospace'];
let context:CanvasRenderingContext2D|null|undefined;
const probes=new Map<string,boolean>();
export function clearFontProbes(){probes.clear();}
export function bundledFontFailed(name:string){
 return isBundledFont(name)&&typeof document!=='undefined'&&!!document.fonts&&
  Array.from(document.fonts).some(face=>face.status==='error'&&face.family.replace(/^["']|["']$/g,'')===name);
}
export function availableFont(family:string):boolean{
 if(typeof document==='undefined')return false;
 if(!probes.has(family)){
   if(probes.size>=512)probes.clear();
   probes.set(family,detectFont(family));
 }
 return probes.get(family)!;
}
function detectFont(family:string):boolean{
 if(typeof document==='undefined')return false;
 if(isBundledFont(family))return [...document.fonts].some(f=>f.family.replace(/^["']|["']$/g,'')===family&&f.status!=='error');
 if(['sans-serif','serif','monospace','system-ui','cursive','fantasy'].includes(family.toLowerCase()))return true;
 for(const face of document.fonts)if(face.status==='loaded'&&face.family.replace(/^["']|["']$/g,'')===family)return true;
 const ctx=context??=document.createElement('canvas').getContext('2d');if(!ctx)return false;
 // document.fonts.check() reports success for unknown names that silently fall back.
 // Compare against different generic fallbacks instead, covering Latin and CJK glyphs.
 for(const sample of ['mmmmWWWiii123','中文字体测试'])for(const fallback of ['monospace','serif','sans-serif']){
  ctx.font=`37px ${fallback}`;const baseline=ctx.measureText(sample).width;ctx.font=`37px ${JSON.stringify(family)}, ${fallback}`;
  if(Math.abs(ctx.measureText(sample).width-baseline)>.01)return true;
 }return false;
}
export function loadedFontFamilies(){if(typeof document==='undefined')return [];return [...new Set([...document.fonts].filter(f=>f.status==='loaded').map(f=>f.family.replace(/^["']|["']$/g,'')))];}

/** A family may be present on a device but still be absent on the recipient's. */
export function fontOrigin(name:string,team:readonly string[],temporary:readonly string[],available:boolean){
 if(isBundledFont(name))return '内置';
 if(team.includes(name))return '团队';
 if(temporary.includes(name))return '临时';
 if(!available)return '缺失';
 return ['sans-serif','serif','monospace','system-ui','cursive','fantasy'].includes(name.toLowerCase())?'系统默认':'本机';
}

export function fontInventory(doc:DesignDocument){
 const rows=new Map<string,{ids:Set<string>;weights:Set<number>;italic:boolean}>();
 const add=(family:string,id:string,weight:number,italic:boolean)=>{
  const row=rows.get(family)??{ids:new Set<string>(),weights:new Set<number>(),italic:false};
  row.ids.add(id);row.weights.add(weight);row.italic||=italic;rows.set(family,row);
 };
 for(const n of Object.values(doc.nodes)){
  if(!n.text)continue;
  const text=resolveNode(doc,n.id).text!;
  add(text.fontFamily,n.id,text.fontWeight,!!text.italic);
  for(const {style} of text.runs||[])
   add(style.fontFamily??text.fontFamily,n.id,style.fontWeight??text.fontWeight,style.italic??!!text.italic);
 }
 return rows;
}
