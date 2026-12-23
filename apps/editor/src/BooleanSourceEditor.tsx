import {useEffect,useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react';
import {booleanScene,booleanOperand,sameSceneValue,type EditableBoolean,type VectorPath} from '@design/document';
import {DocumentStore,DesignerCommands} from '@design/editor-core';
import {createDesignerRenderer} from '@design/renderer-konva';
import {Modal} from './Modal';
import {VectorProperties} from './VectorProperties';
import {Field} from './controls';
import {vectorTask} from './vector-task';
import styles from './boolean-source.module.css';
import designer from './designer.module.css';

export function BooleanSourceEditor({value,save,close,depth=1}:{value:EditableBoolean;save:(value:EditableBoolean)=>Promise<boolean>;close:()=>void;depth?:number}) {
  const [store]=useState(()=>new DocumentStore(booleanScene(value))),[commands]=useState(()=>new DesignerCommands(store));
  const doc=useSyncExternalStore(store.subscribe,store.getSnapshot),[ids,setIds]=useState<string[]>([doc.pages[0].children[0]]),[operation,setOperation]=useState(value.operation),[error,setError]=useState(''),[nested,setNested]=useState<string>(),[busy,setBusy]=useState(false);
  const canvas=useRef<HTMLDivElement>(null),renderer=useRef<ReturnType<typeof createDesignerRenderer>>(),alive=useRef(true),original=useRef(value),current=useRef(value),pending=useRef(false),node=ids.length===1?doc.nodes[ids[0]]:undefined;
  current.current=value;
  const run=(task:()=>void)=>{try{task();setError('');}catch(e){setError(e instanceof Error?e.message:'源图形修改失败');}};
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  useLayoutEffect(()=>{renderer.current=createDesignerRenderer(canvas.current!,{advancedVectors:false,onSelection:setIds,onGeometry:v=>commands.geometry(v),onDrag:(updates,options)=>commands.drag(updates,options),onScaleGeometry:v=>commands.scaleGeometry(v),onPathEdit:(id,path)=>commands.editPath(id,path),onCreate:()=>{},onTextEdit:()=>{},onViewport:()=>{},loadImage:async()=>{throw new Error('布尔源图形不支持图片');},onError:setError});return()=>renderer.current?.destroy();},[commands]);
  useLayoutEffect(()=>{renderer.current?.render(doc,doc.pages[0].id);},[doc]);
  useEffect(()=>renderer.current?.setSelection(ids),[ids]);
  function draft():EditableBoolean{return {operation,operands:doc.pages[0].children.map(id=>booleanOperand(doc.nodes[id]))};}
  async function apply(next:EditableBoolean,nestedId?:string){
    if(pending.current)return false;pending.current=true;setBusy(true);setError('');const snapshot=store.getSnapshot();
    try{if(!sameSceneValue(current.current,original.current))throw new Error('源组合已在其他操作中改变，请关闭并重新打开编辑');const scene=booleanScene(next),result=await vectorTask<{path:VectorPath}>({document:scene,ids:scene.pages[0].children,operation:next.operation});if(!alive.current)return false;if(!sameSceneValue(current.current,original.current)||snapshot!==store.getSnapshot())throw new Error('计算期间源图形已改变，请重新保存');if(nestedId){commands.updateBoolean(nestedId,next,result.path);setNested(undefined);}else{if(!await save(next))throw new Error('源图形尚未保存，请重试');if(alive.current)close();}return true;}
    catch(e){if(alive.current)setError(e instanceof Error?e.message:'运算失败');return false;}finally{pending.current=false;if(alive.current)setBusy(false);}
  }
  return <Modal label="编辑布尔源图形" close={()=>{if(!busy)close();}}><div className={styles.editor}><header><div><h2>编辑布尔源图形{depth>1?` · 第 ${depth} 层`:''}</h2><p>拖动图形调整位置，双击路径编辑锚点；保存时整体重新计算。</p></div><button aria-label="关闭源图形编辑" disabled={busy} onClick={close}>×</button></header><nav><button disabled={!store.canUndo||busy} onClick={()=>store.undo()}>撤销源图形修改</button><button disabled={!store.canRedo||busy} onClick={()=>store.redo()}>重做</button><button onClick={()=>renderer.current?.fit()}>适应源图形</button><label>运算 <select aria-label="隔离编辑布尔运算" value={operation} onChange={e=>setOperation(e.target.value as EditableBoolean['operation'])}>{(['unite','subtract','intersect','exclude'] as const).map((op,i)=><option key={op} value={op}>{['并集','减去','交集','排除'][i]}</option>)}</select></label></nav><div className={styles.workspace}><div className={styles.canvas} aria-label="布尔源图形画布" tabIndex={0} ref={canvas}/><aside className={designer.editor}><label>源图形<select aria-label="隔离编辑源图形" value={node?.id||''} onChange={e=>setIds([e.target.value])}><option value="" disabled>选择一个源图形</option>{doc.pages[0].children.map(id=><option key={id} value={id}>{doc.nodes[id].name}{doc.nodes[id].boolean?'（嵌套组合）':''}</option>)}</select></label>{node&&<><div className={designer.fieldGrid}>{(['x','y','width','height','rotation'] as const).map((key,i)=><Field key={key} label={['X','Y','宽度','高度','旋转'][i]} value={node[key]} min={key==='width'||key==='height'?0:key==='rotation'?-180:-100000} max={key==='rotation'?179.99:100000} onChange={v=>run(()=>commands.patch([node.id],{[key]:v}))}/>)}</div>{node.boolean?<button disabled={busy} onClick={()=>setNested(node.id)}>编辑下一级源图形</button>:node.path?<VectorProperties advanced={false} node={node} commands={commands} run={run} edit={()=>{renderer.current?.editPath(node.id);canvas.current?.focus();}}/>:<p>矩形和椭圆可直接缩放、旋转和拖动。</p>}</>}</aside></div>{error&&<p role="alert">{error}</p>}<footer><span>关闭会放弃本次源图形修改，已保存的组合保持不变。</span><button disabled={busy} onClick={()=>void apply(draft())}>{busy?'正在计算…':'保存源图形修改'}</button></footer></div>{nested&&doc.nodes[nested]?.boolean&&<BooleanSourceEditor key={nested} depth={depth+1} value={doc.nodes[nested].boolean!} save={v=>apply(v,nested)} close={()=>setNested(undefined)}/>}</Modal>;
}
