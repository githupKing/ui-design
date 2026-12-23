import {bundledFamilies,isBundledFont,type DesignDocument} from '@design/document';

/** Wait for the actual glyph ranges before measuring, especially CJK input.
 * Never send text to a font provider, or silently rewrite the document. */
export async function ensureBundledFont(family:string,text:string,italic=false){
 if(!isBundledFont(family)||typeof document==='undefined')return;
 const style=italic&&family===bundledFamilies[1]?'italic ':'';
 const glyphs=[...new Set('A'+text)].join('');
 try{
  const faces=await document.fonts.load(style+'400 16px '+JSON.stringify(family),glyphs);
  if(!faces.length||faces.some(f=>f.status!=='loaded'))throw Error();
 }catch{throw Error('无法加载内置字体 '+family+'，请检查连接后重试');}
}

export async function prepareBundledFonts(doc:DesignDocument,changes:ReadonlyMap<string,string>=new Map()){
 const samples=new Map<string,{family:string;italic:boolean;chars:Set<string>}>();
 function add(family:string,italic:boolean,text:string){
  const name=changes.get(family)??family;
  if(!isBundledFont(name))return;
  const key=name+Number(italic);
  const sample=samples.get(key)??{family:name,italic,chars:new Set<string>()};
  for(const c of text)sample.chars.add(c);
  samples.set(key,sample);
 }
 for(const n of Object.values(doc.nodes)){
  if(!n.text)continue;
  const style=n.textStyleId&&doc.styles[n.textStyleId];
  const t=style&&style.kind==='text'?style.value:n.text;
  add(t.fontFamily,!!t.italic,n.text.content);
  for(const r of n.text.runs||[])
    add(r.style.fontFamily??t.fontFamily,r.style.italic??!!t.italic,n.text.content.slice(r.start,r.end));
 }
 await Promise.all([...samples.values()].map(s=>ensureBundledFont(s.family,[...s.chars].join(''),s.italic)));
}
