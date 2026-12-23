import {useRef,useState,type PointerEvent} from 'react';
import {motionCurve,type PrototypeInteraction} from '@design/document';
import {Field} from './controls';
import styles from './designer.module.css';

type Curve=NonNullable<PrototypeInteraction['bezier']>;
function CurveEditor({value,commit}:{value:Curve;commit:(curve:Curve)=>void}){
 const [draft,setDraft]=useState<Curve>();
 const active=useRef<{id:number;index:number;scale:number;next:Curve}>();
 const [x1,y1,x2,y2]=draft??value;
 const scale=active.current?.scale??Math.min(62,45/Math.max(.5,Math.abs(y1-.5),Math.abs(y2-.5)));
 const x=(v:number)=>13+v*172,y=(v:number)=>57+(.5-v)*scale;
 function move(e:PointerEvent<SVGSVGElement>){
   const d=active.current,m=e.currentTarget.getScreenCTM();
   if(!d||e.pointerId!==d.id||!m)return;
   const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(m.inverse());
   const next:Curve=[...value];
   next[d.index]=Math.min(1,Math.max(0,Math.round(100*(p.x-13)/172)/100));
   next[d.index+1]=Math.min(3,Math.max(-2,Math.round(100*(.5+(57-p.y)/d.scale))/100));
   d.next=next;setDraft(next);
 }
 function cancel(){active.current=undefined;setDraft(undefined);}
 return <svg role="img" aria-label="缓动曲线" viewBox="0 0 198 114" width="100%" height={114}
   style={{touchAction:'none',background:'#f5f6f8',borderRadius:6}}
   onPointerMove={move} onLostPointerCapture={cancel} onPointerCancel={cancel}
   onPointerUp={e=>{
     const d=active.current;
     if(!d||e.pointerId!==d.id)return;
     cancel();if(d.next.some((v,i)=>v!==value[i]))commit(d.next);
   }}>
   <path d={`M13 ${y(0)}H185M13 ${y(1)}H185M13 ${y(0)}L185 ${y(1)}`} stroke="#c7ccda" strokeDasharray="3 3"/>
   <path d={`M13 ${y(0)}L${x(x1)} ${y(y1)}M185 ${y(1)}L${x(x2)} ${y(y2)}`} stroke="#91a8df"/>
   <path d={`M13 ${y(0)}C${x(x1)} ${y(y1)},${x(x2)} ${y(y2)},185 ${y(1)}`} stroke="#3567f6" strokeWidth={2} fill="none"/>
   {[[x1,y1],[x2,y2]].map(([a,b],i)=><circle key={i} data-handle={i} cx={x(a)} cy={y(b)} r={5}
     fill="white" stroke="#3567f6" strokeWidth={2} style={{cursor:'grab'}}
     onPointerDown={e=>{
       if(e.button!==0||active.current)return;
       e.preventDefault();e.currentTarget.ownerSVGElement!.setPointerCapture(e.pointerId);
       active.current={id:e.pointerId,index:i*2,scale,next:value};
     }}><title>{a+', '+b}</title></circle>)}
 </svg>;
}

export function PrototypeMotion({action,change}:{action:PrototypeInteraction;change:(patch:Partial<PrototypeInteraction>)=>void}){
 if(action.transition==='instant')return null;
 const curve=motionCurve(action);
 return <>
   {(action.transition==='push'||action.transition==='slide')&&
     <label className={styles.selectField}><span>运动方向</span>
       <select aria-label="原型运动方向" value={action.direction||'left'} onChange={e=>change({direction:e.target.value as PrototypeInteraction['direction']})}>
         <option value="left">向左</option><option value="right">向右</option><option value="up">向上</option><option value="down">向下</option>
       </select>
     </label>}
   <label className={styles.selectField}><span>缓动</span>
     <select aria-label="原型缓动" value={action.easing??''} onChange={e=>{
       const easing=(e.target.value||undefined) as PrototypeInteraction['easing'];
       change({easing,...(easing==='custom'&&!action.bezier?{bezier:curve}:{})});
     }}>
       <option value="">默认</option><option value="linear">线性</option><option value="ease-in">缓入</option>
       <option value="ease-out">缓出</option><option value="ease-in-out">缓入缓出</option><option value="spring">回弹</option>
       <option value="custom">自定义贝塞尔</option>
     </select>
   </label>
   {action.easing==='custom'&&<>
     <CurveEditor value={curve} commit={bezier=>change({bezier})}/>
     <div className={styles.fieldGrid}>
       {curve.map((v,i)=><Field key={i} displayLabel={['X1','Y1','X2','Y2'][i]} label={'曲线 '+['X1','Y1','X2','Y2'][i]} value={v} min={i%2?-2:0} max={i%2?3:1} step={.01} onChange={value=>{
         const bezier:typeof curve=[...curve];bezier[i]=value;change({bezier});
       }}/>)}
     </div>
   </>}
   <Field label="动画延迟 (ms)" displayLabel="延迟" value={action.motionDelay||0} min={0} max={5000} step={10} onChange={v=>change({motionDelay:Math.round(v)})}/>
 </>;
}
