import {fillLayers,resolveNode,strokeLayers,type DesignDocument,type DesignNode,type Fill,type Stroke} from '@design/document';
import {appearanceNodes} from './batch-appearance';

export function commonValue<T>(items:readonly T[]):T|undefined {
  return items.every(value=>value===items[0])?items[0]:undefined;
}
type Kind='填充'|'描边'|'文字';
type Slot={kind:Kind;color:string;set:(color:string)=>void;bound:boolean};

/** The same enumeration drives both the displayed counts and replacements in a transaction. */
function colorSlots(n:DesignNode,visit:(slot:Slot)=>void){
  const p=n.paint,b=n.variableBindings;
  function fill(f:Fill,primary:boolean){
    const bound=primary&&!!(n.colorStyleId||b?.fill);
    if(f.type==='solid')visit({kind:'填充',color:f.color,bound,set:value=>{
      f.color=value;if(primary)p.fill=value;
    }});
    else for(const stop of f.stops)visit({kind:'填充',color:stop.color,bound,set:value=>{stop.color=value;}});
  }
  if(supportsFill(n))fillLayers(p).forEach((f,i)=>fill(f,i===0));
  for(const region of n.path?.regions??[])for(const f of region.fills)fill(f,false);
  if(n.type!=='group')strokeLayers(p).forEach((s,i)=>{
    if(s.width===0&&!s.sides?.some(Boolean))return;
    visit({kind:'描边',color:s.color,bound:!!n.strokeStyleId||i===0&&!!b?.stroke,set:value=>{
      s.color=value;if(i===0)p.stroke=value;
    }});
  });
  const t=n.text;
  if(t){
    const bound=!!(n.textStyleId||n.colorStyleId||b?.textColor);
    visit({kind:'文字',color:t.color,bound,set:value=>{t.color=value;}});
    for(const run of t.runs??[])if(run.style.color)visit({kind:'文字',color:run.style.color,bound,set:value=>{run.style.color=value;}});
  }
}
function supportsFill(n:DesignNode){
  return !n.assetId&&['rect','ellipse','frame','path'].includes(n.type)&&n.ellipseArc?.mode!=='arc';
}
function visitSelection(doc:DesignDocument,ids:string[],visit:(node:DesignNode)=>void){
  function walk(n:DesignNode){
    if(n.locked||!n.visible)return;
    visit(n);
    for(const id of n.children)walk(doc.nodes[id]);
  }
  for(const n of appearanceNodes(doc,ids))walk(n);
}
export function selectedColors(doc:DesignDocument,ids:string[]){
  const colors=new Map<string,{color:string;types:Set<Kind>;layers:Set<string>;bound:number;editable:number}>();
  visitSelection(doc,ids,node=>{
    const n=node.colorStyleId||node.textStyleId||node.strokeStyleId?resolveNode(doc,node.id):node;
    colorSlots(n,slot=>{
      const key=slot.color.toUpperCase();
      let entry=colors.get(key);
      if(!entry){entry={color:key,types:new Set(),layers:new Set(),bound:0,editable:0};colors.set(key,entry);}
      entry.layers.add(n.id);entry.types.add(slot.kind);
      if(slot.bound)entry.bound++;else entry.editable++;
    });
  });
  return [...colors.values()];
}
export function replaceSelectionColor(doc:DesignDocument,ids:string[],source:string,target:string){
  if(!/^#[0-9a-f]{8}$/i.test(target))throw new Error('颜色格式无效');
  visitSelection(doc,ids,node=>colorSlots(node,slot=>{
    if(!slot.bound&&slot.color.toUpperCase()===source.toUpperCase())slot.set(target);
  }));
}

export type AppearanceEdit={kind:'fill'|'stroke';color:string}|{kind:'strokeWidth'|'opacity';value:number}|{kind:'blendMode';value:NonNullable<DesignNode['blendMode']>};
function editable(n:DesignNode,kind:AppearanceEdit['kind']){
  const b=n.variableBindings;
  switch(kind){
    case 'fill':return supportsFill(n)&&!n.colorStyleId&&!b?.fill;
    case 'stroke':return n.type!=='group'&&!n.strokeStyleId&&!b?.stroke;
    case 'strokeWidth':return n.type!=='group'&&!n.strokeStyleId&&!b?.strokeWidth;
    case 'opacity':return !b?.opacity;
    default:return true;
  }
}
export function appearanceSummary(doc:DesignDocument,ids:string[]){
  const nodes=ids.length===1&&doc.nodes[ids[0]]?[doc.nodes[ids[0]]]:appearanceNodes(doc,ids);
  const fill=nodes.filter(n=>editable(n,'fill')),stroke=nodes.filter(n=>editable(n,'stroke'));
  const strokeWidths=nodes.filter(n=>editable(n,'strokeWidth'));
  return {
    count:nodes.length,fillCount:fill.length,strokeCount:stroke.length,widthCount:strokeWidths.length,
    opacityCount:nodes.filter(n=>editable(n,'opacity')).length,
    opacity:commonValue(nodes.map(n=>n.opacity*100)),
    blend:commonValue(nodes.map(n=>n.blendMode??(n.type==='group'?'pass-through':'normal'))),
    fill:commonValue(fill.map(n=>{const f=fillLayers(n.paint)[0];return f?.type==='solid'?f.color.toUpperCase():undefined;})),
    stroke:commonValue(stroke.map(n=>strokeLayers(n.paint)[0]?.color.toUpperCase())),
    strokeWidth:commonValue(strokeWidths.map(n=>strokeLayers(n.paint)[0]?.width??0))
  };
}
/** Edit only the first paint of each selected root. Keep unrelated attributes, styles and variable bindings. */
export function editSelectionAppearance(doc:DesignDocument,ids:string[],edit:AppearanceEdit){
  for(const n of appearanceNodes(doc,ids)){
    const p=n.paint;
    if(!editable(n,edit.kind))continue;
    switch(edit.kind){
      case 'opacity':n.opacity=edit.value/100;break;
      case 'blendMode':n.blendMode=edit.value;break;
      case 'fill':
        p.fill=edit.color;
        if(p.fills)p.fills[0]={type:'solid',color:edit.color,visible:true};
        break;
      case 'stroke':
      case 'strokeWidth':{
        const s:Stroke=p.strokes?.[0]??{color:p.stroke,width:p.strokeWidth,visible:true};
        if('color' in edit){
          s.color=edit.color;s.visible=true;
          if(!s.width&&!s.sides?.some(Boolean)&&!n.variableBindings?.strokeWidth)s.width=1;
        }else{
          s.width=edit.value;
          if(s.sides)s.sides=[s.width,s.width,s.width,s.width];
        }
        p.stroke=s.color;p.strokeWidth=s.width;
        if(p.strokes)p.strokes[0]=s;
        break;
      }
    }
  }
}
