import type {DesignDocument} from '@design/document';
import {isLocked,nodeBounds,topLevelSelection,unionBounds,worldMatrix,type Bounds,type Matrix,type Point} from './geometry';

export type ArrangementAxis='x'|'y';
export type ArrangementAction={kind:'gap';axis:ArrangementAxis;value:number}|{kind:'swap';sourceId:string;targetId:string}|{kind:'tidy';columns?:number;horizontalGap?:number;verticalGap?:number};
export interface ArrangementUpdate {id:string;x:number;y:number}
export interface ArrangementEntry {id:string;box:Bounds;position:Point}
export interface ArrangementTrack {axis:ArrangementAxis;ids:string[];gaps:number[];advances:number[]}
export interface SmartArrangement {
  ids:string[];parentId:string;matrix:Matrix;entries:Record<string,ArrangementEntry>;
  tracks:Record<ArrangementAxis,ArrangementTrack[]>;primary:ArrangementAxis;
}
export type ArrangementHandle={kind:'gap';axis:ArrangementAxis;before:string;after:string;beforeIds?:string[];afterIds?:string[];value:number;point:Point}
  |{kind:'swap';id:string;point:Point};
const epsilon=.00001;
const other=(axis:ArrangementAxis)=>axis==='x'?'y':'x';
const size=(axis:ArrangementAxis)=>axis==='x'?'width':'height';

/** Group by a shared perpendicular span, not a transitive chain of overlapping boxes. */
function tracks(entries:ArrangementEntry[],axis:ArrangementAxis):ArrangementTrack[]{
  const cross=other(axis),crossSize=size(cross),dimension=size(axis);
  const sorted=[...entries].sort((a,b)=>a.box[cross]-b.box[cross]||a.box[axis]-b.box[axis]||a.id.localeCompare(b.id));
  const lanes:{entries:ArrangementEntry[];start:number;end:number;starts:Set<number>}[]=[];
  for(const entry of sorted){
    const start=entry.box[cross],end=start+entry.box[crossSize],last=lanes.at(-1),axisStart=Math.round(entry.box[axis]/epsilon);
    if(last&&Math.min(end,last.end)-Math.max(start,last.start)>epsilon&&!last.starts.has(axisStart)){
      last.entries.push(entry);last.starts.add(axisStart);last.start=Math.max(start,last.start);last.end=Math.min(end,last.end);
    }else lanes.push({entries:[entry],start,end,starts:new Set([axisStart])});
  }
  return lanes.map(lane=>{
    const ordered=lane.entries.sort((a,b)=>a.box[axis]-b.box[axis]||a.id.localeCompare(b.id));
    return {axis,ids:ordered.map(e=>e.id),gaps:ordered.slice(1).map((e,i)=>e.box[axis]-ordered[i].box[axis]-ordered[i].box[dimension]),advances:ordered.slice(1).map((e,i)=>e.box[axis]-ordered[i].box[axis])};
  });
}
export const usableTrack=(track:ArrangementTrack)=>track.ids.length>1&&track.advances.every(step=>step>epsilon)&&track.gaps.every(Number.isFinite);

/** The plan is a drag-start snapshot. Hovering and preview never mutate the document. */
export function arrangementSelection(doc:DesignDocument,selection:string[]):SmartArrangement|undefined{
  if(selection.some(id=>!doc.nodes[id]))return;
  const ids=topLevelSelection(doc,selection);if(ids.length<3)return;
  const parentId=doc.nodes[ids[0]].parentId,parent=doc.nodes[parentId];
  if(parent?.layout&&parent.layout.mode!=='none'||parent?.mask)return;
  const entries:Record<string,ArrangementEntry>={};
  for(const id of ids){
    const n=doc.nodes[id];if(n.parentId!==parentId||isLocked(doc,id))return;
    let ancestor=doc.nodes[id];while(ancestor){if(!ancestor.visible)return;ancestor=doc.nodes[ancestor.parentId];}
    const box=nodeBounds(n);if(box.width<epsilon||box.height<epsilon)return;
    entries[id]={id,box,position:{x:n.x,y:n.y}};
  }
  const values=ids.map(id=>entries[id]),x=tracks(values,'x'),y=tracks(values,'y');
  const score=(list:ArrangementTrack[])=>list.filter(usableTrack).reduce((total,track)=>total+track.ids.length-1,0);
  const sx=score(x),sy=score(y);
  return {ids,parentId,matrix:worldMatrix(doc,parentId),entries,tracks:{x,y},primary:sx&&x.length>1||sx>=sy?'x':'y'};
}
export function smartArrangement(doc:DesignDocument,selection:string[]):SmartArrangement|undefined{
  const plan=arrangementSelection(doc,selection);
  return plan&&(['x','y'] as const).some(axis=>plan.tracks[axis].some(usableTrack))?plan:undefined;
}

