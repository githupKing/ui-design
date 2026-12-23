import {glassMap,motionSamples,type DesignNode,type Effect,type GlassEffect} from '@design/document';
import {rgbaPNG} from './effect-pixels';
const num=(v:number)=>String(Number(v.toFixed(6)));
const flood=(color:string)=>`flood-color="${color.slice(0,7)}" flood-opacity="${num(parseInt(color.slice(7),16)/255)}"`;
export function foregroundEffectSVG(e:Effect,input:string,output:string){
 if(e.type==='blur')return `<feGaussianBlur stdDeviation="${num(e.blur)}" in="${input}" result="${output}"/>`;
 if(e.type==='motionBlur'){let previous='';const samples=motionSamples(e);return samples.map((p,i)=>{const offset=output+'_o'+i,next=i===samples.length-1?output:output+'_s'+i,shift=`<feOffset in="${input}" dx="${num(p.x)}" dy="${num(p.y)}" result="${i?offset:next}"/>`,blend=i?`<feComposite in="${previous}" in2="${offset}" operator="arithmetic" k2="${num(i/(i+1))}" k3="${num(1/(i+1))}" result="${next}"/>`:'';previous=next;return shift+blend;}).join('');}
 if(e.type==='shadow'&&!e.spread)return `<feDropShadow in="${input}" dx="${num(e.x)}" dy="${num(e.y)}" stdDeviation="${num(e.blur)}" ${flood(e.color)} result="${output}"/>`;
 if(!('color' in e))return '';
 const inverse=output+'_inverse',mask=e.type==='innerShadow'?inverse:input,spread=e.spread||0;
 return (e.type==='innerShadow'?`<feComponentTransfer in="${input}" result="${inverse}"><feFuncA type="table" tableValues="1 0"/></feComponentTransfer>`:'')+
 `<feMorphology in="${mask}" operator="${spread<0?'erode':'dilate'}" radius="${num(Math.abs(spread))}"/><feGaussianBlur stdDeviation="${num(e.blur)}"/><feOffset dx="${num(e.x)}" dy="${num(e.y)}" result="${output}_mask"/><feFlood ${flood(e.color)}/><feComposite in2="${output}_mask" operator="in" result="${output}_shadow"/>`+
 (e.type==='innerShadow'?`<feComposite in2="${input}" operator="in" result="${output}_clipped"/><feMerge result="${output}"><feMergeNode in="${input}"/><feMergeNode in="${output}_clipped"/></feMerge>`:`<feMerge result="${output}"><feMergeNode in="${output}_shadow"/><feMergeNode in="${input}"/></feMerge>`);
}
export function glassEffectSVG(n:DesignNode,e:GlassEffect,key:string){
 const map=glassMap(n,e),image=(bytes:Uint8ClampedArray,name:string)=>`<feImage href="${rgbaPNG(map.width,map.height,bytes)}" x="0" y="0" width="${num(n.width)}" height="${num(n.height)}" preserveAspectRatio="none" result="${name}"/>`,parts=[`<feGaussianBlur in="SourceGraphic" stdDeviation="${num(e.blur)}"/><feColorMatrix type="saturate" values="${num(e.saturation)}" result="${key}_source"/>`,image(map.data,key+'_map')];
 for(let c=0;c<3;c++){const rgb=Array.from({length:20},(_,i)=>i===c*5+c||i===19?1:0).join(' '),scale=2*e.refraction*(c===0?1+e.dispersion:c===2?1-e.dispersion:1);parts.push(`<feDisplacementMap in="${key}_source" in2="${key}_map" scale="${num(scale)}" xChannelSelector="R" yChannelSelector="G" result="${key}_d${c}"/><feColorMatrix type="matrix" values="${rgb}" result="${key}_c${c}"/>`);}
 parts.push(`<feBlend in="${key}_c0" in2="${key}_c1" mode="screen"/><feBlend in2="${key}_c2" mode="screen"/><feComposite in2="${key}_d1" operator="in" result="${key}_refracted"/>`,image(map.light,key+'_light'),`<feMerge><feMergeNode in="${key}_refracted"/><feMergeNode in="${key}_light"/></feMerge>`);return parts.join('');
}
