import type {DesignDocument,DesignNode,Layout} from '@design/document';
import {invert,nodeBounds,unionBounds,worldMatrix,type Point} from './geometry';
import {defaultLayoutItem,resolveLayout} from './layout';

type Geometry={id:string;x:number;y:number;width?:number;height?:number;rotation?:number};
type Sizing=Partial<Pick<DesignNode,'width'|'height'|'layout'|'layoutItem'|'textAutoHeight'|'textAutoWidth'>>;
const epsilon=.00001;
type FlowDirection=Exclude<Layout['mode'],'none'>;

/** Pasted SVGs use a movable group around a clipping viewport. Operate on
 * the viewport without adding another wrapper, losing clips or replacing IDs. */
export function layoutTarget(doc:DesignDocument,node:DesignNode){
 if(node.type!=='group'||node.component||node.instance||node.children.length!==1)return node;
 const child=doc.nodes[node.children[0]];
 if(child.type==='frame'&&child.visible&&child.clipContent&&!child.rotation&&!child.instance&&!child.component&&
    Math.abs(child.x)+Math.abs(child.y)+Math.abs(node.width-child.width)+Math.abs(node.height-child.height)<epsilon)return child;
 return node;
}

/** Convert a free layout in the current transaction. Infer the visual order,
 * outer insets and average clear gap before the first layout pass moves anything. */
export function enableFlow(doc:DesignDocument,frame:DesignNode,base:Layout,direction?:FlowDirection){
 const items=frame.children.map(id=>doc.nodes[id]).filter(n=>n.visible&&n.layoutItem?.position!=='absolute')
   .map(n=>({id:n.id,box:nodeBounds(n)}));
 const layout:Layout={...base,mode:direction||'horizontal'};
 frame.layout=layout;
 if(!items.length)return;
 const bounds=unionBounds(items.map(i=>i.box));
 const occupied=items.reduce((a,{box})=>({width:a.width+box.width,height:a.height+box.height}),{width:0,height:0});
 // A row spans at least the sum of its widths, a column the sum of its heights.
 const xSpace=bounds.width-occupied.width,ySpace=bounds.height-occupied.height;
 const fitsRow=xSpace>=-epsilon,fitsColumn=ySpace>=-epsilon;
 if(!direction&&items.length>1&&(fitsRow===fitsColumn?bounds.height>bounds.width:fitsColumn))layout.mode='vertical';
 const horizontal=layout.mode==='horizontal',axis=horizontal?'x':'y',cross=horizontal?'y':'x';
 const crossSize=horizontal?'height':'width';
 items.sort((a,b)=>a.box[axis]-b.box[axis]);
 const flowIds=new Set(items.map(i=>i.id));
 let next=0;
 frame.children=frame.children.map(id=>flowIds.has(id)?items[next++].id:id);
 const inset=(v:number)=>v<epsilon?0:v;
 layout.padding=[inset(bounds.y),inset(frame.width-bounds.x-bounds.width),
   inset(frame.height-bounds.y-bounds.height),inset(bounds.x)];
 layout.gap=items.length>1?inset((horizontal?xSpace:ySpace)/(items.length-1)):0;
 // Match mixed-size siblings along their shared leading edge, center or trailing edge.
 const error=(ratio:number)=>items.reduce((sum,{box})=>sum+
   Math.abs(box[cross]-bounds[cross]-(bounds[crossSize]-box[crossSize])*ratio),0);
 const start=error(0),center=error(.5),end=error(1);
 layout.align=start<=Math.min(center,end)?'start':center<=end?'center':'end';
 // With overlapping artwork there may be no room for a nonnegative gap.
 // Grow only the overflowing axis instead of clipping subsequent children.
 const [top,right,bottom,left]=layout.padding;
 if(horizontal&&occupied.width+left+right>frame.width+epsilon&&frame.layoutItem?.widthMode!=='fill')layout.widthMode='hug';
 if(!horizontal&&occupied.height+top+bottom>frame.height+epsilon&&frame.layoutItem?.heightMode!=='fill')layout.heightMode='hug';
}

export function autoLayoutParent(doc:DesignDocument,id:string){
 const parent=doc.nodes[doc.nodes[id]?.parentId];
 return doc.nodes[id]?.layoutItem?.position!=='absolute'&&parent?.type==='frame'&&parent.layout&&parent.layout.mode!=='none'?parent:undefined;
}

