import {useContext,useEffect,useMemo,useRef,useState} from 'react';
import type {DesignDocument} from '@design/document';
import {assetBaseName,exportPlacement,exportPlan,suggestedAssetName,type ExportPlan} from '@design/renderer-konva';
import {copyText,type ImageCache} from '@design/shared-ui';
import {isHandoffIcon} from '../../../packages/editor-core/src/handoff';
import {cleanAssetAlias,Destination} from './ExportDirectory';
import {renderExportSVG} from './asset-export';
import {safeFilename} from './assets';
import styles from './asset-summary.module.css';

const decimal=(n:number)=>Number(n.toFixed(2));
const size=({width,height}:{width:number;height:number})=>decimal(width)+' × '+decimal(height);

export function AssetName({doc,id,busy=false}:{doc:DesignDocument;id:string;busy?:boolean}){
 const {aliases,rename,persistAlias}=useContext(Destination)!;
 const [issue,setIssue]=useState('');
 const saved=doc.nodes[id].exportAlias;
 function commit(name:string){
  try{persistAlias?.(id,name);rename(id,'');setIssue('');}catch(e){setIssue((e as Error).message);}
 }
 const base=safeFilename(assetBaseName(doc,id)),alias=aliases.get(id),name=alias||base;
 const suggested=suggestedAssetName(doc,id);
 const [draft,setDraft]=useState<string>();
 const candidate=draft===undefined?alias:cleanAssetAlias(draft);
 const changed=!!candidate&&candidate!==base;
 const hint=changed?'临时文件名':saved?'已保存交付别名':suggested?'父级建议 · '+suggested:'使用图层名称';
 return <div className={styles.naming}>
   <label><span>文件名</span><input aria-label="切图文件名" title="修改后可保存为交付别名，倍率后缀和扩展名自动添加" disabled={busy}
     value={draft??name} maxLength={80} placeholder={base}
     onChange={e=>{setIssue('');setDraft(e.target.value);}}
     onKeyDown={e=>{
       if(e.nativeEvent.isComposing)return;
       if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setDraft(undefined);e.currentTarget.select();}
       if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}
     }}
     onBlur={()=>{if(draft!==undefined&&draft!==name)rename(id,draft===base?'':draft);setDraft(undefined);}}/></label>
   {alias?<button type="button" disabled={busy} title={'恢复 '+base} onClick={()=>rename(id,'')}>重置</button>:
     suggested&&suggested!==base?<button type="button" disabled={busy} title={'使用建议名 '+suggested} onClick={()=>rename(id,suggested)}>用建议名</button>:null}
   {/* Keep the save button in place between pointerdown, input blur and click. */}
   {(persistAlias||alias||saved||suggested)&&<small role="status" title={hint}>{hint}</small>}
   {persistAlias&&<button type="button" style={{gridColumn:'1/-1'}} disabled={busy||doc.nodes[id].locked||!changed}
      onClick={()=>{if(changed)commit(candidate);}}>保存交付别名</button>}
   {persistAlias&&saved&&<button type="button" disabled={busy||doc.nodes[id].locked} onClick={()=>commit('')}>清除交付别名</button>}
   {issue&&<small role="alert">{issue}</small>}
 </div>;
}

export function AssetMetrics({doc,plan}:{doc:DesignDocument;plan:ExportPlan}){
 const placement=exportPlacement(doc,plan);
 if(!placement)return null;
 const {layerSize,exportSize,placementOffset:{x,y}}=placement;
 return <dl className={styles.dimensions} aria-label="切图尺寸与偏移">
   <div><dt>图层尺寸</dt><dd>{size(layerSize)}</dd></div>
   <div><dt>导出边界</dt><dd>{size(exportSize)}</dd></div>
   <div><dt>放置偏移</dt><dd>X {decimal(x)}　Y {decimal(y)}</dd></div>
 </dl>;
}

type Preview={doc:DesignDocument;id:string;url?:string;svg?:string;error?:string};
export function AssetSummary({doc,id,images,onExport,editName=false}:{
 doc:DesignDocument;id:string;images:Pick<ImageCache,'dataURL'>;onExport:()=>void;editName?:boolean;
}){
 const {aliases}=useContext(Destination)!;
 const plan=useMemo(()=>{
   if(!isHandoffIcon(doc,id))return;
   try{return exportPlan(doc,{ids:[id]});}catch{return;}
 },[doc,id]);
 const [preview,setPreview]=useState<Preview>(),[feedback,setFeedback]=useState<{label:string;manual?:string}>();
 const request=useRef(0);
 useEffect(()=>{
   const token=++request.current;
   setFeedback(undefined);setPreview(undefined);
   if(!plan)return;
   let url:string|undefined;
   const timer=setTimeout(()=>{
     void renderExportSVG(doc,{ids:[id]},key=>images.dataURL(key),()=>{
       if(token!==request.current)throw Error('选区已变化');
     }).then(svg=>{
       if(token!==request.current)return;
       url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
       setPreview({doc,id,url,svg});
     }).catch(error=>{if(token===request.current)setPreview({doc,id,error:error.message||'预览失败'});});
   },75);
   return ()=>{request.current++;clearTimeout(timer);if(url)URL.revokeObjectURL(url);};
 },[doc,id,images,plan]);
 if(!plan)return null;
 const ready=preview?.id===id&&preview.doc===doc?preview:undefined;
 async function copyValue(value:string,label:string){
   const token=request.current;
   const copied=await copyText(value);
   if(request.current===token)setFeedback({label,manual:copied?undefined:value});
 }
 const base=aliases.get(id)||safeFilename(plan.name);
 return <section className={styles.asset} aria-label="图标资源">
   <div className={styles.title}><strong>资源</strong><span>1× · px</span>
     <button type="button" title="按 1× 设计像素复制完整精度的尺寸与放置偏移" onClick={()=>void copyValue(JSON.stringify({name:base,unit:'px',...exportPlacement(doc,plan)},null,2),'尺寸与偏移')}>复制尺寸与偏移</button></div>
   <div className={styles.overview}>
     <div className={styles.thumbnail} aria-busy={!ready}>
       {ready?.url?<img alt="图标切图预览" src={ready.url}/>:ready?.error?'!':'…'}
     </div>
     <AssetMetrics doc={doc} plan={plan}/>
   </div>
   {editName?<AssetName key={id} doc={doc} id={id}/>:<strong className={styles.filename} title={base}>{base}</strong>}
   <div className={styles.actions}>
     <button type="button" disabled={!ready?.svg} onClick={()=>ready?.svg&&void copyValue(ready.svg,'SVG')}>复制 SVG</button>
     <button type="button" onClick={onExport}>导出设置</button>
   </div>
   {ready?.error&&<small role="alert">{ready.error}</small>}
   {feedback&&<small role="status">{feedback.manual?'请手动复制':'已复制'}{feedback.label}</small>}
   {feedback?.manual&&<textarea readOnly value={feedback.manual} aria-label={'手动复制 '+feedback.label} onFocus={e=>e.currentTarget.select()}/>}
   <details><summary>如何放置切图</summary>
    描边、特效或旋转会改变导出边界。以图层在画布上的外框左上角为原点，加上 X、Y 偏移后放置。负值向左或向上，倍率不改变设计尺寸。
   </details>
 </section>;
}
