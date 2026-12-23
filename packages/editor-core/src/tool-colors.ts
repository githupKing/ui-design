import Color from 'color';
import {fillLayers,resolveNode,type DesignDocument,type DesignNode} from '@design/document';
import {appearanceNodes,canFill} from './batch-appearance';

export const schemes={shades:'同色阶',analogous:'邻近色',complement:'互补色',triad:'三角色'};
export type Scheme=keyof typeof schemes;

export function hex(value:string){
  const code=value.trim().replace(/^#/,'');
  if(!/^([\da-f]{3}|[\da-f]{6})$/i.test(code))throw Error('请输入 3 位或 6 位 HEX 色值');
  return '#'+(code.length===3?code.replace(/./g,c=>c+c):code).toUpperCase();
}
export function contrast(a:string,b:string){return Color(hex(a)).contrast(Color(hex(b)));}
export function generatePalette(base:string,scheme:Scheme){
  const value=hex(base),color=Color(value),[h,s,l]=color.hsl().array();
  const offsets={shades:[0,0,0,0,0],analogous:[-54,-27,0,27,54],complement:[-12,12,0,168,192],triad:[-132,-108,0,108,132]}[scheme];
  // Keep the exact input and provide five distinct lightness levels for neutrals.
  if(scheme==='shades'||s<2){
    const levels=[96,77,56,34,15];
    const pos=levels.reduce((a,b,i)=>Math.abs(b-l)<Math.abs(levels[a]-l)?i:a,0);
    return levels.map((level,i)=>i===pos?value:Color.hsl(h,s,level).hex());
  }
  return offsets.map((delta,i)=>i===2?value:Color.hsl(h+delta,s,Math.max(12,Math.min(88,l+[19,-12,0,14,-17][i]))).hex());
}
export function baseColor(doc:DesignDocument,id?:string){
  if(!id||!doc.nodes[id])return '#3567F6';
  const n=resolveNode(doc,id),fill=fillLayers(n.paint)[0];
  const color=n.text?.color||(fill?.type==='solid'?fill.color:undefined);
  return color&&color.slice(7)!=='00'?color.slice(0,7):'#3567F6';
}
function eligible(n:DesignNode){
  if(n.text)return !n.textStyleId&&!n.colorStyleId&&!n.variableBindings?.textColor&&!n.text.runs?.some(r=>r.style.color)&&!n.prototypeWidget;
  const first=fillLayers(n.paint)[0];
  return canFill(n)&&!n.prototypeWidget&&(!first||first.type==='solid'&&first.visible);
}
export function paletteTargets(doc:DesignDocument,ids:string[]){
  return appearanceNodes(doc,ids).filter(eligible).map(n=>n.id);
}
export function colorPatches(doc:DesignDocument,ids:string[],color:string){
  const value=hex(color)+'FF';
  return paletteTargets(doc,ids).map(id=>{
    const node=doc.nodes[id];
    if(node.text)return {id,changes:{text:{...node.text,color:value}}};
    const paint=structuredClone(node.paint);paint.fill=value;
    if(paint.fills)paint.fills[0]={type:'solid',color:value,visible:true};
    return {id,changes:{paint}};
  });
}
export function savePalette(doc:DesignDocument,prefix:string,colors:string[],id:(prefix:string)=>string){
  const group=prefix.trim();
  if(!group||group.length>80)throw Error('请填写不超过 80 字的样式组名');
  const existing=new Set(Object.values(doc.styles).map(s=>s.name));
  const styles=colors.map((value,i)=>({kind:'color' as const,name:group+' / '+(i+1)*100,value:hex(value)+'FF'}));
  if(styles.some(s=>existing.has(s.name)))throw Error('已存在同名样式，请更换组名');
  for(const style of styles)doc.styles[id('style')]=style;
}
