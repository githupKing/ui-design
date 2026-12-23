import {assertDocument,type DesignDocument,type GridStyle} from '@design/document';

/** An explicit, authorized library pull. Stable local IDs keep all frame bindings intact. */
export function importGridStyles(doc:DesignDocument,source:DesignDocument,fileId:string,version:number,idFactory:(prefix:string)=>string,selected?:string[]){
  assertDocument(source);
  const available=Object.entries(source.styles).filter((entry):entry is [string,GridStyle]=>entry[1].kind==='grid'&&!!entry[1].published&&!entry[1].library&&(!selected||selected.includes(entry[0])));
  const previous=new Map(Object.entries(doc.styles).filter((entry):entry is [string,GridStyle]=>entry[1].kind==='grid'&&entry[1].library?.fileId===fileId).map(([id,s])=>[s.library!.sourceId,{id,style:s}]));
  if(!available.length&&!previous.size)throw new Error('该文件尚未发布网格样式，请在源文件的网格样式菜单中发布');
  let detached=0;
  for(const [sourceId,entry] of previous)if((!selected||selected.includes(sourceId))&&!available.some(([id])=>id===sourceId)){delete entry.style.library;delete entry.style.published;detached++;}
  const ids=available.map(([sourceId,style])=>{
    const id=previous.get(sourceId)?.id||idFactory('style');
    doc.styles[id]={name:style.name,kind:'grid',value:structuredClone(style.value),library:{fileId,sourceId,version}};
    return id;
  });
  return {ids,detached};
}
