import {DOMParser,type Element as XMLElement} from '@xmldom/xmldom';
import Color from 'color';
import paper from 'paper/dist/paper-core';
import {assertDocument,normalizePath,type DesignNode,type Fill,type TextRun,type TextStyle} from '@design/document';
import {makeNode,newUUID} from '../designer-commands';
import {multiply,transformPoint,type Matrix} from '../geometry';
import {resolveLayout} from '../layout';
import {vectorPathOrEmpty} from '../boolean';
import {initialSVGTextSize} from './svg-text';
import type {ImportResult} from './types';
type Style=Record<string,string>;
const identity:Matrix=[1,0,0,1,0,0];
const elements=(e:XMLElement)=>Array.from(e.childNodes).filter(n=>n.nodeType===1) as XMLElement[];
const number=(value:string|null|undefined,fallback=0)=>{if(!value?.trim())return fallback;const s=value.trim();if(!/^[+-]?(?:\d*\.\d+|\d+\.?\d*)(?:e[+-]?\d+)?(?:px|pt|%)?$/i.test(s))throw new Error('SVG 数值或单位暂不支持：'+s.slice(0,30));const n=parseFloat(s)*(s.endsWith('pt')?4/3:1);if(!Number.isFinite(n)||Math.abs(n)>1e6)throw new Error('SVG 坐标超出范围');return n;};
const list=(s:string)=>s.trim().split(/[\s,]+/).filter(Boolean).map(n=>number(n));
function transform(raw:string|null):Matrix{
 let m=identity;if(!raw)return m;let at=0;const re=/([a-zA-Z]+)\s*\(([^)]*)\)/g;for(const match of raw.matchAll(re)){if(raw.slice(at,match.index).trim().replaceAll(',',''))throw new Error('SVG 变换格式错误');at=match.index!+match[0].length;const v=list(match[2]);let next:Matrix;
  switch(match[1]){case'matrix':if(v.length!==6)throw new Error('SVG matrix 参数错误');next=v as Matrix;break;
   case'translate':if(v.length<1||v.length>2)throw new Error('SVG translate 参数错误');next=[1,0,0,1,v[0],v[1]||0];break;
   case'scale':if(v.length<1||v.length>2)throw new Error('SVG scale 参数错误');next=[v[0],0,0,v[1]??v[0],0,0];break;
   case'rotate':{if(v.length!==1&&v.length!==3)throw new Error('SVG rotate 参数错误');const r=v[0]*Math.PI/180,c=Math.cos(r),s=Math.sin(r),x=v[1]||0,y=v[2]||0;next=[c,s,-s,c,x-c*x+s*y,y-s*x-c*y];break;}
   case'skewX':case'skewY':{if(v.length!==1)throw new Error('SVG skew 参数错误');const t=Math.tan(v[0]*Math.PI/180);next=match[1]==='skewX'?[1,0,t,1,0,0]:[1,t,0,1,0,0];break;}
   default:throw new Error('不支持的 SVG 变换：'+match[1]);
  }m=multiply(m,next);
 }if(raw.slice(at).trim())throw new Error('SVG 变换格式错误');return m;
}
const declarations=(raw:string)=>Object.fromEntries(raw.split(';').flatMap(s=>{const i=s.indexOf(':');return i<0?[]:[[s.slice(0,i).trim(),s.slice(i+1).trim().replace(/\s*!important$/,'')]];}));
const attributes=['fill','fill-opacity','fill-rule','stroke','stroke-width','stroke-opacity','stroke-linecap','stroke-linejoin','stroke-dasharray','opacity','visibility','display','font-family','font-size','font-weight','font-style','text-decoration','letter-spacing','text-anchor','color','filter','clip-path','mask'];
function color(raw:string|undefined,alpha=1,current='#000000'):string{if(raw==='none')return '#00000000';const c=Color(raw==='currentColor'?current:raw||'#000000');return c.hex().toUpperCase()+Math.round(Math.max(0,Math.min(1,c.alpha()*alpha))*255).toString(16).padStart(2,'0').toUpperCase();}
// Resolve a common SVG drop-shadow chain only if the final blend places
// the original graphic above a single transparent, uniformly tinted shadow.
function matrixShadow(e:XMLElement[],scale:number){
 if(e.map(p=>p.localName).join(',')!=='feFlood,feColorMatrix,feOffset,feGaussianBlur,feColorMatrix,feBlend,feBlend')return;
 const [background,alpha,offset,blur,tint,merge,source]=e;
 if(background.getAttribute('flood-opacity')!=='0'||alpha.getAttribute('in')!=='SourceAlpha'||
    source.getAttribute('in')!=='SourceGraphic'||!merge.getAttribute('result')||
    source.getAttribute('in2')!==merge.getAttribute('result')||!background.getAttribute('result')||
    merge.getAttribute('in2')!==background.getAttribute('result')||
    [source,merge].some(p=>(p.getAttribute('mode')||'normal')!=='normal')||
    [alpha,tint].some(p=>p.getAttribute('type')!=='matrix')||
    [offset,blur,tint,merge].some(p=>p.hasAttribute('in')))return;
 const mask=list(alpha.getAttribute('values')||''),m=list(tint.getAttribute('values')||''),sigma=list(blur.getAttribute('stdDeviation')||'');
 if(mask.length!==20||mask[18]<1||mask.some((v,i)=>i!==18&&v!==0)||sigma.length!==1||sigma[0]<0||
    m.length!==20||m.some((v,i)=>[4,9,14,18].includes(i)?v<0||v>1:v!==0))return;
 const hex='#'+[m[4],m[9],m[14],m[18]].map(v=>Math.round(v*255).toString(16).padStart(2,'0')).join('').toUpperCase();
 return {type:'shadow' as const,x:number(offset.getAttribute('dx'))*scale,y:number(offset.getAttribute('dy'))*scale,
   blur:Math.min(200,sigma[0]*scale),color:hex,visible:true};
}
export function importSVG(input:string,title='导入 SVG',pictureFills=false):ImportResult{
 if(new TextEncoder().encode(input).length>10*1024*1024)throw new Error('SVG 文件不能超过 10 MB');
 if(/<!DOCTYPE|<!ENTITY/i.test(input))throw new Error('SVG 不能包含 DTD 或实体定义');
 const xml=new DOMParser({onError:(_level,message)=>{throw new Error('SVG XML 格式错误：'+message.slice(0,100));}}).parseFromString(input,'image/svg+xml'),root=xml.documentElement;
 if(root?.localName!=='svg')throw new Error('请选择有效的 SVG 文件');
 const all=Array.from(root.getElementsByTagName('*'));if(all.length>10000)throw new Error('SVG 元素超过 10000 个');
 if(all.some(e=>['script','foreignObject','iframe','object','embed'].includes(e.localName||'')))throw new Error('SVG 包含脚本或嵌入网页，无法作为设计图层导入');
 const warning=new Set<string>(),warn=(s:string)=>warning.add(s),defs=new Map<string,XMLElement>();for(const e of all){const id=e.getAttribute('id');if(id){if(defs.has(id))throw new Error('SVG 包含重复 ID');defs.set(id,e);}}
 const rules:{selector:string;style:Style}[]=[];for(const style of all.filter(e=>e.localName==='style'))for(const match of (style.textContent||'').matchAll(/([^{}]+)\{([^{}]*)\}/g))for(const selector of match[1].trim().split(',')){if(/^(?:[\w-]+)?(?:[.#][\w-]+)*$/.test(selector.trim()))rules.push({selector:selector.trim(),style:declarations(match[2])});else warn('复杂 CSS 选择器未转换，请检查对应图层样式');}
 const matches=(e:XMLElement,s:string)=>{const tag=s.match(/^[\w-]+/)?.[0];if(tag&&tag!==e.localName)return false;return [...s.matchAll(/([.#])([\w-]+)/g)].every(m=>m[1]==='#'?e.getAttribute('id')===m[2]:(e.getAttribute('class')||'').split(/\s+/).includes(m[2]));};
 const styleOf=(e:XMLElement,parent:Style):Style=>{const style={...parent};for(const k of ['opacity','display','filter','clip-path','mask'])delete style[k];for(const k of attributes)if(e.hasAttribute(k))style[k]=e.getAttribute(k)!;for(const r of rules)if(matches(e,r.selector))Object.assign(style,r.style);return Object.assign(style,declarations(e.getAttribute('style')||''));};
 const vb=root.getAttribute('viewBox')?list(root.getAttribute('viewBox')!):undefined;if(vb&&(vb.length!==4||vb[2]<=0||vb[3]<=0))throw new Error('SVG viewBox 格式错误');
 const w=number(root.getAttribute('width'),vb?.[2]||300),h=number(root.getAttribute('height'),vb?.[3]||150);if(w<=0||h<=0||w>100000||h>100000)throw new Error('SVG 尺寸不合法');
 const output:ImportResult={title:title.slice(0,120),source:'SVG',scene:{schemaVersion:3,pages:[{id:'page_import_svg',name:'导入 SVG',children:[]}],nodes:{},styles:{}},assets:[],warnings:[]},doc=output.scene;
 const frame=makeNode('frame',doc.pages[0].id,{width:w,height:h});frame.name=title.slice(0,120);frame.paint.fill='#00000000';doc.nodes[frame.id]=frame;doc.pages[0].children=[frame.id];
 let initial:Matrix=identity;if(vb){const sx=w/vb[2],sy=h/vb[3],aspect=root.getAttribute('preserveAspectRatio')||'xMidYMid meet',s=aspect.includes('slice')?Math.max(sx,sy):Math.min(sx,sy);initial=aspect==='none'?[sx,0,0,sy,-vb[0]*sx,-vb[1]*sy]:[s,0,0,s,(w-vb[2]*s)*(aspect.includes('xMin')?0:aspect.includes('xMax')?1:.5)-vb[0]*s,(h-vb[3]*s)*(aspect.includes('YMin')?0:aspect.includes('YMax')?1:.5)-vb[1]*s];}
 const add=(node:DesignNode,parent:string)=>{if(Object.keys(doc.nodes).length>=10000)throw new Error('转换后超过 10000 个图层');doc.nodes[node.id]=node;doc.nodes[parent].children.push(node.id);};
 const images=new Map<XMLElement,string>();
 const ref=(value:string)=>defs.get(value.match(/^url\(\s*['"]?#([^)'"\s]+)['"]?\s*\)$/)?.[1]||'');
 function paint(e:XMLElement,s:Style,n:DesignNode,scale:number){
  n.opacity=Math.max(0,Math.min(1,number(s.opacity,1)));n.visible=s.visibility!=='hidden'&&s.display!=='none';n.paint.fill='#00000000';n.paint.stroke='#00000000';n.paint.strokeWidth=0;
  const gradient=s.fill?.startsWith('url(')?ref(s.fill):undefined;
  const picture=pictureFills&&gradient?.localName==='pattern'&&elements(gradient).length===1?elements(gradient)[0]:undefined;
  if(picture?.localName==='image'&&n.path?.contours.some(c=>c.closed)&&
     Math.abs(number(gradient!.getAttribute('width'))*scale-n.width)<.01&&Math.abs(number(gradient!.getAttribute('height'))*scale-n.height)<.01){
    // One embedded raster sized to the painted outline is an image fill.
    // Keep the editable outline and use the same asset validation as <image>.
    if(!images.has(picture)){
      const href=picture.getAttribute('href')||picture.getAttribute('xlink:href')||'';
      const match=/^data:(image\/(?:png|jpeg|webp));base64,([\s\S]+)$/.exec(href);
      if(!match||match[2].length>7*1024*1024)throw Error('SVG 图案仅支持内嵌 PNG、JPEG 或 WebP');
      const id=newUUID();
      output.assets.push({id,type:match[1],bytes:Uint8Array.from(atob(match[2]),c=>c.charCodeAt(0))});
      images.set(picture,id);
    }
    n.assetId=images.get(picture);n.imageFit='cover';
  }else if(gradient&&['linearGradient','radialGradient'].includes(gradient.localName||'')){
   const stops=elements(gradient).filter(e=>e.localName==='stop').map(e=>{const css=declarations(e.getAttribute('style')||''),o=e.getAttribute('offset')||'0';return {offset:Math.max(0,Math.min(1,number(o)/(o.endsWith('%')?100:1))),color:color(css['stop-color']||e.getAttribute('stop-color')||'#000000',number(css['stop-opacity']||e.getAttribute('stop-opacity'),1)*number(s['fill-opacity'],1))};});
   if(stops.length>=2&&stops.length<=16){stops.sort((a,b)=>a.offset-b.offset);const fraction=(k:string,f:number)=>{const v=gradient.getAttribute(k);return v?number(v)/(v.endsWith('%')?100:1):f;};const fill:Fill=gradient.localName==='linearGradient'?{type:'linear',angle:Math.atan2(fraction('y2',0)-fraction('y1',0),fraction('x2',1)-fraction('x1',0))*180/Math.PI,center:[.5,.5],radius:.5,stops,visible:true}:{type:'radial',angle:0,center:[Math.max(0,Math.min(1,fraction('cx',.5))),Math.max(0,Math.min(1,fraction('cy',.5)))],radius:Math.max(.001,Math.min(10,fraction('r',.5))),stops,visible:true};n.paint.fills=[fill];if(gradient.hasAttribute('gradientTransform')||gradient.getAttribute('gradientUnits')==='userSpaceOnUse')warn('使用自定义坐标或变换的渐变已近似为图层渐变');}
   else{
    // Never leave an imported shape silently transparent: fall back to its first stop.
    n.paint.fill=stops[0]?.color||color('#000000',number(s['fill-opacity'],1));
    warn('超出 2–16 个色标范围的渐变已近似为纯色');
   }
  }else if(s.fill?.startsWith('url(')){
   n.paint.fill=color('#000000',number(s['fill-opacity'],1));
   warn('图案或引用填充未转换，已使用纯色近似');
  }else n.paint.fill=color(s.fill,number(s['fill-opacity'],1),s.color);
  if(s.stroke&&s.stroke!=='none'){
   const opacity=number(s['stroke-opacity'],1),width=number(s['stroke-width'],1)*scale;
   if(s.stroke.startsWith('url(')){n.paint.stroke=color('#000000',opacity);n.paint.strokeWidth=width;warn('渐变或图案描边未转换，已使用纯色近似');}
   else{n.paint.stroke=color(s.stroke,opacity,s.color);n.paint.strokeWidth=width;}
  }
  if(s['stroke-dasharray']&&s['stroke-dasharray']!=='none')warn('虚线已转换为实线描边');if(s['stroke-linecap']&&s['stroke-linecap']!=='butt'||s['stroke-linejoin']&&s['stroke-linejoin']!=='miter')warn('非默认描边端点或连接已转换为默认样式');
  if(s.mask)warn('SVG 蒙版未转换');
  if(s.filter&&s.filter!=='none'){
   const filter=ref(s.filter),primitives=filter?elements(filter):[];
   // A drop-shadow chain also contains feGaussianBlur. Treating every primitive as a
   // standalone blur would blur the artwork itself instead of only its shadow.
   if(primitives.length&&primitives.every(effect=>effect.localName==='feGaussianBlur')){
    for(const effect of primitives)n.paint.effects=[...(n.paint.effects||[]),{type:'blur',blur:Math.min(200,number(effect.getAttribute('stdDeviation'))*scale),visible:true}];
   }else if(primitives.length&&primitives.every(effect=>effect.localName==='feDropShadow')){
    for(const effect of primitives)n.paint.effects=[...(n.paint.effects||[]),{type:'shadow',x:number(effect.getAttribute('dx'))*scale,y:number(effect.getAttribute('dy'))*scale,blur:Math.min(200,number(effect.getAttribute('stdDeviation'))*scale),color:color(effect.getAttribute('flood-color')||'#000000',number(effect.getAttribute('flood-opacity'),1)),visible:true}];
   }else if(primitives.length){
     const shadow=matrixShadow(primitives,scale);
     if(shadow)n.paint.effects=[...(n.paint.effects||[]),shadow];
     else warn('复杂 SVG 滤镜未转换');
   }
  }
 }
 function visit(e:XMLElement,parent:string,matrix:Matrix,inherited:Style,origin={x:0,y:0},depth=0,refs=new Set<string>()){
  if(depth>32)throw new Error('SVG 层级超过 32 层');const tag=e.localName||'';if(['defs','style','title','desc','metadata'].includes(tag))return;
  const s=styleOf(e,inherited);if(s.display==='none')return;const m=multiply(matrix,transform(e.getAttribute('transform'))),scale=Math.sqrt(Math.abs(m[0]*m[3]-m[1]*m[2]));
  if(tag==='use'){const href=e.getAttribute('href')||e.getAttribute('xlink:href')||'';if(!href.startsWith('#')||!defs.has(href.slice(1)))throw new Error('SVG use 只能引用文件内部的图形');if(refs.has(href))throw new Error('SVG 包含循环 use 引用');visit(defs.get(href.slice(1))!,parent,multiply(m,[1,0,0,1,number(e.getAttribute('x')),number(e.getAttribute('y'))]),s,origin,depth+1,new Set([...refs,href]));return;}
  if(s['clip-path']){const clip=ref(s['clip-path']),r=clip&&elements(clip)[0];if(r?.localName==='rect'&&elements(clip!).length===1&&!m[1]&&!m[2]){const x=number(r.getAttribute('x')),y=number(r.getAttribute('y')),a=transformPoint(m,{x,y}),b=transformPoint(m,{x:x+number(r.getAttribute('width')),y:y+number(r.getAttribute('height'))}),f=makeNode('frame',parent,{x:Math.min(a.x,b.x)-origin.x,y:Math.min(a.y,b.y)-origin.y,width:Math.abs(b.x-a.x),height:Math.abs(b.y-a.y)});f.name='SVG 裁剪';f.paint.fill='#00000000';add(f,parent);parent=f.id;origin={x:Math.min(a.x,b.x),y:Math.min(a.y,b.y)};}else warn('非矩形或旋转裁剪未转换');}
  if(['g','svg','symbol','a','switch'].includes(tag)){const group=makeNode('group',parent);group.name=(e.getAttribute('id')||'SVG 分组').slice(0,120);paint(e,s,group,scale);group.paint.fill='#00000000';group.paint.fills=[];add(group,parent);elements(e).forEach(child=>visit(child,group.id,m,s,origin,depth+1,refs));return;}
  const x=number(e.getAttribute('x')),y=number(e.getAttribute('y'));let node:DesignNode;
  if(tag==='text'){
   const sx=Math.hypot(m[0],m[1]),sy=Math.hypot(m[2],m[3]);if(Math.abs(m[0]*m[2]+m[1]*m[3])>.001||m[0]*m[3]-m[1]*m[2]<0)warn('文字的倾斜或镜像变换未保留');
   const makeStyle=(st:Style):TextStyle=>{const size=Math.max(1,number(st['font-size'],16)*sy);return {fontFamily:(st['font-family']||'Arial').replace(/^['"]|['"]$/g,'').slice(0,200),fontSize:size,fontWeight:st['font-weight']==='bold'?700:Math.max(100,Math.min(900,number(st['font-weight'],400))),lineHeight:size*1.2,letterSpacing:number(st['letter-spacing'])*sx,align:'left',color:color(st.fill,number(st['fill-opacity'],1),st.color),italic:st['font-style']==='italic',decoration:st['text-decoration']==='underline'?'underline':st['text-decoration']==='line-through'?'line-through':'none'};};
   const base=makeStyle(s),runs:TextRun[]=[];let content='';const append=(element:XMLElement,style:Style)=>{for(const child of Array.from(element.childNodes)){if(child.nodeType===3||child.nodeType===4)content+=(child.nodeValue||'').replace(/\s+/g,' ');else if(child.nodeType===1){const span=child as XMLElement;if(span.localName!=='tspan'){warn('文字路径或链接中的特殊排版未转换');continue;}if(span.hasAttribute('x')||number(span.getAttribute('dy'))>0||span.hasAttribute('y')){if(content&&!content.endsWith('\n'))content+='\n';}const st=styleOf(span,style),start=content.length;append(span,st);const {align,...override}=makeStyle(st);if(content.length>start)runs.push({start,end:content.length,style:override});}}};append(e,s);if(content.length>10000)throw new Error('SVG 单个文字图层超过 10000 字符');
   const anchor=s['text-anchor']==='middle'?.5:s['text-anchor']==='end'?1:0;
   base.align=anchor===.5?'center':anchor===1?'right':'left';
   const text={...base,content,...(runs.length?{runs:runs.sort((a,b)=>a.start-b.start).filter((run,i,arr)=>!i||run.start>=arr[i-1].end)}:{})};
   const {width,height}=initialSVGTextSize(text),p=transformPoint(m,{x,y:y-base.fontSize/Math.max(sy,.001)*.85}),angle=Math.atan2(m[1],m[0]);
   node=makeNode('text',parent,{x:p.x-origin.x-Math.cos(angle)*width*anchor,y:p.y-origin.y-Math.sin(angle)*width*anchor,width,height});
   node.rotation=angle*180/Math.PI;node.textAutoWidth=true;node.textAutoHeight=true;node.text=text;
   paint(e,s,node,scale);warn('SVG 文字保持可编辑；字体替换、基线与复杂 tspan 排版请核对');
  }else if(tag==='image'){
   const href=e.getAttribute('href')||e.getAttribute('xlink:href')||'',match=href.match(/^data:(image\/(?:png|jpeg|webp));base64,([\s\S]+)$/);if(!match)throw new Error('SVG 图片仅允许内嵌 PNG、JPEG 或 WebP，请先嵌入外部图片');if(match[2].length>7*1024*1024)throw new Error('SVG 图片超过 5 MB');if(Math.abs(m[0]*m[2]+m[1]*m[3])>.001||m[0]*m[3]-m[1]*m[2]<0)throw new Error('暂不支持镜像或倾斜的 SVG 图片');
   const bytes=Uint8Array.from(atob(match[2]),c=>c.charCodeAt(0)),assetId=newUUID();output.assets.push({id:assetId,type:match[1],bytes});const p=transformPoint(m,{x,y});node=makeNode('image',parent,{x:p.x-origin.x,y:p.y-origin.y,width:number(e.getAttribute('width'))*Math.hypot(m[0],m[1]),height:number(e.getAttribute('height'))*Math.hypot(m[2],m[3])});node.rotation=Math.atan2(m[1],m[0])*180/Math.PI;node.assetId=assetId;node.imageFit=e.getAttribute('preserveAspectRatio')?.includes('slice')?'cover':'contain';paint(e,s,node,scale);
  }else{
   let path:paper.PathItem;
   if(tag==='path'){const data=e.getAttribute('d')||'';if(!data.trim()){warn('已跳过没有可绘制线段的空路径');return;}path=paper.PathItem.create(data);}
   else if(tag==='rect'){const width=number(e.getAttribute('width')),height=number(e.getAttribute('height'));if(!width||!height)return;path=new paper.Path.Rectangle(new paper.Rectangle(x,y,width,height),new paper.Size(number(e.getAttribute('rx')),number(e.getAttribute('ry'),number(e.getAttribute('rx')))));}
   else if(tag==='circle'||tag==='ellipse'){const rx=number(e.getAttribute(tag==='circle'?'r':'rx')),ry=number(e.getAttribute(tag==='circle'?'r':'ry'));if(!rx||!ry)return;path=new paper.Path.Ellipse(new paper.Rectangle(number(e.getAttribute('cx'))-rx,number(e.getAttribute('cy'))-ry,rx*2,ry*2));}
   else if(tag==='line')path=new paper.Path.Line(new paper.Point(number(e.getAttribute('x1')),number(e.getAttribute('y1'))),new paper.Point(number(e.getAttribute('x2')),number(e.getAttribute('y2'))));
   else if(tag==='polygon'||tag==='polyline'){const points=list(e.getAttribute('points')||'');if(points.length<4||points.length%2)throw new Error('SVG 多边形坐标错误');path=new paper.Path(points.reduce<paper.Point[]>((out,n,i)=>{if(!(i%2))out.push(new paper.Point(n,points[i+1]));return out;},[]));(path as paper.Path).closed=tag==='polygon';}
   else{warn('未转换 SVG 元素：'+tag);return;}
   path.transform(new paper.Matrix(...m));path.fillRule=s['fill-rule']==='evenodd'?'evenodd':'nonzero';
   const vector=vectorPathOrEmpty(path);path.remove();
   if(!vector){warn('已跳过没有可绘制线段的空路径');return;}
   const normalized=normalizePath(vector);node=makeNode('path',parent,{x:normalized.x-origin.x,y:normalized.y-origin.y,width:normalized.width,height:normalized.height});node.path=normalized.path;paint(e,s,node,scale);
  }
  node.name=(e.getAttribute('id')||e.getAttribute('aria-label')||(tag==='text'?node.text!.content:tag)).slice(0,120)||tag;add(node,parent);
 }
 const project=new paper.Project(undefined!);
 try{const inherited=styleOf(root,{});frame.opacity=Math.max(0,Math.min(1,number(inherited.opacity,1)));elements(root).forEach(e=>visit(e,frame.id,initial,inherited));resolveLayout(doc);assertDocument(doc);if(output.assets.length>256||output.assets.reduce((sum,a)=>sum+a.bytes.length,0)>50*1024*1024)throw new Error('SVG 图片资源超过上限');output.warnings=[...warning];return output;}finally{project.remove();}
}
