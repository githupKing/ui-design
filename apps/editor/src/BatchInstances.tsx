import type {DesignDocument} from '@design/document';
import {isLocked,type DesignerCommands} from '@design/editor-core';
import {batchInstances} from '../../../packages/editor-core/src/batch-instances';
import styles from './designer.module.css';
import ui from './precision.module.css';

export function BatchInstances({doc,ids,commands,run}:{
 doc:DesignDocument;ids:string[];commands:DesignerCommands;run:(task:()=>void)=>void
}){
 const batch=batchInstances(doc,ids);
 if(!batch||(!batch.axes.length&&!batch.properties.length))return null;
 const locked=ids.some(id=>isLocked(doc,id));
 return <section className={styles.propertySection+' '+ui.instance} aria-label="批量实例属性">
   <h3>实例属性 · {batch.roots.length}</h3>
   {batch.axes.map(({key,value,choices})=><label key={key} className={styles.selectField}>
     <span>{key}</span>
     <select disabled={locked} aria-label={'批量变体 '+key} value={value??''}
       onChange={e=>run(()=>commands.switchBatchVariant(ids,key,e.target.value))}>
       {value===undefined&&<option disabled value="">混合</option>}
       {choices.map(({name})=><option key={name}>{name}</option>)}
     </select>
   </label>)}
   {batch.properties.map(({name,label,type,value,group,targets,choices})=>{
     const disabled=locked||targets.some(id=>isLocked(doc,id));
     const update=(v?:string|boolean)=>run(()=>commands.setBatchProperty(ids,name,type,v,group));
     return <div key={JSON.stringify([name,type,group,value,targets[0]])} style={{display:'grid',gridTemplateColumns:'minmax(0,1fr) 28px',gap:4}}>
       <label className={styles.selectField}><span title={label}>{label}</span>
       {type==='instance'?<select disabled={disabled} aria-label={'批量属性 '+label} value={String(value??'')} onChange={e=>update(e.target.value)}>
         {value===undefined&&<option disabled value="">混合</option>}
         {choices?.map(c=><option key={c.id} value={c.id}>{c.preferred?'★ ':''}{c.name}</option>)}
       </select>:type==='boolean'?<select disabled={disabled} aria-label={'批量属性 '+label} value={value===undefined?'':String(value)} onChange={e=>update(e.target.value==='true')}>
         {value===undefined&&<option disabled value="">混合</option>}
         <option value="true">显示</option><option value="false">隐藏</option>
       </select>:<input disabled={disabled} aria-label={'批量属性 '+label} defaultValue={String(value??'')} placeholder={value===undefined?'混合':''}
         onChange={e=>{e.currentTarget.dataset.dirty='true';}}
         onBlur={e=>{if(e.target.dataset.dirty&&e.target.value!==value)update(e.target.value);}}
         onKeyDown={e=>{
           if(e.nativeEvent.isComposing)return;
           if(e.key==='Escape'){delete e.currentTarget.dataset.dirty;e.currentTarget.value=String(value??'');e.currentTarget.blur();}
           if(e.key==='Enter')e.currentTarget.blur();
         }}/>}
       </label>
       <button disabled={disabled} title={'重置 '+label} aria-label={'批量重置 '+label} onClick={()=>update()}>↺</button>
     </div>;
   })}
   {locked&&<small>请先解锁所选实例。</small>}
 </section>;
}
