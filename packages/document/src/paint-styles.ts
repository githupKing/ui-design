import type {DesignDocument,DesignNode,DesignStyle,Effect,Stroke} from './types';

export type PaintStyleKind='stroke'|'effect';
export const paintStyleKeys={stroke:'strokeStyleId',effect:'effectStyleId'} as const;
export const boxStroke=(n:DesignNode)=>['frame','rect','image'].includes(n.type);

export function acceptsEffects(n:DesignNode,effects:Effect[]){
  return effects.every(e=>e.type==='glass'?boxStroke(n)||n.type==='ellipse':
    e.type!=='backgroundBlur'||!['text','line','group'].includes(n.type));
}

export function acceptsStroke(n:DesignNode,strokes:Stroke[]){
  return n.type!=='group'&&!n.variableBindings?.stroke&&!n.variableBindings?.strokeWidth&&
    (boxStroke(n)||strokes.every(s=>!s.sides&&(!s.align||s.align==='center')));
}

export function acceptsPaintStyle(n:DesignNode,style:DesignStyle|undefined){
  if(style?.kind==='effect')return acceptsEffects(n,style.value);
  if(style?.kind==='stroke')return acceptsStroke(n,style.value);
  return false;
}

// Retain complete paint data for exports, detached instances and clients reading raw nodes.
export function materializePaintStyle(doc:DesignDocument,n:DesignNode,kind:PaintStyleKind){
  const id=n[paintStyleKeys[kind]];
  if(!id)return;
  const style=doc.styles[id];
  if(style?.kind!==kind||!acceptsPaintStyle(n,style))throw new Error('图层「'+n.name+'」不支持该'+(kind==='effect'?'特效':'描边')+'样式');
  if(style.kind==='effect')n.paint.effects=structuredClone(style.value);
  else {
    n.paint.strokes=structuredClone(style.value);
    n.paint.stroke=style.value[0].color;
    n.paint.strokeWidth=style.value[0].width;
  }
}

export function materializePaintStyles(doc:DesignDocument){
  for(const n of Object.values(doc.nodes)){
    if(n.effectStyleId)materializePaintStyle(doc,n,'effect');
    if(n.strokeStyleId)materializePaintStyle(doc,n,'stroke');
  }
}
