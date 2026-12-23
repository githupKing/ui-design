import {useEffect,useMemo,useState} from 'react';
import {copyText} from '@design/shared-ui';
import {optimizeSVG} from '../../../../packages/editor-core/src/optimize-svg';
import {download,safeFilename} from '../assets';
import {Picker,bytes,message,saving,useObjectURL,type ToolProps} from './common';
import s from './official.module.css';

export function SVGTool({selection,doc,svgFor,apply,canEdit}:ToolProps){
  const [file,setFile]=useState<File>(),[precision,setPrecision]=useState(''),[status,setStatus]=useState('');
  const [source,setSource]=useState<{text:string;name:string;size:number}>(),[error,fail]=useState('');
  const ids=selection.join(',');
  // Do not re-export on presence updates or unrelated panel renders.
  const snapshot=file?undefined:doc;
  useEffect(()=>{
    let live=true;
    setSource(undefined);setStatus('');fail('');
    if(!file&&!ids)return;
    (async()=>{
      if(file&&(!/\.svg$/i.test(file.name)||file.size>2_000_000))throw Error('请选择不超过 2 MB 的 .svg 文件');
      const text=file?await file.text():await svgFor();
      const name=file?.name.replace(/\.svg$/i,'')||(selection.length===1?doc.nodes[selection[0]]?.name:'选中图层');
      if(live)setSource({text,name:safeFilename(name||'图形'),size:new Blob([text]).size});
    })().catch(e=>{if(live)fail(message(e));});
    return ()=>{live=false;};
  },[file,ids,snapshot]);
  const result=useMemo(()=>{
    if(!source)return;
    try{
      const code=optimizeSVG(source.text,precision?Number(precision):undefined);
      return {code,file:new File([code],source.name+'-优化.svg',{type:'image/svg+xml'})};
    }catch(e){return {error:message(e)};}
  },[source,precision]);
  const output=result?.file,url=useObjectURL(output);
  return <>
    <div className={s.scroll}>
      <div className={s.row}>
        <Picker svg label="选择 SVG" onFile={setFile}/>
        {file&&selection.length>0&&<button onClick={()=>setFile(undefined)}>使用选区</button>}
        <span className={s.trim} title={source?.name}>{source?.name||'静态 SVG，最大 2 MB'}</span>
        <label>精度<select value={precision} onChange={e=>{setPrecision(e.target.value);setStatus('');}}>
          <option value="">保留原精度</option>{[4,3,2,1].map(n=><option key={n} value={n}>{n} 位小数</option>)}
        </select></label>
      </div>
      {error||result?.error?<div role="alert" className={s.error}>{error||result?.error}</div>:output&&source?<>
        <div className={s.preview}>{url&&<img src={url} alt="优化结果预览"/>}</div>
        <div className={s.compare}><span>原始 {bytes(source.size)}</span><span>优化后 {bytes(output.size)} · {saving(source.size,output.size)}</span></div>
        <textarea readOnly aria-label="优化后的 SVG" rows={3} value={result.code} onFocus={e=>e.target.select()}/>
        <p>{precision?'降低精度可能改变细节，请检查预览。':'移除注释、元数据和多余空白，保留图层 ID、文本和视口。'}</p>
      </>:<div className={s.empty}>{ids||file?'正在优化…':'选中矢量图层或从本地打开 SVG，可预览、复制或下载优化后的文件。'}</div>}
    </div>
    <div className={s.actions}>
      <span role="status">{status||'原图层保持不变'}</span>
      <button disabled={!output} onClick={async()=>{if(result?.code)setStatus(await copyText(result.code)?'源码已复制':'请选中源码手动复制');}}>复制源码</button>
      <button disabled={!canEdit||!output} onClick={()=>output&&apply({kind:'file',file:output})}>插入副本</button>
      <button disabled={!output} className={s.primary} onClick={()=>output&&download(output,output.name)}>下载 SVG</button>
    </div>
  </>;
}
