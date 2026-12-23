import {effectiveGrids,type Constraints,type DesignDocument,type DesignNode,type LayoutGrid} from '@design/document';
import {gridMetrics} from './layout-aids';

function nearestBand(grid:LayoutGrid,length:number,point:number){
  const m=gridMetrics(grid,length);if(m.count<1||m.size<=0)return undefined;
  const step=m.size+grid.gutter,index=Math.max(0,Math.min(m.count-1,Math.floor((point-m.offset)/step)));
  const next=Math.min(m.count-1,index+1),end=m.offset+index*step+m.size,nextStart=m.offset+next*step;
  return point>end&&Math.abs(point-nextStart)<Math.abs(point-end)?next:index;
}
function band(grid:LayoutGrid,length:number,index:number){
  const m=gridMetrics(grid,length);if(m.count<1||m.size<=0)return undefined;
  const start=m.offset+Math.min(m.count-1,index)*(m.size+grid.gutter);return {start,end:start+m.size};
}
/** Evaluate against the original size so repeated previews never drift between columns. */
export function constrainedAxis(oldParent:DesignNode,parent:DesignNode,oldGrids:LayoutGrid[],grids:LayoutGrid[],position:number,length:number,axis:'x'|'y',rule:Constraints['horizontal']='start'){
  const dimension=axis==='x'?'width':'height',kind=axis==='x'?'columns':'rows';
  let from={start:0,end:oldParent[dimension]},to={start:0,end:parent[dimension]};
  // Stacked grids use the first matching row/column system, independent of visual visibility.
  for(const grid of oldGrids.filter(g=>g.type===kind)){
    const current=grids.find(g=>g.id===grid.id&&g.type===kind);if(!current)continue;
    const point=rule==='end'?position+length:rule==='center'?position+length/2:position;
    const first=nearestBand(grid,oldParent[dimension],point);
    const last=['stretch','scale'].includes(rule)?nearestBand(grid,oldParent[dimension],position+length):first;
    if(first===undefined||last===undefined)continue;
    const a=band(grid,oldParent[dimension],first),b=band(grid,oldParent[dimension],last),c=band(current,parent[dimension],first),d=band(current,parent[dimension],last);
    if(!a||!b||!c||!d)continue;from={start:a.start,end:b.end};to={start:c.start,end:d.end};break;
  }
  const startDelta=to.start-from.start,endDelta=to.end-from.end;
  if(rule==='start')position+=startDelta;
  else if(rule==='end')position+=endDelta;
  else if(rule==='center')position+=(startDelta+endDelta)/2;
  else if(rule==='stretch'){position+=startDelta;length=Math.max(0,length+endDelta-startDelta);}
  else if(rule==='scale'&&from.end>from.start){const ratio=(to.end-to.start)/(from.end-from.start);position=to.start+(position-from.start)*ratio;length*=ratio;}
  return {position,length};
}
export function parentGrids(doc:DesignDocument,parent:DesignNode){return effectiveGrids(doc,parent);}
