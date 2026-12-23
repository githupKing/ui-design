import {useMemo,useRef,useState} from 'react';
import {exportRows} from '../../../../packages/editor-core/src/tool-data';
import {download} from '../assets';
import {message,type ToolProps} from './common';
import s from './official.module.css';

export function attempt<T>(fn:()=>T){
  try{return {value:fn(),error:''};}catch(e){return {value:undefined,error:message(e)};}
}
export function useScope({pageId,selection}:ToolProps){
  const [page,setPage]=useState(!selection.length);
  const chooser=<select aria-label="图层范围" value={page?'page':'selection'} onChange={e=>setPage(e.target.value==='page')}>
    <option value="selection" disabled={!selection.length}>当前选区</option><option value="page">当前页面</option>
  </select>;
  const scope=useMemo(()=>({pageId,selection,page}),[pageId,selection,page]);
  return {scope,chooser};
}
export function useRows<T>(rows:T[],size=30){
  const [number,set]=useState(0),count=Math.ceil(rows.length/size),page=Math.max(0,Math.min(number,count-1));
  const pager=count>1&&<div className={s.pager}>
    <button disabled={!page} onClick={()=>set(page-1)}>上一页</button>{page+1} / {count}
    <button disabled={page>=count-1} onClick={()=>set(page+1)}>下一页</button>
  </div>;
  return {visible:rows.slice(page*size,(page+1)*size),pager};
}
export function exportCSV(name:string,rows:string[][]){
  download(new Blob([exportRows(rows)],{type:'text/csv;charset=utf-8'}),name+'.csv');
}
export function ImportRows({label,set}:{label:string;set:(value:string)=>void}){
  const input=useRef<HTMLInputElement>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  return <><input hidden type="file" ref={input} accept=".csv,.tsv,.txt" aria-label={label+'文件'} onChange={async e=>{
    const file=e.currentTarget.files?.[0];e.currentTarget.value='';if(!file)return;
    setBusy(true);setError('');
    try{
      if(file.size>500000)throw Error('请使用小于 500 KB 的表格');
      const value=await file.text();
      if(value.includes('\uFFFD')||value.includes('\0'))throw Error('请选择 UTF-8 编码的 CSV 或 TSV 文件');
      set(value);
    }catch(e){setError(message(e));}finally{setBusy(false);}
  }}/><button disabled={busy} onClick={()=>input.current?.click()}>{label}</button>
    {error&&<span role="alert" className={s.error}>{error}</span>}</>;
}
