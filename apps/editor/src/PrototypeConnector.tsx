import {useEffect,useMemo,useRef,useState} from 'react';
import type {DesignDocument,PrototypeInteraction} from '@design/document';
import {nodeBounds,worldMatrix,transformPoint} from '@design/editor-core';
import type {CanvasViewport} from '../../../packages/editor-core/src/design-overview';
import {connectPrototype,linkFrames,linkTarget,linkable} from '../../../packages/editor-core/src/prototype-connector';
import styles from './prototype.module.css';

type Props={doc:DesignDocument;pageId:string;id:string;view:CanvasViewport;connect:(items:PrototypeInteraction[])=>void;message:(s:string)=>void};
export function PrototypeConnector({doc,pageId,id,view,connect,message}:Props){
 const frames=useMemo(()=>linkFrames(doc,pageId),[doc,pageId]);
 const drag=useRef<{pointer:number;scene:DesignDocument;button:HTMLButtonElement}>();
 const [end,setEnd]=useState<{x:number;y:number;frame?:typeof frames[number]}>();
 const cancel=()=>{
   const active=drag.current;drag.current=undefined;setEnd(undefined);
   if(active?.button.hasPointerCapture(active.pointer))active.button.releasePointerCapture(active.pointer);
 };
 useEffect(()=>{
   const key=(e:KeyboardEvent)=>{if(drag.current&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();cancel();}};
   window.addEventListener('keydown',key,true);window.addEventListener('blur',cancel);
   return ()=>{window.removeEventListener('keydown',key,true);window.removeEventListener('blur',cancel);};
 },[]);
 useEffect(()=>{if(drag.current&&drag.current.scene!==doc)cancel();},[doc]);
 if(!linkable(doc,id))return null;
 const bounds=nodeBounds(doc.nodes[id],worldMatrix(doc,id));
 const x=view.x+(bounds.x+bounds.width)*view.zoom+15,y=view.y+(bounds.y+bounds.height/2)*view.zoom;
 function pick(e:React.PointerEvent<HTMLButtonElement>){
   const box=e.currentTarget.parentElement!.getBoundingClientRect();
   const x=e.clientX-box.left,y=e.clientY-box.top;
   const frame=linkTarget(frames,{x:(x-view.x)/view.zoom,y:(y-view.y)/view.zoom});
   return {x,y,frame};
 }
 const f=end?.frame;
 return <>
  {end&&<svg className={styles.wire} aria-hidden="true">
    {f&&<polygon points={[[0,0],[f.width,0],[f.width,f.height],[0,f.height]].map(([x,y])=>{
       const p=transformPoint(f.matrix,{x,y});return [view.x+p.x*view.zoom,view.y+p.y*view.zoom].join(',');
    }).join(' ')} fill="#336bff15" stroke="#336bff" strokeWidth="2"/>}
    <path d={`M${x},${y} C${x+64},${y} ${end.x-64},${end.y} ${end.x},${end.y}`} stroke="#336bff" strokeWidth="2" fill="none"/>
    <circle cx={end.x} cy={end.y} r="4" fill="#336bff"/>
  </svg>}
  <button type="button" className={styles.pin} aria-label="拖动原型连线" title="拖到目标画板，设置点击交互" style={{left:x,top:y}}
    onPointerDown={e=>{if(e.button!==0||drag.current)return;e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);
      drag.current={pointer:e.pointerId,scene:doc,button:e.currentTarget};setEnd({x,y});}}
    onPointerMove={e=>{if(drag.current?.pointer===e.pointerId)setEnd(pick(e));}}
    onLostPointerCapture={cancel} onPointerCancel={cancel}
    onPointerUp={e=>{
      if(drag.current?.pointer!==e.pointerId)return;
      const valid=drag.current.scene===doc,target=pick(e).frame;cancel();
      if(!target||!valid){message('请将连线拖到本页的其他画板');return;}
      try{connect(connectPrototype(doc,id,target.id));}catch(error){message((error as Error).message);}
    }}>+</button>
 </>;
}
