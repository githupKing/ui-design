import {useMemo} from 'react';
import type {DesignDocument} from '@design/document';
import {componentHandoff} from '../../../packages/editor-core/src/component-handoff';
import styles from './viewer.module.css';

export function ComponentHandoff({doc,id,copy}:{doc:DesignDocument;id:string;copy:(text:string,label:string)=>Promise<void>}){
 const data=useMemo(()=>componentHandoff(doc,id),[doc,id]);if(!data)return null;
 const count=data.overrides.reduce((sum,v)=>sum+v.fields.length,0);
 return <section className={styles.handoff} aria-label="组件与主题标注">
  {data.componentId&&<>
   <h3>{data.instanceId?'组件实例':'主组件'} · {data.name}</h3>
   {data.variant&&<p>{data.variant.setId} · {Object.entries(data.variant.values).map(([k,v])=>k+' '+v).join(' · ')}</p>}
   {data.description&&<p>{data.description}</p>}
   {data.url&&<a href={data.url} target="_blank" rel="noopener noreferrer">查看组件文档 ↗</a>}
   {data.parameters.map((p,i)=><div key={i}>{p.name} · {String(p.value??'未设置')}</div>)}
   {!!count&&<details><summary>本地覆盖 · {count}</summary>{data.overrides.map(o=><p key={o.id}>{o.name} · {o.fields.join(' / ')}</p>)}</details>}
  </>}
  {!!data.tokens.length&&<details open={data.tokens.length<=4}><summary>主题映射 · {data.tokens.length}</summary>
   {data.tokens.map((t,i)=><button key={i} title="复制当前主题值" onClick={()=>void copy(String(t.value),t.name)}>
    <strong>{t.name} · {t.mode}</strong><span>{t.layer} / {t.field} · {String(t.value)}</span>{t.codeName&&<span>{t.codeName}</span>}
   </button>)}
  </details>}
  <button onClick={()=>void copy(JSON.stringify(data,null,2),'组件与主题参数')}>复制组件与主题参数</button>
 </section>;
}
