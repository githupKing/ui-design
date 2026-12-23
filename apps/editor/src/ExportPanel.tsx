import {pdfAppearanceReport} from '@design/renderer-konva';
import {useContext,useEffect,useMemo,useRef,useState} from 'react';
import type {DesignDocument} from '@design/document';
import type {Bounds} from '@design/editor-core';
import {exportPlan,pixelSize,exportJobs,exportFilename,type ExportRule,type ExportTarget} from '@design/renderer-konva';
import {Destination,ExportDirectory} from './ExportDirectory';
import {AssetMetrics,AssetName} from './AssetSummary';
import {Field,Icon} from './controls';
import styles from './designer.module.css';

export const defaultExportRules:ExportRule[]=[{scale:1,suffix:'',format:'PNG'}];
export function ExportPanel({doc,download,target,busy,onPreview,onExport,onSVG,region,onRegion,onSliceTool,savedRules,onSaveRules}: {doc:DesignDocument;savedRules?:ExportRule[];onSaveRules?:(rules:ExportRule[])=>void;download?:{signature:string;url:string;name:string;size:number};target:ExportTarget;busy:boolean;onPreview:(target:ExportTarget,scale:number,format:ExportRule['format'])=>Promise<string>;onExport:(targets:ExportTarget[],rules:ExportRule[],zip:boolean)=>void;onSVG?:(target:ExportTarget)=>void;region?:Bounds;onRegion:(value?:Bounds)=>void;onSliceTool:()=>void}){
  const [rules,setRules]=useState(savedRules?.length?savedRules:defaultExportRules),[active,setActive]=useState(0),[separate,setSeparate]=useState(false),[resource,setResource]=useState(0),[preview,setPreview]=useState<{key:string;document:DesignDocument;url?:string;error?:string}>(),[expanded,setExpanded]=useState(true);
  const targetKey=JSON.stringify(target),previewRef=useRef(onPreview);previewRef.current=onPreview;
  const info=useMemo(()=>{try{return {plan:exportPlan(doc,target)};}catch(error){return {error:(error as Error).message};}},[doc,targetKey]);
  const {aliases}=useContext(Destination)!;
  const targets=useMemo(()=>{
    const items:ExportTarget[]=separate&&'ids' in target&&info.plan?info.plan.roots.map(id=>({ids:[id]})):[target];
    return items.map(item=>{
      const name='ids' in item&&item.ids.length===1?aliases.get(item.ids[0]):undefined;
      return name?{...item,name}:item;
    });
  },[targetKey,separate,info,aliases]);
  const current=targets[Math.min(resource,targets.length-1)],rule=rules[Math.min(active,rules.length-1)];
  const currentKey=JSON.stringify(current),previewKey=currentKey+rule.format+'@'+rule.scale;
  const plan=useMemo(()=>info.plan?exportPlan(doc,current):undefined,[info,currentKey]);
  const output=useMemo(()=>{
    if(!plan)return;
    try{return {size:pixelSize(plan.bounds,rule.format==='SVG'?1:rule.scale),jobs:exportJobs(doc,targets,rules)};}
    catch(error){return {error:(error as Error).message};}
  },[doc,plan,rule,targets,rules]);
  const size=output?.size,validation=output?.error;
  const hasPDF=rules.some(r=>r.format==='PDF');
  const pdfNotes=useMemo(()=>plan&&hasPDF?targets.flatMap(t=>pdfAppearanceReport(doc,t)):[],[doc,targets,hasPDF,!!plan]);
  const savedKey=JSON.stringify(savedRules);
  useEffect(()=>{setRules(savedRules?.length?savedRules:defaultExportRules);setActive(0);setResource(0);},[targetKey,savedKey]);
  useEffect(()=>{
    setPreview(undefined);if(!plan||!expanded)return;let cancelled=false,url:string|undefined;
    const timer=setTimeout(()=>{const scale=Math.min(rule.format==='SVG'?1:rule.scale,8,480/Math.max(plan.bounds.width,plan.bounds.height),Math.sqrt(1_000_000/(plan.bounds.width*plan.bounds.height)));void previewRef.current(current,scale,rule.format).then(result=>{url=result;if(cancelled){if(result.startsWith('blob:'))URL.revokeObjectURL(result);}else setPreview({key:previewKey,document:doc,url:result});},error=>{if(!cancelled)setPreview({key:previewKey,document:doc,error:(error as Error).message});});},120);
    return()=>{cancelled=true;clearTimeout(timer);if(url?.startsWith('blob:'))URL.revokeObjectURL(url);};
  },[doc,currentKey,rule.format,rule.scale,expanded]);
  const update=(index:number,patch:Partial<ExportRule>)=>{setActive(index);setRules(items=>items.map((r,i)=>i===index?{...r,...patch}:r));};
  const ready=preview?.key===previewKey&&preview.document===doc?preview:undefined,total=targets.length*rules.length;
  return <aside aria-label="切图与导出" className={styles.exportPanel}>
    <section className={styles.propertySection}><h3>资源 <span className={styles.exportCount}>{info.plan?'region' in target?'区域':`${info.plan.roots.length} 个图层`:''}</span></h3>
      {info.plan?<>{plan&&'ids' in current&&current.ids.length===1?<div className={styles.deliverySize}>
        <AssetName key={current.ids[0]} doc={doc} id={current.ids[0]} busy={busy}/>
        <AssetMetrics doc={doc} plan={plan}/>
        <small>1× 像素 · 偏移相对于图层外框左上角</small>
      </div>:<><strong className={styles.exportName}>{info.plan.name}</strong><p className={styles.help}>{Math.round(info.plan.bounds.width*100)/100} × {Math.round(info.plan.bounds.height*100)/100} · 透明背景</p></>}{'ids' in target&&info.plan.roots.length>1&&<label className={styles.selectField}><span>多选导出方式</span><select aria-label="多选导出方式" value={separate?'separate':'merged'} onChange={e=>{setSeparate(e.target.value==='separate');setResource(0);}}><option value="merged">合并为一张切图</option><option value="separate">每个图层分别导出</option></select></label>}</>:<p className={styles.help}>{info.error}</p>}
      {region&&<><div className={styles.fieldGrid}>{(['x','y','width','height'] as const).map((key,i)=><Field key={key} label={['切图 X','切图 Y','切图宽度','切图高度'][i]} value={region[key]} min={i>1?1:-1000000} max={i>1?100000:1000000} onChange={value=>onRegion({...region,[key]:value})}/>)}</div><button onClick={()=>onRegion()}>取消区域选择</button></>}
      <button onClick={onSliceTool}><Icon name="slice" size={14}/> {region?'重新划定区域':'拖出区域切图'} <kbd>S</kbd></button>
    </section>
    {info.plan&&<>
      <section className={styles.propertySection}><h3 className={styles.exportHeading}>导出配置<ExportDirectory busy={busy}/><button aria-label="添加导出配置" title="添加导出配置" disabled={rules.length>=8} onClick={()=>{const scales=rules.filter(r=>r.format!=='SVG').map(r=>r.scale),scale=[1,2,3].find(s=>!scales.includes(s));setRules([...rules,scale?{scale,suffix:scale===1?'':`@${scale}x`,format:'PNG'}:{scale:1,suffix:rules.some(r=>r.format==='SVG')?`-${rules.length+1}`:'',format:'SVG'}]);setActive(rules.length);}}><Icon name="plus" size={16}/></button></h3>
        <div className={styles.exportRules}>{rules.map((r,i)=><div key={i} className={`${styles.exportRule} ${i===active?styles.exportRuleActive:''}`} onFocus={()=>setActive(i)} onClick={()=>setActive(i)}>
          <select aria-label={`导出倍率 ${i+1}`} disabled={r.format==='SVG'} value={r.format==='SVG'?1:r.scale} onChange={e=>{const scale=Number(e.target.value);update(i,{scale,...(/^(@[\d.]+x)?$/.test(r.suffix)?{suffix:scale===1?'':`@${scale}x`}:{})});}}>{[.5,1,1.5,2,3,4].map(s=><option key={s} value={s}>{s}×</option>)}</select>
          <input aria-label={`文件后缀 ${i+1}`} placeholder="后缀" maxLength={40} value={r.suffix} onChange={e=>update(i,{suffix:e.target.value.replace(/[\\/\u0000-\u001f]/g,'_')})}/>
          <select aria-label={`导出格式 ${i+1}`} value={r.format} onChange={e=>update(i,{format:e.target.value as ExportRule['format'],...(e.target.value==='SVG'?{scale:1,...(/^(@[\d.]+x)?$/.test(r.suffix)?{suffix:''}:{})}:{})})}><option>PNG</option><option>JPG</option><option>WEBP</option><option>PDF</option><option>SVG</option></select>
          <button aria-label={`删除导出配置 ${i+1}`} title="删除配置" disabled={rules.length===1} onClick={e=>{e.stopPropagation();setRules(rules.filter((_,index)=>index!==i));setActive(0);}}><Icon name="close" size={12}/></button>
        </div>)}</div>
        <p className={styles.help}>PNG / WebP 支持透明背景，JPG 自动白底。SVG 和 PDF 尽量保留矢量，复杂外观可能栅格化。多个文件打包为 ZIP。</p>
        {hasPDF&&<details open={pdfNotes.length>0}><summary>PDF 导出说明{pdfNotes.length?' · '+pdfNotes.length+' 项处理':''}</summary>
          <p className={styles.help}>页面按设计尺寸导出，倍率仅影响位图。普通文字可选择，字形按当前字体轮廓近似。预览为位图。</p>
          {pdfNotes.map((note,i)=><p key={i} className={styles.help}>{note}</p>)}
        </details>}{onSaveRules?<button disabled={!!validation||busy} onClick={()=>onSaveRules(rules)}>保存配置到{region?'切图':'选中图层'}</button>:<p className={styles.help}>{!savedRules?.length?'默认导出配置':'ids' in target&&!doc.nodes[target.ids[0]]?.exportSettings?.length?'自动识别的推荐配置':'使用设计者保存的配置'}。此处调整仅用于本次导出。</p>}
      </section>
      <section className={styles.propertySection}><button className={styles.previewDisclosure} aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>{expanded?'▾':'▸'} 预览 <span>{size?`${rule.format==='SVG'&&plan?`${Math.round(plan.bounds.width*100)/100} × ${Math.round(plan.bounds.height*100)/100}`:`${size.width} × ${size.height}`} · ${rule.format}`:''}</span></button>
        {expanded&&<>{targets.length>1&&<select aria-label="预览资源" className={styles.previewResource} value={Math.min(resource,targets.length-1)} onChange={e=>setResource(Number(e.target.value))}>{targets.map((t,i)=><option key={i} value={i}>{exportPlan(doc,t).name}</option>)}</select>}<div className={styles.exportPreview} aria-busy={!ready}><span>{ready?.error||(!ready?'正在生成预览…':'')}</span>{ready?.url&&<img alt="切图导出预览" src={ready.url}/>}</div><p className={styles.exportFilename}>{plan&&(validation?exportFilename(plan.name,{...rule,suffix:rule.suffix.replace(/[\\/\u0000-\u001f]/g,'_')}):output?.jobs?.[Math.min(resource,targets.length-1)*rules.length+Math.min(active,rules.length-1)].name)}</p></>}
        {validation&&<p role="alert" className={styles.exportError}>{validation}</p>}
        <button className={styles.exportPrimary} disabled={busy||!!validation} onClick={()=>onExport(targets,rules,false)}><Icon name="download" size={16}/> {busy?'正在导出…':`导出 ${total} 个文件${total>1?' · ZIP':''}`}</button>
        {download?.signature===JSON.stringify([targets,rules])&&<a className={styles.exportDownload} href={download.url} download={download.name}><Icon name="download" size={16}/><span>下载已生成文件<small>{download.name} · {Math.max(1,Math.round(download.size/1024))} KB</small></span></a>}
        <div className={styles.buttonRow}><button disabled={busy||!!validation} onClick={()=>onExport(targets,rules,true)}>下载 ZIP</button>{onSVG&&rule.format==='SVG'&&<button disabled={busy||!!validation} onClick={()=>onSVG(current)}>查看 SVG 源码</button>}</div>
      </section>
    </>}
  </aside>;
}
