import {PreviewImageURLs} from '../../../packages/shared-ui/src/decoded-images';
import {prototypeBoard} from '../../../packages/editor-core/src/prototype-scroll';
import {PrototypeScene,type PrototypeSnapshot} from './PrototypeScene';
import {prototypeWidgetStep,widgetForm,widgetFormFields,widgetValidation,widgetValue,type VariableLiteral} from '@design/document';
import {useEffect,useMemo,useRef,useState} from 'react';
import {assertDocument,triggerInteraction,initialPrototypeState,overlayStack,prototypeFrames,prototypeStep,prototypeScene,compilePrototypeMorph,motionCurve,motionProgress,materializeVariables,type DesignDocument,type PrototypeInteraction,type PrototypeTrigger} from '@design/document';
import {prototypeDestinations} from '../../../packages/editor-core/src/prototype-scroll';
import {validTextLink} from '@design/document';
import {resolveLayout} from '@design/editor-core';
import {createDesignerRenderer} from '@design/renderer-konva';
import {Modal} from './Modal';
import styles from './prototype.module.css';
type Images={load:(id:string)=>Promise<HTMLImageElement>};
type Transition={motion?:PrototypeInteraction;kind:string;duration:number;nonce:number;from?:string;target?:string;scroll?:PrototypeInteraction};
type PositionMap=Map<string,{x:number;y:number}>;
function motionProps(t:Transition,frame:string,leaving=false){
 if(!t.duration||t.kind==='instant'||t.kind==='smart'||(!leaving&&t.target!==frame))return {};
 const [x,y]=({left:[100,0],right:[-100,0],up:[0,100],down:[0,-100]})[t.motion?.direction??'left'];
 return {
   className:styles[leaving?'outgoing':t.kind],
   style:{animationDuration:t.duration+'ms',animationDelay:(t.motion?.motionDelay??0)+'ms',
     animationTimingFunction:'cubic-bezier('+motionCurve(t.motion??{}).join(',')+')',
     '--move-x':x+'%','--move-y':y+'%'}
 };
}
function PrototypeCanvas({scene,frame,images,offsets,transition,activate,hover,widgetChange,widgetButton,errors,interactive,hints}:{hints:boolean;offsets?:PositionMap;interactive:boolean;scene:DesignDocument;frame:string;images:Images;transition:Transition;activate:(id:string,trigger:PrototypeTrigger)=>void;hover:(id?:string)=>void;widgetChange:(id:string,value:VariableLiteral)=>void;widgetButton:(id:string)=>void;errors:Record<string,string>}){
 const sources=useMemo(()=>new PreviewImageURLs(),[images]);
 useEffect(()=>()=>sources.dispose(),[sources]);
 const renderer=useRef<ReturnType<typeof createDesignerRenderer>>(),renderedFrame=useRef('');
 const element=useRef<HTMLDivElement>(null),callback=useRef(activate),hoverCallback=useRef(hover),[error,setError]=useState(''),[snapshot,setSnapshot]=useState<PrototypeSnapshot & {releaseUnused:()=>void}>(),snapshotFrame=useRef(0);const syncWidgets=()=>{if(!snapshotFrame.current)snapshotFrame.current=requestAnimationFrame(()=>{snapshotFrame.current=0;const releaseUnused=sources.beginSnapshot();const next=renderer.current?.prototypeSnapshot(sources.source);if(next)setSnapshot({...next,releaseUnused});});};callback.current=activate;hoverCallback.current=hover;
 useEffect(()=>snapshot?.releaseUnused(),[snapshot]);
 useEffect(()=>{const r=createDesignerRenderer(element.current!,{readonly:true,prototype:true,prototypeOffsets:offsets,onActivate:id=>callback.current(id,'click'),onSwipe:(id,trigger)=>callback.current(id,trigger),onHover:id=>hoverCallback.current(id),onSelection:()=>{},onGeometry:()=>{},onScaleGeometry:()=>{},onCreate:()=>{},onTextEdit:()=>{},onViewport:syncWidgets,onPrototypeLayout:syncWidgets,loadImage:images.load,onError:setError});renderer.current=r;return()=>{cancelAnimationFrame(snapshotFrame.current);snapshotFrame.current=0;r.destroy();renderer.current=undefined;};},[images]);

 useEffect(()=>{const n=scene.nodes[frame],r=renderer.current;if(!n||!r)return;const page=scene.pages[0].id;
  const isolate=(doc:DesignDocument)=>prototypeBoard(doc,frame);
  r.render(isolate(scene),page);
  if(interactive&&transition.scroll?.targetId&&transition.target===frame){
   const targets=prototypeDestinations(scene,frame,transition.scroll.targetId,transition.scroll.scrollMargin);
   r.scrollPrototype(targets);
   setError(targets.size?'':'目标没有可滚动的父容器，请先设置画板的预览滚动方向');
  }
  syncWidgets();if(renderedFrame.current!==frame){r.fit([frame]);renderedFrame.current=frame;}let request=0;const start=performance.now();let last=0;
  if(transition.target===frame&&transition.kind==='smart'&&transition.from&&transition.duration>0&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
    const sample=compilePrototypeMorph(scene,transition.from,frame,true);
    const curve=motionCurve(transition.motion??{transition:'smart'});
    const begins=start+(transition.motion?.motionDelay??0);
    const tick=(now:number)=>{
      const time=Math.min(1,(now-begins)/transition.duration);
      if(time>=0&&(now-last>=30||time===1)){
        r.render(isolate(time===1?scene:sample(motionProgress(curve,time))),page);
        syncWidgets();last=now;
      }
      if(time<1)request=requestAnimationFrame(tick);
    };
    r.render(isolate(sample(0)),page);request=requestAnimationFrame(tick);
  }
  return()=>{cancelAnimationFrame(request);};
 },[scene,frame,images,transition.nonce]);
 return <div className={styles.canvas} {...(!interactive?{inert:''}:{})} aria-hidden={!interactive||undefined} style={{position:'relative'}}><div className={styles.canvas} tabIndex={-1} ref={element} aria-hidden style={snapshot?{opacity:0}:undefined}></div>{snapshot&&<PrototypeScene hints={hints&&interactive} snapshot={snapshot} change={widgetChange} button={widgetButton} errors={errors} hit={(x,y)=>{const rect=element.current!.getBoundingClientRect();return renderer.current?.prototypeHit({x:x-rect.left,y:y-rect.top});}} forward={event=>{const target=element.current;if(!target)return;const e=event as PointerEvent;if(event instanceof WheelEvent)target.dispatchEvent(new WheelEvent(event.type,event));else if(event instanceof PointerEvent)target.dispatchEvent(new PointerEvent(event.type,{bubbles:true,cancelable:true,clientX:e.clientX,clientY:e.clientY,pointerId:e.pointerId,pointerType:e.pointerType,button:e.button,buttons:e.buttons,ctrlKey:e.ctrlKey,metaKey:e.metaKey,shiftKey:e.shiftKey,altKey:e.altKey}));}}/>}{error&&<p role="alert">{error}</p>}</div>;
}
export function PrototypePreview({scene,images,initial,close}:{scene:DesignDocument;images:Images;initial?:string;close:()=>void}){
 // A scroll frame belongs to exactly one top-level board. Each overlay gets its
 // own map so opening the same board as a dialog cannot move the page behind it.
 const offsets=useRef<PositionMap>(new Map()),[startKey,restart]=useState(0);
 const frames=useMemo(()=>prototypeFrames(scene),[scene]),start=frames.find(n=>n.id===initial)?.id||scene.prototype?.startFrameId||frames[0]?.id;
 const [state,setState]=useState(()=>initialPrototypeState(scene,start)),[transition,setTransition]=useState<Transition>({kind:'instant',duration:0,nonce:0}),[message,setMessage]=useState(''),[formErrors,setFormErrors]=useState<Record<string,string>>({}),autoSteps=useRef(0),hovered=useRef<string>(),stateRef=useRef(state);stateRef.current=state;
 const rendered=useMemo(()=>{try{const result=prototypeScene(scene,state);if(result===scene)return scene;resolveLayout(result);assertDocument(result);return result;}catch{return scene;}},[scene,state.assignments,state.widgetValues]);
 const stack=overlayStack(state),active=stack.at(-1)||state.frame;
 const [expanded,setExpanded]=useState(false),[hints,setHints]=useState(false),[flash,setFlash]=useState(false);
 const flashTimer=useRef<number>();
 useEffect(()=>()=>window.clearTimeout(flashTimer.current),[]);
 function reveal(){
   window.clearTimeout(flashTimer.current);setFlash(true);
   flashTimer.current=window.setTimeout(()=>setFlash(false),800);
 }
 function act(action:PrototypeInteraction,scopeId?:string){
  const previous=stateRef.current;let next;
  let effect:PrototypeInteraction|undefined;
  try{next=prototypeStep(previous,action,scene,scopeId,value=>{effect=value;});const draft=prototypeScene(scene,next);assertDocument(draft);}catch(e){setMessage(e instanceof Error?e.message:'变量更新失败');return;}
  if(effect?.action==='openUrl'&&action.trigger==='click'&&validTextLink(effect.url)){
    window.open(effect.url,'_blank','noopener,noreferrer');
    setMessage('');
  }
  if(effect?.action==='scrollTo'){
    stateRef.current=next;setState(next);
    setTransition(t=>({kind:'instant',duration:0,nonce:t.nonce+1,target:active,scroll:effect}));return;
  }
  if(next===previous){if(action.action==='overlay'&&overlayStack(previous).length>=10)setMessage('最多同时打开 10 层弹窗，请先关闭一层');return;}
  stateRef.current=next;if((overlayStack(next).at(-1)||next.frame)!==(overlayStack(previous).at(-1)||previous.frame))hovered.current=undefined;setMessage('');setTransition(t=>({kind:action.transition,motion:action,duration:action.duration,nonce:t.nonce+1,from:overlayStack(previous).at(-1)||previous.frame,target:overlayStack(next).at(-1)||next.frame}));setState(next);
 }
 const run=(id:string,trigger:PrototypeTrigger)=>{autoSteps.current=0;const action=triggerInteraction(scene,id,active,trigger);if(action)act(action,id);else if(trigger==='click')reveal();};
 const hover=(id?:string)=>{const before=hovered.current;hovered.current=id;const leave=before&&triggerInteraction(scene,before,active,'mouseLeave'),enter=id&&triggerInteraction(scene,id,active,'hover');if(leave&&leave!== (id&&triggerInteraction(scene,id,active,'mouseLeave'))){act(leave,before);return;}if(enter&&enter!==(before&&triggerInteraction(scene,before,active,'hover')))act(enter,id);};
 useEffect(()=>{const action=scene.nodes[active]?.interactions?.find(a=>a.trigger==='afterDelay');if(!action)return;if(autoSteps.current>=100){setMessage('连续延时跳转已暂停，点击重新开始可继续');return;}const timer=setTimeout(()=>{autoSteps.current++;act(action);},action.delay);return()=>clearTimeout(timer);},[scene,active,transition.nonce]);
 useEffect(()=>{if(!frames.some(n=>n.id===state.frame)||stack.some(id=>!frames.some(n=>n.id===id)))setState(initialPrototypeState(scene,start));},[scene,start,state.frame,state.overlay]);
 const reset=(frame=start)=>{offsets.current=new Map();restart(v=>v+1);autoSteps.current=0;hovered.current=undefined;setMessage('');setFormErrors({});const next=initialPrototypeState(scene,frame);stateRef.current=next;setState(next);setTransition(t=>({kind:'instant',duration:0,nonce:t.nonce+1}));};
 const back=()=>act({trigger:'click',delay:1000,action:'back',transition:'fade',duration:180});
 const changeWidget=(id:string,value:VariableLiteral)=>{try{const next=prototypeWidgetStep(scene,stateRef.current,id,value);stateRef.current=next;setState(next);setFormErrors(old=>{const errors={...old};delete errors[id];return errors;});run(id,'change');}catch(e){setMessage((e as Error).message);}};
 const clickWidget=(id:string)=>{const n=scene.nodes[id],w=n?.prototypeWidget;if(!w||w.disabled)return;const current=prototypeScene(scene,stateRef.current),form=widgetForm(current,id);if(w.buttonAction==='submit'&&form){const errors:Record<string,string>={};for(const field of widgetFormFields(current,form.id)){let visible=true,p=current.nodes[field.id];while(p){visible&&=p.visible&&p.opacity>0;p=current.nodes[p.parentId];}if(visible){const error=widgetValidation(field.prototypeWidget!,field.prototypeWidget!.value);if(error)errors[field.id]=error;}}setFormErrors(errors);if(Object.keys(errors).length){setMessage('请先完成表单中的必填项');return;}run(form.id,'submit');setMessage('表单已在预览中提交');}
  if(w.buttonAction==='reset'&&form){let next=stateRef.current;for(const field of widgetFormFields(scene,form.id))next=prototypeWidgetStep(scene,next,field.id,widgetValue(scene,field));stateRef.current=next;setState(next);setFormErrors({});setMessage('');}if(w.buttonAction==='none'||!w.buttonAction||triggerInteraction(scene,id,active,'click'))run(id,'click');};
 const [finishedPush,finishPush]=useState(-1);
 const leaving=transition.kind==='push'&&transition.from&&transition.from!==transition.target&&
   transition.target===state.frame&&!stack.length&&transition.nonce!==finishedPush&&transition.duration>0&&
   !matchMedia('(prefers-reduced-motion: reduce)').matches?transition.from:undefined;
 useEffect(()=>{
   if(!leaving)return;
   const timeout=window.setTimeout(()=>finishPush(transition.nonce),transition.duration+(transition.motion?.motionDelay||0)+60);
   return ()=>clearTimeout(timeout);
 },[leaving,transition]);
 const renderFrame=(id:string,interactive:boolean,overlay=false)=> <PrototypeCanvas hints={hints||flash} offsets={overlay?undefined:offsets.current} interactive={interactive} scene={rendered} frame={id} images={images} transition={transition} activate={(id,trigger)=>{if(interactive)run(id,trigger);}} hover={id=>{if(interactive)hover(id);}} widgetChange={(id,value)=>{if(interactive)changeWidget(id,value);}} widgetButton={id=>{if(interactive)clickWidget(id);}} errors={formErrors}/>;
 return <Modal label="原型预览" expanded={expanded} close={stack.length?back:expanded?()=>setExpanded(false):close}><div className={styles.preview} data-expanded={expanded} onKeyDown={e=>{
    if(e.defaultPrevented||e.metaKey||e.ctrlKey||e.altKey||e.nativeEvent.isComposing||(e.target as Element).closest('input,select,textarea,[contenteditable]'))return;
    if(e.key.toLowerCase()==='r'){e.preventDefault();reset();}
    if(e.key==='Backspace'&&(stack.length||state.history.length)){e.preventDefault();back();}
 }}><header><div><h2>原型预览</h2><p>点击空白处提示热点，按 R 重新开始</p></div><button aria-label="关闭原型预览" onClick={close}>×</button></header>{frames.length?<><nav><button className={styles.expand} aria-pressed={expanded} title={expanded?'退出演示 (Esc)':'在窗口内铺满预览'} onClick={()=>setExpanded(!expanded)}>{expanded?'退出演示':'展开演示'}</button><button title="重新开始 (R)" onClick={()=>reset()}>重新开始</button><button title="返回 (Backspace)" disabled={!state.history.length&&!stack.length} onClick={back}>返回</button><select aria-label="预览画板" value={state.frame} onChange={e=>reset(e.target.value)}>{frames.map(n=><option key={n.id} value={n.id}>{n.name}</option>)}</select><button aria-pressed={hints} className={styles.hints} onClick={()=>{setFlash(false);setHints(!hints);}}>显示热点</button>{scene.variables&&<details><summary>预览变量</summary>{Object.entries(state.variables||{}).map(([id,v])=><div key={id}>{scene.variables?.items[id]?.name}: {String(v)}</div>)}</details>}</nav><div className={styles.stage}>{leaving&&<div key={'out-'+transition.nonce} aria-hidden="true" {...motionProps(transition,leaving,true)}>{renderFrame(leaving,false)}</div>}<div key={startKey+':'+state.frame} {...motionProps(transition,state.frame)}>{renderFrame(state.frame,!stack.length)}</div>{stack.map((id,i)=><div key={i+':'+id} className={styles.overlay} aria-label={'原型弹层 '+(i+1)} style={{padding:16+i*5,pointerEvents:i===stack.length-1?'auto':'none'}}><button className={styles.closeOverlay} aria-label="关闭顶层弹层" disabled={i!==stack.length-1} onClick={()=>act({trigger:'click',delay:1000,action:'closeOverlay',transition:'instant',duration:0})}>×</button><div {...motionProps(transition,id)}>{renderFrame(id,i===stack.length-1,true)}</div></div>)}</div>{message&&<p role="status">{message}</p>}</>:<p>先创建一个顶层画板，再添加交互。</p>}</div></Modal>;
}
