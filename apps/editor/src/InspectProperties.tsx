import {useReducer,useState} from 'react';
import {resolveNode,type DesignDocument} from '@design/document';
import {TextSnapshot} from './TextSnapshot';
import {toCSS,handoffText,textSegments,type CSSLayout,type CodePlatform} from '@design/inspector';
import {copyText} from '@design/shared-ui';
import {InspectorSection} from './InspectorControls';
import styles from './designer.module.css';
// Edit and developer panels remount on every mode switch, but keep the same file store.
type InspectOptions={cssLayout:CSSLayout;codePlatform:CodePlatform};
const defaultOptions:InspectOptions={cssLayout:'positioned',codePlatform:'CSS'};
const optionsByFile=new WeakMap<object,InspectOptions>();
export function useInspectOptions(owner:object){
 const [,refresh]=useReducer(n=>n+1,0);
 const current=()=>optionsByFile.get(owner)??defaultOptions;
 const update=(patch:Partial<InspectOptions>)=>{
   optionsByFile.set(owner,{...current(),...patch});
   refresh();
 };
 return {...current(),setCSSLayout:(cssLayout:CSSLayout)=>update({cssLayout}),
   setCodePlatform:(codePlatform:CodePlatform)=>update({codePlatform})};
}
export function CSSLayoutSelect({value,change}:{value:CSSLayout;change:(mode:CSSLayout)=>void}){
 return <select aria-label="CSS 布局方式" value={value} onChange={e=>change(e.target.value as CSSLayout)}>
   <option value="positioned">按设计稿定位</option><option value="adaptive">自适应样式</option>
 </select>;
}
export function InspectProperties({doc,ids,store}:{doc:DesignDocument;ids:string[];store:object}){
 const {cssLayout,setCSSLayout}=useInspectOptions(store);
 const [limit,setLimit]=useState(20);
 const [message,setMessage]=useState(''),node=ids.length===1&&doc.nodes[ids[0]]?resolveNode(doc,ids[0]):undefined;
 if(ids.length>1)return <InspectorSection title={'标注 · '+ids.length+' 个图层'}>
   <CSSLayoutSelect value={cssLayout} change={setCSSLayout}/>
   {ids.slice(0,limit).map(id=>{
     const n=resolveNode(doc,id),t=n.text;
     const ranges=t&&textSegments(t);
     return <article key={id} className={styles.inspectComparison}>
       <strong>{n.name}</strong><div>{n.width} × {n.height}</div>
       {t&&(ranges?.length?ranges:[{start:0,style:t,content:''}]).map(({style,content,start})=><div key={start}>
         {content&&<div>{content}</div>}
         {style.fontFamily} · {style.fontSize}px / {style.lineHeight}px · {style.fontWeight}
         <div><i style={{background:style.color}}/> {style.color}</div>
       </div>)}
       <button aria-label={'复制 '+n.name+' 的 CSS'} onClick={()=>void copyText(toCSS(doc,id,cssLayout)).then(ok=>setMessage(ok?'已复制「'+n.name+'」的 CSS':'浏览器未允许复制'))}>复制此层 CSS</button>
     </article>;
   })}
   {limit<ids.length&&<button onClick={()=>setLimit(limit+20)}>查看更多图层</button>}
   {message&&<p role="status" className={styles.help}>{message}</p>}
 </InspectorSection>;
 if(!node)return <InspectorSection title="标注"><p className={styles.help}>选择一个图层查看尺寸、样式和 CSS。按住 Option / Alt 悬停其他图层可测距。</p></InspectorSection>;
 const css=toCSS(doc,node.id,cssLayout);
 return <>{node.text&&<TextSnapshot text={node.text} content={handoffText(node)?.content??node.text.content}
   length={v=>Number(v.toFixed(4))+'px'} copy={(value,label)=>void copyText(value).then(ok=>setMessage(ok?label+'已复制':'请选择内容后手动复制'))}/>}
   {message&&<p role="status" className={styles.help}>{message}</p>}
   <InspectorSection title="图层参数"><strong>{node.name}</strong><dl className={styles.inspectMetrics}>{[['X',node.x],['Y',node.y],['宽度',node.width],['高度',node.height],['旋转',node.rotation],['不透明度',`${Math.round(node.opacity*100)}%`]].map(([name,value])=><div key={name}><dt>{name}</dt><dd>{typeof value==='number'?Math.round(value*100)/100:value}</dd></div>)}</dl></InspectorSection><InspectorSection title="CSS" actions={<button onClick={()=>void copyText(css).then(ok=>setMessage(ok?'CSS 已复制':'请选中下方代码手动复制'))}>复制</button>}><CSSLayoutSelect value={cssLayout} change={mode=>{setCSSLayout(mode);setMessage('');}}/><pre className={styles.inspectCode}>{css}</pre></InspectorSection></>;
}
