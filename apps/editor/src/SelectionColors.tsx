import {useMemo,useState} from 'react';
import type {DesignDocument} from '@design/document';
import type {DesignerCommands} from '@design/editor-core';
import {appearanceSummary,editSelectionAppearance,replaceSelectionColor,selectedColors,type AppearanceEdit} from '../../../packages/editor-core/src/selection-appearance';
import {InspectorColor,InspectorSection} from './InspectorControls';
import {appearanceNodes,editBatchPaint,type BatchPaintEdit} from '../../../packages/editor-core/src/batch-appearance';
import {PaintStylePicker} from './PaintStylePicker';
import {BatchCorners,BatchEffects,BatchFill} from './BatchAppearance';
import {Field} from './controls';
import styles from './designer.module.css';

type Props={doc:DesignDocument;ids:string[];commands:DesignerCommands;run:(task:()=>void)=>void};
export function MultiPaint({doc,ids,commands,run,summary:s}:Props&{summary:ReturnType<typeof appearanceSummary>}){
  const apply=(edit:AppearanceEdit)=>run(()=>commands.commit(doc=>editSelectionAppearance(doc,ids,edit)));
  const nodes=useMemo(()=>appearanceNodes(doc,ids),[doc,ids]);
  const strokeNodes=nodes.filter(n=>n.type!=='group'&&!n.variableBindings?.stroke&&!n.variableBindings?.strokeWidth);
  const edit=(update:BatchPaintEdit)=>run(()=>commands.commit(d=>editBatchPaint(d,ids,update)));
  const batch={nodes,total:ids.length,edit};
  return <>
    <BatchCorners {...batch}/>
    <BatchFill {...batch}>
      <InspectorColor label="批量填充" value={s.fill} onChange={color=>apply({kind:'fill',color})}/>
    </BatchFill>
    {!!(s.strokeCount||s.widthCount||strokeNodes.length)&&<InspectorSection title="描边">
      <PaintStylePicker doc={doc} nodes={strokeNodes} kind="stroke" commands={commands} run={run}/>
      {!!s.strokeCount&&<InspectorColor label="批量描边" value={s.stroke} onChange={color=>apply({kind:'stroke',color})}/>}
      {!!s.widthCount&&<Field label="批量描边宽度" displayLabel="W" min={0} max={1000} value={s.strokeWidth} onChange={value=>apply({kind:'strokeWidth',value})}/>}
    </InspectorSection>}
    <BatchEffects {...batch}><PaintStylePicker doc={doc} nodes={nodes} kind="effect" commands={commands} run={run}/></BatchEffects>
  </>;
}

export function SelectionColors({doc,ids,commands,run}:Props){
  const [limit,setLimit]=useState(8);
  const colors=useMemo(()=>selectedColors(doc,ids),[doc,ids]);
  if(!colors.length)return null;
  return <InspectorSection title="颜色选集" actions={<small>{colors.length} 色</small>}>
    <div className={styles.selectionColors}>
      {colors.slice(0,limit).map(item=><fieldset key={item.color} disabled={!item.editable}>
        <small>{[...item.types].join('、')} · {item.layers.size} 层{item.bound?' · 跳过 '+item.bound+' 处绑定':''}</small>
        <InspectorColor label={'替换 '+item.color} value={item.color} onChange={color=>run(()=>{
          if(commands.store.getSnapshot()!==doc)throw new Error('选区已变化，请重新选择颜色');
          commands.commit(draft=>replaceSelectionColor(draft,ids,item.color,color));
        })}/>
      </fieldset>)}
    </div>
    {colors.length>limit&&<button onClick={()=>setLimit(n=>n+24)}>更多颜色（剩余 {colors.length-limit}）</button>}
  </InspectorSection>;
}
