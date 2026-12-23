import {createElement,useEffect,useId,useMemo,useRef,type ReactNode,type SyntheticEvent} from 'react';
import type {DesignNode,VariableLiteral} from '@design/document';
import {PrototypeControl} from './PrototypeWidgets';

export interface PrototypeSnapshot {markup:string;visibleWidgets:string[];nodes:Record<string,DesignNode>;viewport:{x:number;y:number;zoom:number}}
type Props={hints:boolean;snapshot:PrototypeSnapshot;change:(id:string,value:VariableLiteral)=>void;button:(id:string)=>void;errors:Record<string,string>;forward:(event:Event)=>void;hit:(x:number,y:number)=>string|undefined};
const attribute=(name:string)=>name.startsWith('data-')||name.startsWith('aria-')?name:name==='class'?'className':name==='xml:space'?'xmlSpace':name==='xlink:href'?'href':name.replace(/-([a-z])/g,(_,c:string)=>c.toUpperCase());

/** React reconciles the trusted, generated SVG, retaining native input focus and
 * selection across value updates. Controls share their actual ancestors' masks,
 * opacity, effects and stacking order instead of sitting above the whole canvas. */
export function PrototypeScene({hints,snapshot,change,button,errors,forward,hit}:Props){
 const element=useRef<SVGSVGElement>(null),events=useRef(forward);events.current=forward;
 useEffect(()=>{const root=element.current;if(!root)return;const wheel=(e:WheelEvent)=>{if(!e.ctrlKey&&!e.metaKey&&e.target instanceof Element&&e.target.closest('[data-widget-host]')){let node:Element|null=e.target;while(node&&node!==root){const style=getComputedStyle(node),dy=e.deltaY,dx=e.deltaX;if(/auto|scroll/.test(style.overflowY)&&((dy<0&&node.scrollTop>0)||(dy>0&&node.scrollTop+node.clientHeight<node.scrollHeight))||/auto|scroll/.test(style.overflowX)&&((dx<0&&node.scrollLeft>0)||(dx>0&&node.scrollLeft+node.clientWidth<node.scrollWidth)))return;node=node.parentElement;}}e.preventDefault();events.current(e);};root.addEventListener('wheel',wheel,{passive:false});return()=>root.removeEventListener('wheel',wheel);},[]);
 const prefix='prototype'+useId().replace(/[^a-zA-Z0-9]/g,'')+'_';
 const root=useMemo(()=>new DOMParser().parseFromString(snapshot.markup,'image/svg+xml').documentElement,[snapshot.markup]);
 function render(node:Node,index:number,inDefs=false):ReactNode{
  if(node.nodeType===Node.TEXT_NODE)return node.textContent;if(!(node instanceof Element))return null;
  const tag=node.tagName,defs=inDefs||tag==='defs',host=node.getAttribute('data-widget-host'),fallback=node.getAttribute('data-widget-fallback');
  if(host&&defs||fallback&&!defs)return null;
  const props:Record<string,unknown>={...(tag==='defs'?{'aria-hidden':true}:{}),key:node.getAttribute('data-node-id')||host||fallback||node.id||index};
  for(const a of Array.from(node.attributes)){let value=a.value.replace(/url\(#([^)]*)\)/g,(_,id:string)=>`url(#${prefix}${id})`);if(a.name==='id')value=prefix+value;if((a.name==='href'||a.name==='xlink:href')&&value.startsWith('#'))value='#'+prefix+value.slice(1);
   props[attribute(a.name)]=a.name==='style'?Object.fromEntries(value.split(';').filter(Boolean).map(part=>{const i=part.indexOf(':');return [attribute(part.slice(0,i).trim()),part.slice(i+1).trim()];})):value;
  }
  if(host){const n=snapshot.nodes[host];if(!n?.prototypeWidget)return null;props.pointerEvents=n.prototypeWidget.kind==='form'?'none':undefined;return createElement(tag,props,<PrototypeControl inactive={!snapshot.visibleWidgets.includes(host)} node={n} change={value=>change(host,value)} button={()=>button(host)} error={errors[host]}/>);}
  const children=Array.from(node.childNodes).map((child,i)=>render(child,i,defs));
  // Generated node groups already carry the current scroll transform and ancestor clips.
  const id=node.getAttribute('data-node-id'),n=id&&snapshot.nodes[id];
  if(hints&&!defs&&n&&n.visible&&n.opacity>0&&(n.interactions?.some(a=>a.trigger!=='afterDelay')||n.prototypeWidget&&!n.prototypeWidget.disabled&&n.prototypeWidget.kind!=='form')){
    children.push(<rect key="hint" data-prototype-hotspot={n.id} width={n.width} height={n.height} fill="#387aff" fillOpacity=".17"
       stroke="#2563eb" strokeWidth="1.5" vectorEffect="non-scaling-stroke" pointerEvents="none" aria-hidden="true"/>);
  }
  return createElement(tag,props,...children);
 }
 function allowed(event:SyntheticEvent){const target=event.target instanceof Element?event.target.closest('[data-widget-host]'):null;if(!target)return false;
  const e=event.nativeEvent as PointerEvent,owner=target.getAttribute('data-widget-host');let current=hit(e.clientX,e.clientY);
  while(current){if(current===owner)return true;current=snapshot.nodes[current]?.parentId;}return false;
 }
 function pointer(event:React.PointerEvent<SVGSVGElement>){if(event.target instanceof Element&&event.target.closest('a[href]'))return;if(allowed(event)){if(event.type==='pointermove')forward(event.nativeEvent);return;}event.preventDefault();event.stopPropagation();forward(event.nativeEvent);}
 const v=snapshot.viewport;
 return <svg ref={element} aria-label="原型交互画布" width="100%" height="100%" style={{position:'absolute',inset:0,overflow:'hidden',touchAction:'none'}} onPointerDownCapture={pointer} onPointerMoveCapture={pointer} onPointerUpCapture={pointer} onPointerCancelCapture={pointer} onPointerLeave={e=>forward(e.nativeEvent)} onClickCapture={e=>{if(e.detail&&e.target instanceof Element&&e.target.closest('[data-widget-host]')&&!allowed(e)){e.preventDefault();e.stopPropagation();}}}>
  <g transform={`translate(${v.x} ${v.y}) scale(${v.zoom})`}>{Array.from(root.childNodes).map((child,i)=>render(child,i))}</g>
 </svg>;
}
