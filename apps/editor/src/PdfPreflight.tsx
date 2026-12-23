import {useMemo} from 'react';
import type {DesignDocument} from '@design/document';
import type {HandoffResource} from '../../../packages/editor-core/src/handoff';
import {pdfAppearanceReport} from '@design/renderer-konva';

export function PdfPreflight({doc,items}:{doc:DesignDocument;items:HandoffResource[]}){
 const warnings=useMemo(()=>items.flatMap(r=>{
  if(!r.rules.some(rule=>rule.format==='PDF'))return [];
  try{return pdfAppearanceReport(doc,r.target).map(note=>r.name+' / '+note);}
  catch{return [r.name+' · 无法预检，请检查切图范围'];}
 }),[doc,items]);
 if(!warnings.length)return null;
 return <details open style={{gridColumn:'1 / -1',maxHeight:110,overflow:'auto',fontSize:12,lineHeight:1.7,color:'#995708'}}>
   <summary>PDF 导出说明 · {warnings.length} 项处理</summary>
   {warnings.map((warning,i)=><div key={i}>{warning}</div>)}
 </details>;
}
