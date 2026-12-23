import type { DesignDocument, DesignNode } from '@design/document';
export interface Point { x: number; y: number }
export interface Bounds extends Point { width: number; height: number }
export type Matrix = [number, number, number, number, number, number];
export const identity = (): Matrix => [1, 0, 0, 1, 0, 0];
export const angle = (value: number) => ((value + 180) % 360 + 360) % 360 - 180;
export function multiply(a: Matrix, b: Matrix): Matrix {
  return [a[0]*b[0]+a[2]*b[1], a[1]*b[0]+a[3]*b[1], a[0]*b[2]+a[2]*b[3], a[1]*b[2]+a[3]*b[3], a[0]*b[4]+a[2]*b[5]+a[4], a[1]*b[4]+a[3]*b[5]+a[5]];
}
export function invert(m: Matrix): Matrix {
  const d = m[0]*m[3]-m[1]*m[2];
  return [m[3]/d,-m[1]/d,-m[2]/d,m[0]/d,(m[2]*m[5]-m[3]*m[4])/d,(m[1]*m[4]-m[0]*m[5])/d];
}
export const transformPoint = (m: Matrix, p: Point): Point => ({ x: m[0]*p.x+m[2]*p.y+m[4], y:m[1]*p.x+m[3]*p.y+m[5] });
export function localMatrix(n: DesignNode): Matrix {
  const radians = n.rotation * Math.PI / 180, c = Math.cos(radians), s = Math.sin(radians);
  const sx=n.flipX?-1:1,sy=n.flipY?-1:1,tx=n.flipX?n.width:0,ty=n.flipY?n.height:0;
  return [c*sx,s*sx,-s*sy,c*sy,n.x+c*tx-s*ty,n.y+s*tx+c*ty];
}
/** Decompose a rigid transform including reflections; dimensions stay positive. */
export function matrixPose(m:Matrix,n:Pick<DesignNode,'width'|'height'|'flipX'>){
  const flipX=!!n.flipX,flipY=(m[0]*m[3]-m[1]*m[2]<0)!==flipX,sx=flipX?-1:1;
  const rotation=angle(Math.atan2(m[1]*sx,m[0]*sx)*180/Math.PI),r=rotation*Math.PI/180,c=Math.cos(r),s=Math.sin(r),tx=flipX?n.width:0,ty=flipY?n.height:0;
  return {x:m[4]-c*tx+s*ty,y:m[5]-s*tx-c*ty,rotation,flipX,flipY};
}
export function setNodeMatrix(n:DesignNode,m:Matrix){
  Object.assign(n,matrixPose(m,n));if(!n.flipX)delete n.flipX;if(!n.flipY)delete n.flipY;
}
/** Konva's offsets mirror around the box without changing stored X/Y. */
export function renderTransform(n:Pick<DesignNode,'x'|'y'|'width'|'height'|'rotation'|'flipX'|'flipY'>){
  return {x:n.x,y:n.y,rotation:n.rotation,scaleX:n.flipX?-1:1,scaleY:n.flipY?-1:1,offsetX:n.flipX?n.width:0,offsetY:n.flipY?n.height:0};
}
export function matrixRenderTransform(m:Matrix){return renderTransform({...matrixPose(m,{width:0,height:0}),width:0,height:0});}
/** Transformers can encode a reflection as rotation + negative Y scale.
 * Recover the original reflection convention before writing positive sizes. */
export function resizedTransform(n:DesignNode,m:Matrix){
  const sx=Math.hypot(m[0],m[1]),sy=Math.hypot(m[2],m[3]);
  if(sx<1e-9||sy<1e-9)throw new Error('图层尺寸必须大于 0');
  const width=n.width*sx,height=n.height*sy;
  const pose=matrixPose([m[0]/sx,m[1]/sx,m[2]/sy,m[3]/sy,m[4],m[5]],{...n,width,height});
  return {x:pose.x,y:pose.y,width,height,rotation:pose.rotation,scale:sx};
}
export function worldMatrix(doc: DesignDocument, id: string): Matrix {
  const n = doc.nodes[id]; return n ? multiply(worldMatrix(doc, n.parentId), localMatrix(n)) : identity();
}
/** A container whose world axes still match the design pixel grid, including quarter turns. */
export function onPixelGrid(doc: DesignDocument, parentId: string): boolean {
  const m = worldMatrix(doc, parentId),unit = (value:number) => Math.abs(value) < 1e-9 || Math.abs(Math.abs(value) - 1) < 1e-9;
  return unit(m[0]) && unit(m[1]) && unit(m[2]) && unit(m[3]);
}
/** Drag positions snap to whole design pixels only on an axis-aligned pixel grid. */
export function pixelAlignedPoint(doc: DesignDocument, parentId: string, point: Point): Point {
  return onPixelGrid(doc, parentId) ? { x: Math.round(point.x), y: Math.round(point.y) } : point;
}
/** Resize poses snap to whole design pixels, preserving rotation and any extra fields. */
export function pixelAlignedPose<T extends {x:number;y:number;width:number;height:number}>(doc: DesignDocument, id: string, pose: T): T {
  const n = doc.nodes[id];
  if (!n || !onPixelGrid(doc, n.parentId)) return pose;
  return {
    ...pose,
    x: Math.round(pose.x),
    y: Math.round(pose.y),
    width: Math.max(n.width > 0 ? 1 : 0, Math.round(pose.width)),
    height: n.type === 'line' ? 0 : Math.max(n.height > 0 ? 1 : 0, Math.round(pose.height)),
  };
}
export function unionBounds(boxes: Bounds[]): Bounds {
  if (!boxes.length) return {x:0,y:0,width:0,height:0};
  const x = Math.min(...boxes.map(b=>b.x)), y = Math.min(...boxes.map(b=>b.y));
  return {x,y,width:Math.max(...boxes.map(b=>b.x+b.width))-x,height:Math.max(...boxes.map(b=>b.y+b.height))-y};
}
export function nodeBounds(node: DesignNode, matrix = localMatrix(node)): Bounds {
  const points = [[0,0],[node.width,0],[0,node.height],[node.width,node.height]].map(([x,y])=>transformPoint(matrix,{x,y}));
  return unionBounds(points.map(p=>({...p,width:0,height:0})));
}
/** Keep canvas guides and the handoff inspector in the same coordinate space.
 * Use the nearest shared container (including a selected parent), or the page. */
