import {effectMargin,fillLayers,resolveNode,strokeLayers,strokeMaxWidth,strokeVisualOutsets,
  type DesignDocument,type DesignNode,type Fill} from '@design/document';
import {childrenOf,localMatrix,multiply,nodeBounds,setNodeMatrix,unionBounds,type Bounds,type Matrix} from './geometry';

const epsilon=1e-6;
const painted=(color:string)=>!/^#[0-9a-f]{6}00$/i.test(color);
const hasInk=(f:Fill)=>f.visible&&(f.type==='solid'?painted(f.color):f.stops.some(s=>painted(s.color)));
const translate=(x:number,y:number):Matrix=>[1,0,0,1,x,y];
const container=(node:DesignNode)=>node.type==='group'||node.type==='frame';

function pathBounds(node:DesignNode):Bounds|undefined{
  const strokes=strokeLayers(node.paint).filter(s=>s.visible&&strokeMaxWidth(s)>0&&painted(s.color));
  if(!strokes.length&&!(node.path?.regions
    ?node.path.regions.some(r=>r.fills.some(hasInk)):fillLayers(node.paint).some(hasInk)))return;
  const outsets=strokes.map(s=>strokeVisualOutsets(node,s));
  const [top,right,bottom,left]=[0,1,2,3].map(side=>Math.max(0,...outsets.map(s=>s[side])));
  return {x:-left,y:-top,width:node.width+left+right,height:node.height+top+bottom};
}

function clip(box:Bounds,n:DesignNode){
  const x=Math.max(0,box.x),y=Math.max(0,box.y);
  const width=Math.min(n.width,box.x+box.width)-x,height=Math.min(n.height,box.y+box.height)-y;
  if(width>0&&height>0)return {x,y,width,height};
}

export interface VectorContainer {
  paths:string[];
  viewport?:{id:string;box:Bounds;padding:boolean};
  releaseBlocked?:string;
}

/** Recognise both a pasted group → viewport and older, renamed SVG frames.
 * Do not infer an SVG from its name, or dissolve an ordinary mixed artboard. */
export function vectorContainer(doc:DesignDocument,id:string):VectorContainer|undefined{
  const root=doc.nodes[id];
  if(!root||!container(root)||!root.children.length)return;
  for(let p=doc.nodes[root.parentId];p;p=doc.nodes[p.parentId]){
    if(p.locked||!p.visible||p.component||p.instance||p.mask)return;
  }
  let viewport=root;
  while(viewport.type==='group'&&viewport.children.length===1)viewport=doc.nodes[viewport.children[0]];
  const result:VectorContainer={paths:[]};
  const parent=doc.nodes[root.parentId];
  if(parent?.layout&&parent.layout.mode!=='none')result.releaseBlocked='请先移出自动布局容器';
  let supported=true,canFit=true;
  function visit(key:string,visible:boolean):Bounds|undefined{
    const raw=doc.nodes[key];
    if(!supported)return;
    if(raw.component||raw.instance||raw.mask||raw.locked||raw.connector||raw.layout&&raw.layout.mode!=='none'
      ||(!container(raw)&&raw.type!=='path')){supported=false;return;}
    const n=raw.colorStyleId||raw.strokeStyleId||raw.effectStyleId?resolveNode(doc,key):raw;
    const shown=visible&&n.visible&&n.opacity>0;
    let box:Bounds|undefined;
    if(n.type==='path'){
      if(shown)box=pathBounds(n);
      if(box)result.paths.push(key);
    }else{
      if(n.type==='frame'&&(n.assetId||fillLayers(n.paint).some(hasInk)||n.paint.radius||n.paint.cornerRadii?.some(Boolean)
          ||strokeLayers(n.paint).some(s=>s.visible&&strokeMaxWidth(s)>0&&painted(s.color)))){
        supported=false;return;
      }
      if(n.guides?.length||n.layoutGrids?.length||n.gridStyleId||n.constraints||n.variableBindings)canFit=false;
      if(n.paint.effects?.some(e=>e.visible)||n.blendMode&&n.blendMode!=='pass-through'&&n.blendMode!=='normal'
        ||n.opacity<1&&n.children.length>1||n.interactions?.length||n.exportSettings?.length||n.prototypeScroll
        ||n.developmentStatus||n.guides?.length||n.layoutGrids?.length){
        result.releaseBlocked='容器有独立外观或配置，请直接选择路径';
      }
      const boxes:Bounds[]=[];
      for(const child of n.children){
        const b=visit(child,shown);
        if(!supported)return;
        if(b)boxes.push(b);
      }
      if(!boxes.length)return;
      box=unionBounds(boxes);
      if(n.type==='frame'&&n.clipContent){
        if(box.x < -epsilon||box.y < -epsilon||box.x+box.width>n.width+epsilon||box.y+box.height>n.height+epsilon)
          result.releaseBlocked='解除编组会显示被裁剪的路径，请直接选择路径';
        box=clip(box,n);
      }
      if(n.id===viewport.id&&n.type==='frame'&&box&&box.width>epsilon&&box.height>epsilon){
        const padding=Math.abs(box.x)>epsilon||Math.abs(box.y)>epsilon||
          Math.abs(box.width-n.width)>epsilon||Math.abs(box.height-n.height)>epsilon;
        result.viewport={id:key,box,padding};
      }
    }
    if(!box)return;
    const margin=n.paint.effects?.reduce((sum,e)=>sum+(e.visible?effectMargin(e):0),0)||0;
    if(margin>0)box={x:box.x-margin,y:box.y-margin,width:box.width+2*margin,height:box.height+2*margin};
    return nodeBounds({...n,width:box.width,height:box.height},multiply(localMatrix(n),translate(box.x,box.y)));
  }
  visit(id,true);
  if(!supported||!result.paths.length)return;
  if(!canFit||parent?.layout&&parent.layout.mode!=='none'&&root.layoutItem?.position!=='absolute')delete result.viewport;
  return result;
}

