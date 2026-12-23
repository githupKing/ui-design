import {useMemo,useState} from 'react';
import {languages,translationPlan,type Language,type TranslationRow} from '../../../../packages/editor-core/src/tool-translate';
import type {ToolProps} from './common';
import {attempt,exportCSV,ImportRows,useRows,useScope} from './ToolFields';
import s from './official.module.css';

export function TranslateTool(tools:ToolProps){
  const {doc,canEdit,apply}=tools,{scope,chooser}=useScope(tools);
  const [from,source]=useState<Language>('zh'),[to,target]=useState<Language>('en');
  const [raw,setRaw]=useState(''),[open,expand]=useState(false),[query,search]=useState('');
  const [edits,edit]=useState(new Map<string,string>());
  const {value,error}=useMemo(()=>attempt(()=>translationPlan(doc,scope,from,to,raw)),[doc,scope,from,to,raw]);
  const rows=useMemo(()=>value?.rows.map<TranslationRow>(r=>edits.has(r.source)?{...r,target:edits.get(r.source)!,origin:'手动'}:r)||[],[value,edits]);
  const active=rows.filter(r=>r.target.trim()&&r.target.trim()!==r.source);
  const count=active.reduce((sum,r)=>sum+r.ids.length,0),missing=rows.filter(r=>!r.target.trim()).length;
  const {visible,pager}=useRows(rows.filter(r=>r.source.toLowerCase().includes(query.trim().toLowerCase())),18);
  const opts=Object.entries(languages).map(([k,name])=><option key={k} value={k}>{name}</option>);
  function change(a:Language,b:Language){
    if((edits.size||raw)&&!window.confirm('切换语言会清空当前译表和手动修改，是否继续？'))return;
    source(a);target(b);edit(new Map());setRaw('');
  }
  return <>
    <div className={s.scroll}>
      <div className={s.row}>{chooser}
        <select aria-label="原文语言" value={from} onChange={e=>change(e.target.value as Language,e.target.value===to?from:to)}>{opts}</select>
        <button aria-label="交换语言" onClick={()=>change(to,from)}>⇄</button>
        <select aria-label="译文语言" value={to} onChange={e=>change(e.target.value===from?to:from,e.target.value as Language)}>{opts}</select>
        <button aria-pressed={open} onClick={()=>expand(!open)}>粘贴译表</button>
        <ImportRows label="导入译表" set={v=>{setRaw(v);expand(true);}}/>
      </div>
      {open&&<textarea aria-label="团队译表" value={raw} maxLength={500000} rows={3} onChange={e=>setRaw(e.target.value)} placeholder={'原文,译文\n登录,Sign in\n欢迎回来,Welcome back'}/>}
      <p>离线匹配整条文案，手动修改优先于团队译表和本地词典。留空保留原文。译表支持 CSV 或制表符分列。</p>
      {error?<div className={s.error} role="alert">{error}</div>:!!rows.length&&<div className={s.row}>
        <input aria-label="搜索原文" placeholder="搜索原文" value={query} onChange={e=>search(e.target.value)}/>
        <span>{rows.length} 条文案 · {missing} 条待翻译</span>
        {edits.size>0&&<button onClick={()=>edit(new Map())}>还原手动修改</button>}
      </div>}
      {visible.length?<div className={s.table+' '+s.translate}>
        <div><span>原文</span><span>译文</span><span>来源</span></div>
        {visible.map(r=><div key={r.source}>
          <span title={r.source}>{r.source}{r.ids.length>1?' × '+r.ids.length:''}</span>
          <textarea aria-label={'译文 '+r.source} rows={1} maxLength={10000} placeholder="手动补译" value={r.target} onChange={e=>edit(new Map(edits).set(r.source,e.target.value))}/>
          <span>{r.target.trim()?r.origin:'待翻译'}</span>
        </div>)}
      </div>:!error&&<div className={s.empty}>{rows.length?'没有匹配的原文':'未找到可翻译的文字。已跳过锁定、变量绑定和混合样式等受保护的图层。'}</div>}
      {pager}
    </div>
    <div className={s.actions}>
      <span>将更新 {count} 个文字图层 · 跳过 {value?.skipped||0} 个受保护图层</span>
      <button disabled={!rows.length} onClick={()=>exportCSV('团队译表',[['原文','译文'],...rows.map(r=>[r.source,r.target])])}>导出译表</button>
      <button className={s.primary} disabled={!canEdit||!count} onClick={()=>apply({kind:'translate',rows:active})}>应用翻译</button>
    </div>
  </>;
}
