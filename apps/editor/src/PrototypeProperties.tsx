import {PrototypeMotion} from './PrototypeMotion';
import {useMemo,useState} from 'react';
import {validScrollTarget,validTextLink} from '@design/document';
import {prototypeDestinations,prototypeScrollExtent} from '../../../packages/editor-core/src/prototype-scroll';
import {selectedBoard} from '../../../packages/editor-core/src/handoff';
import {resolveVariable,prototypeFrames,type DesignDocument,type DesignNode,type PrototypeInteraction,type PrototypeTrigger} from '@design/document';
import type {DesignerCommands} from '@design/editor-core';
import styles from './designer.module.css';
const triggers:Record<PrototypeTrigger,string>={click:'点击',hover:'移入',mouseLeave:'移出',dragLeft:'向左滑动',dragRight:'向右滑动',dragUp:'向上滑动',dragDown:'向下滑动',afterDelay:'延时',change:'值变化',submit:'表单提交'};
function ScrollHint({doc,board,target,margin}:{doc:DesignDocument;board:string;target:string;margin?:number}){
 const hint=useMemo(()=>{
   const destinations=prototypeDestinations(doc,board,target,margin);
   if(!destinations.size)return '请检查目标是否可见、是否固定，并为父画板设置滚动方向。';
   for(const p of destinations.values())if(p.x||p.y)return '预览时会避开固定导航，滚动距离受内容边界限制。';
   for(const id of destinations.keys()){
     const extent=prototypeScrollExtent(doc,id),direction=doc.nodes[id].prototypeScroll;
     if(direction!=='vertical'&&extent.x>0||direction!=='horizontal'&&extent.y>0)
       return '目标在滚动起点，从顶部预览时不会移动。';
   }
   return '当前方向没有可滚动空间。请将内容延伸到画板外，或调整画板滚动方向。';
 },[doc,board,target,margin]);
 return <p className={styles.help} role="status">{hint}</p>;
}
export function PrototypeProperties({doc,node,commands,run,locate}:{doc:DesignDocument;node:DesignNode;commands:DesignerCommands;run:(task:()=>void)=>void;locate:(id:string)=>void}){
 const frames=prototypeFrames(doc),isFrame=frames.some(f=>f.id===node.id),items=node.interactions||[],vars=Object.entries(doc.variables?.items||{}),available=(Object.keys(triggers) as PrototypeTrigger[]).filter(t=>(t!=='afterDelay'||isFrame)&&!items.some(a=>a.trigger===t));
 const [link,setLink]=useState<{id:string;index:number;value:string}>();
 const board=selectedBoard(doc,[node.id]);
 const targets=useMemo(()=>{
  if(!items.length)return [];
  if(!board)return [];
  const result:{id:string;label:string}[]=[];
  function add(key:string,path:string){
    const t=doc.nodes[key];
    if(!t.visible)return;
    const fullPath=path?path+' / '+t.name:t.name;
    if(key!==node.id&&validScrollTarget(doc,node.id,key))result.push({id:key,label:fullPath+' · Y '+Math.round(t.y)});
    t.children.forEach(child=>add(child,fullPath));
  }
  doc.nodes[board].children.forEach(id=>add(id,''));
  return result;
 },[doc,node.id,items.length,board]);
 const initialValue=(id:string)=>resolveVariable(doc,id,node.id);
 const update=(i:number,patch:Partial<PrototypeInteraction>)=>run(()=>commands.interactions(node.id,items.map((a,j)=>{
  if(i!==j)return a;const value={...a,...patch};
  for(const key of ['condition','assignment','elseTargetId','easing'] as const)if(value[key]===undefined)delete value[key];
  if(value.action!=='openUrl')delete value.url;
  if(value.action!=='scrollTo')delete value.scrollMargin;
  if(['back','closeOverlay','setVariable','openUrl'].includes(value.action))delete value.targetId;
  else if(value.action==='scrollTo')value.targetId=targets.some(t=>t.id===value.targetId)?value.targetId:targets[0]?.id;
  else if(!frames.some(t=>t.id===value.targetId))value.targetId=frames[0]?.id;
  if(value.action==='setVariable'&&!value.assignment&&vars[0])value.assignment={variableId:vars[0][0],value:initialValue(vars[0][0])};return value;
 })));
 const variableInput=(a:PrototypeInteraction,i:number,field:'condition'|'assignment')=>{const v=a[field]!;return <><label className={styles.selectField}>变量<select aria-label={field==='condition'?'条件变量':'赋值变量'} value={v.variableId} onChange={e=>update(i,{[field]:{...v,variableId:e.target.value,value:initialValue(e.target.value),...(field==='condition'?{operator:'eq'}:{})}})}>{vars.map(([id,v])=><option key={id} value={id}>{v.name}</option>)}</select></label><label className={styles.selectField}>值{doc.variables?.items[v.variableId]?.type==='boolean'?<select aria-label={field==='condition'?'条件值':'赋值内容'} value={String(v.value)} onChange={e=>update(i,{[field]:{...v,value:e.target.value==='true'}})}><option value="true">true</option><option value="false">false</option></select>:<input aria-label={field==='condition'?'条件值':'赋值内容'} key={v.variableId+':'+v.value} type={doc.variables?.items[v.variableId]?.type==='number'?'number':'text'} defaultValue={String(v.value)} onBlur={e=>{const value=doc.variables?.items[v.variableId]?.type==='number'?Number(e.target.value):doc.variables?.items[v.variableId]?.type==='boolean'?e.target.value==='true':e.target.value;if(value!==v.value)update(i,{[field]:{...v,value}});}}/>}</label></>;};
 const position=node.prototypePosition||{mode:'scroll' as const};
 return <section className={styles.propertySection}><h3>交互原型</h3><p className={styles.help}>把选框右侧的蓝色连线点拖到其他画板，可创建或修改点击跳转。按 Esc 取消。</p>{doc.nodes[node.parentId]&&<><label className={styles.selectField}>滚动定位<select aria-label="原型滚动定位" value={position.mode} onChange={e=>run(()=>commands.prototypePosition(node.id,{...position,mode:e.target.value as typeof position.mode}))}><option value="scroll">随内容滚动</option><option value="fixed">固定在可视区域</option><option value="sticky">滚动至顶部后固定</option></select></label>{position.mode==='sticky'&&<label className={styles.selectField}>距顶部<input aria-label="吸顶距离" type="number" min={0} max={100000} value={position.top||0} onChange={e=>run(()=>commands.prototypePosition(node.id,{...position,top:Number(e.target.value)}))}/></label>}</>}{isFrame&&<button disabled={doc.prototype?.startFrameId===node.id} onClick={()=>run(()=>commands.prototypeStart(node.id))}>{doc.prototype?.startFrameId===node.id?'当前起始画板':'设为起始画板'}</button>}{node.type==='frame'&&<label className={styles.selectField}>预览滚动<select aria-label="原型滚动方向" value={node.prototypeScroll||'none'} onChange={e=>run(()=>commands.prototypeScroll(node.id,e.target.value==='none'?undefined:e.target.value as DesignNode['prototypeScroll']))}><option value="none">不滚动</option><option value="vertical">纵向</option><option value="horizontal">横向</option><option value="both">双向</option></select></label>}{items.map((a,i)=><div key={a.trigger} className={styles.prototypeItem}><label className={styles.selectField}><span>触发</span><select aria-label="原型触发" disabled={a.action==='openUrl'||link?.index===i&&link.id===node.id} value={a.trigger} onChange={e=>update(i,{trigger:e.target.value as PrototypeTrigger})}>{[a.trigger,...available].map(t=><option key={t} value={t}>{triggers[t]}</option>)}</select></label>{a.trigger==='afterDelay'&&<label className={styles.selectField}>延时毫秒<input aria-label="原型延时" type="number" min={100} max={60000} value={a.delay} onChange={e=>update(i,{delay:Number(e.target.value)})}/></label>}<label className={styles.selectField}><span>动作</span><select aria-label="原型动作" value={link?.id===node.id&&link.index===i?'openUrl':a.action} onChange={e=>{
   const action=e.target.value as PrototypeInteraction['action'];
   if(action==='openUrl'){setLink({index:i,id:node.id,value:a.url||''});return;}
   setLink(undefined);update(i,{action,...(action==='scrollTo'?{transition:'instant' as const}:{})});
 }}><option value="navigate">跳转画板</option><option value="scrollTo" disabled={!targets.length}>滚动到</option><option value="openUrl" disabled={a.trigger!=='click'}>打开链接</option><option value="back">返回</option><option value="overlay">打开弹层</option><option value="closeOverlay">关闭顶层弹层</option><option value="setVariable" disabled={!vars.length}>设置变量</option></select></label>{(link?.id===node.id&&link.index===i||a.action==='openUrl')?<WebAddress key={node.id+i+(a.url||'')} value={a.url||''} save={url=>{update(i,{action:'openUrl',url,transition:'instant'});setLink(undefined);}} cancel={()=>setLink(undefined)}/>:a.action==='scrollTo'?<>
 <div className={styles.selectField}><span>目标图层</span>
   {a.targetId&&board&&<button type="button" onClick={()=>locate(a.targetId!)}>定位目标图层</button>}
 </div>
 <select className={styles.scrollTarget} aria-label="滚动目标图层" title={targets.find(t=>t.id===a.targetId)?.label} value={a.targetId} onChange={e=>update(i,{targetId:e.target.value})}>
   {targets.map(t=><option key={t.id} value={t.id}>{t.label}</option>)}
 </select>
 <label className={styles.selectField}>额外间距<input type="number" min={0} max={10000} aria-label="滚动额外间距" value={a.scrollMargin||0} onChange={e=>update(i,{scrollMargin:Math.min(10000,Math.max(0,Math.round(Number(e.target.value))))})}/></label>
 {a.targetId&&board&&<ScrollHint doc={doc} board={board} target={a.targetId} margin={a.scrollMargin}/>} </>:<>{['navigate','overlay'].includes(a.action)&&<label className={styles.selectField}><span>目标画板</span><select aria-label="原型目标" value={a.targetId} onChange={e=>update(i,{targetId:e.target.value})}>{frames.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label>}<label className={styles.selectField}><span>过渡</span><select aria-label="原型过渡" value={a.transition} onChange={e=>update(i,{transition:e.target.value as PrototypeInteraction['transition']})}><option value="instant">即时</option><option value="fade">淡入</option><option value="slide">滑入</option><option value="push">推进</option><option value="zoom">缩放</option><option value="smart">智能动画（同名图层）</option></select></label><PrototypeMotion action={a} change={patch=>update(i,patch)}/>{a.transition!=='instant'&&<label className={styles.selectField}><span>动画毫秒</span><input aria-label="原型动画时长" type="number" min={0} max={2000} value={a.duration} onChange={e=>update(i,{duration:Number(e.target.value)})}/></label>}
 </>}
 <label className={styles.checkField}><input type="checkbox" disabled={!vars.length} checked={!!a.condition} onChange={e=>update(i,{condition:e.target.checked?{variableId:vars[0][0],value:initialValue(vars[0][0]),operator:'eq'}:undefined,...(!e.target.checked?{elseTargetId:undefined}:{})})}/>满足变量条件时执行</label>{a.condition&&<>{variableInput(a,i,'condition')}<label className={styles.selectField}>比较<select aria-label="条件比较" value={a.condition.operator} onChange={e=>update(i,{condition:{...a.condition!,operator:e.target.value as NonNullable<PrototypeInteraction['condition']>['operator']}})}>{(['eq','neq',...(typeof a.condition.value==='number'?['gt','gte','lt','lte']:[])] as const).map((op,j)=><option key={op} value={op}>{['等于','不等于','大于','大于等于','小于','小于等于'][j]}</option>)}</select></label><label className={styles.selectField}>否则跳转<select aria-label="条件不满足时跳转" value={a.elseTargetId||''} onChange={e=>update(i,{elseTargetId:e.target.value||undefined})}><option value="">保持当前画面</option>{frames.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label></>}
 <label className={styles.checkField}><input type="checkbox" disabled={!vars.length||a.action==='setVariable'} checked={!!a.assignment} onChange={e=>update(i,{assignment:e.target.checked?{variableId:vars[0][0],value:initialValue(vars[0][0])}:undefined})}/>同时设置变量</label>{a.assignment&&variableInput(a,i,'assignment')}<button onClick={()=>run(()=>commands.interactions(node.id,items.filter((_,j)=>i!==j)))}>删除交互</button></div>)}<button disabled={!frames.length||!available.length} onClick={()=>run(()=>commands.interactions(node.id,[...items,{trigger:available[0],delay:1000,action:'navigate',targetId:frames.find(f=>f.id!==selectedBoard(doc,[node.id]))?.id||frames[0]?.id,transition:'fade',duration:250}]))}>＋ 添加交互</button><p className={styles.help}>滚动需要子图层超出画板边界。变量从当前主题初始值开始，重新开始预览会重置。</p></section>;
}
function WebAddress({value,save,cancel}:{value:string;save:(url:string)=>void;cancel:()=>void}){
 const [input,change]=useState(value);
 const url=input.trim(),valid=validTextLink(url);
 return <div><input style={{width:'100%',minWidth:0,boxSizing:'border-box'}} aria-label="原型链接地址" type="url" value={input} placeholder="https://" maxLength={2048} onChange={e=>change(e.target.value)} onKeyDown={e=>{
  if(e.key==='Enter'&&valid){e.preventDefault();save(url);}
  if(e.key==='Escape'){change(value);cancel();}
 }}/>
 {input&&!valid&&<p role="alert">请填写完整的 HTTP 或 HTTPS 网页地址</p>}
 <div className={styles.buttonRow}><button disabled={!valid||value===url} onClick={()=>save(url)}>应用链接</button>
 <button onClick={()=>{change(value);cancel();}}>取消</button></div></div>;
}
