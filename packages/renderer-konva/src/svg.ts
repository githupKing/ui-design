import {fontFamilyCSS} from '@design/document';
import {validTextLink,ellipseGeometry,imageFilter,isOpenEllipseArc} from '@design/document';
import {angularDataURL} from './angular-gradient';
import {expandWidgetVisuals} from '@design/document';
import {backdropEffect,effectMargin} from '@design/document';
import {foregroundEffectSVG,glassEffectSVG} from './effect-svg';
import {localMatrix,invert} from '@design/editor-core';
import {pathData,pathFillData,regionPath,assertDocument,resolveNode,fillLayers,strokeLayers,strokeMaxWidth,roundedRectPath,strokeGeometry,gradientGeometry,type DesignDocument,type DesignNode,type Fill,type TextStyle} from '@design/document';
import type {TextLine} from './text-layout';
import {exportPlan,exportScene,localBounds,type ExportTarget} from './export-plan';

const xml=(value:string)=>value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
const num=(value:number)=>String(Number(value.toFixed(6)));
const svgTransform=(n:DesignNode,root=false)=>n.flipX||n.flipY?`matrix(${localMatrix(root?{...n,x:0,y:0,rotation:0}:n).map(num).join(' ')})`:`translate(${root?'0 0':`${num(n.x)} ${num(n.y)}`}) rotate(${root?'0':num(n.rotation)})`;
const color=(name:string,value:string)=>`${name}="${value.slice(0,7)}" ${name}-opacity="${num(parseInt(value.slice(7,9),16)/255)}"`;
const font=(t:TextStyle)=>`font-family="${xml(fontFamilyCSS(t.fontFamily))}" font-size="${num(t.fontSize)}" font-weight="${t.fontWeight}" font-style="${t.italic?'italic':'normal'}" text-decoration="${t.decoration||'none'}" letter-spacing="${num(t.letterSpacing)}"${t.kerning||t.ligatures?` style="font-kerning:${t.kerning||'auto'};font-variant-ligatures:${t.ligatures||'normal'}"`:''}`;
export interface SVGOptions {imageData:Record<string,string>;textLayout:(node:DesignNode)=>TextLine[];prototype?:{transforms:Record<string,number[]>}}

