import {acceptsEffects,boxStroke,setCornerRadius,fillLayers,type DesignDocument,type DesignNode,type Effect,type Fill} from '@design/document';
import {topLevelSelection} from './geometry';

export type Gradient=Exclude<Fill,{type:'solid'}>;
export type Corner=0|1|2|3;
export type BatchPaintEdit=
 |{kind:'radius';value:number;corner?:Corner}
 |{kind:'fillType';value:Fill['type']}
 |{kind:'gradient';change:(gradient:Gradient)=>void}
 |{kind:'addEffect';effect:Effect}
 |{kind:'effect';type:Effect['type'];ordinal:number;change?:(effect:Effect)=>void};

export function appearanceNodes(doc:DesignDocument,ids:string[]){
 return topLevelSelection(doc,ids).map(id=>doc.nodes[id]).filter(node=>{
   for(let p=node;p;p=doc.nodes[p.parentId])if(!p.visible||p.locked)return false;
   return true;
 });
}
export const canRound=(node:DesignNode)=>boxStroke(node)&&!node.variableBindings?.radius;
export const canFill=(node:DesignNode)=>!node.assetId&&['rect','ellipse','frame','path'].includes(node.type)&&node.ellipseArc?.mode!=='arc'&&!node.colorStyleId&&!node.variableBindings?.fill;
export const canAddEffect=(node:DesignNode,e:Effect)=>!node.effectStyleId&&(node.paint.effects?.length??0)<8&&acceptsEffects(node,[e]);

export function convertFill(value:Fill|undefined,type:Fill['type'],fallback:string):Fill{
 const color=value?.type==='solid'?value.color:value?.stops[0].color||fallback,visible=value?.visible??true;
 if(type==='solid')return {type,color,visible};
 if(value&&value.type!=='solid')return {...value,type};
 return {type,visible,center:[.5,.5],radius:.5,angle:0,stops:[{color,offset:0},{color:'#ED678AFF',offset:1}]};
}

// Match the nth effect of a given type. A blur preceding a shadow is never overwritten.
export function effectGroups(nodes:DesignNode[]){
 const groups=new Map<string,{type:Effect['type'];ordinal:number;items:Effect[]}>();
 for(const node of nodes){
   if(node.effectStyleId)continue;
   const counts=new Map<Effect['type'],number>();
   for(const effect of node.paint.effects||[]){
     const type=effect.type,ordinal=counts.get(type)??0,key=type+':'+ordinal;
     counts.set(type,ordinal+1);
     const group=groups.get(key)??{type,ordinal,items:[] as Effect[]};
     group.items.push(effect);groups.set(key,group);
   }
 }
 return [...groups.values()];
}

export function editBatchPaint(doc:DesignDocument,ids:string[],edit:BatchPaintEdit){
 let changed=0;
 for(const n of appearanceNodes(doc,ids)){
   const p=n.paint;
   switch(edit.kind){
    case 'radius':{
     if(!canRound(n))continue;
     n.paint=setCornerRadius(p,edit.value,edit.corner);
     break;
    }
    case 'fillType':{
     if(!canFill(n))continue;
     const fills=fillLayers(p),value=convertFill(fills[0],edit.value,p.fill);
     p.fills=[value,...fills.slice(1)];if(value.type==='solid')p.fill=value.color;
     break;
    }
    case 'gradient':{
     const fill=p.fills?.[0];
     if(!canFill(n)||!fill||fill.type==='solid')continue;
     edit.change(fill);
     break;
    }
    case 'addEffect':{
     if(!canAddEffect(n,edit.effect))continue;
     (p.effects??=[]).push(structuredClone(edit.effect));
     break;
    }
    case 'effect':{
     if(n.effectStyleId||!p.effects)continue;
     let ordinal=0;
     const index=p.effects.findIndex(e=>e.type===edit.type&&ordinal++===edit.ordinal);
     if(index===-1)continue;
     if(edit.change)edit.change(p.effects[index]);else p.effects.splice(index,1);
     break;
    }
   }
   changed++;
 }
 return changed;
}
