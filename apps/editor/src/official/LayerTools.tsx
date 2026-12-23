import {useMemo,useState} from 'react';
import type {NodeType} from '@design/document';
import {defaultRenameOptions,type RenameOptions} from '../../../../packages/editor-core/src/batch-editing';
import {auditLayers,checks,fileRules,layerTypeLabels,namePlan,type CheckKind} from '../../../../packages/editor-core/src/tool-layers';
import type {ToolProps} from './common';
import {attempt,exportCSV,useRows,useScope} from './ToolFields';
import s from './official.module.css';

export function RenameTool(tools:ToolProps){
  const {scope,chooser}=useScope(tools);
  const [options,set]=useState<RenameOptions>({...defaultRenameOptions,pattern:'{name}-{n}',padding:2});
  const [children,descend]=useState(false),[kind,type]=useState<NodeType|'all'>('all'),[query,search]=useState('');
  const {doc,apply,canEdit}=tools;
  const {value:plan,error}=useMemo(()=>attempt(()=>namePlan(doc,scope,children,kind,query,options)),[doc,scope,children,kind,query,options]);
  const {visible,pager}=useRows(plan?.rows||[]);
  const invalid=error||plan?.rows.find(r=>r.error)?.error;
  return <>
    <div className={s.scroll}>
      <div className={s.row}>{chooser}
        <select aria-label="图层类型" value={kind} onChange={e=>type(e.target.value as typeof kind)}>
          <option value="all">全部类型</option>{Object.entries(layerTypeLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}
        </select>
        <input value={query} onChange={e=>search(e.target.value)} placeholder="按原名称筛选" aria-label="按原名称筛选"/>
        {!scope.page&&<label><input type="checkbox" checked={children} onChange={e=>descend(e.target.checked)}/>包含子图层</label>}
      </div>
      <div className={s.chips}>
        <button aria-pressed={options.mode==='rename'} onClick={()=>set({...options,mode:'rename'})}>命名模板</button>
        <button aria-pressed={options.mode==='replace'} onClick={()=>set({...options,mode:'replace'})}>查找替换</button>
      </div>
      {options.mode==='rename'?<>
        <div className={s.line}>
          <input aria-label="命名模板" maxLength={120} value={options.pattern} onChange={e=>set({...options,pattern:e.target.value})}/>
          <label>起始<input type="number" min={0} max={1000000} value={options.start} onChange={e=>set({...options,start:+e.target.value})}/></label>
          <label>位数<input type="number" min={1} max={8} value={options.padding} onChange={e=>set({...options,padding:+e.target.value})}/></label>
          <label><input type="checkbox" checked={options.reverse} onChange={e=>set({...options,reverse:e.target.checked})}/>倒序</label>
        </div>
        <p>{'{name} 保留原名称，{n} 按图层面板顺序编号。可在模板中添加前缀和后缀。'}</p>
      </>:<div className={s.line}>
        <input aria-label="查找文字" placeholder="查找文字" value={options.find} maxLength={120} onChange={e=>set({...options,find:e.target.value})}/>
        <input aria-label="替换为" placeholder="替换为，留空即删除" value={options.replacement} maxLength={120} onChange={e=>set({...options,replacement:e.target.value})}/>
      </div>}
      {invalid&&<div role="alert" className={s.error}>{invalid}</div>}
      {visible.length?<div className={s.table}>
        <div><span>图层类型</span><span>原名称</span><span>新名称</span></div>
        {visible.map(r=><div key={r.id}><span>{layerTypeLabels[doc.nodes[r.id].type]}</span><span title={r.original}>{r.original}</span><span title={r.name}>{r.error||r.name}</span></div>)}
      </div>:!error&&<div className={s.empty}>范围内没有匹配的可编辑图层</div>}
      {pager}
    </div>
    <div className={s.actions}>
      <span>将更改 {plan?.changed||0} 个图层 · 跳过 {plan?.skipped||0} 个受保护图层</span>
      <button className={s.primary} disabled={!canEdit||!plan?.changed||!!invalid} onClick={()=>plan&&apply({kind:'rename',ids:plan.ids,options,expected:Object.fromEntries(plan.rows.map(r=>[r.id,r.original]))})}>应用重命名</button>
    </div>
  </>;
}

export function AuditTool(tools:ToolProps){
  const {doc,locate}=tools,{scope,chooser}=useScope(tools);
  const [rules,set]=useState(()=>fileRules(doc)),[filter,choose]=useState<CheckKind|'all'>('all');
  const {value,error}=useMemo(()=>attempt(()=>auditLayers(doc,scope,rules)),[doc,scope,rules]);
  const issues=value?.issues||[],rows=filter==='all'?issues:issues.filter(r=>r.kind===filter);
  const {visible,pager}=useRows(rows);
  return <>
    <div className={s.scroll}>
      <div className={s.row}>{chooser}
        <label>最小字号<input type="number" min="0" max="1000" value={rules.minSize} onChange={e=>set({...rules,minSize:+e.target.value})}/></label>
        <label>间距基数<input type="number" min="0" max="512" value={rules.step} onChange={e=>set({...rules,step:+e.target.value})}/></label>
        <button onClick={()=>set(fileRules(doc))}>从文件重置</button>
      </div>
      <div className={s.line}>
        <input placeholder="允许字体，逗号分隔" aria-label="允许字体" value={rules.families} onChange={e=>set({...rules,families:e.target.value})}/>
        <input placeholder="允许颜色，逗号分隔 HEX" aria-label="允许颜色" value={rules.colors} onChange={e=>set({...rules,colors:e.target.value})}/>
      </div>
      <p>默认读取文件样式与颜色变量。留空或填 0 关闭对应检查。间距检查自动布局的子项、行和内边距。</p>
      <div className={s.chips}>
        <button aria-pressed={filter==='all'} onClick={()=>choose('all')}>全部 {issues.length}</button>
        {Object.entries(checks).map(([k,name])=><button key={k} aria-pressed={filter===k} onClick={()=>choose(k as CheckKind)}>{name} {issues.filter(r=>r.kind===k).length}</button>)}
      </div>
      {error?<div className={s.error} role="alert">{error}</div>:visible.length?<div className={s.table+' '+s.audit}>
        <div><span>图层</span><span>检查项</span><span>当前值</span><span>建议</span><span/></div>
        {visible.map((r,i)=><div key={i}>
          <span title={doc.nodes[r.id].name}>{doc.nodes[r.id].name}</span><span>{r.field}</span>
          <span title={r.actual}>{r.actual}</span><span title={r.expected}>{r.expected}</span>
          <button title={'定位到 '+doc.nodes[r.id].name} onClick={()=>locate(r.id)}>定位</button>
        </div>)}
      </div>:<div className={s.empty}>{value?.count?'按当前筛选条件未发现问题':'范围内没有可见图层'}</div>}
      {pager}
    </div>
    <div className={s.actions}>
      <span>已检查 {value?.count||0} 个图层 · {issues.length} 处待核对</span>
      <button className={s.primary} disabled={!rows.length} onClick={()=>exportCSV('设计规范检查',[['图层','图层 ID','检查项','当前值','建议'],...rows.map(r=>[doc.nodes[r.id].name,r.id,r.field,r.actual,r.expected])])}>导出清单</button>
    </div>
  </>;
}