/** Standalone vector SVG: structured shapes/effects only, with embedded raster images. */
export function frameSVG(doc:DesignDocument,id:string,options:SVGOptions):string{
  assertDocument(doc);return renderSVG(doc,id,options);
}
export function selectionSVG(doc:DesignDocument,target:ExportTarget,options:SVGOptions):string{
  assertDocument(doc);const {scene,rootId}=exportScene(doc,exportPlan(doc,target));return renderSVG(scene,rootId,options);
}
export function prototypeSVG(doc:DesignDocument,id:string,options:SVGOptions):string{return renderSVG(doc,id,options);}
function renderSVG(doc:DesignDocument,id:string,options:SVGOptions):string{
 const originalChildren=Object.fromEntries(Object.values(doc.nodes).map(n=>[n.id,n.children]));
 const transform=(n:DesignNode,root=false)=>options.prototype?.transforms[n.id]?`matrix(${options.prototype.transforms[n.id].map(num).join(' ')})`:svgTransform(n,root);
 doc=expandWidgetVisuals(doc);
  const frame=doc.nodes[id];if(frame?.type!=='frame')throw new Error('请选择一个画板再导出 SVG');
  if(frame.width<=0||frame.height<=0)throw new Error('画板宽高必须大于 0');const defs:string[]=[];
  const needsBackdrop=new Set<string>();for(const node of Object.values(doc.nodes))if(node.paint.effects?.some(e=>e.visible&&backdropEffect(e))){let id:string|undefined=node.id;while(id&&doc.nodes[id]&&!needsBackdrop.has(id)){needsBackdrop.add(id);id=doc.nodes[id].parentId;}}
  function fillPaint(n:DesignNode,fill:Fill,index:number|string){
    if(fill.type==='solid')return color('fill',fill.color);
    const key=`gradient_${n.id}_${index}`;
    if(fill.type==='angular'){defs.push(`<pattern id="${key}" patternUnits="userSpaceOnUse" width="${num(Math.max(.001,n.width))}" height="${num(Math.max(.001,n.height))}"><image width="${num(n.width)}" height="${num(n.height)}" href="${angularDataURL(n.width,n.height,fill)}" preserveAspectRatio="none"/></pattern>`);return `fill="url(#${key})"`;}
    const g=gradientGeometry(fill,n.width,n.height),stops=fill.stops.map(stop=>`<stop offset="${num(stop.offset)}" ${color('stop-color',stop.color).replace('stop-color-opacity','stop-opacity')}/>`).join('');
    defs.push(fill.type==='linear'?`<linearGradient id="${key}" gradientUnits="userSpaceOnUse" x1="${num(g.start.x)}" y1="${num(g.start.y)}" x2="${num(g.end.x)}" y2="${num(g.end.y)}">${stops}</linearGradient>`:`<radialGradient id="${key}" gradientUnits="userSpaceOnUse" cx="${num(g.center.x)}" cy="${num(g.center.y)}" r="${num(g.radius)}">${stops}</radialGradient>`);
    return `fill="url(#${key})"`;
  }
  function geometry(n:DesignNode,paint:string){
    if(n.path)return `<path d="${paint.includes('fill="none"')?pathData(n.path):pathFillData(n.path)}" fill-rule="${n.path.fillRule}" ${paint}/>`;
    if(n.type==='ellipse')return `<ellipse cx="${num(n.width/2)}" cy="${num(n.height/2)}" rx="${num(n.width/2)}" ry="${num(n.height/2)}" ${paint}/>`;
    if(n.type==='line')return `<path d="M 0 0 H ${num(n.width)}" ${paint}/>`;
    return n.paint.cornerRadii?`<path d="${roundedRectPath(n)}" ${paint}/>`:`<rect width="${num(n.width)}" height="${num(n.height)}" rx="${num(Math.min(n.paint.radius,n.width/2,n.height/2))}" ${paint}/>`;
  }
  function clip(n:DesignNode){const key=`clip_${n.id}`;defs.push(`<clipPath id="${key}" clipPathUnits="userSpaceOnUse">${geometry(n,n.path?'clip-rule="'+n.path.fillRule+'"':'')}</clipPath>`);return ` clip-path="url(#${key})"`;}
  function effects(n:DesignNode){
    const active=n.paint.effects?.filter(effect=>effect.visible&&!backdropEffect(effect));if(!active?.length)return '';
    const key=`effects_${n.id}`,margin=active.reduce((s,e)=>s+effectMargin(e),2),bounds=localBounds(doc,n.id);
    let input='SourceGraphic';const filters=active.map((effect,i)=>{const output='effect'+i,markup=foregroundEffectSVG(effect,input,output);input=output;return markup;}).join('');
    defs.push(`<filter id="${key}" filterUnits="userSpaceOnUse" x="${num(bounds.x-margin)}" y="${num(bounds.y-margin)}" width="${num(bounds.width+margin*2)}" height="${num(bounds.height+margin*2)}" color-interpolation-filters="sRGB">${filters}</filter>`);
    return ` filter="url(#${key})"`;
  }
  function visit(key:string,root=false,underlay='',asMask=false):string{
    const n=ellipseGeometry(resolveNode(doc,key));if(!root&&!n.visible)return '';let content='';
    const strokes=strokeLayers(n.paint).filter(stroke=>stroke.visible&&strokeMaxWidth(stroke)>0);
    const strokeAttrs=(s:typeof strokes[number],solid=false)=>`stroke-linecap="${s.cap||'butt'}" stroke-linejoin="${s.join||'miter'}" stroke-miterlimit="${num(s.miterLimit||10)}"${!solid&&s.dash?.length?` stroke-dasharray="${s.dash.map(num).join(' ')}" stroke-dashoffset="${num(s.dashOffset||0)}"`:''}`;
    const border=(stroke:typeof strokes[number],i:number)=>strokeGeometry(n,stroke).map((part,j)=>{
      let clipping='';if(part.clip){const key=`stroke_clip_${n.id}_${i}_${j}`;defs.push(`<clipPath id="${key}"><path d="${part.clip}" clip-rule="evenodd"/></clipPath>`);clipping=` clip-path="url(#${key})"`;}
      return `<path d="${part.data}"${clipping} ${part.filled?color('fill',stroke.color)+` fill-rule="${part.evenOdd?'evenodd':'nonzero'}"`:`fill="none" ${color('stroke',stroke.color)} stroke-width="${num(part.width)}" ${strokeAttrs({...stroke,dashOffset:(stroke.dashOffset||0)+(part.dashOffset||0)},part.solid)}`}/>`;
    }).join('');
    const inverse=invert((options.prototype?.transforms[n.id] as ReturnType<typeof localMatrix>)||localMatrix(root?{...n,x:0,y:0,rotation:0}:n)),localUnderlay=needsBackdrop.has(key)&&underlay?`<g transform="matrix(${inverse.map(num).join(' ')})">${underlay}</g>`:'';
    let background='';for(const [i,e] of (n.paint.effects||[]).entries())if(e.visible&&backdropEffect(e)&&localUnderlay){const bg=`backdrop_${n.id}_${i}`,filter=bg+'_blur',clipping=bg+'_clip',margin=e.blur*3+(e.type==='glass'?e.refraction*(1+e.dispersion):0);defs.push(`<g id="${bg}">${localUnderlay}${background}</g><filter id="${filter}" filterUnits="userSpaceOnUse" x="${num(-margin)}" y="${num(-margin)}" width="${num(n.width+2*margin)}" height="${num(n.height+2*margin)}" color-interpolation-filters="sRGB">${e.type==='glass'?glassEffectSVG(n,e,bg):`<feGaussianBlur stdDeviation="${num(e.blur)}"/><feColorMatrix type="saturate" values="${num(e.saturation??1)}"/>`}</filter><clipPath id="${clipping}">${geometry(n,n.path?'clip-rule="'+n.path.fillRule+'"':'')}</clipPath>`);background+=`<g clip-path="url(#${clipping})"><use href="#${bg}" filter="url(#${filter})"/></g>`;}

    if(n.text){
      const t=n.text,lines=options.textLayout(n),text=(stroke?:typeof strokes[number])=>`<text ${font(t)} ${stroke?'fill="none" '+color('stroke',stroke.color)+' stroke-width="'+num(stroke.width)+'" '+strokeAttrs(stroke):color('fill',t.color)} xml:space="preserve">${lines.map(line=>{const span=`<tspan x="${num(line.x)}" y="${num(line.y)}"${line.style?' '+font(line.style)+(stroke?'':' '+color('fill',line.style.color)):''}>${xml(line.text)}</tspan>`;
        const href=line.style?.href;
        return !stroke&&validTextLink(href)?`<a href="${xml(href)}" target="_blank" rel="noopener noreferrer">${span}</a>`:span;
      }).join('')}</text>`;
      content=text()+strokes.map(text).join('');if(n.text.runs?.length)content=`<g${clip(n)}>${content}</g>`;
    }else if(n.assetId){
      const data=options.imageData[n.assetId!];if(!options.prototype&&(!data||!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(data)))throw new Error('图片资源缺失或格式无效，无法导出完整 SVG');
      const c=n.imageCrop,clipId=`image_clip_${n.id}`;
      defs.push(`<clipPath id="${clipId}">${geometry(n,n.path?'clip-rule="'+n.path.fillRule+'"':'')}</clipPath>`);
      const src=xml(data||''),filter=imageFilter(n),size=`width="${num(n.width)}" height="${num(n.height)}"`;
      let img:string;
      if(c)img=`<svg ${size} viewBox="${num(c.x)} ${num(c.y)} ${num(c.width)} ${num(c.height)}" preserveAspectRatio="none" overflow="hidden"><image width="1" height="1" href="${src}" preserveAspectRatio="none"/></svg>`;
      else if(n.imageFit==='tile'){
        const pattern='tile_'+n.id,[w,h]=n.imageTile??[96,96];
        defs.push(`<pattern id="${pattern}" patternUnits="userSpaceOnUse" width="${num(w)}" height="${num(h)}"><image width="${num(w)}" height="${num(h)}" href="${src}" preserveAspectRatio="none"/></pattern>`);
        img=`<rect ${size} fill="url(#${pattern})"/>`;
      }else{
        const aspect=n.imageFit==='stretch'?'none':n.imageFit==='contain'?'xMidYMid meet':'xMidYMid slice';
        img=`<image ${size} href="${src}" preserveAspectRatio="${aspect}"/>`;
      }
      content=data?`<g clip-path="url(#${clipId})"${filter==='none'?'':' style="filter:'+filter+'"'}>${img}</g>`:geometry(n,'fill="#e8eaf0"');
      content+=strokes.map(border).join('');
    }else if(n.type!=='group'){
      if(n.path?.regions)content=n.path.regions.map((region,i)=>region.fills.map((fill,j)=>fill.visible?`<path data-region-id="${xml(region.id)}" d="${pathData(regionPath(n.path!,region))}" fill-rule="evenodd" ${fillPaint(n,fill,`region_${i}_${j}`)} stroke="none"/>`:'').join('')).join('');
      else if(n.type!=='line'&&!isOpenEllipseArc(n))content=fillLayers(n.paint).map((fill,index)=>fill.visible?geometry(n,fillPaint(n,fill,index)+' stroke="none"'):'').join('');
      content+=strokes.map(border).join('');
    }
    if(options.prototype&&!asMask&&n.prototypeWidget&&n.prototypeWidget.kind!=='panel'){const fallback=n.children.filter(id=>!originalChildren[n.id].includes(id)).map(id=>visit(id,false,'',true)).join('');content+=`<g data-widget-fallback="${n.id}">${fallback}</g><foreignObject data-widget-host="${n.id}" x="0" y="0" width="${num(n.width)}" height="${num(n.height)}"/>`;}
    content=background+content;const children=options.prototype&&!asMask&&n.prototypeWidget&&n.prototypeWidget.kind!=='panel'?originalChildren[n.id]:n.children;const hasBackdropChild=n.children.some(id=>needsBackdrop.has(id));let behind=hasBackdropChild?localUnderlay+content:'';for(const child of children.filter(child=>child!==n.mask?.sourceId)){const output=visit(child,false,needsBackdrop.has(child)?behind:'',asMask);content+=output;if(hasBackdropChild)behind+=output;}
    if(n.mask){
      const source=ellipseGeometry(resolveNode(doc,n.mask.sourceId)),maskId=`mask_${n.id}`;
      if(n.mask.type==='vector'){
        defs.push(`<clipPath id="${maskId}" clipPathUnits="userSpaceOnUse">${source.visible?(source.path?.regions?source.path.regions.filter(r=>r.fills.some(f=>f.visible)).map(r=>`<path d="${pathData(regionPath(source.path!,r))}" transform="${transform(source)}" clip-rule="evenodd"/>`).join(''):geometry(source,`transform="${transform(source)}" clip-rule="${source.path?.fillRule||'nonzero'}"`)):''}</clipPath>`);
        content=`<g clip-path="url(#${maskId})">${content}</g>`;
      }else{
        const b=localBounds(doc,n.id),maskContent=visit(source.id,false,'',true);
        defs.push(`<mask id="${maskId}" maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse" style="mask-type:alpha" x="${num(b.x-2)}" y="${num(b.y-2)}" width="${num(Math.max(1,b.width+4))}" height="${num(Math.max(1,b.height+4))}">${maskContent}</mask>`);
        content=`<g mask="url(#${maskId})">${content}</g>`;
      }
    }
    return `<g data-node-id="${n.id}" transform="${transform(n,root)}" opacity="${num(n.opacity)}"${n.blendMode&&n.blendMode!=='pass-through'?` style="${n.blendMode==='normal'?'isolation:isolate':`mix-blend-mode:${n.blendMode};isolation:isolate`}"`:''}${n.type==='frame'&&(n.clipContent||options.prototype&&n.prototypeScroll)?clip(n):''}${effects(n)}><title>${xml(n.name)}</title>${content}</g>`;
  }
  const body=visit(id,true);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${num(frame.width)}" height="${num(frame.height)}" viewBox="0 0 ${num(frame.width)} ${num(frame.height)}"><title>${xml(frame.name)}</title><defs>${defs.join('')}</defs>${body}</svg>`;
}
