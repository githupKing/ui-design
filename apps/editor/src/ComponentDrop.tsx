import {forwardRef,useImperativeHandle,useState} from 'react';
import type {DesignDocument} from '@design/document';
import {componentPlacement} from '../../../packages/editor-core/src/component-placement';
import {transformPoint,type Point} from '@design/editor-core';
import styles from './designer.module.css';

type Ghost={id:string;point:Point;view:{x:number;y:number;zoom:number}};
export interface ComponentDropHandle{show:(ghost?:Ghost)=>void}
export const ComponentDrop=forwardRef<ComponentDropHandle,{doc:DesignDocument;pageId:string}>(function ComponentDrop({doc,pageId},ref){
 const [ghost,show]=useState<Ghost>();
 useImperativeHandle(ref,()=>({show}),[]);
 if(!ghost||!doc.nodes[ghost.id]?.component)return null;
 const {id,point,view}=ghost,main=doc.nodes[id];
 let plan:ReturnType<typeof componentPlacement>;
 try{plan=componentPlacement(doc,id,pageId,point);}catch{return null;}
 const {parentId,position,matrix,line,flow}=plan,parent=doc.nodes[parentId];
 const project=(p:Point)=>{const w=transformPoint(matrix,p);return (view.x+w.x*view.zoom)+','+(view.y+w.y*view.zoom);};
 const box=(x:number,y:number,w:number,h:number)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}].map(project).join(' ');
 return <div className={styles.assetDrop} aria-hidden="true">
   <svg width="100%" height="100%">
    {parent&&<polygon points={box(0,0,parent.width,parent.height)} fill="#3567f608" stroke="#3567f6" strokeWidth={2}/>}
    {line?<polyline points={line.map(project).join(' ')} stroke="#7647ef" strokeWidth={3}/>:<polygon points={box(position.x,position.y,main.width,main.height)} stroke="#7647ef" fill="#7647ef1c" strokeDasharray="4 2"/>}
   </svg>
   <span style={{left:view.x+point.x*view.zoom,top:view.y+point.y*view.zoom}}>{flow?'插入':'放入'} {parent?.name||'页面'}</span>
 </div>;
});
