import {fillLayers,gradientGeometry,resolveNode,strokeLayers,strokeMaxWidth,type DesignDocument,type Fill} from '@design/document';

export const colorFormats=['HEX','RGB','HSLA','HSBA','SCSS','AHEX'] as const;
type ColorFormat=typeof colorFormats[number];
type Gradient=Exclude<Fill,{type:'solid'}>;
const round=(v:number)=>Number(v.toFixed(4));

export function formatColor(color:string,format:ColorFormat){
  const rgb=color.slice(1,7).toUpperCase(),alpha=color.slice(7,9).toUpperCase()||'FF';
  if(format==='AHEX')return '#'+alpha+rgb;
  if(format==='HEX'||format==='SCSS')return '#'+rgb+(alpha==='FF'?'':alpha);
  const channels=[0,2,4].map(i=>parseInt(rgb.slice(i,i+2),16)),a=round(parseInt(alpha,16)/255);
  if(format==='RGB')return alpha==='FF'?'rgb('+channels.join(', ')+')':'rgba('+[...channels,a].join(', ')+')';
  const [r,g,b]=channels.map(v=>v/255),v=Math.max(r,g,b),d=v-Math.min(r,g,b),l=v-d/2;
  const h=d===0?0:((v===r?(g-b)/d:v===g?(b-r)/d+2:(r-g)/d+4)*60+360)%360;
  const s=d===0?0:format==='HSBA'?d/v:d/(1-Math.abs(2*l-1));
  return format.toLowerCase()+'('+round(h)+', '+round(s*100)+'%, '+round((format==='HSBA'?v:l)*100)+'%, '+a+')';
}

export function gradientCSS(fill:Gradient,width:number,height:number,px=(v:number)=>round(v)+'px',format=(hex:string)=>hex){
  const g=gradientGeometry(fill,width,height);
  const stops=fill.stops.map(s=>format(s.color)+' '+round((fill.type==='linear'?g.linearOffset(s.offset):s.offset)*100)+'%').join(', ');
  if(fill.type==='linear')return 'linear-gradient('+round(fill.angle+90)+'deg, '+stops+')';
  const at=' at '+px(g.center.x)+' '+px(g.center.y)+', '+stops+')';
  return fill.type==='angular'?'conic-gradient(from '+round(fill.angle+90)+'deg'+at:'radial-gradient(circle '+px(g.radius)+at;
}

export interface PaletteEntry {
  key:string; label:string; fill:Fill; width:number; height:number;
  uses:{id:string;name:string;opacity:number}[];
}
export function paletteValue(entry:PaletteEntry,format:ColorFormat,index:number){
  const {fill,width,height,label}=entry;
  const value=fill.type==='solid'?formatColor(fill.color,format):gradientCSS(fill,width,height,undefined,hex=>formatColor(hex,format));
  if(format!=='SCSS')return value;
  const name=label.replace(/[^a-zA-Z0-9_\u4e00-\u9fa5]+/g,'-').replace(/^-+|-+$/g,'');
  return '$color-'+(name||'swatch')+'-'+(index+1)+': '+value+';';
}

// Keep source alpha separate from layer opacity so reusing a color won't apply opacity twice.
export function boardColors(doc:DesignDocument,id:string){
  const entries=new Map<string,PaletteEntry>();
  function visit(id:string,parentOpacity:number){
    const raw=doc.nodes[id];
    if(!raw?.visible||!raw.opacity)return;
    const n=raw.colorStyleId||raw.textStyleId||raw.strokeStyleId?resolveNode(doc,id):raw;
    const opacity=parentOpacity*n.opacity,b=n.variableBindings;
    function add(fill:Fill,variable?:string,style?:string){
      if(!fill.visible||fill.type==='solid'&&fill.color.slice(7)==='00')return;
      const source=variable?doc.variables?.items[variable]:style?doc.styles[style]:undefined;
      const label=source?.name||'';
      const value=fill.type==='solid'?fill.color.toUpperCase():gradientCSS(fill,n.width,n.height);
      const key=JSON.stringify([variable,style,value]);
      let entry=entries.get(key);
      if(!entry){
        entry={key,label,fill,width:n.width,height:n.height,uses:[]};
        entries.set(key,entry);
      }
      if(entry.uses.at(-1)?.id!==id)entry.uses.push({id,name:n.name,opacity});
    }
    const solid=(color:string,variable?:string,style?:string)=>add({type:'solid',color,visible:true},variable,style);
    const t=n.text;
    if(t){
      let end=0;
      const base=()=>solid(t.color,b?.textColor,n.colorStyleId||n.textStyleId);
      for(const run of t.runs||[]){
        if(end<run.start||!run.style.color)base();
        if(run.style.color)solid(run.style.color);
        end=run.end;
      }
      if(end<t.content.length)base();
    }else if(n.path?.regions){
      for(const region of n.path.regions)for(const fill of region.fills)add(fill);
    }else if(!n.assetId&&!['group','image','line'].includes(n.type)&&n.ellipseArc?.mode!=='arc'){
      fillLayers(n.paint).forEach((fill,i)=>add(fill,i?undefined:b?.fill,i?undefined:n.colorStyleId));
    }
    if(n.type!=='group')strokeLayers(n.paint).forEach((s,i)=>{
      if(s.visible&&strokeMaxWidth(s)>0)solid(s.color,i?undefined:b?.stroke,n.strokeStyleId);
    });
    for(const e of n.paint.effects||[])if(e.visible&&'color' in e)solid(e.color);
    for(const child of n.children)if(child!==n.mask?.sourceId)visit(child,opacity);
  }
  visit(id,1);
  return [...entries.values()].sort((a,b)=>b.uses.length-a.uses.length);
}
