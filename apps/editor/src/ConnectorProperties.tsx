import type {Connector,ConnectorSide,DesignDocument,DesignNode} from '@design/document';
import {InspectorSection} from './InspectorControls';
import styles from './designer.module.css';

const sides:Record<ConnectorSide,string>={auto:'自动',left:'左侧',right:'右侧',top:'顶部',bottom:'底部'};
export function ConnectorProperties({doc,node,change}:{doc:DesignDocument;node:DesignNode;change:(c?:Connector)=>void}){
 const c=node.connector!;
 return <InspectorSection title="连接线">
   <label className={styles.selectField}><span>走线</span>
    <select aria-label="连接线路径" value={c.routing} onChange={e=>change({...c,routing:e.target.value as Connector['routing']})}>
      <option value="elbow">自动折线</option><option value="straight">直线</option>
    </select>
   </label>
   {(['start','end'] as const).map(key=>{
    const label=key==='start'?'起点':'终点',ref=c[key];
    return <div key={key}>
     <p className={styles.help}>{label} · {ref?doc.nodes[ref.nodeId]?.name:'自由端点'}</p>
     {ref&&<div className={styles.buttonRow}>
      <select aria-label={label+'固定位置'} value={ref.side} onChange={e=>change({...c,[key]:{...ref,side:e.target.value as ConnectorSide}})}>
       {Object.entries(sides).map(([id,value])=><option value={id} key={id}>{value}</option>)}
      </select>
      <button aria-label={'解除'+label+'绑定'} onClick={()=>{const next={...c};delete next[key];change(next);}}>解除绑定</button>
     </div>}
    </div>;
   })}
   <p className={styles.help}>拖动圆点连接其他图层。按住 Option / Alt 拖动可放置自由端点。</p>
   <button onClick={()=>change()}>转为普通路径</button>
 </InspectorSection>;
}