export function arrangementBoxes(plan:SmartArrangement,updates:ArrangementUpdate[]=[]):Record<string,Bounds>{
  const positions=new Map(updates.map(n=>[n.id,n]));
  return Object.fromEntries(plan.ids.map(id=>{const e=plan.entries[id],p=positions.get(id);return [id,p?{...e.box,x:e.box.x+p.x-e.position.x,y:e.box.y+p.y-e.position.y}:e.box];}));
}
const bandBox=(ids:string[],boxes:Record<string,Bounds>)=>unionBounds(ids.map(id=>boxes[id]));
const bands=(plan:SmartArrangement)=>plan.tracks[plan.primary];
const bandAxis=(plan:SmartArrangement,axis:ArrangementAxis)=>axis!==plan.primary&&bands(plan).length>1&&bands(plan).some(usableTrack);
export function arrangementGaps(plan:SmartArrangement,axis:ArrangementAxis):number[]{
  if(!bandAxis(plan,axis))return plan.tracks[axis].filter(usableTrack).flatMap(t=>t.gaps);
  const boxes=arrangementBoxes(plan),all=bands(plan).map(t=>bandBox(t.ids,boxes));
  return all.slice(1).map((b,i)=>b[axis]-all[i][axis]-all[i][size(axis)]);
}
/** Keep the visual slot order stable even when neighbours overlap. */
export function minimumArrangementGap(plan:SmartArrangement,axis:ArrangementAxis):number{
  const boxes=arrangementBoxes(plan),lengths=bandAxis(plan,axis)?bands(plan).slice(0,-1).map(t=>bandBox(t.ids,boxes)[size(axis)]):plan.tracks[axis].filter(usableTrack).flatMap(t=>t.ids.slice(0,-1).map(id=>boxes[id][size(axis)]));
  return Math.max(-100000,...lengths.map(length=>Math.ceil((-length+.01)*100)/100));
}
function checkGap(value:number,minimum=-100000){
  if(!Number.isFinite(value)||value<minimum||value>100000)throw new Error(`间距应为 ${minimum} 到 100000 像素`);
}

export function arrangementHandles(plan:SmartArrangement,updates:ArrangementUpdate[]=[]):ArrangementHandle[]{
  const boxes=arrangementBoxes(plan,updates),box=(id:string)=>boxes[id];
  const handles:ArrangementHandle[]=[];
  for(const axis of ['x','y'] as const){const cross=other(axis),dimension=size(axis),crossSize=size(cross);
    const pairs=bandAxis(plan,axis)?bands(plan).slice(1).map((t,i)=>({beforeIds:bands(plan)[i].ids,afterIds:t.ids})):plan.tracks[axis].filter(usableTrack).flatMap(t=>t.ids.slice(1).map((id,i)=>({beforeIds:[t.ids[i]],afterIds:[id]})));
    for(const {beforeIds,afterIds}of pairs){
      const before=beforeIds[0],after=afterIds[0],a=bandBox(beforeIds,boxes),b=bandBox(afterIds,boxes);
      const value=b[axis]-a[axis]-a[dimension],middle=(Math.max(a[cross],b[cross])+Math.min(a[cross]+a[crossSize],b[cross]+b[crossSize]))/2;
      const main=a[axis]+a[dimension]+value/2;
      handles.push({kind:'gap',axis,before,after,beforeIds,afterIds,value,point:axis==='x'?{x:main,y:middle}:{x:middle,y:main}});
    }
  }
  const eligible=new Set(plan.ids);
  for(const id of eligible){const b=box(id);handles.push({kind:'swap',id,point:{x:b.x+b.width/2,y:b.y+b.height/2}});}
  return handles;
}

/** Equalize all selected rows/columns along this axis; the first edge of each stays anchored. */
export function arrangeGap(plan:SmartArrangement,axis:ArrangementAxis,value:number):ArrangementUpdate[]{
  checkGap(value,minimumArrangementGap(plan,axis));
  const result:ArrangementUpdate[]=[],dimension=size(axis);
  if(bandAxis(plan,axis)){
    const boxes=arrangementBoxes(plan),all=bands(plan);let cursor=bandBox(all[0].ids,boxes)[axis];
    for(const band of all){const bounds=bandBox(band.ids,boxes);for(const id of band.ids){const e=plan.entries[id];result.push({id,...e.position,[axis]:e.position[axis]+cursor-bounds[axis]});}cursor+=bounds[dimension]+value;}
    return result;
  }
  for(const track of plan.tracks[axis].filter(usableTrack)){
    let cursor=plan.entries[track.ids[0]].box[axis];
    for(const id of track.ids){const entry=plan.entries[id];result.push({id,...entry.position,[axis]:entry.position[axis]+cursor-entry.box[axis]});cursor+=entry.box[dimension]+value;}
  }
  return result;
}

