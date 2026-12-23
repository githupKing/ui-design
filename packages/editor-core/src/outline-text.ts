import type {DesignDocument,DesignNode,PathAnchor,VectorPath} from '@design/document';
import {localMatrix,multiply,setNodeMatrix} from './geometry';
import {normalizePath,resolveNode} from '@design/document';

export type CurveCommand={command:string;args:number[]};
export type Contour=VectorPath['contours'][number];
export type Ink={color:string;contours:Contour[]};
const round=(n:number)=>Math.round(n*1000)/1000;
const anchor=(x:number,y:number):PathAnchor=>({x:round(x),y:round(y),inX:0,inY:0,outX:0,outY:0});
/** Translate OpenType quadratic and cubic commands to editable relative handles. */
export function glyphContours(commands:CurveCommand[],x:number,y:number,sx:number,sy:number){
 const contours:Contour[]=[];
 let a:PathAnchor[]=[];
 function close(){
  if(a.length>1){
   const first=a[0],last=a.at(-1)!;
   if(first.x===last.x&&first.y===last.y){first.inX=last.inX;first.inY=last.inY;a.pop();}
   if(a.length>=2)contours.push({closed:true,anchors:a});
  }
  a=[];
 }
 for(const {command,args} of commands){
  if(command==='closePath'){close();continue;}
  if(command==='moveTo')close();
  const to=(i:number)=>({x:x+args[i]*sx,y:y-args[i+1]*sy});
  const p=to(args.length-2),b=anchor(p.x,p.y),prev=a.at(-1);
  if(command==='quadraticCurveTo'||command==='bezierCurveTo'){
   const q=to(0),r=command==='quadraticCurveTo'?q:to(2),u=command==='quadraticCurveTo'?2/3:1;
   if(!prev)throw new Error('字形曲线缺少起点');
   prev.outX=round((q.x-prev.x)*u);prev.outY=round((q.y-prev.y)*u);
   b.inX=round((r.x-b.x)*u);b.inY=round((r.y-b.y)*u);
  }else if(command!=='moveTo'&&command!=='lineTo')throw new Error('字体包含不支持的字形指令');
  a.push(b);
 }
 close();return contours;
}
export function inkBox(x:number,y:number,w:number,h:number):Contour{
 return {closed:true,anchors:[anchor(x,y),anchor(x+w,y),anchor(x+w,y+h),anchor(x,y+h)]};
}

/** Trace browser-resolved fallback glyphs at the half-coverage isoline. No bitmap is stored. */
export function traceInk(data:Uint8ClampedArray,w:number,h:number,x:number,y:number,scale:number){
 type P={x:number;y:number};
 const next=new Map<number,number>(),points=new Map<number,P>();
 for(let row=0;row<h-1;row++)for(let col=0;col<w-1;col++){
  const i=row*w+col,k=i*4+3,a=data[k],b=data[k+4],c=data[k+4*w+4],d=data[k+4*w];
  const mask=(a>=128?1:0)|(b>=128?2:0)|(c>=128?4:0)|(d>=128?8:0);
  if(!mask||mask===15)continue;
  const left=2*i+1,right=left+2,top=2*i,bottom=top+2*w;
  const t=(a:number,b:number)=>(127.5-a)/(b-a);
  if((a>=128)!==(b>=128))points.set(top,{x:col+.5+t(a,b),y:row+.5});
  if((a>=128)!==(d>=128))points.set(left,{x:col+.5,y:row+.5+t(a,d)});
  switch(mask){
   case 1:next.set(top,left);break;case 2:next.set(right,top);break;
   case 3:next.set(right,left);break;case 4:next.set(bottom,right);break;
   case 5:next.set(top,left);next.set(bottom,right);break;case 6:next.set(bottom,top);break;
   case 7:next.set(bottom,left);break;case 8:next.set(left,bottom);break;
   case 9:next.set(top,bottom);break;case 10:next.set(right,top);next.set(left,bottom);break;
   case 11:next.set(right,bottom);break;case 12:next.set(left,right);break;
   case 13:next.set(top,right);break;case 14:next.set(left,top);break;
  }
 }
 const out:Contour[]=[];
 for(const start of next.keys()){
  const path:P[]=[];
  let key=start;
  do{
   const p=points.get(key),to=next.get(key);
   if(!p||to===undefined)throw new Error('字形超出采样范围，请改用字体文件转曲');
   path.push(p);next.delete(key);key=to;
  }while(key!==start);
  path.push(path[0]);
  const keep=new Set([0]),stack=[[0,path.length-1]];
  while(stack.length){
   const [lo,hi]=stack.pop()!,p=path[lo],q=path[hi],vx=q.x-p.x,vy=q.y-p.y;
   let best=.8,index=-1;
   for(let i=lo+1;i<hi;i++){
    const dx=path[i].x-p.x,dy=path[i].y-p.y,u=Math.min(1,Math.max(0,(dx*vx+dy*vy)/(vx*vx+vy*vy||1)));
    const d=Math.hypot(dx-u*vx,dy-u*vy);
    if(d>best){best=d;index=i;}
   }
   if(index>=0){keep.add(index);stack.push([lo,index],[index,hi]);}
  }
  const anchors=[...keep].sort((a,b)=>a-b).map(i=>anchor(x+path[i].x/scale,y+path[i].y/scale));
  if(anchors.length>=3)out.push({closed:true,anchors});
 }
 return out;
}