export function measurementSpace(doc:DesignDocument,ids:readonly string[]){
  if(!ids.length)return;
  let page:string|undefined,shared:string[]=[];
  for(const id of ids){
    if(!doc.nodes[id])return;
    const chain:string[]=[];
    let cursor=id;
    while(doc.nodes[cursor]){
      chain.push(cursor);
      cursor=doc.nodes[cursor].parentId;
    }
    if(page===undefined){
      page=cursor;
      shared=chain.reverse();
    }else{
      if(cursor!==page)return;
      let depth=0;
      while(depth<shared.length&&shared[depth]===chain[chain.length-1-depth])depth++;
      shared.length=depth;
    }
  }
  const common=shared.at(-1),basis=common?worldMatrix(doc,common):identity(),inverse=invert(basis);
  // Transform original corners, since a world bounding box already includes rotation.
  const bounds=(id:string)=>nodeBounds(doc.nodes[id],multiply(inverse,worldMatrix(doc,id)));
  return {basis,common,bounds};
}

export function isLocked(doc: DesignDocument, id: string): boolean {
  const n=doc.nodes[id]; return !!n && (n.locked || isLocked(doc,n.parentId));
}
export function isDescendant(doc: DesignDocument, id: string, ancestor: string): boolean {
  let n=doc.nodes[id]; while(n){ if(n.parentId===ancestor)return true; n=doc.nodes[n.parentId]; } return false;
}
export function topLevelSelection(doc: DesignDocument, ids: string[]): string[] {
  const set=new Set(ids.filter(id=>doc.nodes[id]));
  return [...set].filter(id=>{
    let parent=doc.nodes[id].parentId;
    while(doc.nodes[parent]){if(set.has(parent))return false;parent=doc.nodes[parent].parentId;}
    return true;
  });
}
export function childrenOf(doc: DesignDocument, id: string): string[] {
  const children = doc.nodes[id]?.children || doc.pages.find(p=>p.id===id)?.children;
  if(!children)throw new Error('目标容器不存在'); return children;
}

function polygon(doc:DesignDocument,id:string):Point[]{
  const n=doc.nodes[id],m=worldMatrix(doc,id);
  return [[0,0],[n.width,0],[n.width,n.height],[0,n.height]].map(([x,y])=>transformPoint(m,{x,y}));
}
function clipPolygon(points:Point[],clip:Point[]):Point[]{
  // Reflections reverse winding; clipping half-planes must keep their orientation.
  if(clip.reduce((sum,p,i)=>sum+p.x*clip[(i+1)%clip.length].y-clip[(i+1)%clip.length].x*p.y,0)<0)clip=[...clip].reverse();
  let result=points;
  for(let i=0;i<clip.length&&result.length;i++){
    const a=clip[i],b=clip[(i+1)%clip.length],input=result;result=[];
    const side=(p:Point)=>(b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x);
    for(let j=0;j<input.length;j++){
      const start=input[j],end=input[(j+1)%input.length],s=side(start),e=side(end);
      if(s>=-1e-8)result.push(start);
      if((s<0&&e>0)||(s>0&&e<0)){const t=s/(s-e);result.push({x:start.x+(end.x-start.x)*t,y:start.y+(end.y-start.y)*t});}
    }
  }
  return result;
}

/** Select the highest fully enclosed visible layers, descending into partially enclosed containers. */
export function marqueeSelection(doc:DesignDocument,pageId:string,box:Bounds):string[]{
  if(box.width<=2||box.height<=2)return [];
  const result:string[]=[];
  const visit=(id:string,clips:Point[][])=>{
    const n=doc.nodes[id];if(!n.visible||n.locked)return;
    const shape=polygon(doc,id);let visible=shape;
    for(const clip of clips)visible=clipPolygon(visible,clip);
    if(visible.length){
      const bounds=unionBounds(visible.map(p=>({...p,width:0,height:0})));
      const nonempty=n.type==='line'?bounds.width+bounds.height>1e-8:bounds.width>1e-8&&bounds.height>1e-8;
      if(nonempty&&visible.every(p=>p.x>=box.x&&p.y>=box.y&&p.x<=box.x+box.width&&p.y<=box.y+box.height)){result.push(id);return;}
    }
    if(n.type==='frame'&&n.clipContent){if(!visible.length||n.width===0||n.height===0)return;clips=[...clips,shape];}
    n.children.forEach(child=>visit(child,clips));
  };
  doc.pages.find(p=>p.id===pageId)?.children.forEach(id=>visit(id,[]));
  return result;
}