/** Reflow every following band when an exchanged layer changes its row/column extent. */
export function arrangeSwap(plan:SmartArrangement,sourceId:string,targetId:string):ArrangementUpdate[]{
  if(sourceId===targetId)return [];
  const axis=plan.primary,cross=other(axis),dimension=size(axis),tracks=bands(plan);
  if(!tracks.some(t=>t.ids.includes(sourceId))||!tracks.some(t=>t.ids.includes(targetId)))throw new Error('请选择智能排列中的图层');
  const result:ArrangementUpdate[]=[],original=arrangementBoxes(plan),originalBands=tracks.map(t=>bandBox(t.ids,original));
  let crossCursor=originalBands[0][cross];
  for(const [row,track]of tracks.entries()){
    let cursor=plan.entries[track.ids[0]].box[axis];
    const rowUpdates:ArrangementUpdate[]=[];
    track.ids.forEach((slotId,i)=>{
      const id=slotId===sourceId?targetId:slotId===targetId?sourceId:slotId,entry=plan.entries[id],slot=plan.entries[slotId];
      rowUpdates.push({id,...entry.position,[axis]:entry.position[axis]+cursor-entry.box[axis],[cross]:entry.position[cross]+slot.box[cross]-entry.box[cross]+crossCursor-originalBands[row][cross]});
      if(i<track.ids.length-1&&entry.box[dimension]+track.gaps[i]<=epsilon)throw new Error('换位后的图层小于当前重叠间距，请先增大间距');
      cursor+=entry.box[dimension]+(track.gaps[i]??0);
    });
    result.push(...rowUpdates);
    const nextBounds=unionBounds(rowUpdates.map(u=>{const e=plan.entries[u.id];return {...e.box,x:e.box.x+u.x-e.position.x,y:e.box.y+u.y-e.position.y};}));
    if(row<tracks.length-1){const gap=originalBands[row+1][cross]-originalBands[row][cross]-originalBands[row][size(cross)];if(nextBounds[size(cross)]+gap<=epsilon)throw new Error('换位后的图层小于当前重叠间距，请先增大间距');crossCursor=nextBounds[cross]+nextBounds[size(cross)]+gap;}
  }
  return result;
}

export function arrangementTarget(plan:SmartArrangement,sourceId:string,point:Point):string|undefined{
  let target:string|undefined,best=Infinity;
  for(const id of plan.ids){
    if(id===sourceId)continue;const b=plan.entries[id].box;
    if(point.x<b.x||point.x>b.x+b.width||point.y<b.y||point.y>b.y+b.height)continue;
    const distance=((point.x-b.x)/b.width-.5)**2+((point.y-b.y)/b.height-.5)**2;
    if(distance<best){best=distance;target=id;}
  }
  return target;
}

const median=(values:number[],fallback=16)=>{if(!values.length)return fallback;const sorted=[...values].sort((a,b)=>a-b),i=Math.floor(sorted.length/2);return sorted.length%2?sorted[i]:(sorted[i-1]+sorted[i])/2;};
export function tidyDefaults(plan:SmartArrangement){
  const xs=plan.tracks.x.filter(usableTrack),ys=plan.tracks.y.filter(usableTrack);
  return {columns:xs.length?Math.max(...xs.map(t=>t.ids.length)):ys.length===1&&ys[0].ids.length===plan.ids.length?1:Math.ceil(Math.sqrt(plan.ids.length)),horizontalGap:median(arrangementGaps(plan,'x').filter(v=>v>=0)),verticalGap:median(arrangementGaps(plan,'y').filter(v=>v>=0))};
}
/** Explicit tidy: spatial reading order, fixed item sizes, row envelopes and one transaction. */
export function arrangeTidy(plan:SmartArrangement,options:Extract<ArrangementAction,{kind:'tidy'}>):ArrangementUpdate[]{
  const defaults=tidyDefaults(plan),columns=options.columns??defaults.columns,horizontalGap=options.horizontalGap??defaults.horizontalGap,verticalGap=options.verticalGap??defaults.verticalGap;
  if(!Number.isInteger(columns)||columns<1||columns>plan.ids.length)throw new Error(`每行数量应为 1 到 ${plan.ids.length} 的整数`);
  checkGap(horizontalGap);checkGap(verticalGap);
  const order=plan.tracks.x.flatMap(t=>t.ids),origin=bandBox(plan.ids,arrangementBoxes(plan)),result:ArrangementUpdate[]=[];
  let y=origin.y;
  for(let at=0;at<order.length;at+=columns){const row=order.slice(at,at+columns);let x=origin.x,height=0;
    for(const [i,id]of row.entries()){const e=plan.entries[id];result.push({id,x:e.position.x+x-e.box.x,y:e.position.y+y-e.box.y});height=Math.max(height,e.box.height);if(i<row.length-1&&e.box.width+horizontalGap<=epsilon)throw new Error('水平间距过小，请增大间距');x+=e.box.width+horizontalGap;}
    if(at+columns<order.length&&height+verticalGap<=epsilon)throw new Error('垂直间距过小，请增大间距');y+=height+verticalGap;
  }
  return result;
}

export function arrangementUpdates(plan:SmartArrangement,action:ArrangementAction){
  const updates=action.kind==='tidy'?arrangeTidy(plan,action):action.kind==='gap'?arrangeGap(plan,action.axis,action.value):arrangeSwap(plan,action.sourceId,action.targetId);
  if(updates.some(n=>!Number.isFinite(n.x)||!Number.isFinite(n.y)||Math.abs(n.x)>1000000||Math.abs(n.y)>1000000))throw new Error('排列超出画布坐标范围，请缩小间距');
  return updates;
}
