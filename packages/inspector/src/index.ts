import {fontFamilyCSS} from '@design/document';
import {handoffText,visibleLineLimit} from './handoff-text';
import {frameColumns,textTransform,ellipseGeometry,imageFilter,type DesignNode} from '@design/document';
import { resolveNode,fillLayers,strokeLayers,strokeMaxWidth,strokeWidths,cornerRadii,type DesignDocument } from '@design/document';
import {gradientCSS} from './palette';
export * from './palette';
const number = (n: number) => String(Number(n.toFixed(4)));
export function inspectNode(doc: DesignDocument, id: string) {
  const node = resolveNode(doc, id);
  const displayed=handoffText(node);
  const displayText=displayed&&displayed.content!==node.text?.content?
    {content:displayed.content,runs:displayed.runs,offsetUnit:'UTF-16'}:undefined;
  return { id, name: node.name, type: node.type, geometry: {
    x: node.x, y: node.y, width: node.width, height: node.height, rotation: node.rotation, flipX:!!node.flipX, flipY:!!node.flipY,
  }, ellipseArc:node.ellipseArc,shape:node.shape,blendMode:node.blendMode||'pass-through', opacity: node.opacity, effectiveOpacity:effectiveOpacity(doc,id), paint: node.paint, textAutoWidth: node.textAutoWidth, textAutoHeight: node.textAutoHeight, textAutoName: node.textAutoName, textList:node.textList, textEllipsis:node.textEllipsis, textAutoLineHeight: node.textAutoLineHeight, assetId:node.assetId, imageTile:node.imageTile, imageAdjustments:node.imageAdjustments, imageCrop:node.imageCrop, imageFit:node.imageFit, mask:node.mask, text: node.text, displayText, layout: node.layout,layoutItem:node.layoutItem,constraints:node.constraints,path:node.path, component:node.component, instance:node.instance };
}
import {defaultUnits,lengthValue,validatedUnits,type UnitSettings} from './platform';
export * from './platform';
export type CSSLayout='adaptive'|'positioned';

