import {useMemo,useState} from 'react';
import {sampleLabels,samplePlan,type SampleOptions,type SampleKind} from '../../../../packages/editor-core/src/sample-fill';
import {message,type ToolProps} from './common';
import s from './official.module.css';

export function Samples({selection,doc,apply,canEdit}:ToolProps){
  const [options,set]=useState<SampleOptions>({kind:'auto',count:1,gap:16,columns:1,custom:'',seed:0});
  const preview=useMemo(()=>{try{return samplePlan(doc,selection,options);}catch(e){return message(e);}},[doc,selection,options]);
  const plan=typeof preview==='string'?null:preview;
  const update=(value:Partial<SampleOptions>)=>set(prev=>({...prev,...value}));
  return <>
    <div className={s.scroll}>
      <div className={s.row}>
        <label>填充类型<select aria-label="填充类型" value={options.kind} onChange={e=>update({kind:e.target.value as SampleKind,seed:0})}>
          {Object.entries(sampleLabels).map(([id,name])=><option value={id} key={id}>{name}</option>)}
        </select></label>
        <button onClick={()=>update({seed:options.seed+1})}>换一批</button>
      </div>
      {options.kind==='custom'?<textarea aria-label="自定义列表" value={options.custom} onChange={e=>update({custom:e.target.value})} placeholder="每行一个值，按顺序循环填入" rows={4}/>:<p>{options.kind==='auto'?'将文字图层命名为「商品名称」「价格」「销量」等，选中卡片即可一起填入。':'按画布从上到下、从左到右的顺序填充文字。'}</p>}
      <div className={s.row}>
        <label>总份数<input type="number" min="1" max="100" value={options.count||''} onChange={e=>update({count:Number(e.target.value)})}/></label>
        {options.count>1&&(plan?.flow?<span>跟随父级自动布局</span>:<>
          <label>列数<input type="number" min="1" max="20" value={options.columns||''} onChange={e=>update({columns:Number(e.target.value)})}/></label>
          <label>间距<input type="number" min="0" max="1000" value={options.gap} onChange={e=>update({gap:Number(e.target.value)})}/>px</label>
        </>)}
      </div>
      <p>首份填入原图层，多份会复制选中的模板。锁定、隐藏或绑定变量的文字保持原样。</p>
      {plan?<div className={s.table}><div><b>图层</b><b>原文</b><b>填充预览</b></div>
        {plan.rows.flat().slice(0,30).map(({id,content},i)=><div key={i}><span>{doc.nodes[id].name}</span><span>{doc.nodes[id].text?.content}</span><span title={content}>{content}</span></div>)}
        {plan.rows[0].length*options.count>30&&<p>仅预览前 30 条</p>}
      </div>:<div className={s.empty}>{String(preview)}</div>}
    </div>
    <div className={s.actions}><span>{plan?'将填充 '+plan.rows[0].length*options.count+' 条文字'+(plan.skipped?'，每份跳过 '+plan.skipped+' 条':''):'请选择可填充的文字'}</span>
      <button className={s.primary} disabled={!canEdit||!plan} onClick={()=>apply({kind:'samples',options})}>应用填充</button>
    </div>
  </>;
}
