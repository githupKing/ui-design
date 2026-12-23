import {useState} from 'react';
import {ensureVectorNetwork,networkVertices,pathEdges,moveNetworkVertex,connectNetworkVertex,mergeNetworkVertices,splitNetworkEdge,removeNetworkEdge,removeNetworkVertex,fillLayers,type Fill,type DesignNode,type VectorPath} from '@design/document';
import {prepareVectorRegions,type DesignerCommands} from '@design/editor-core';
import {alignVertices,curveVertices,deleteVertices} from '../../../packages/editor-core/src/vertex-selection';
import {InspectorButton} from './InspectorControls';
import ui from './precision.module.css';
import type {PathEditMode,PathEditState,PathConfiguration} from '@design/renderer-konva';
import {Field,ColorField} from './controls';
import styles from './designer.module.css';
export function VectorProperties({node,commands,run,edit,state,configure=()=>{},advanced=true}:{node:DesignNode;commands:DesignerCommands;run:(task:()=>void)=>void;edit:(mode?:PathEditMode)=>void;state?:PathEditState;advanced?:boolean;configure?:(value:PathConfiguration)=>void}){
 const [vertex,setVertex]=useState(''),[target,setTarget]=useState(''),[segment,setSegment]=useState(0);
 const [paintColor,setPaintColor]=useState('#7565EBFF'),[selectedRegion,setSelectedRegion]=useState('');
 const path=ensureVectorNetwork(structuredClone(node.path!)),vertices=networkVertices(path);
 const selection=state?.mode==='select'?state.vertexIds.filter(v=>vertices.has(v)):[];
 const noPoint=state?.mode==='select'&&!selection.length;
 const id=selection.at(-1)||(vertices.has(vertex)?vertex:vertices.keys().next().value!),a=vertices.get(id)!,edges=pathEdges(path),connections=edges.filter(e=>e.from.vertexId===id||e.to.vertexId===id),edge=connections[Math.min(segment,connections.length-1)],other=[...vertices.keys()].filter(v=>v!==id),to=other.includes(target)?target:other[0];
 const change=(fn:(p:VectorPath)=>void)=>run(()=>{const p=structuredClone(path);fn(p);commands.editPath(node.id,p);});
 const handle=edge?.from.vertexId===id?'out':'in';
 const regions=path.regions||[],region=regions.find(r=>r.id===(state?.regionId||selectedRegion))||regions[0];
 const regionFills=(fills:Fill[])=>region&&change(p=>{p.regions!.find(r=>r.id===region.id)!.fills=fills;});
 const aligned=['left','center','right','top','middle','bottom','distributeX','distributeY'] as const;
 const curve=(smooth:boolean)=>change(p=>curveVertices(p,selection.length?selection:[id],smooth));
 return <section className={styles.propertySection}>
 {state?<div className={ui.sectionHeading}><strong>矢量网络</strong><button onClick={()=>configure({exit:true})}>退出编辑模式</button></div>
   :<><h3>矢量网络</h3><button onClick={()=>edit()}>编辑画布锚点</button></>}
 {state?.mode==='select'&&<>
   <div className={styles.alignmentToolbar} role="group" aria-label="锚点对齐">
    {aligned.map((mode,i)=><InspectorButton key={mode} label={'锚点'+['左对齐','水平居中','右对齐','顶部对齐','垂直居中','底部对齐','水平等距','垂直等距'][i]}
      icon={mode} disabled={selection.length<(i<6?2:3)} onClick={()=>run(()=>{
        if(alignVertices(path,selection,mode))commands.editPath(node.id,path);
      })}/>)}
   </div>
   <p className={styles.help} role="status">已选 {selection.length} / {vertices.size} 个锚点</p>
   {selection.length>1&&<div className={styles.buttonRow}>
     <button onClick={()=>curve(false)}>尖角</button><button onClick={()=>curve(true)}>平滑</button>
     <button onClick={()=>run(()=>commands.editPath(node.id,deleteVertices(path,selection,true)))}>删除并修复</button>
   </div>}
 </>}
 {advanced&&<><div className={ui.vectorModes} role="group" aria-label="矢量编辑工具">{([['select','选择 V'],['pen','钢笔 P'],['fill','区域填色 B'],['trim','修剪 X']] as const).map(([mode,title])=><button key={mode} aria-pressed={state?.mode===mode} onClick={()=>edit(mode)}>{title}</button>)}</div>
 {state?.mode==='select'&&<p className={styles.help}>Shift 点选或拖框多选，方向键微调，双击锚点切换尖角与平滑，双击线段插点。Shift + Delete 删除并修复。</p>}
 {state?.mode==='pen'&&<p className={styles.help}>从锚点绘制分支。⌘ / Ctrl 拖动拉出控制柄，Option / Alt 拖动控制柄打断对称。</p>}
 <button onClick={()=>change(p=>Object.assign(p,prepareVectorRegions(p,fillLayers(node.paint))))}>连接交点并识别区域</button>
 {state?.mode==='fill'&&<><ColorField label="填色工具颜色" value={state.color||paintColor} onChange={color=>{setPaintColor(color);configure({color});}}/><label className={styles.checkField}><input aria-label="清除区域填色" type="checkbox" checked={state.erase} onChange={e=>configure({erase:e.target.checked})}/>清除区域填色</label><p className={styles.help}>悬停预览区域，点击或划过填色；Option / Alt 临时清除填色，Delete 清除当前区域。松手提交一次，Esc 取消预览。</p></>}
 {state?.mode==='trim'&&<><label className={styles.checkField}><input aria-label="保留划过线段" type="checkbox" checked={state.keep} onChange={e=>configure({keep:e.target.checked})}/>保留划过线段</label><p className={styles.help}>点击或划过删除相邻交点之间的线段；Option / Alt 临时改为保留划过部分。松手提交一次，Esc 取消，删除最后一段会移除图层，可撤销。</p></>}
 {!!regions.length&&<><h4>区域填充 · {regions.length}</h4><label className={styles.selectField}><span>区域</span><select aria-label="矢量填色区域" value={region?.id||''} onChange={e=>{setSelectedRegion(e.target.value);configure({regionId:e.target.value});}}>{regions.map((r,i)=><option value={r.id} key={r.id}>区域 {i+1}{r.fills.length?'':' · 无填充'}</option>)}</select></label>{region?.fills.map((fill,i)=><details key={i} className={styles.appearanceItem} open><summary>区域填充 {i+1}</summary><label className={styles.selectField}>类型<select aria-label={`区域填充 ${i+1} 类型`} value={fill.type} onChange={e=>{const next:Fill=e.target.value==='solid'?{type:'solid',color:fill.type==='solid'?fill.color:fill.stops[0].color,visible:fill.visible}:e.target.value==='linear'?{type:'linear',angle:90,center:[.5,.5],radius:.5,stops:[{offset:0,color:'#7565EBFF'},{offset:1,color:'#F2B8FFFF'}],visible:fill.visible}:{type:'radial',angle:0,center:[.5,.5],radius:.5,stops:[{offset:0,color:'#7565EBFF'},{offset:1,color:'#F2B8FFFF'}],visible:fill.visible};regionFills(region.fills.map((f,j)=>j===i?next:f));}}><option value="solid">纯色</option><option value="linear">线性渐变</option><option value="radial">径向渐变</option></select></label>{fill.type==='solid'?<ColorField label={`区域 ${regions.indexOf(region)+1} 填充 ${i+1}`} value={fill.color} onChange={color=>regionFills(region.fills.map((f,j)=>j===i?{...fill,color}:f))}/>:<>{fill.type==='linear'&&<Field label={`区域渐变 ${i+1} 角度`} value={fill.angle} onChange={angle=>regionFills(region.fills.map((f,j)=>j===i?{...fill,angle}:f))}/>} {fill.stops.map((stop,k)=><ColorField key={k} label={`区域色标 ${k+1}`} value={stop.color} onChange={color=>regionFills(region.fills.map((f,j)=>j===i?{...fill,stops:fill.stops.map((s,l)=>l===k?{...s,color}:s)}:f))}/>)}</>}<div className={styles.buttonRow}><button onClick={()=>regionFills(region.fills.map((f,j)=>j===i?{...f,visible:!f.visible}:f))}>{fill.visible?'隐藏':'显示'}此填充</button><button onClick={()=>regionFills(region.fills.filter((_,j)=>j!==i))}>删除此填充</button></div></details>)}<div className={styles.buttonRow}><button disabled={!region||region.fills.length>=8} onClick={()=>regionFills([...(region?.fills||[]),{type:'solid',color:state?.color||paintColor,visible:true}])}>添加区域填充</button><button onClick={()=>regionFills([])}>清空此区域</button><button onClick={()=>regionFills(fillLayers(node.paint))}>使用图层填充</button></div><p className={styles.help}>区域填充独立保存，移动锚点会跟随边界；切开区域继承颜色。删除分隔边合并区域后只保留一种填充，可重新选择颜色。</p></>}
 </>}{(!state||state.mode==='select'||state.mode==='pen')&&<><label className={styles.selectField}><span>锚点</span><select aria-label="网络锚点" value={noPoint||selection.length>1?'':id} onChange={e=>{setVertex(e.target.value);setSegment(0);if(state)configure({vertexIds:[e.target.value]});}}>{noPoint&&<option value="" disabled>选择锚点</option>}{selection.length>1&&<option value="" disabled>已选 {selection.length} 个</option>}{[...vertices.keys()].map((v,i)=><option key={v} value={v}>锚点 {i+1}</option>)}</select></label>
 {!noPoint&&selection.length<2&&<><p className={styles.help}>{vertices.size} 个锚点 · {edges.length} 条线段；当前连接 {connections.length} 条线段</p>
 <div className={styles.fieldGrid}>{(['x','y'] as const).map(key=><Field key={key} label={'锚点 '+key.toUpperCase()} value={a[key]} min={-100000} max={100000} step={.1} onChange={value=>change(p=>moveNetworkVertex(p,id,{...a,[key]:value}))}/>)}</div>
 <label className={styles.selectField}><span>连接到</span><select aria-label="目标锚点" value={to||''} onChange={e=>setTarget(e.target.value)}>{other.map(v=><option key={v} value={v}>锚点 {[...vertices.keys()].indexOf(v)+1}</option>)}</select></label>
 <div className={styles.buttonRow}><button disabled={!to} onClick={()=>change(p=>connectNetworkVertex(p,id,to))}>连接锚点</button><button disabled={!to} onClick={()=>change(p=>mergeNetworkVertices(p,id,to))}>合并到目标</button></div>
 <div className={styles.buttonRow}><button onClick={()=>change(p=>removeNetworkVertex(p,id))}>删除锚点</button><button disabled={connections.length!==2} onClick={()=>change(p=>removeNetworkVertex(p,id,true))}>删除并修复</button></div>
 {edge&&<><label className={styles.selectField}><span>相连线段</span><select aria-label="相连线段" value={Math.min(segment,connections.length-1)} onChange={e=>setSegment(Number(e.target.value))}>{connections.map((_,i)=><option key={i} value={i}>线段 {i+1}</option>)}</select></label>
 <div className={styles.fieldGrid}>{(['X','Y'] as const).map(axis=><Field key={axis} label={'控制柄 '+axis} value={(handle==='out'?edge.from:edge.to)[`${handle}${axis}`]} min={-100000} max={100000} step={.1} onChange={value=>change(p=>{const c=p.contours[edge.contour],at=handle==='out'?edge.index:(edge.index+1)%c.anchors.length;c.anchors[at][`${handle}${axis}`]=value;})}/>)}</div>
 <div className={styles.buttonRow}><button onClick={()=>change(p=>splitNetworkEdge(p,edge.contour,edge.index))}>插入中点</button><button onClick={()=>change(p=>removeNetworkEdge(p,edge.contour,edge.index))}>删除线段</button></div></>}
 <div className={styles.buttonRow}><button onClick={()=>curve(false)}>尖角</button><button disabled={connections.length!==2} onClick={()=>curve(true)}>平滑</button></div>
 </>}</>}
 </section>;
}
