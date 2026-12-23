import {useLayoutEffect,useRef,useState,type PointerEvent} from 'react';
import {type DesignDocument,type Paint} from '@design/document';
import {worldMatrix,invert,transformPoint,type Point} from '@design/editor-core';
import {gradientAxis,moveGradient,type Gradient,type GradientHandle} from '../../../packages/editor-core/src/gradient-controls';
import styles from './designer.module.css';

interface Props {
 doc:DesignDocument;id:string;index:number;paint:Paint;fill:Gradient;
 renderer:{getViewport():{x:number;y:number;zoom:number};previewPaint(id:string,paint?:Paint):void};
 commit:(paint:Paint)=>void;close:()=>void;
}
interface Drag {key:GradientHandle;pointer:number;origin:Point;start:Point;frame?:number;draft?:Gradient}
export function GradientHandles({doc,id,index,paint,fill,renderer,commit,close}:Props){
 const node=doc.nodes[id],view=renderer.getViewport(),matrix=worldMatrix(doc,id);
 const [draft,setDraft]=useState<Gradient>(),drag=useRef<Drag>();
 const active=draft??fill,axis=gradientAxis(node,active);
 const project=(p:Point)=>{const w=transformPoint(matrix,p);return {x:view.x+w.x*view.zoom,y:view.y+w.y*view.zoom};};
 const a=project(axis.start),b=project(axis.end),c=project(axis.center);
 const withFill=(g:Gradient):Paint=>({...paint,fills:paint.fills!.map((v,i)=>i===index?g:v)});
 function clear(){
   const d=drag.current;if(!d)return;
   drag.current=undefined;
   if(d.frame!==undefined)cancelAnimationFrame(d.frame);
   renderer.previewPaint(id);setDraft(undefined);
 }
 useLayoutEffect(()=>{
   const escape=(e:KeyboardEvent)=>{
     if(e.key!=='Escape'||e.isComposing)return;
     e.stopImmediatePropagation();e.preventDefault();
     if(drag.current)clear();else close();
   };
   window.addEventListener('keydown',escape,true);window.addEventListener('blur',clear);
   return ()=>{window.removeEventListener('keydown',escape,true);window.removeEventListener('blur',clear);clear();};
 },[doc,id,index,renderer]);
 function down(e:PointerEvent<SVGCircleElement>,key:GradientHandle,origin:Point){
   if(e.button!==0||drag.current)return;
   e.preventDefault();e.stopPropagation();e.currentTarget.setPointerCapture(e.pointerId);
   drag.current={key,pointer:e.pointerId,origin,start:{x:e.clientX,y:e.clientY}};
 }
 function update(e:PointerEvent<SVGCircleElement>,final=false){
   const d=drag.current;if(!d||d.pointer!==e.pointerId)return;
   const dx=e.clientX-d.start.x,dy=e.clientY-d.start.y;
   if(dx===0&&dy===0)d.draft=undefined;
   else {
     const [m0,m1,m2,m3]=invert(matrix);
     const point={x:d.origin.x+(dx*m0+dy*m2)/view.zoom,y:d.origin.y+(dx*m1+dy*m3)/view.zoom};
     d.draft=moveGradient(node,fill,d.key,point,e.shiftKey);
   }
   if(final){
     clear();
     if(d.draft&&JSON.stringify(fill)!==JSON.stringify(d.draft))commit(withFill(d.draft));
   }else if(d.frame===undefined)d.frame=requestAnimationFrame(()=>{
     d.frame=undefined;setDraft(d.draft);renderer.previewPaint(id,d.draft&&withFill(d.draft));
   });
 }
 const handle=(key:GradientHandle,label:string,p:Point,target:Point,color='#fff')=>
   <circle key={key} role="button" aria-label={label} cx={p.x} cy={p.y} r={key==='center'?5:6} fill={color}
    onPointerDown={e=>down(e,key,target)} onPointerMove={e=>update(e)} onPointerUp={e=>update(e,true)}
    onPointerCancel={clear} onLostPointerCapture={clear}><title>{label}</title></circle>;
 const len=Math.hypot(b.x-a.x,b.y-a.y)||1;
 const selected=drag.current?.key;
 return <div className={styles.gradientHandles}>
  <svg width="100%" height="100%">
   <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="white" strokeWidth={3}/>
   <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#3066ed"/>
   {active.type==='angular'&&<ellipse cx={c.x} cy={c.y} rx={len} ry={len} fill="none" stroke="#3066ed" strokeDasharray="3 3"/>}
   {active.type==='linear'&&handle('start','渐变起点',a,axis.start)}
   {handle('end',active.type==='radial'?'渐变半径':active.type==='angular'?'渐变角度':'渐变终点',b,axis.end)}
   {handle('center','移动渐变中心',c,axis.center,'#3066ed')}
   {axis.stops.map((stop,i)=>{
     const p=project(stop),angular=active.type==='angular';
     const offset=angular&&active.stops[i].offset===1?32:17;
     const location={x:p.x+offset*(angular?p.x-c.x:a.y-b.y)/len,y:p.y+offset*(angular?p.y-c.y:b.x-a.x)/len};
     return handle(i,'移动色标 '+(i+1),location,stop,active.stops[i].color);
   })}
  </svg>
  <div>
   <span>{typeof selected==='number'?'色标 '+(selected+1)+' · '+(active.stops[selected].offset*100).toFixed(1)+'%':
    selected==='center'?active.center.map(v=>(v*100).toFixed(1)+'%').join(' , '):
    active.type==='radial'?'半径 '+(active.radius*100).toFixed(1)+'%':Number(active.angle.toFixed(1))+'°'}</span>
   <button type="button" onClick={close}>完成</button>
  </div>
 </div>;
}
