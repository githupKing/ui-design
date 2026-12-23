import type {DesignDocument} from '@design/document';
import {makeNode} from './designer-commands';
import type {TransferredLayers} from './transfer-layers';

const limit=10*1024*1024;
function svgText(value:string):string|undefined{
 const text=value.trim().replace(/^\uFEFF/,'');
 if(/^data:image\/svg\+xml(?:;[^,]*)?,/i.test(text)){
  if(text.length>limit*1.5)throw new Error('SVG 内容不能超过 10 MB');
  const at=text.indexOf(','),meta=text.slice(0,at),data=text.slice(at+1);
  try{return svgText(/;base64/i.test(meta)?new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(data),c=>c.charCodeAt(0))):decodeURIComponent(data));}
  catch{throw new Error('剪贴板中的 SVG 数据格式错误');}
 }
 if(!/^(?:<\?xml\b|<!DOCTYPE\b|<!--|<svg(?:\s|\/?>))/i.test(text)||!/<svg(?:\s|\/?>)/i.test(text))return;
 if(new TextEncoder().encode(text).length>limit)throw new Error('SVG 内容不能超过 10 MB');
 return text;
}

/** Detect clipboard representations only; the SVG worker still validates every element and asset. */
export function clipboardSVG(plain:string,html='',mime=''):string|undefined{
 for(const value of [mime,plain]){const svg=svgText(value);if(svg)return svg;}
 if(html.length>limit*1.5)throw new Error('剪贴板内容过大');
 const start=html.search(/<svg(?:\s|\/?>)/i),end=html.toLowerCase().lastIndexOf('</svg>');
 if(start>=0&&end>=start)return svgText(html.slice(start,end+6));
 const source=html.match(/\bsrc\s*=\s*(["'])(data:image\/svg\+xml[^"']*)\1/i)?.[2];
 return source?svgText(source.replace(/&amp;/g,'&')):undefined;
}

/** Keep the SVG viewport/clipping, but expose a movable group rather than a new page artboard. */
export function svgClipboardLayers(scene:DesignDocument):TransferredLayers{
 const document=structuredClone(scene),page=document.pages[0];
 const roots=page.children.map(id=>{
  const frame=document.nodes[id],group=makeNode('group',page.id,{x:frame.x,y:frame.y,width:frame.width,height:frame.height});
  group.name=frame.name;group.children=[id];frame.parentId=group.id;frame.x=0;frame.y=0;document.nodes[group.id]=group;return group.id;
 });
 page.children=roots;
 return {document,roots,dependencies:[]};
}
