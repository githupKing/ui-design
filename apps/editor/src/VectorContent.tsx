import {useState} from 'react';
import type {DesignerCommands} from '@design/editor-core';
import type {VectorContainer} from '../../../packages/editor-core/src/vector-container';
import {shortcutLabel} from '../../../packages/editor-core/src/shortcuts';
import {InspectorSection} from './InspectorControls';
import styles from './designer.module.css';

const pixels=(value:number)=>Number(value.toFixed(2));

export function VectorContent({info,id,commands,run,select}:{
  info:VectorContainer;id:string;commands:DesignerCommands;run:(fn:()=>void)=>void;select:(ids:string[])=>void
}){
  const [size,setSize]=useState('24');
  const {paths,viewport,releaseBlocked}=info;
  const valid=Number(size)>0&&Number(size)<=100000;
  const scale=()=>{if(valid)run(()=>commands.fitVectorContent(id,Number(size)));};
  return <InspectorSection title="矢量内容" actions={viewport&&
    <button disabled={!viewport.padding} title={viewport.padding?'收紧透明边界，图形位置和大小保持不变':'已贴合可见内容'} onClick={()=>run(()=>commands.fitVectorContent(id))}>裁去留白</button>}>
    {viewport&&<>
      <div className={styles.vectorDimensions}>可见尺寸 {pixels(viewport.box.width)} × {pixels(viewport.box.height)} px</div>
      <div className={styles.fieldGrid}>
        <label className={styles.field}><span>长边</span><input aria-label="矢量内容长边" inputMode="decimal" value={size} aria-invalid={!valid}
          onChange={e=>setSize(e.target.value)} onKeyDown={e=>{
            if(e.nativeEvent.isComposing)return;
            if(e.key==='Enter'){e.preventDefault();scale();}
            if(e.key==='Escape')setSize('24');
          }}/><span>px</span></label>
        <button disabled={!valid} onClick={scale} title="裁去留白，按可见图形的长边等比缩放">按内容缩放</button>
      </div>
      {!valid&&<p className={styles.help}>长边应大于 0 且不超过 100000 px</p>}
    </>}
    <div className={styles.fieldGrid}>
      <button onClick={()=>select(paths)} title={`选中 ${paths.length} 条可见路径，保留编组`}>选择全部路径</button>
      <button disabled={!!releaseBlocked} title={releaseBlocked||shortcutLabel('Mod+Alt+Shift+G',navigator.platform)}
        onClick={()=>run(()=>select(commands.ungroupVector(id)))}>解除全部编组</button>
    </div>
    {releaseBlocked&&<p className={styles.help}>{releaseBlocked}</p>}
  </InspectorSection>;
}
