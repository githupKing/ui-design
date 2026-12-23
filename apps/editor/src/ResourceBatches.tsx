import {useEffect,useMemo,useState} from 'react';
import {resourceBatches} from '@design/renderer-konva';
import type {HandoffResource} from '../../../packages/editor-core/src/handoff';

export function useResourceBatches(chosen:HandoffResource[],busy:boolean){
 const batches=useMemo(()=>resourceBatches(chosen),[chosen]);
 const [part,setPart]=useState(0);
 useEffect(()=>setPart(0),[batches]);
 const index=Math.min(part,batches.length-1);
 const batch=batches[index];
 const picker=batches.length>1&&(
  <select aria-label="导出分包" disabled={busy} value={index}
   onChange={e=>setPart(Number(e.target.value))}>
   {batches.map((b,i)=><option key={b.archive} value={i}>
     第 {i+1} / {batches.length} 包 · {b.count} 个文件
   </option>)}
  </select>
 );
 return {batch,picker,total:batches.reduce((sum,b)=>sum+b.count,0)};
}
