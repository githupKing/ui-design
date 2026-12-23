import type {DesignNode,TextLayoutOptions} from './types';

type Text=NonNullable<DesignNode['text']>;
/** A generated label has one line and fits the document's 120 code point limit. */
export function textLayerName(content:string){
 const line=content.trim().replace(/\s+/g,' ');
 return (line.length<=120?line:Array.from(line.slice(0,240)).slice(0,120).join(''))||'文本';
}

// Legacy imports may have the same name as their original text. Only the
// explicit flag authorizes following the current text, including in read-only files.
export function displayLayerName(node:DesignNode){
 return node.textAutoName===true&&node.text?textLayerName(node.text.content):node.name;
}

export function textTransform(t:TextLayoutOptions){
 return ({original:'none',upper:'uppercase',lower:'lowercase',title:'capitalize'} as const)[t.textCase||'original'];
}

/** Presentation only. Editor selections, undo and stored runs always use source UTF-16 offsets. */
export function displayText(text:Text):Text{
 const casing=text.textCase,width=text.textWidth;
 if((!casing||casing==='original')&&(!width||width==='normal'))return text;
 const offsets=text.runs?.length?new Map<number,number>():undefined;
 let content='',start=0,inWord=false;
 for(const original of text.content){
  offsets?.set(start,content.length);
  let glyph=original;
  const letter=/[\p{L}\p{N}\p{M}]/u.test(original);
  if(casing==='upper'||(casing==='title'&&!inWord&&letter))glyph=glyph.toUpperCase();
  else if(casing==='lower')glyph=glyph.toLowerCase();
  inWord=letter;
  // Convert visible ASCII and the paired full-width forms. Leave punctuation
  // outside this range, CJK characters, emoji and explicit line breaks intact.
  if(width==='full')glyph=glyph.replace(/[ -~]/g,c=>c===' '?'\u3000':String.fromCharCode(c.charCodeAt(0)+0xfee0));
  if(width==='half')glyph=glyph.replace(/[\u3000\uff01-\uff5e]/g,c=>c==='\u3000'?' ':String.fromCharCode(c.charCodeAt(0)-0xfee0));
  content+=glyph;
  start+=original.length;
 }
 if(offsets){
  offsets.set(start,content.length);
  return {...text,content,runs:text.runs!.map(r=>({...r,start:offsets.get(r.start)??r.start,end:offsets.get(r.end)??r.end}))};
 }
 return {...text,content};
}

export function verticalTextOffset(node:DesignNode,contentHeight:number){
 const align=node.text?.verticalAlign;
 if(!align||align==='top'||node.textAutoHeight||node.textAutoWidth)return 0;
 return Math.max(0,node.height-contentHeight)*(align==='middle'?.5:1);
}
