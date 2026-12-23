import {layoutColumns,scalePath,resizeBoolean,type DesignDocument,type DesignNode,type LayoutItem} from '@design/document';
import {localMatrix,nodeBounds,transformPoint,unionBounds} from './geometry';
import {constrainedAxis,parentGrids} from './grid-constraints';
export const defaultLayoutItem=():LayoutItem=>({widthMode:'fixed',heightMode:'fixed',minWidth:0,maxWidth:100000,minHeight:0,maxHeight:100000,grow:1});
const near=(a:number,b:number)=>Math.abs(a-b)<.00001;
type EditedAxes=ReadonlyMap<string,ReadonlySet<'x'|'y'>>;
export function editedConstraintAxes(doc:DesignDocument,before:DesignDocument):EditedAxes{
  const result=new Map<string,Set<'x'|'y'>>();
  for(const n of Object.values(doc.nodes)){const old=before.nodes[n.id];if(!old||old.parentId!==n.parentId)continue;
    const axes=new Set<'x'|'y'>();if(!near(n.x,old.x)||!near(n.width,old.width))axes.add('x');if(!near(n.y,old.y)||!near(n.height,old.height))axes.add('y');if(axes.size)result.set(n.id,axes);
  }return result;
}
function resize(doc:DesignDocument,n:DesignNode,width:number,height:number,edited?:EditedAxes){
  width=Math.max(0,width);height=n.type==='line'?0:Math.max(0,height);
  if(n.type==='group'&&n.children.length){const sx=n.width?width/n.width:1,sy=n.height?height/n.height:1;for(const id of n.children){const child=doc.nodes[id];if(child.rotation&&!near(sx,sy))throw new Error('包含旋转图层的组合需要等比缩放');child.x*=sx;child.y*=sy;resize(doc,child,child.width*sx,child.height*sy,edited);}}
  // Layout can resize a free-layout frame after the gesture constraint pass. Carry that delta
  // through its descendants immediately, without overriding axes explicitly edited by the user.
  if(edited&&n.type==='frame')for(const id of n.children){const child=doc.nodes[id];if(n.layout&&n.layout.mode!=='none'&&child.layoutItem?.position!=='absolute')continue;
    for(const [axis,size,next,rule] of [['x','width',width,child.constraints?.horizontal],['y','height',height,child.constraints?.vertical]] as const){
      const delta=next-n[size];if(near(delta,0)||edited.get(id)?.has(axis))continue;
      const result=constrainedAxis(n,{...n,width,height},parentGrids(doc,n),parentGrids(doc,n),child[axis],child[size],axis,rule);
      const length=result.length;child[axis]=result.position;
      resize(doc,child,size==='width'?length:child.width,size==='height'?length:child.height,edited);
    }
  }
  resizeBoolean(n,width,height);
  if(n.path)scalePath(n.path,n.width?width/n.width:1,n.height?height/n.height:1);
  n.width=width;n.height=height;
}
/** Apply free-layout constraints only to axes not already changed by the current gesture. */
export function applyConstraints(doc:DesignDocument,before:DesignDocument){
  const visit=(id:string)=>{
    const parent=doc.nodes[id],oldParent=before.nodes[id];
    if(parent.type==='frame'&&oldParent){
      for(const childId of parent.children){const child=doc.nodes[childId],old=before.nodes[childId];if(!old||old.parentId!==parent.id||parent.layout&&parent.layout.mode!=='none'&&child.layoutItem?.position!=='absolute')continue;
        for(const [axis,size,rule] of [['x','width',child.constraints?.horizontal],['y','height',child.constraints?.vertical]] as const){
          const delta=parent[size]-oldParent[size];if(near(delta,0)||!near(child[axis],old[axis])||!near(child[size],old[size]))continue;
          const {position,length}=constrainedAxis(oldParent,parent,parentGrids(before,oldParent),parentGrids(doc,parent),old[axis],old[size],axis,rule);
          child[axis]=position;resize(doc,child,size==='width'?length:child.width,size==='height'?length:child.height);
        }
      }
    }
    parent.children.forEach(visit);
  };doc.pages.forEach(page=>page.children.forEach(visit));
}

