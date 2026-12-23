import {useEffect,useId,useLayoutEffect,useMemo,useRef,useState,type PointerEvent as ReactPointerEvent,type ReactNode} from 'react';
import {effectiveGrids,type DesignDocument,type ReferenceGuide} from '@design/document';
import {canvasDropParent,invert,isLocked,layerAncestors,nodeBounds,transformPoint,worldMatrix,unionBounds,type DesignerCommands,type Point,type Matrix} from '@design/editor-core';
import {aidFrames,gridBands,gridMetrics,guideEndpoints,rulerTicks,guideMeasurements,distanceToSegment,localRulers} from '../../editor-core/src/layout-aids';
import {measureLayers} from '../../editor-core/src/layer-measurement';
import {isShortcutInput} from '../../editor-core/src/shortcuts';
import type {AidVisibility} from './layout-aid-controls';
import styles from './layout-aids.module.css';
type Renderer={project:(point:Point)=>Point;nodeScreenMatrix?:(id:string)=>Matrix|undefined;measurementTarget?:(point:Point)=>string|undefined};
type GuideSelection={ownerId:string;id:string};
type Drag={doc:DesignDocument;pageId:string;pointerId:number;axis:'x'|'y';original?:GuideSelection;rulerOwner?:string;start:Point;point:Point};
export function CanvasAids({doc,pageId,selection,renderer,value,commands,run,onSelectGuide,active=true,hoverMeasure=false,formatDistance}:{hoverMeasure?:boolean;formatDistance?:(value:number)=>string;doc:DesignDocument;pageId:string;selection:string[];renderer?:Renderer;value:AidVisibility;commands?:DesignerCommands;run?:(work:()=>void)=>void;onSelectGuide?:()=>void;active?:boolean}){
 const root=useRef<HTMLDivElement>(null),[size,setSize]=useState({width:1,height:1}),[chosen,setChosen]=useState<GuideSelection>(),[drag,setDrag]=useState<Drag>();
 const dragRef=useRef<Drag>(),dropRef=useRef<(event:MouseEvent)=>void>();
 const [measurePoint,setMeasurePoint]=useState<Point>(),measuring=useRef(false),lastPointer=useRef<Point>();
 const autoMeasure=active&&hoverMeasure&&selection.length===1;
 const lockedPair=active&&hoverMeasure&&selection.length===2;
 useEffect(()=>{
  measuring.current=false;
  setMeasurePoint(undefined);
  if(!active||lockedPair)return;
  let frame=0,buttons=0;
  const update=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{const point=lastPointer.current,box=root.current?.getBoundingClientRect();setMeasurePoint(measuring.current&&buttons===0&&point&&box&&point.x>=box.left&&point.x<=box.right&&point.y>=box.top&&point.y<=box.bottom?{x:point.x-box.left,y:point.y-box.top}:undefined);});};
  const move=(e:PointerEvent)=>{buttons=e.buttons;lastPointer.current={x:e.clientX,y:e.clientY};const previous=measuring.current;measuring.current=(autoMeasure||e.altKey)&&e.buttons===0&&!isShortcutInput(e.target)&&!document.querySelector('[role="dialog"]');if(previous||measuring.current)update();};
  const down=(e:KeyboardEvent)=>{if((e.key==='Alt'||e.altKey)&&!isShortcutInput(e.target)&&!document.querySelector('[role="dialog"]')){measuring.current=true;update();}};
  const stop=()=>{cancelAnimationFrame(frame);measuring.current=false;setMeasurePoint(undefined);};
  const leave=(e:PointerEvent)=>{if(!e.relatedTarget)stop();};
  const up=(e:KeyboardEvent)=>{if(!autoMeasure&&(e.key==='Alt'||!e.altKey))stop();};
  const press=(e:PointerEvent)=>{buttons=e.buttons;cancelAnimationFrame(frame);setMeasurePoint(undefined);};
  const release=(e:PointerEvent)=>{buttons=e.buttons;lastPointer.current={x:e.clientX,y:e.clientY};measuring.current=(autoMeasure||e.altKey)&&!isShortcutInput(e.target)&&!document.querySelector('[role="dialog"]');update();};
  const visibility=()=>{if(document.hidden)stop();};
  const focus=(e:FocusEvent)=>{if(isShortcutInput(e.target)||document.querySelector('[role="dialog"]'))stop();};
  window.addEventListener('pointerdown',press,true);window.addEventListener('pointerup',release,true);window.addEventListener('pointercancel',stop,true);window.addEventListener('focusin',focus,true);document.addEventListener('visibilitychange',visibility);
  window.addEventListener('pointerout',leave,true);window.addEventListener('pointermove',move,true);window.addEventListener('keydown',down,true);window.addEventListener('keyup',up,true);window.addEventListener('blur',stop);
  return()=>{cancelAnimationFrame(frame);window.removeEventListener('pointerdown',press,true);window.removeEventListener('pointerup',release,true);window.removeEventListener('pointercancel',stop,true);window.removeEventListener('focusin',focus,true);document.removeEventListener('visibilitychange',visibility);window.removeEventListener('pointerout',leave,true);window.removeEventListener('pointermove',move,true);window.removeEventListener('keydown',down,true);window.removeEventListener('keyup',up,true);window.removeEventListener('blur',stop);};
 },[autoMeasure,lockedPair,active,pageId]);
 const changeDrag=(next:Drag|undefined)=>{dragRef.current=next;setDrag(next);};
 const prefix=useId().replaceAll(':',''),frames=useMemo(()=>aidFrames(doc,pageId),[doc,pageId]),current=useRef({doc,pageId,commands,run,value,active,chosen});current.current={doc,pageId,commands,run,value,active,chosen};
 const origin=renderer?.project({x:0,y:0})||{x:0,y:0},scale=renderer?(renderer.project({x:1,y:0}).x-origin.x):1;
 const project=(p:Point)=>({x:origin.x+p.x*scale,y:origin.y+p.y*scale});
 const view={x:-origin.x/scale,y:-origin.y/scale,width:size.width/scale,height:size.height/scale};
 const owner=(id:string)=>doc.nodes[id]||doc.pages.find(p=>p.id===id);
 const matrix=(id:string):Matrix=>renderer?.nodeScreenMatrix?.(id)||(()=>{const m=worldMatrix(doc,id);return [m[0]*scale,m[1]*scale,m[2]*scale,m[3]*scale,origin.x+m[4]*scale,origin.y+m[5]*scale];})();
 const exec=(work:()=>void)=>run?run(work):work();
 const cancel=()=>{const d=dragRef.current;changeDrag(undefined);if(d&&root.current?.hasPointerCapture(d.pointerId))root.current.releasePointerCapture(d.pointerId);};
 useLayoutEffect(()=>{const el=root.current!;const observer=new ResizeObserver(()=>setSize({width:el.clientWidth,height:el.clientHeight}));observer.observe(el);return()=>observer.disconnect();},[]);
 useEffect(()=>{setChosen(undefined);cancel();},[pageId]);
 useEffect(()=>{if(drag&&(drag.doc!==doc||!active||!value.guides||value.locked))cancel();},[doc,active,value.guides,value.locked]);
 useEffect(()=>{const clear=(e:Event)=>{if(!root.current?.contains(e.target as Node))setChosen(undefined);};const blur=()=>{changeDrag(undefined);};window.addEventListener('pointerdown',clear);window.addEventListener('blur',blur);return()=>{window.removeEventListener('pointerdown',clear);window.removeEventListener('blur',blur);};},[]);
 useEffect(()=>{const key=(e:KeyboardEvent)=>{
  const c=current.current;if(e.defaultPrevented||e.isComposing||!c.chosen||!c.active||!c.value.guides||c.value.locked||!c.commands||isShortcutInput(e.target)||document.querySelector('[role="dialog"]'))return;
  const {ownerId,id}=c.chosen,g=(c.doc.nodes[ownerId]||c.doc.pages.find(p=>p.id===ownerId))?.guides?.find(g=>g.id===id);if(!g)return;
  if(!['Escape','Backspace','Delete','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
  e.preventDefault();e.stopImmediatePropagation();const commit=(work:()=>void)=>c.run?c.run(work):work();
  if(e.key==='Escape'){setChosen(undefined);changeDrag(undefined);return;}
  if(e.key==='Delete'||e.key==='Backspace'){commit(()=>c.commands!.removeGuide(ownerId,id));setChosen(undefined);return;}
  if(g.axis==='x'&&!['ArrowLeft','ArrowRight'].includes(e.key)||g.axis==='y'&&!['ArrowUp','ArrowDown'].includes(e.key))return;
  const position=g.position+(['ArrowLeft','ArrowUp'].includes(e.key)?-1:1)*(e.shiftKey?10:1);
  commit(()=>c.commands!.updateGuide(ownerId,id,position));
 };window.addEventListener('keydown',key,true);return()=>window.removeEventListener('keydown',key,true);},[]);
 const pointer=(e:{clientX:number;clientY:number})=>{const b=root.current!.getBoundingClientRect();return {x:e.clientX-b.left,y:e.clientY-b.top};};
 function begin(e:ReactPointerEvent,axis:'x'|'y',original?:GuideSelection){
  if(e.altKey){e.preventDefault();e.stopPropagation();return;}
  if(!commands||!active||value.locked||!value.guides||e.button!==0||original&&isLocked(doc,original.ownerId))return;
  e.preventDefault();e.stopPropagation();root.current!.focus({preventScroll:true});root.current!.setPointerCapture(e.pointerId);onSelectGuide?.();setChosen(original);const point=pointer(e);changeDrag({doc,pageId,pointerId:e.pointerId,axis,original,rulerOwner:original?undefined:frameId,start:point,point});
 }
 function location(d:Drag){
  const world={x:(d.point.x-origin.x)/scale,y:(d.point.y-origin.y)/scale};let id=d.original?.ownerId||d.rulerOwner;
  if(!id){id=canvasDropParent(doc,pageId,[],world);while(id&&doc.nodes[id]?.type!=='frame')id=doc.nodes[id]?.parentId;id=id&&doc.nodes[id]?id:pageId;}
  const inverse=invert(worldMatrix(doc,id)),local=transformPoint(inverse,world);
  const existing=d.original?owner(id)?.guides?.find(g=>g.id===d.original!.id):undefined;
  // Preserve the grab offset: clicking the hit area must not move a guide.
  const start=transformPoint(inverse,{x:(d.start.x-origin.x)/scale,y:(d.start.y-origin.y)/scale});
  const moved=Math.hypot(d.point.x-d.start.x,d.point.y-d.start.y)>=3;
  const position=existing?(moved?Math.round(existing.position+local[d.axis]-start[d.axis]):existing.position):Math.round(local[d.axis]);
  return {ownerId:id,guide:{id:d.original?.id||'preview',axis:d.axis,position} satisfies ReferenceGuide};
 }
 const preview=drag?location(drag):undefined;
 function drop(e:MouseEvent){
  const live=dragRef.current;if(!live||e instanceof PointerEvent&&live.pointerId!==e.pointerId)return;const d={...live,point:pointer(e)};cancel();
  if(!commands||live.doc!==doc||live.pageId!==pageId)return;
  if(d.original&&Math.hypot(d.point.x-d.start.x,d.point.y-d.start.y)<3)return;
  const outside=d.point.x<(value.rulers?22:0)||d.point.y<(value.rulers?22:0)||d.point.x>size.width||d.point.y>size.height;
  const target=location(d),n=doc.nodes[target.ownerId],beyondFrame=!!n&&(target.guide.position<0||target.guide.position>(d.axis==='x'?n.width:n.height));
  if(outside||beyondFrame){if(d.original)exec(()=>commands.removeGuide(d.original!.ownerId,d.original!.id));setChosen(undefined);return;}
  exec(()=>{if(d.original)commands.updateGuide(target.ownerId,d.original.id,target.guide.position);else{const id=commands.addGuide(target.ownerId,d.axis,target.guide.position);setChosen({ownerId:target.ownerId,id});}});
 }
 dropRef.current=drop;
 useEffect(()=>{const up=(e:MouseEvent)=>dropRef.current?.(e),stop=()=>cancel();window.addEventListener('pointerup',up,true);window.addEventListener('mouseup',up,true);window.addEventListener('pointercancel',stop,true);return()=>{window.removeEventListener('pointerup',up,true);window.removeEventListener('mouseup',up,true);window.removeEventListener('pointercancel',stop,true);};},[]);
 const polygon=(id:string)=>{const n=doc.nodes[id],m=matrix(id);return [{x:0,y:0},{x:n.width,y:0},{x:n.width,y:n.height},{x:0,y:n.height}].map(p=>{const q=transformPoint(m,p);return `${q.x},${q.y}`;}).join(' ');};
 const clip=(id:string,content:ReactNode)=>[...layerAncestors(doc,id),id].filter(key=>doc.nodes[key].clipContent||key===id).reduceRight<ReactNode>((child,key)=><g clipPath={`url(#${prefix}-clip-${key})`}>{child}</g>,content);
 const visibleFrames=frames.filter(id=>{const b=nodeBounds(doc.nodes[id],worldMatrix(doc,id));return b.x+b.width>=view.x&&b.y+b.height>=view.y&&b.x<=view.x+view.width&&b.y<=view.y+view.height;});
 const clipIds=new Set(visibleFrames.flatMap(id=>[...layerAncestors(doc,id),id]));
 const guides=[...(doc.pages.find(p=>p.id===pageId)?.guides||[]).map(guide=>({ownerId:pageId,guide})),...visibleFrames.flatMap(id=>(doc.nodes[id].guides||[]).map(guide=>({ownerId:id,guide})))];
 const hovered=measurePoint&&!lockedPair&&active&&value.guides&&!drag&&selection.length?guides.map(g=>{
  const ends=guideEndpoints(doc,g.ownerId,g.guide,view).map(project);
  const clipped=[...layerAncestors(doc,g.ownerId),g.ownerId].filter(id=>doc.nodes[id]&&(doc.nodes[id].clipContent||id===g.ownerId)).some(id=>{const p=transformPoint(invert(matrix(id)),measurePoint),n=doc.nodes[id];return p.x<0||p.y<0||p.x>n.width||p.y>n.height;});
  return {...g,distance:clipped?Infinity:distanceToSegment(measurePoint,ends[0],ends[1])};
 }).filter(g=>g.distance<=6).sort((a,b)=>a.distance-b.distance)[0]:undefined;
 const targetId=lockedPair?selection[1]:measurePoint&&active&&!drag&&!hovered?renderer?.measurementTarget?.(measurePoint):undefined;
 const layerMeasurement=targetId?measureLayers(doc,lockedPair?[selection[0]]:selection,targetId):undefined;
 const measurements=hovered?guideMeasurements(doc,hovered.ownerId,hovered.guide,selection):layerMeasurement?.lines||[];
 const measurementText=(v:number)=>formatDistance?formatDistance(v):Number(v.toFixed(2))+' px';
 const measurementLabel=hovered?'参考线测距':'图层测距'+(targetId?' · '+doc.nodes[targetId].name:'');
 function line(ownerId:string,guide:ReferenceGuide,temporary=false){
  let a:Point,b:Point;const n=doc.nodes[ownerId];if(n){const m=matrix(ownerId);a=transformPoint(m,guide.axis==='x'?{x:guide.position,y:0}:{x:0,y:guide.position});b=transformPoint(m,guide.axis==='x'?{x:guide.position,y:n.height}:{x:n.width,y:guide.position});}else{[a,b]=guideEndpoints(doc,ownerId,guide,view).map(project);}
  const selected=temporary||chosen?.ownerId===ownerId&&chosen?.id===guide.id||hovered?.ownerId===ownerId&&hovered.guide.id===guide.id,interactive=commands&&active&&!value.locked&&!isLocked(doc,ownerId)&&!temporary;
  const content=<g><path d={`M${a.x},${a.y}L${b.x},${b.y}`} stroke={selected?'#f17441':'#29a6c5'} strokeWidth={1} strokeDasharray={temporary?'5 4':undefined}/>{interactive&&<rect x={-4} y={0} width={8} height={Math.hypot(b.x-a.x,b.y-a.y)} transform={`translate(${a.x} ${a.y}) rotate(${Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI-90})`} className={styles.guide} fill="transparent" role="button" tabIndex={0} aria-label={`${n?.name||'页面'} ${guide.axis==='x'?'垂直':'水平'}参考线 ${guide.position}`} onFocus={()=>{onSelectGuide?.();setChosen({ownerId,id:guide.id});}} onPointerDown={e=>begin(e,guide.axis,{ownerId,id:guide.id})}/>}</g>;
  return <g key={ownerId+guide.id}>{n&&!temporary?clip(ownerId,content):content}</g>;
 }
 // Use the nearest selected frame, including nested, rotated and mirrored frames.
 const chosenNode=selection.length===1?doc.nodes[selection[0]]:undefined,frameId=chosenNode?[...layerAncestors(doc,chosenNode.id),chosenNode.id].reverse().find(id=>doc.nodes[id].type==='frame'):undefined;
 const selectedBounds=selection.length?unionBounds(selection.filter(id=>doc.nodes[id]).map(id=>nodeBounds(doc.nodes[id],worldMatrix(doc,id)))):undefined;
 const rulers=localRulers(frameId?matrix(frameId):[scale,0,0,scale,origin.x,origin.y]),rulerLabel=frameId?'相对 '+doc.nodes[frameId].name+' · 上方 '+rulers.top.axis.toUpperCase()+' / 左侧 '+rulers.left.axis.toUpperCase():'相对页面原点';
 return <div ref={root} className={styles.overlay} tabIndex={-1} onKeyDown={e=>{if(e.key==='Escape'&&drag){e.preventDefault();e.stopPropagation();cancel();}}} onPointerMove={e=>{const d=dragRef.current;if(d&&e.pointerId===d.pointerId)changeDrag({...d,point:pointer(e)});}} onPointerCancel={cancel}>
 <svg className={styles.drawing} aria-hidden="true"><defs>{[...clipIds].map(id=><clipPath key={id} id={`${prefix}-clip-${id}`}><polygon points={polygon(id)}/></clipPath>)}</defs>{value.grids&&visibleFrames.map(id=>{const n=doc.nodes[id];return <g key={id}>{clip(id,<g transform={`matrix(${matrix(id).join(' ')})`}>{effectiveGrids(doc,n).filter(g=>g.visible).map(g=>g.type==='grid'?(g.size*scale<4?null:<g key={g.id}><defs><pattern id={`${prefix}-grid-${id}-${g.id}`} width={g.size} height={g.size} patternUnits="userSpaceOnUse"><path d={`M${g.size} 0H0V${g.size}`} fill="none" stroke={g.color} strokeWidth={1/scale}/></pattern></defs><rect width={n.width} height={n.height} fill={`url(#${prefix}-grid-${id}-${g.id})`}/></g>):g.count===0?(()=>{const columns=g.type==='columns',m=gridMetrics(g,columns?n.width:n.height),pattern=`${prefix}-auto-${id}-${g.id}`;return <g key={g.id}><defs><pattern id={pattern} x={columns?m.offset:0} y={columns?0:m.offset} width={columns?m.size+g.gutter:n.width||1} height={columns?n.height||1:m.size+g.gutter} patternUnits="userSpaceOnUse"><rect width={columns?m.size:n.width} height={columns?n.height:m.size} fill={g.color}/></pattern></defs><rect x={columns?m.offset:0} y={columns?0:m.offset} width={columns?m.total:n.width} height={columns?n.height:m.total} fill={`url(#${pattern})`}/></g>;})():<g key={g.id} fill={g.color}>{gridBands(g,g.type==='columns'?n.width:n.height).map((band,i)=><rect key={i} x={g.type==='columns'?band.start:0} y={g.type==='rows'?band.start:0} width={g.type==='columns'?band.size:n.width} height={g.type==='rows'?band.size:n.height}/>)}</g>)}</g>)}</g>;})}</svg>
 <svg className={styles.drawing} aria-label="参考线">{value.guides&&guides.filter(g=>!drag?.original||drag.original.ownerId!==g.ownerId||drag.original.id!==g.guide.id).map(g=>line(g.ownerId,g.guide))}{preview&&line(preview.ownerId,preview.guide,true)}</svg>
 {measurements.length>0&&<svg className={styles.drawing} role="img" aria-label={measurementLabel+'：'+measurements.map(m=>measurementText(m.distance).replace(/(\d)([a-z])/i,'$1 $2')).join('，')}>{layerMeasurement&&<polygon points={layerMeasurement.target.map(project).map(p=>p.x+','+p.y).join(' ')} fill="none" stroke="#ef5b43" strokeWidth={1}/>} {layerMeasurement?.lines.flatMap((line,i)=>(line.extensions||[]).map((e,j)=>{const a=project(e.from),b=project(e.to);return <path key={i+'-'+j} d={`M${a.x},${a.y}L${b.x},${b.y}`} stroke="#ef5b43" strokeWidth={1} strokeDasharray="3 3"/>;}))}{measurements.map((m,i)=>{const a=project(m.from),b=project(m.to),angle=Math.atan2(b.y-a.y,b.x-a.x),dx=Math.sin(angle)*4,dy=-Math.cos(angle)*4,cx=(a.x+b.x)/2,cy=(a.y+b.y)/2,label=measurementText(m.distance),width=label.length*7+10;return <g key={i}><path d={`M${a.x},${a.y}L${b.x},${b.y}M${a.x-dx},${a.y-dy}L${a.x+dx},${a.y+dy}M${b.x-dx},${b.y-dy}L${b.x+dx},${b.y+dy}`} fill="none" stroke="#ef5b43" strokeWidth={1}/><rect x={cx-width/2} y={cy-23} width={width} height={18} rx={3} fill="#ef5b43"/><text x={cx} y={cy-10} textAnchor="middle" fill="white" fontSize={11}>{label}</text></g>;})}</svg>}
 {value.rulers&&<><div className={styles.corner} title={rulerLabel} data-ruler-owner={frameId||pageId}>px</div><svg className={`${styles.ruler} ${styles.topRuler}`} aria-label={commands?"水平标尺，拖出垂直参考线":"水平标尺"} data-axis={rulers.top.axis} onPointerDown={e=>begin(e,rulers.top.axis)}>{selectedBounds&&<rect x={project(selectedBounds).x-22} y={0} width={selectedBounds.width*scale} height={22} fill="#3567f61c"/>}{rulerTicks(rulers.top.origin,rulers.top.scale,size.width-22).map(t=><g key={t.value} transform={`translate(${t.position},0)`}><path d={`M0 22V${t.major?13:18}`} stroke="#a5afbc"/>{t.major&&<text x={3} y={11} fill="#7e8a9a" fontSize={9}>{t.value}</text>}</g>)}</svg><svg className={`${styles.ruler} ${styles.leftRuler}`} aria-label={commands?"垂直标尺，拖出水平参考线":"垂直标尺"} data-axis={rulers.left.axis} onPointerDown={e=>begin(e,rulers.left.axis)}>{selectedBounds&&<rect x={0} y={project(selectedBounds).y-22} width={22} height={selectedBounds.height*scale} fill="#3567f61c"/>}{rulerTicks(rulers.left.origin,rulers.left.scale,size.height-22).map(t=><g key={t.value} transform={`translate(0,${t.position})`}><path d={`M22 0H${t.major?13:18}`} stroke="#a5afbc"/>{t.major&&<text x={3} y={-3} fill="#7e8a9a" fontSize={9} transform="rotate(-90 10 0)">{t.value}</text>}</g>)}</svg></>}
 {preview?<div className={styles.tip}>{owner(preview.ownerId)?.name} · {preview.guide.axis.toUpperCase()} {preview.guide.position} px · Esc 取消</div>:chosen&&value.guides&&!value.locked&&commands&&<div className={styles.tip}>方向键微移 · Shift 10 px · Delete 删除 · 拖回标尺删除</div>}
 </div>;
}