import {textSegments} from './text-segments';
export {textSegments,handoffText};
export function textStyleCSS(style:ReturnType<typeof textSegments>[number]['style'],settings:UnitSettings=defaultUnits){
  const units=validatedUnits(settings),px=(value:number)=>lengthValue(value,'CSS',units);
  return [
    'font-family: '+fontFamilyCSS(style.fontFamily)+';',
    'font-size: '+px(style.fontSize)+';',
    'font-weight: '+style.fontWeight+';',
    'line-height: '+px(style.lineHeight)+';',
    'letter-spacing: '+px(style.letterSpacing)+';',
    'color: '+style.color+';',
    'font-style: '+(style.italic?'italic':'normal')+';',
    'text-decoration: '+(style.decoration||'none')+';'
  ].join('\n');
}
export function toCSS(doc: DesignDocument, id: string, mode:CSSLayout='adaptive', settings:UnitSettings=defaultUnits): string {
  const n = ellipseGeometry(resolveNode(doc, id)), units=validatedUnits(settings), px = (v: number) => lengthValue(v,'CSS',units);
  const flow=n.layout?.mode!=='none'?n.layout:undefined;
  const parent=doc.nodes[n.parentId]?.layout;
  const grid=frameColumns(doc,n);
  const parentGrid=frameColumns(doc,doc.nodes[n.parentId]);
  const inFlow=mode==='adaptive'&&parent&&parent.mode!=='none'&&n.layoutItem?.position!=='absolute';
  const fillX=inFlow&&n.layoutItem?.widthMode==='fill',fillY=inFlow&&n.layoutItem?.heightMode==='fill';
  const fitWidth=n.textAutoWidth||flow?.widthMode==='hug',fitHeight=n.textAutoHeight||n.textAutoWidth||flow?.heightMode==='hug';
  const width=mode==='positioned'?px(n.width):fillX?'auto':fitWidth?'max-content':px(n.width);
  const height=mode==='positioned'?px(n.height):fillY||fitHeight?'auto':px(n.height);
  const css = ['box-sizing: border-box;', 'width: ' + width + ';', 'height: ' + height + ';', 'opacity: ' + number(n.opacity) + ';'];
  if(inFlow){
    const row=parent.mode==='horizontal';
    if(parentGrid) {
      css.push('grid-column: span '+parentGrid.span(n.layoutItem?.columnSpan)+';');
      if(fillX)css.push('justify-self: stretch;');
    }
    if(row?fillY:fillX)css.push('align-self: stretch;');
    else if(n.layoutItem?.alignSelf)css.push('align-self: '+n.layoutItem.alignSelf+';');
    else if(parent.align==='stretch'&&(row?fitHeight:fitWidth))css.push('align-self: flex-start;');
  }
  if(n.blendMode&&n.blendMode!=='pass-through')css.push('isolation: isolate;',`mix-blend-mode: ${n.blendMode};`);
  if (n.text) {
    css.push('font-family: ' + fontFamilyCSS(n.text.fontFamily) + ';', 'font-size: ' + px(n.text.fontSize) + ';',
      'font-weight: ' + n.text.fontWeight + ';', 'line-height: ' + px(n.text.lineHeight) + ';',
      'letter-spacing: ' + px(n.text.letterSpacing) + ';', 'text-align: ' + n.text.align + ';',
      'color: ' + n.text.color + ';', 'white-space: pre-wrap;');
  } else if(n.path){
    if(n.ellipseArc)css.push(`/* 圆弧：起始角 ${number(n.ellipseArc.start)}°，扫过角 ${number(n.ellipseArc.sweep)}°，内径 ${number(n.ellipseArc.innerRatio*100)}%。精确几何请使用 SVG。 */`);
    if(n.path.regions)css.push('/* 各区域独立填色，完整外观请使用导出的 SVG；逐区域颜色见外观和参数 JSON。 */');
    else css.push('fill: '+(n.assetId||n.ellipseArc?.mode==='arc'?'none':n.paint.fill)+';');
    // Visible strokes (including the legacy single stroke) are emitted together below.
    css.push('fill-rule: '+n.path.fillRule+';');
  }
  else css.push('background-color: ' + (n.assetId?'transparent':n.paint.fill) + ';', 'border-radius: ' + (n.type === 'ellipse' ? '50%' : n.paint.cornerRadii?cornerRadii(n.paint).map(px).join(' '):px(n.paint.radius)) + ';');
  if (n.paint.strokeWidth&&!n.path) css.push('border: ' + px(n.paint.strokeWidth) + ' solid ' + n.paint.stroke + ';');
  if(n.rotation||n.flipX||n.flipY)css.push('transform-origin: 0 0;',`transform: rotate(${number(n.rotation)}deg) translate(${px(n.flipX?n.width:0)}, ${px(n.flipY?n.height:0)}) scale(${n.flipX?-1:1}, ${n.flipY?-1:1});`);
  if (n.layout && n.layout.mode !== 'none') {
    if(grid)css.push('display: grid;','grid-template-columns: repeat('+grid.count+', minmax(0, 1fr));',
      'justify-items: '+(n.layout.justify==='space-between'?'start':n.layout.justify||'start')+';');
    else css.push('display: flex;', 'flex-direction: ' + (n.layout.mode === 'horizontal' ? 'row' : 'column') + ';');
    css.push(
      'gap: ' + px(n.layout.gap) + ';', 'align-items: '+({start:'flex-start',center:'center',end:'flex-end',stretch:'stretch'}[n.layout.align])+';', 'padding: ' + n.layout.padding.map(px).join(' ') + ';');
  }
  if(n.mask||n.imageCrop)css.push('/* 此图层包含蒙版或自由裁剪，请使用图层导出的 PNG / SVG；完整参数见 JSON。 */');
  if(n.assetId){
    if(n.imageFit==='tile'){
      const [w,h]=n.imageTile??[96,96];
      css.push('background-repeat: repeat;', 'background-size: '+px(w)+' '+px(h)+';');
    }else if(n.type==='image'){
      css.push('object-fit: '+(n.imageFit==='stretch'?'fill':n.imageFit==='contain'?'contain':'cover')+';');
    }else{
      css.push('background-size: '+(n.imageFit==='stretch'?'100% 100%':n.imageFit==='contain'?'contain':'cover')+';', 'background-position: center;', 'background-repeat: no-repeat;');
    }
    if(n.path)css.push('/* 图片按路径裁剪，请使用导出的 SVG。 */');
  }
  if(n.type==='frame'&&n.clipContent)css.push('overflow: hidden;');
  if(n.paint.fills&&!n.assetId&&!n.text&&!n.path&&n.type!=='line'&&n.type!=='image'){
    const fills=fillLayers(n.paint).filter(fill=>fill.visible).reverse().map(fill=>{
      if(fill.type==='solid')return `linear-gradient(${fill.color}, ${fill.color})`;
      return gradientCSS(fill,n.width,n.height,px);
    });
    const background=css.findIndex(line=>line.startsWith('background-color:'));if(background!==-1)css.splice(background,1);
    css.push('background: '+(fills.join(', ')||'none')+';');
  }
  if(n.paint.strokes){const border=css.findIndex(line=>line.startsWith('border:'));if(border!==-1)css.splice(border,1);const strokes=strokeLayers(n.paint).filter(s=>s.visible&&strokeMaxWidth(s)>0);
    if(strokes.length===1&&!n.path){const stroke=strokes[0];css.push(`border-style: ${stroke.dash?.length?'dashed':'solid'};`,`border-color: ${stroke.color};`,`border-width: ${strokeWidths(stroke).map(px).join(' ')};`);if(stroke.align&&stroke.align!=='inside')css.push('/* '+(stroke.align==='outside'?'外部':'居中')+'描边，像素一致效果请使用 SVG。 */');}
    if(strokes.length>1)css.push('/* 多重描边的中心线叠加请使用 SVG；完整描边参数见 JSON。 */');
  }
  const active=n.paint.effects?.filter(e=>e.visible)||[],filters=active.flatMap(e=>e.type==='blur'?[`blur(${px(e.blur)})`]:e.type==='shadow'&&!e.spread?[`drop-shadow(${px(e.x)} ${px(e.y)} ${px(e.blur)} ${e.color})`]:[]);if(n.assetId&&imageFilter(n)!=='none')filters.unshift(imageFilter(n));if(filters.length)css.push('filter: '+filters.join(' ')+';');const inner=active.filter((e):e is Extract<typeof e,{color:string}>=>e.type==='innerShadow'||e.type==='shadow'&&!!e.spread);if(inner.length)css.push('box-shadow: '+inner.map(e=>`${e.type==='innerShadow'?'inset ':''}${px(e.x)} ${px(e.y)} ${px(e.blur*2)} ${px(e.spread||0)} ${e.color}`).join(', ')+';');if(active.some(e=>e.type==='glass'||e.type==='motionBlur'))css.push('/* 液态玻璃与动感模糊请使用 SVG 保留精确效果；完整参数见 JSON。 */');const backdrop=active.filter(e=>e.type==='backgroundBlur');if(backdrop.length)css.push('backdrop-filter: '+backdrop.map(e=>`blur(${px(e.blur)}) saturate(${e.type==='backgroundBlur'?e.saturation??1:1})`).join(' ')+';');
  if(n.text){
    const t=n.text;
    if(!n.textAutoHeight&&!n.textAutoWidth&&t.verticalAlign&&t.verticalAlign!=='top')css.push('align-content: '+(t.verticalAlign==='middle'?'center':'end')+';');
    const transform=[textTransform(t),t.textWidth==='full'?'full-width':''].filter(v=>v&&v!=='none').join(' ');
    if(transform)css.push('text-transform: '+transform+';');
    if(t.textWidth==='half')css.push('/* 将英数与标点转换为半角后显示。 */');
    if(t.kerning)css.push('font-kerning: '+t.kerning+';');
    if(t.ligatures==='none')css.push('font-variant-ligatures: none;');
  }
  if(n.text?.italic)css.push('font-style: italic;');if(n.text?.decoration&&n.text.decoration!=='none')css.push(`text-decoration: ${n.text.decoration};`);
  const drawn=strokeLayers(n.paint).filter(s=>s.visible&&strokeMaxWidth(s)>0);
  if(n.path&&!drawn.length)css.push('stroke: none;');
  if(n.path||n.type==='line')for(const s of drawn){css.push(`stroke: ${s.color};`,`stroke-width: ${px(s.width)};`,`stroke-linecap: ${s.cap||'butt'};`,`stroke-linejoin: ${s.join||'miter'};`,`stroke-miterlimit: ${s.miterLimit||10};`);if(s.dash?.length)css.push(`stroke-dasharray: ${s.dash.map(number).join(' ')};`,`stroke-dashoffset: ${number(s.dashOffset||0)};`);}
  if(drawn.some(s=>s.dash?.length||s.startArrow&&s.startArrow!=='none'||s.endArrow&&s.endArrow!=='none'))css.push('/* 自定义虚线与箭头的精确外观请使用 SVG；参数保留在 JSON。 */');
  if(n.path&&n.paint.fills)css.push('/* 渐变/多重填充的路径请使用 SVG。 */');
  if(n.layout?.mode&&n.layout.mode!=='none'){
    const layout=n.layout;
    if(layout.wrap){
      if(!grid)css.push('flex-wrap: wrap;');
      css.push('align-content: '+(layout.alignContent??({start:'flex-start',center:'center',end:'flex-end',stretch:'flex-start'}[layout.align]))+';');
    }
    if(layout.lineGap!==undefined)css.push((layout.mode==='horizontal'?'row-gap: ':'column-gap: ')+px(layout.lineGap)+';');
    if(!grid&&layout.justify)css.push('justify-content: '+({start:'flex-start',center:'center',end:'flex-end','space-between':'space-between'}[layout.justify])+';');
  }
  if(mode==='adaptive'&&n.layoutItem){if(!parentGrid&&((parent?.mode==='horizontal'&&fillX)||(parent?.mode==='vertical'&&fillY)))css.push(`flex: ${number(n.layoutItem.grow)} 1 0;`);css.push(`min-width: ${px(n.layoutItem.minWidth)};`,`max-width: ${px(n.layoutItem.maxWidth)};`,`min-height: ${px(n.layoutItem.minHeight)};`,`max-height: ${px(n.layoutItem.maxHeight)};`);}
  if(mode==='positioned'||(n.layoutItem?.position==='absolute'&&n.prototypePosition?.mode!=='sticky'))css.push('position: absolute;',`left: ${px(n.x)};`,`top: ${px(n.y)};`);
  if(n.text&&n.textEllipsis&&!n.textAutoHeight&&!n.textAutoWidth)css.push('overflow: hidden;','text-overflow: ellipsis;','display: -webkit-box;','-webkit-box-orient: vertical;', '-webkit-line-clamp: '+visibleLineLimit(n)+';');
  if(n.textList)css.push('list-style-type: '+(n.textList==='ordered'?'decimal':'disc')+';');
  if(n.text?.paragraphSpacing)css.push(`/* 段落间距 ${px(n.text.paragraphSpacing)}；逐段设置 margin-block-end，末段除外。 */`);
  if(mode==='adaptive'&&n.prototypePosition?.mode==='sticky')css.push('position: sticky;',`top: ${px(n.prototypePosition.top||0)};`);
  if(n.text?.runs?.length){
    css.push('/* 将每段显示文字放入对应的 span，data-range 为 UTF-16 起止位置，末位不含。 */');
    for(const part of textSegments(handoffText(n)!)){
      const excerpt=JSON.stringify(part.content.slice(0,64)).replaceAll('*/','* /').replaceAll('/*','/ *').replaceAll('<','\\u003c');
      css.push('/* '+part.start+'–'+part.end+' '+excerpt+' */',
        '& > span[data-range="'+part.start+':'+part.end+'"] {',
        ...textStyleCSS(part.style,units).split('\n').map(line=>'  '+line),'}');
    }
  }
  return css.join('\n');
}

export function effectiveOpacity(doc:DesignDocument,id:string){let result=1,current=doc.nodes[id];while(current){result*=current.opacity;current=doc.nodes[current.parentId];}return Number(result.toFixed(6));}
export * from './measurement';

export * from './codegen';

export * from './appearance';