/** Deterministic bottom-up intrinsic sizing and bounded repeated parent-to-child fill propagation. */
export function resolveLayout(doc:DesignDocument,measureText?:(node:DesignNode)=>number,edited:EditedAxes=new Map(),measureWidth?:(node:DesignNode)=>number){
  const order:string[]=[];const collect=(id:string)=>{doc.nodes[id].children.forEach(collect);order.push(id);};doc.pages.forEach(page=>page.children.forEach(collect));
  for(let pass=0;pass<66;pass++){
    let changed=false;
    const set=(n:DesignNode,values:Partial<Pick<DesignNode,'x'|'y'|'width'|'height'>>,children=true)=>{
      for(const [key,value] of Object.entries(values) as ['x'|'y'|'width'|'height',number][]){if(!Number.isFinite(value))throw new Error('布局尺寸无效');if(!near(n[key],value)){changed=true;if(children&&(key==='width'||key==='height'))resize(doc,n,key==='width'?value:n.width,key==='height'?value:n.height,edited);else n[key]=value;}}
    };
    for(const id of order){
      const n=doc.nodes[id];
      if(measureWidth&&n.text&&n.textAutoWidth)set(n,{width:Math.max(.01,measureWidth(n))});
      if(measureText&&n.text&&(n.textAutoHeight||n.textAutoWidth))set(n,{height:measureText(n)});
      if(n.type==='group'&&n.children.length&&!n.component&&!n.instance){
        const bounds=unionBounds(n.children.map(key=>nodeBounds(doc.nodes[key])));
        // A reflected group stores the opposite corner as its origin. Account for its
        // new extent as well as the old one, or each layout pass shifts it again.
        const origin=transformPoint(localMatrix(n),{x:bounds.x+(n.flipX?bounds.width:0),y:bounds.y+(n.flipY?bounds.height:0)});
        set(n,{x:origin.x,y:origin.y,width:bounds.width,height:bounds.height},false);for(const key of n.children){const child=doc.nodes[key];set(child,{x:child.x-bounds.x,y:child.y-bounds.y});}
      }
      const layout=n.layout;if(n.type!=='frame'||!layout||layout.mode==='none')continue;
      const horizontal=layout.mode==='horizontal',main=horizontal?'width':'height',cross=horizontal?'height':'width',mainMode=horizontal?'widthMode':'heightMode',crossMode=horizontal?'heightMode':'widthMode';
      const [top,right,bottom,left]=layout.padding,mainStart=horizontal?left:top,mainEnd=horizontal?right:bottom,crossStart=horizontal?top:left,crossEnd=horizontal?bottom:right;
      const items=n.children.map(key=>doc.nodes[key]).filter(child=>child.visible&&child.layoutItem?.position!=='absolute'),box=(child:DesignNode)=>nodeBounds({...child,x:0,y:0});
      const info=(child:DesignNode)=>child.layoutItem||defaultLayoutItem(),fill=(child:DesignNode)=>info(child)[mainMode]==='fill';
      const align=(child:DesignNode)=>info(child).alignSelf??layout.align;
      if(items.some(child=>child.rotation!==0&&(fill(child)||info(child)[crossMode]==='fill'||align(child)==='stretch')))throw new Error('旋转图层可参与排列；填充或拉伸前请将旋转恢复为 0°');
      if(layout[mainMode]==='hug'&&(layout.wrap||items.some(fill)))throw new Error('主轴适应内容不能同时使用自动换行或填充子图层，请将容器主轴设为固定');
      if(layout[crossMode]==='hug'&&items.some(child=>info(child)[crossMode]==='fill'))throw new Error('交叉轴适应内容不能同时包含填充子图层');
      for(const child of items){const sizing=info(child);if(child.textAutoWidth&&sizing.widthMode==='fill')throw new Error('文字填充宽度前请关闭自动宽度');if((child.textAutoHeight||child.textAutoWidth)&&sizing.heightMode==='fill')throw new Error('文字填充高度前请关闭自动高度');if(child.layout?.mode!=='none'&&child.layout&&((sizing.widthMode==='fill'&&child.layout.widthMode==='hug')||(sizing.heightMode==='fill'&&child.layout.heightMode==='hug')))throw new Error('子画板不能在同一方向同时适应内容和填充父级');}
      const minimum=(child:DesignNode)=>info(child)[horizontal?'minWidth':'minHeight'],maximum=(child:DesignNode)=>info(child)[horizontal?'maxWidth':'maxHeight'];
      const available=Math.max(0,n[main]-mainStart-mainEnd),rows:DesignNode[][]=[];let row:DesignNode[]=[],used=0;
      const grid=layoutColumns(layout,n.width,items);
      const slot=(child:DesignNode)=>grid!.size(info(child).columnSpan);
      for(const child of items){
        const size=grid?grid.span(info(child).columnSpan):fill(child)?minimum(child):box(child)[main];
        const gap=grid?0:layout.gap;
        if(layout.wrap&&row.length&&used+gap+size>(grid?.count??available)+.00001){rows.push(row);row=[];used=0;}
        used+=(row.length?gap:0)+size;row.push(child);
      }
      if(row.length)rows.push(row);
      for(const row of rows){
        if(grid){
          for(const child of row)if(fill(child))set(child,{width:Math.max(minimum(child),Math.min(maximum(child),slot(child)))});
          continue;
        }
        const flexible=row.filter(fill),fixed=row.filter(child=>!fill(child)).reduce((sum,child)=>sum+box(child)[main],0),sizes=new Map(flexible.map(child=>[child.id,minimum(child)]));
        let free=Math.max(0,available-fixed-Math.max(0,row.length-1)*layout.gap-flexible.reduce((s,child)=>s+minimum(child),0)),remaining=[...flexible];
        for(let i=0;remaining.length&&free>.00001&&i<=flexible.length;i++){const total=remaining.reduce((sum,child)=>sum+info(child).grow,0);let consumed=0;for(const child of remaining){const old=sizes.get(child.id)!,next=Math.min(maximum(child),old+free*info(child).grow/total);sizes.set(child.id,next);consumed+=next-old;}free-=consumed;remaining=remaining.filter(child=>sizes.get(child.id)!<maximum(child)-.00001);}
        for(const child of flexible)set(child,{[main]:sizes.get(child.id)!});
      }
      // A stretched sibling's old height must not keep a row tall after its
      // text shrinks. If every item stretches, keep the intrinsic row basis.
      const stretches=(child:DesignNode)=>(info(child)[crossMode]==='fill'||align(child)==='stretch')&&
        !(child.layout&&child.layout.mode!=='none'&&child.layout[crossMode]==='hug')&&
        !(cross==='height'?(child.textAutoHeight||child.textAutoWidth):child.textAutoWidth);
      const rowSizes=rows.map(row=>{
        const hasBasis=row.some(child=>!stretches(child));
        let extent=0,length=0;
        for(const child of row){
          const bounds=box(child);
          length+=bounds[main];
          const floor=info(child)[horizontal?'minHeight':'minWidth'];
          extent=Math.max(extent,stretches(child)?Math.max(floor,hasBasis?0:bounds[cross]):bounds[cross]);
        }
        return {main:length+Math.max(0,row.length-1)*layout.gap,cross:extent};
      });
      if(layout[mainMode]==='hug')set(n,{[main]:mainStart+mainEnd+Math.max(0,...rowSizes.map(row=>row.main))});
      const lineGap=layout.lineGap??layout.gap;
      const contentCross=rowSizes.reduce((sum,row)=>sum+row.cross,0)+Math.max(0,rows.length-1)*lineGap;
      if(layout[crossMode]==='hug')set(n,{[cross]:crossStart+crossEnd+contentCross});
      // Align the entire stack of wrapped rows as well as each child in its row.
      const extraCross=layout.wrap?Math.max(0,n[cross]-crossStart-crossEnd-contentCross):0;
      const stack=layout.alignContent??layout.align;
      const spacing=stack==='space-between'&&rows.length>1?extraCross/(rows.length-1)
        :stack==='space-around'&&rows.length?extraCross/rows.length:stack==='space-evenly'?extraCross/(rows.length+1):0;
      let crossCursor=crossStart+(stack==='center'?extraCross/2:stack==='end'?extraCross:stack==='space-around'?spacing/2:stack==='space-evenly'?spacing:0);
      rows.forEach((row,rowIndex)=>{
        const crossAvailable=!layout.wrap?Math.max(0,n[cross]-crossStart-crossEnd):rowSizes[rowIndex].cross;
        for(const child of row)if(stretches(child)){
          const limits=info(child),minimum=limits[horizontal?'minHeight':'minWidth'],maximum=limits[horizontal?'maxHeight':'maxWidth'];set(child,{[cross]:Math.max(minimum,Math.min(maximum,crossAvailable))});
        }
        const occupied=row.reduce((sum,child)=>sum+box(child)[main],0)+Math.max(0,row.length-1)*layout.gap,extra=grid?0:Math.max(0,n[main]-mainStart-mainEnd-occupied),justify=layout.justify||'start';
        let cursor=mainStart+(justify==='center'?extra/2:justify==='end'?extra:0);const gap=layout.gap+(justify==='space-between'&&row.length>1?extra/(row.length-1):0);
        for(const child of row){const bounds=box(child),offset=align(child)==='center'?(crossAvailable-bounds[cross])/2:align(child)==='end'?crossAvailable-bounds[cross]:0;
          const advance=grid?slot(child):bounds[main];
          const inset=(advance-bounds[main])*(justify==='center' ? .5 : justify==='end' ? 1 : 0);
          set(child,{x:(horizontal?cursor+inset:crossCursor+offset)-bounds.x,y:(horizontal?crossCursor+offset:cursor)-bounds.y});cursor+=advance+gap;}
        crossCursor+=rowSizes[rowIndex].cross+lineGap+spacing;
      });
    }
    if(!changed)return;
  }
  throw new Error('布局依赖无法收敛，请检查适应内容、填充和自动高度的组合');
}