export function replaceTextWithInk(doc:DesignDocument,id:string,ink:Ink[],makeId:()=>string){
 const n=resolveNode(doc,id);
 if(!n.text||n.type!=='text')throw new Error('请选择文字图层');
 if(!ink.length||ink.every(i=>!i.contours.length))throw new Error('没有可转曲的可见文字');
 if(n.prototypeWidget)throw new Error('请先解除原型控件再转曲');
 const paths:{color:string;path:VectorPath}[]=[];
 for(const part of ink){
  let count=0,batch:Contour[]=[];
  const flush=()=>{if(batch.length)paths.push({color:part.color,path:{fillRule:'nonzero',contours:batch}});batch=[];count=0;};
  for(const contour of part.contours){
   // Never split an outline and its counters into different layers.
   if(batch.length>=256||count+contour.anchors.length>4096)throw new Error('字形过于复杂，请分段转曲');
   count+=contour.anchors.length;batch.push(contour);
  }
  flush();
 }
 const source=localMatrix(n),stroke=n.paint;
 delete n.text;delete n.textStyleId;delete n.colorStyleId;
 delete n.textAutoWidth;delete n.textAutoHeight;delete n.textAutoName;delete n.textAutoLineHeight;delete n.textList;delete n.textEllipsis;
 if(n.variableBindings){
  for(const k of ['textContent','textColor','fontFamily','fontSize','paragraphSpacing','letterSpacing','lineHeight','fill'] as const)delete n.variableBindings[k];
  if(!Object.keys(n.variableBindings).length)delete n.variableBindings;
 }
 n.children=[];
 if(paths.length===1){
  const {color,path}=paths[0],normal=normalizePath(path);
  Object.assign(n,{type:'path',path:normal.path,width:normal.width,height:normal.height});
  n.paint={...stroke,fill:color};delete n.paint.fills;
  setNodeMatrix(n,multiply(source,[1,0,0,1,normal.x,normal.y]));
 }else{
  n.type='group';n.paint={fill:'#00000000',stroke:'#00000000',strokeWidth:0,radius:0,effects:stroke.effects};
  delete n.strokeStyleId;
  if(n.variableBindings){delete n.variableBindings.stroke;delete n.variableBindings.strokeWidth;if(!Object.keys(n.variableBindings).length)delete n.variableBindings;}
  for(const [index,{path,color}] of paths.entries()){
   const key=makeId(),normal=normalizePath(path),paint={...stroke,fill:color};
   delete paint.fills;delete paint.effects;
   doc.nodes[key]={id:key,name:(n.name+' · '+(index+1)).slice(0,120),type:'path',parentId:id,children:[],visible:true,locked:false,opacity:1,rotation:0,...normal,paint};
   n.children.push(key);
  }
 }
 doc.nodes[id]=n;
}
