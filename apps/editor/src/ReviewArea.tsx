import {createContext,useContext,useEffect,useMemo,useRef,useState,type ReactNode,type PointerEvent} from 'react';
import type {CommentAnchor} from '@design/editor-core';
import styles from './comments.module.css';

type Pick = (area?:CommentAnchor)=>void;
type Point = {x:number;y:number};
export type Project = (p:Point)=>Point;
const Picking = createContext<{active:boolean; start:(done:Pick)=>void; finish:Pick}|null>(null);
export const useAreaPick=()=>useContext(Picking);

export function ReviewProvider({children}:{children:ReactNode}){
 const [target,setTarget]=useState<Pick>();
 function finish(area?:CommentAnchor){setTarget(undefined);target?.(area);}
 const value=useMemo(()=>({active:!!target,start:(done:Pick)=>setTarget(()=>done),finish}),[target]);
 return <Picking.Provider value={value}>{children}</Picking.Provider>;
}

export function regionStyle(anchor:CommentAnchor,project:Project) {
 const p=project(anchor), end=project({x:anchor.x+(anchor.areaWidth||0), y:anchor.y+(anchor.areaHeight||0)});
 return {left:p.x,top:p.y,width:end.x-p.x,height:end.y-p.y};
}

export function ReviewArea({project,pageId}:{project:Project;pageId:string}){
 const picking=useAreaPick();
 const start=useRef<Point>();
 const [area,draw]=useState<CommentAnchor>();
 const box=useRef<HTMLDivElement>(null);
 useEffect(()=>{
   box.current?.focus({preventScroll:true});
   function key(e:KeyboardEvent){if(e.key==='Escape'){e.stopImmediatePropagation();e.preventDefault();picking?.finish();}}
   window.addEventListener('keydown',key,true);
   return ()=>window.removeEventListener('keydown',key,true);
 },[picking]);
 function point(event:PointerEvent<HTMLDivElement>){
   const r=event.currentTarget.getBoundingClientRect(),o=project({x:0,y:0}),p=project({x:1,y:1});
   return {x:(Math.max(0,Math.min(r.width,event.clientX-r.left))-o.x)/(p.x-o.x),y:(Math.max(0,Math.min(r.height,event.clientY-r.top))-o.y)/(p.y-o.y)};
 }
 function update(event:PointerEvent<HTMLDivElement>){
   const a=start.current;
   if(!a||!event.currentTarget.hasPointerCapture(event.pointerId))return;
   const b=point(event);
   const next={pageId,nodeId:'',x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),areaWidth:Math.abs(a.x-b.x),areaHeight:Math.abs(a.y-b.y)};
   draw(next);return next;
 }
 return <div ref={box} role="region" aria-label="框选评论区域" tabIndex={-1} className={styles.pickArea}
   onPointerDown={e=>{if(e.button!==0||!e.isPrimary)return;e.stopPropagation();e.currentTarget.setPointerCapture(e.pointerId);start.current=point(e);}}
   onPointerMove={update} onPointerCancel={()=>picking?.finish()} onPointerUp={e=>{
    const next=update(e);if(!next)return;start.current=undefined;
    const r=regionStyle(next,project);
    if(r.width<3||r.height<3){draw(undefined);return;}
    picking?.finish(next);
   }}>
   <button onPointerDown={e=>e.stopPropagation()} onClick={()=>picking?.finish()}>拖动框选区域 · Esc 取消</button>
   {area&&<div className={styles.region} style={regionStyle(area,project)}/>}
 </div>;
}
