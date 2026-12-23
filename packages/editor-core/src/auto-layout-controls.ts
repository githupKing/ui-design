import type {DesignDocument,DesignNode,Layout} from '@design/document';
import {isLocked,nodeBounds,worldMatrix,type Point,type Matrix} from './geometry';
import {resolveLayout} from './layout';
export interface LayoutControl {kind:'gap'|'lineGap'|'padding';side?:number;axis:'x'|'y';direction:1|-1;value:number;point:Point}
export interface LayoutControlPlan {id:string;matrix:Matrix;layout:Layout;width:number;height:number;controls:LayoutControl[]}
export type Alignment='start'|'center'|'end';
/** The pad shows physical positions, even when the flow is vertical. */
export function alignFlow(layout:Layout,x:Alignment,y:Alignment):Layout{
 const vertical=layout.mode==='vertical';
 return {...layout,justify:vertical?y:x,align:vertical?x:y};
}
export function flowPosition(layout:Layout){
 const main=layout.justify||'start';
 return layout.mode==='vertical'?{x:layout.align,y:main}:{x:main,y:layout.align};
}
export function editInsets(layout:Layout,sides:readonly number[],value:number):Layout{
 const padding:Layout['padding']=[...layout.padding];
 for(const i of sides)padding[i]=value;
 return {...layout,padding};
}
export function autoLayoutControls(doc:DesignDocument,ids:string[]):LayoutControlPlan|undefined{
  if(ids.length!==1)return;const n=doc.nodes[ids[0]];
  if(n?.type!=='frame'||!n.layout||n.layout.mode==='none'||isLocked(doc,n.id))return;
  const [t,r,b,l]=n.layout.padding,controls:LayoutControl[]=[
    {kind:'padding',side:0,axis:'y',direction:1,value:t,point:{x:n.width/2,y:t/2}},
    {kind:'padding',side:1,axis:'x',direction:-1,value:r,point:{x:n.width-r/2,y:n.height/2}},
    {kind:'padding',side:2,axis:'y',direction:-1,value:b,point:{x:n.width/2,y:n.height-b/2}},
    {kind:'padding',side:3,axis:'x',direction:1,value:l,point:{x:l/2,y:n.height/2}}
  ];
  const horizontal=n.layout.mode==='horizontal',axis=horizontal?'x':'y',cross=horizontal?'y':'x',size=horizontal?'width':'height',crossSize=horizontal?'height':'width';
  const items=n.children.map(id=>doc.nodes[id]).filter(n=>n.visible&&n.layoutItem?.position!=='absolute');
  if(n.layout.justify!=='space-between')for(let i=1;i<items.length;i++){
    const a=nodeBounds(items[i-1]),b=nodeBounds(items[i]);
    if(n.layout.columns&&horizontal&&n.layout.wrap&&Math.abs(b.x-a.x-a.width-n.layout.gap)>.001)continue;
    if(b[axis]<a[axis]+a[size]-.001||b[cross]>=a[cross]+a[crossSize]-.001||a[cross]>=b[cross]+b[crossSize]-.001)continue;
    controls.push({kind:'gap',axis,direction:1,value:n.layout.gap,point:{x:horizontal?(a.x+a.width+b.x)/2:(Math.max(a.x,b.x)+Math.min(a.x+a.width,b.x+b.width))/2,y:horizontal?(Math.max(a.y,b.y)+Math.min(a.y+a.height,b.y+b.height))/2:(a.y+a.height+b.y)/2}});
  }
  // A new run starts beyond the previous row's full cross extent, even
  // when its last sibling is shorter, rotated or center aligned.
  if(n.layout.wrap&&!n.layout.alignContent?.startsWith('space-')){
    const rows:{start:number;end:number}[]=[];
    for(const item of items){
      const box=nodeBounds(item),row=rows.at(-1),start=box[cross],end=start+box[crossSize];
      if(!row||start>=row.end-.00001&&start>row.start+.00001)rows.push({start,end});
      else{row.start=Math.min(row.start,start);row.end=Math.max(row.end,end);}
    }
    for(let i=1;i<rows.length;i++){
      const center=(rows[i].start+rows[i-1].end)/2;
      controls.push({kind:'lineGap',axis:cross,direction:1,value:n.layout.lineGap??n.layout.gap,
        point:horizontal?{x:(l+n.width-r)/2,y:center}:{x:center,y:(t+n.height-b)/2}});
    }
  }
  return {id:n.id,matrix:worldMatrix(doc,n.id),layout:structuredClone(n.layout),width:n.width,height:n.height,controls};
}
/** Option changes opposite padding; Shift changes all four sides. One final layout is committed. */
export function layoutControlValue(plan:LayoutControlPlan,handle:LayoutControl,delta:number,modifiers:{alt?:boolean;shift?:boolean}={}):Layout{
  const value=Math.max(0,Math.min(10000,Math.round(handle.value+delta*handle.direction))),layout=structuredClone(plan.layout);
  if(handle.kind!=='padding')layout[handle.kind]=value;
  else if(modifiers.shift)layout.padding=[value,value,value,value];
  else{layout.padding[handle.side!]=value;if(modifiers.alt)layout.padding[(handle.side!+2)%4]=value;}
  return layout;
}
/** Gesture previews are transient; cancel restores original geometry and never writes history. */
export function autoLayoutPreview(doc:DesignDocument,id:string,layout:Layout,limit=3000){
  const ids:string[]=[],walk=(key:string)=>{if(ids.length>=limit)throw new Error('PREVIEW_BUDGET');ids.push(key);doc.nodes[key].children.forEach(walk);};
  try{walk(id);}catch{return undefined;}
  const nodes:Record<string,DesignNode>=Object.fromEntries(ids.map(key=>[key,structuredClone(doc.nodes[key])]));nodes[id].layout=layout;
  const local={...doc,pages:[{id:'layout-preview',name:'',children:[id]}],nodes};resolveLayout(local);
  return nodes;
}