/** Rebase the viewport in its own coordinates so cropping never moves painted paths.
 * Scaling is optional and anchored at the centre of the visible artwork. */
export function fitVectorViewport(doc:DesignDocument,id:string,longEdge:number|undefined,scale:(id:string,factor:number)=>void){
  const viewport=vectorContainer(doc,id)?.viewport;
  if(!viewport)throw new Error('请选择可编辑的透明矢量容器');
  if(longEdge!==undefined&&(!Number.isFinite(longEdge)||longEdge<=0||longEdge>100000))throw new Error('请输入大于 0 且不超过 100000 的长边尺寸');
  const {box}=viewport,n=doc.nodes[viewport.id],matrix=localMatrix(n);
  const factor=longEdge===undefined?1:longEdge/Math.max(box.width,box.height);
  for(const key of n.children){const child=doc.nodes[key];child.x-=box.x;child.y-=box.y;}
  n.width=box.width;n.height=box.height;
  if(factor!==1)scale(n.id,factor);
  setNodeMatrix(n,multiply(matrix,translate(box.x+(box.width-n.width)/2,box.y+(box.height-n.height)/2)));
}

/** Release transparent wrappers in paint order in a single history operation. */
export function releaseVectorPaths(doc:DesignDocument,id:string){
  const info=vectorContainer(doc,id);
  if(!info||info.releaseBlocked)throw new Error(info?.releaseBlocked||'请选择未锁定的矢量编组或容器');
  const root=doc.nodes[id],siblings=childrenOf(doc,root.parentId),leaves:string[]=[];
  function visit(n:DesignNode,m:Matrix,opacity:number,visible:boolean){
    if(!container(n)){
      n.parentId=root.parentId;setNodeMatrix(n,m);n.opacity*=opacity;n.visible=n.visible&&visible;
      leaves.push(n.id);return;
    }
    for(const childId of n.children){
      const child=doc.nodes[childId];
      visit(child,multiply(m,localMatrix(child)),opacity*n.opacity,visible&&n.visible);
    }
    delete doc.nodes[n.id];
  }
  visit(root,localMatrix(root),1,true);
  siblings.splice(siblings.indexOf(id),1,...leaves);
  return info.paths;
}