/** An explicitly changed dimension becomes fixed, unless this edit also specifies its sizing rule. */
export function applyManualSizing(doc:DesignDocument,node:DesignNode,patch:Sizing){
 for(const size of ['width','height'] as const){
  const value=patch[size];if(value===undefined||Math.abs(value-node[size])<epsilon)continue;
  const parent=autoLayoutParent(doc,node.id),mode=size==='width'?'widthMode':'heightMode';
  if(parent?.layout?.align==='stretch'&&size===(parent.layout.mode==='horizontal'?'height':'width'))throw new Error('此方向由父容器的拉伸对齐控制，请先调整父容器的交叉轴对齐');
  if(node.layoutItem?.[mode]==='fill'&&patch.layoutItem?.[mode]===undefined)node.layoutItem={...node.layoutItem,[mode]:'fixed'};
  if(node.layout?.[mode]==='hug'&&patch.layout?.[mode]===undefined)node.layout={...node.layout,[mode]:'fixed'};
  if(size==='height'&&node.textAutoHeight&&patch.textAutoHeight===undefined)node.textAutoHeight=false;
  if(node.textAutoWidth&&patch.textAutoWidth===undefined){node.textAutoWidth=false;if(size==='width'&&patch.textAutoHeight===undefined)node.textAutoHeight=true;}
 }
}

/** Move selected visible siblings one place in flow order, preserving relative order and hidden slots. */
export function nudgeLayout(doc:DesignDocument,parent:DesignNode,ids:string[],x:number,y:number){
 const inverse=invert(worldMatrix(doc,parent.id)),dx=inverse[0]*x+inverse[2]*y,dy=inverse[1]*x+inverse[3]*y;
 const horizontal=parent.layout!.mode==='horizontal',main=horizontal?dx:dy,cross=horizontal?dy:dx;
 if(Math.abs(main)<epsilon||Math.abs(main)+epsilon<Math.abs(cross))return;
 const selected=new Set(ids),visible=parent.children.filter(id=>doc.nodes[id].visible&&doc.nodes[id].layoutItem?.position!=='absolute');
 if(main>0){for(let i=visible.length-2;i>=0;i--)if(selected.has(visible[i])&&!selected.has(visible[i+1]))[visible[i],visible[i+1]]=[visible[i+1],visible[i]];}
 else for(let i=1;i<visible.length;i++)if(selected.has(visible[i])&&!selected.has(visible[i-1]))[visible[i],visible[i-1]]=[visible[i-1],visible[i]];
 let at=0;parent.children=parent.children.map(id=>doc.nodes[id].visible&&doc.nodes[id].layoutItem?.position!=='absolute'?visible[at++]:id);
}

export interface LayoutDropPlan {parentId:string;children:string[];moving:string[];before?:string;line:[Point,Point]}
/** Plan against the immutable drag baseline, so animated siblings cannot move the hit thresholds. */
export function planLayoutDrag(doc:DesignDocument,updates:Geometry[]):LayoutDropPlan[]{
 const groups=new Map<string,Geometry[]>();
 for(const update of updates){const parent=autoLayoutParent(doc,update.id);if(!parent)continue;const group=groups.get(parent.id)||[];group.push(update);groups.set(parent.id,group);}
 const plans:LayoutDropPlan[]=[];for(const [parentId,group]of groups){
  const parent=doc.nodes[parentId],selected=new Set(group.map(n=>n.id)),moving=parent.children.filter(id=>selected.has(id)),rest=parent.children.filter(id=>!selected.has(id));
  const horizontal=parent.layout!.mode==='horizontal',axis=horizontal?'x':'y',cross=horizontal?'y':'x',size=horizontal?'width':'height',crossSize=horizontal?'height':'width';
  const bounds=unionBounds(group.map(update=>nodeBounds({...doc.nodes[update.id],x:update.x,y:update.y}))),point={main:bounds[axis]+bounds[size]/2,cross:bounds[cross]+bounds[crossSize]/2};
  const rows:{ids:string[];start:number;end:number}[]=[];
  for(const id of rest.filter(id=>doc.nodes[id].visible&&doc.nodes[id].layoutItem?.position!=='absolute')){
   const box=nodeBounds(doc.nodes[id]),last=rows.at(-1);
   if(!last||parent.layout!.wrap&&box[cross]>=last.end-epsilon&&box[cross]>last.start+epsilon)rows.push({ids:[id],start:box[cross],end:box[cross]+box[crossSize]});
   else{last.ids.push(id);last.start=Math.min(last.start,box[cross]);last.end=Math.max(last.end,box[cross]+box[crossSize]);}
  }
  if(!rows.length)continue;
  const distance=(row:typeof rows[number])=>Math.max(row.start-point.cross,0,point.cross-row.end);
  const row=rows.reduce((best,value)=>distance(value)<distance(best)?value:best),at=rows.indexOf(row);
  const before=row.ids.find(id=>{const box=nodeBounds(doc.nodes[id]);return point.main<box[axis]+box[size]/2;})||rows[at+1]?.ids[0];
  const index=before?rest.indexOf(before):rest.length,neighbor=doc.nodes[before||row.ids.at(-1)!],box=nodeBounds(neighbor);
  const lineMain=before?box[axis]-parent.layout!.gap/2:box[axis]+box[size]+parent.layout!.gap/2;
  const markerRow=before?rows.find(value=>value.ids.includes(before))!:row;
  const line:[Point,Point]=horizontal?[{x:lineMain,y:markerRow.start},{x:lineMain,y:markerRow.end}]:[{x:markerRow.start,y:lineMain},{x:markerRow.end,y:lineMain}];
  rest.splice(index,0,...moving);plans.push({parentId,children:rest,moving,before,line});
 }
 return plans;
}

