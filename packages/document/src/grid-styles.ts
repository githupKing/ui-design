import type {DesignDocument,DesignNode,GridStyle,LayoutGrid} from './types';

export function effectiveGrids(doc:DesignDocument,node:DesignNode):LayoutGrid[]{
  const style=node.gridStyleId?doc.styles[node.gridStyleId]:undefined;
  return style?.kind==='grid'?style.value:node.layoutGrids||[];
}
/** Keep a materialized fallback for detached libraries and older consumers. */
export function materializeGridStyles(doc:DesignDocument){
  for(const node of Object.values(doc.nodes))if(node.gridStyleId){
    const style=doc.styles[node.gridStyleId];
    if(style?.kind==='grid')node.layoutGrids=structuredClone(style.value);
  }
}
export function detachGridStyle(doc:DesignDocument,node:DesignNode){
  if(node.gridStyleId)node.layoutGrids=structuredClone(effectiveGrids(doc,node));
  delete node.gridStyleId;
}
export function gridStyle(doc:DesignDocument,id:string):GridStyle{
  const style=doc.styles[id];if(style?.kind!=='grid')throw new Error('网格样式不存在');return style;
}