/** Drop commits the exact same order used by the transient preview. */
export function reorderLayoutDrag(doc:DesignDocument,updates:Geometry[]):Set<string>{
 const handled=new Set(updates.filter(update=>autoLayoutParent(doc,update.id)).map(update=>update.id));
 for(const plan of planLayoutDrag(doc,updates))doc.nodes[plan.parentId].children=plan.children;
 return handled;
}

/** Copy only affected subtrees; never clone a whole near-10k-layer file per pointer event. */
export function layoutDragPreview(doc:DesignDocument,plans:LayoutDropPlan[],limit=2000){
 const geometry=new Map<string,{x:number;y:number;width:number;height:number}>(),lines=new Map<string,[Point,Point]>();
 let remaining=limit;
 for(const plan of plans){
  const ids:string[]=[],visit=(id:string)=>{if(ids.length>=remaining)throw new Error('PREVIEW_BUDGET');ids.push(id);doc.nodes[id].children.forEach(visit);};
  try{
   visit(plan.parentId);remaining-=ids.length;
   const nodes=Object.fromEntries(ids.map(id=>[id,structuredClone(doc.nodes[id])]));nodes[plan.parentId].children=[...plan.children];
   const local={...doc,pages:[{id:'layout-preview',name:'',children:[plan.parentId]}],nodes};resolveLayout(local);
   for(const id of ids){const n=nodes[id];geometry.set(id,{x:n.x,y:n.y,width:n.width,height:n.height});}
   const parent=nodes[plan.parentId],horizontal=parent.layout!.mode==='horizontal';
   const first=nodes[plan.moving[0]],box=nodeBounds(first),gap=parent.layout!.gap/2;
   lines.set(parent.id,horizontal?[{x:box.x-gap,y:box.y},{x:box.x-gap,y:box.y+box.height}]:[{x:box.x,y:box.y-gap},{x:box.x+box.width,y:box.y-gap}]);
  }catch{lines.set(plan.parentId,plan.line);}
 }
 return {geometry,lines};
}

// Resolve both sides of an explicit sizing choice in a single transaction.
export type FlowSizing='fixed'|'fill'|'hug';
export function flowSizing(node:DesignNode,axis:'width'|'height'):FlowSizing{
 const mode=axis==='width'?'widthMode':'heightMode';
 if(node.layoutItem?.[mode]==='fill')return 'fill';
 if(node.layout&&node.layout.mode!=='none'&&node.layout[mode]==='hug')return 'hug';
 if(node.text&&(node.textAutoWidth||axis==='height'&&node.textAutoHeight))return 'hug';
 return 'fixed';
}
export function setFlowSizing(doc:DesignDocument,id:string,axis:'width'|'height',value:FlowSizing){
 const parent=autoLayoutParent(doc,id),node=doc.nodes[id],rule=axis==='width'?'widthMode':'heightMode';
 if(!parent?.layout)throw new Error('请选择自动布局内的流式图层');
 const own=node.layout&&node.layout.mode!=='none'?node.layout:undefined;
 if(value==='hug'&&!node.text&&!own)throw new Error('只有文字和自动布局容器可以适应内容');
 if(value==='fill'&&parent.layout[rule]==='hug')parent.layout[rule]='fixed';
 // A content- or parent-driven size no longer has a literal variable value.
 if(value!=='fixed'&&node.variableBindings){
   delete node.variableBindings[axis];
   if(node.text&&axis==='width'&&value==='hug')delete node.variableBindings.height;
   if(!Object.keys(node.variableBindings).length)delete node.variableBindings;
 }
 const item=node.layoutItem??=defaultLayoutItem();
 item[rule]=value==='fill'?'fill':'fixed';
 if(own)own[rule]=value==='hug'?'hug':'fixed';
 if(node.text){
  if(axis==='width'){
   const wasAuto=node.textAutoWidth;
   node.textAutoWidth=value==='hug';
   if(node.textAutoWidth){node.textAutoHeight=true;item.heightMode='fixed';}
   else if(wasAuto)node.textAutoHeight=item.heightMode!=='fill';
  }else{
   if(value!=='hug')node.textAutoWidth=false;
   node.textAutoHeight=value==='hug';
  }
 }
}

/** Both axes must become content-driven together for auto-width text. */
export function textSizingPatch(node:DesignNode,mode:'width'|'auto'|'fixed'):Sizing{
 const patch:Sizing={textAutoWidth:mode==='width',textAutoHeight:mode!=='fixed'};
 if(node.layoutItem&&node.layoutItem.position!=='absolute'&&mode!=='fixed'){
   patch.layoutItem={...node.layoutItem,heightMode:'fixed'};
   if(mode==='width')patch.layoutItem.widthMode='fixed';
 }
 return patch;
}
