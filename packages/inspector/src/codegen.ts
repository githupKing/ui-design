import {handoffText,visibleLineLimit} from './handoff-text';
import {ellipseGeometry} from '@design/document';
import {resolveNode,pathData,cornerRadii,fillLayers,strokeLayers,type DesignDocument,type DesignNode} from '@design/document';
import {toCSS,textSegments,type CSSLayout} from './index';
import {nativeSnippet,defaultUnits,validatedUnits,type UnitSettings} from './platform';
export type CodePlatform='CSS'|'Less'|'Sass'|'Android'|'iOS'|'React'|'Flutter';
export interface SnippetAsset {id:string;path:string;source:'layer'|'image'}
export interface GeneratedCode {code:string;warnings:string[];assets:SnippetAsset[]}
const num=(v:number)=>String(Number(v.toFixed(4)));
const dart=(s:string)=>JSON.stringify(s).replace(/\$/g,'\\$');
export function generateCode(doc:DesignDocument,id:string,platform:CodePlatform,mode:CSSLayout='adaptive',settings:UnitSettings=defaultUnits):GeneratedCode {
 if(!doc.nodes[id])throw new Error('图层已不存在');
 if(platform==='Android'||platform==='iOS')return nativeSnippet(doc,id,platform,validatedUnits(settings));
 if(platform==='CSS'||platform==='Less'||platform==='Sass'){
  const css=toCSS(doc,id,mode,settings);
  const nested=css.split('\n').filter(line=>platform!=='Sass'||line!=='}').map(line=>'  '+(platform==='Sass'?line.replace(/(;| \{)$/,''):line)).join('\n');
  return {code:platform==='CSS'?css:platform==='Less'?'.layer {\n'+nested+'\n}':'.layer\n'+nested,warnings:[],assets:[]};
 }
 const warnings=new Set<string>(['根据当前尺寸生成静态布局；交互、断点和业务逻辑需在项目中补充。']),assets=new Map<string,SnippetAsset>(),paths=new Set<string>(),nodes:DesignNode[]=[];
 function collect(key:string){const n=resolveNode(doc,key);if(!n.visible)return;if(nodes.length>=500)throw new Error('一次最多生成 500 个图层，请选择更小的容器');nodes.push(n);if(n.mask)return;for(const child of n.children)collect(child);}
 collect(id);if(!nodes.length)return {code:platform==='React'?'export default function DesignView() { return null; }':'const SizedBox.shrink()',warnings:['当前图层不可见。'],assets:[]};
 const selected=new Map(nodes.map((n,i)=>[n.id,i])),css:string[]=[];let hash=2166136261;for(const c of id)hash=Math.imul(hash^c.charCodeAt(0),16777619);const prefix='design-'+(hash>>>0).toString(36)+'-n';
 const asset=(n:DesignNode,raster=false)=>{
  const source=raster?'layer':'image',id=raster?n.id:n.assetId!;
  if(!id)throw new Error('缺少图片资源，请先替换图片');
  const key=source+':'+id,existing=assets.get(key);
  if(existing)return existing.path;
  let name=id.replace(/[^a-zA-Z0-9_-]/g,'_').slice(0,120);
  if(!name||/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(name))name='image_'+name;
  let path='assets/'+name+'.png',serial=1;
  while(paths.has(path.toLowerCase()))path='assets/'+name+'_'+(++serial)+'.png';
  paths.add(path.toLowerCase());assets.set(key,{id,path,source});
  return path;
 };
 function react(n:DesignNode):string {
  n=ellipseGeometry(n);
  const index=selected.get(n.id)!,root=n.id===id;let rules=toCSS(doc,n.id,'positioned').split('\n').filter(line=>!/^((display|flex-|gap|row-gap|column-gap|padding|align-items|align-content|justify-content|min-|max-|flex:|object-fit):?)/.test(line));
  rules=rules.filter(line=>!line.startsWith('/*')&&!/^(position|top|left):/.test(line));rules.push('position: '+(root?'relative':'absolute')+';',`left: ${root?0:num(n.x)}px;`,`top: ${root?0:num(n.y)}px;`,'margin: 0;');
  const text=handoffText(n);
  if(text){
   rules=rules.filter(rule=>!rule.startsWith('text-transform:')&&!rule.startsWith('list-style-type:'));
   if(visibleLineLimit(n))rules.push('display: -webkit-box;');
   if(text.paragraphSpacing)rules=rules.map(rule=>rule.replace('& > span[data-range','& span[data-range'));
   if(text.verticalAlign&&text.verticalAlign!=='top'&&!n.textAutoHeight&&!n.textAutoWidth)rules.push('align-content: '+(text.verticalAlign==='middle'?'center':'end')+';');
  }
  let content='';
  if(text){
   const spans=textSegments(text);
   const parts=spans.length?spans:[{content:text.content,start:0,end:text.content.length}];
   const paragraphs=[''];
   for(const part of parts){
    const lines=text.paragraphSpacing?part.content.split('\n'):[part.content];
    lines.forEach((str,i)=>{
     if(i)paragraphs.push('');
     if(str){
      const literal='{'+JSON.stringify(str)+'}';
      paragraphs[paragraphs.length-1]+=spans.length?'<span data-range="'+part.start+':'+part.end+'">'+literal+'</span>':literal;
     }
    });
   }
   content=paragraphs.length===1?paragraphs[0]:paragraphs.map((p,i)=>'<span style={{display: "block", marginBottom: '+(i===paragraphs.length-1?0:text.paragraphSpacing)+'}}>'+(p||'<br />')+'</span>').join('');
  }
  if(n.paint.strokes&&strokeLayers(n.paint).filter(s=>s.visible).length>1)warnings.add('多重描边请使用 SVG 资源保留完整效果。');
  if(n.mask||n.imageCrop||n.path?.regions){rules=rules.filter(line=>!/^((background|border|filter|fill|stroke)(-|:))/.test(line));rules.push('object-fit: fill;');}
  css.push(`.${prefix}${index} {\n  ${rules.join('\n  ')}\n}`);
  if(n.mask||n.imageCrop){warnings.add('蒙版和自由裁剪使用图层导出的 PNG 资源，请使用依赖包中同名文件。');return `<img className="${prefix}${index}" src={${JSON.stringify(asset(n,true))}} alt={${JSON.stringify(n.name)}} />`;}
  if(n.path?.regions){warnings.add('独立区域填色使用图层导出的 PNG 资源；需要矢量时请使用导出的 SVG。');return `<img className="${prefix}${index}" src={${JSON.stringify(asset(n,true))}} alt={${JSON.stringify(n.name)}} />`;}
  if(n.type==='image'){
   warnings.add('图片路径对应资源列表，请将依赖包中的 assets 放入 public 目录。');
   const path=asset(n);
   if(n.imageFit==='tile')return `<div className="${prefix}${index}" role="img" aria-label={${JSON.stringify(n.name)}} style={{backgroundImage: ${JSON.stringify('url('+path+')')}}} />`;
   const fit=n.imageFit==='stretch'?'fill':n.imageFit==='contain'?'contain':'cover';
   return `<img className="${prefix}${index}" src={${JSON.stringify(path)}} alt={${JSON.stringify(n.name)}} style={{objectFit: ${JSON.stringify(fit)}}} />`;
  }
  if(n.path){if(n.paint.fills?.some(f=>f.visible&&f.type!=='solid'))warnings.add('矢量渐变请使用导出的 SVG 资源。');return `<svg className="${prefix}${index}" viewBox="0 0 ${num(n.width)} ${num(n.height)}" aria-label={${JSON.stringify(n.name)}}><path d={${JSON.stringify(pathData(n.path))}} fillRule="${n.path.fillRule}" /></svg>`;}
  if(n.type==='line')warnings.add('线段外观需结合导出的 SVG 校准。');
  return `<div className="${prefix}${index}">${content}${n.children.filter(key=>selected.has(key)).map(key=>react(resolveNode(doc,key))).join('\n')}</div>`;
 }
 const color=(value:string)=>{if(value==='transparent')return 'Colors.transparent';let hex=value.slice(1);if(value.startsWith('#')&&[3,4,6,8].includes(hex.length)){if(hex.length<5)hex=[...hex].map(c=>c+c).join('');if(hex.length===6)hex='ff'+hex;else hex=hex.slice(6)+hex.slice(0,6);return 'Color(0x'+hex+')';}warnings.add('非 HEX 颜色需要手动调整 Flutter Color。');return 'Colors.transparent';};
 const radius=(n:DesignNode)=>n.paint.cornerRadii?'BorderRadius.only('+cornerRadii(n.paint).map((v,i)=>['topLeft','topRight','bottomRight','bottomLeft'][i]+': Radius.circular('+num(v)+')').join(', ')+')':'BorderRadius.circular('+num(n.type==='ellipse'?Math.max(n.width,n.height):n.paint.radius)+')';
 function flutter(n:DesignNode):string {
  n=ellipseGeometry(n);
  let child:string;const text=handoffText(n),fill=fillLayers(n.paint).filter(f=>f.visible),stroke=strokeLayers(n.paint).filter(s=>s.visible&&s.width>0);
  const tiled=n.type==='image'&&n.imageFit==='tile',[tw,th]=n.imageTile||[96,96];
  const dense=tiled&&Math.ceil(n.width/tw)*Math.ceil(n.height/th)>256;
  if(dense)warnings.add('平铺超过 256 块，使用已按设计尺寸平铺的 PNG。');
  const complex=dense||!!n.mask||!!n.imageCrop||!!n.path||n.type==='line'||fill.some(f=>f.type!=='solid')||stroke.length>1||stroke.some(s=>s.sides||s.dash?.length||s.align&&s.align!=='inside')||!!n.paint.effects?.some(e=>e.visible);
  if(complex){warnings.add('蒙版、自由裁剪、矢量、渐变、多重描边、效果图层以 PNG 资源引用；下载片段依赖后在 pubspec.yaml 声明 assets/。');child=`Image.asset(${dart(asset(n,true))}, width: ${num(n.width)}, height: ${num(n.height)}, fit: BoxFit.fill)`;}
  else if(n.type==='image'){
   warnings.add('下载片段依赖后在 pubspec.yaml 声明 assets/。');
   const path=dart(asset(n)),fit=n.imageFit==='stretch'?'fill':n.imageFit==='contain'?'contain':'cover';
   child=tiled?`SizedBox(width: ${num(n.width)}, height: ${num(n.height)}, child: Stack(clipBehavior: Clip.hardEdge, children: [
    for (double y = 0; y < ${num(n.height)}; y += ${num(th)})
      for (double x = 0; x < ${num(n.width)}; x += ${num(tw)})
        Positioned(left: x, top: y, width: ${num(tw)}, height: ${num(th)}, child: Image.asset(${path}, fit: BoxFit.fill))
   ]))`:`Image.asset(${path}, width: ${num(n.width)}, height: ${num(n.height)}, fit: BoxFit.${fit})`;
  }
  else if(text){
    const features=[text.kerning&&text.kerning!=='auto'?`FontFeature('kern', ${text.kerning==='none'?0:1})`:'',text.ligatures==='none'?"FontFeature('liga', 0), FontFeature('clig', 0)":''].filter(Boolean);
    const style=(text:NonNullable<DesignNode['text']>|ReturnType<typeof textSegments>[number]['style'])=>`TextStyle(${features.length?'fontFeatures: ['+features.join(', ')+'], ':''}fontFamily: ${dart(text.fontFamily)}, fontSize: ${num(text.fontSize)}, fontWeight: FontWeight.w${Math.max(100,Math.min(900,Math.round(text.fontWeight/100)*100))}, height: ${num(text.lineHeight/text.fontSize)}, letterSpacing: ${num(text.letterSpacing)}, color: ${color(text.color)}, fontStyle: FontStyle.${text.italic?'italic':'normal'}, decoration: TextDecoration.${text.decoration==='underline'?'underline':text.decoration==='line-through'?'lineThrough':'none'})`;
    const parts=textSegments(text),limit=visibleLineLimit(n),gap=text.paragraphSpacing||0;
    const breaks=gap?text.content.split('\n').length-1:0;
    const options='textAlign: TextAlign.'+text.align+(limit?', maxLines: '+(limit+Math.min(breaks,limit-1))+', overflow: TextOverflow.ellipsis':'');
    if(parts.length||breaks){
     const spans:string[]=[];
     for(const part of parts.length?parts:[{content:text.content,style:text}]){
      const lines=gap?part.content.split('\n'):[part.content];
      lines.forEach((value,i)=>{
       if(i)spans.push(`TextSpan(text: '\\u200B\\n', style: TextStyle(fontSize: ${num(gap)}, height: 1))`);
       const str=value+(i<lines.length-1?'\n':'');
       if(str)spans.push(`TextSpan(text: ${dart(str)}, style: ${style(part.style)})`);
      });
     }
     child=`Text.rich(TextSpan(children: [${spans.join(',\n')}]), ${options})`;
    }else child=`Text(${dart(text.content)}, ${options}, style: ${style(text)})`;
  }
  else {const children=n.children.filter(key=>selected.has(key)).map(key=>{const c=resolveNode(doc,key);return `Positioned(left: ${num(c.x)}, top: ${num(c.y)}, width: ${num(c.width)}, height: ${num(c.height)}, child: ${flutter(c)})`;});const background=fill.at(-1);child=`Container(decoration: BoxDecoration(color: ${color(background?.type==='solid'?background.color:'transparent')}, borderRadius: ${radius(n)},${stroke[0]?` border: Border.all(color: ${color(stroke[0].color)}, width: ${num(stroke[0].width)}),`:''}), child: Stack(clipBehavior: Clip.none, children: [${children.join(',\n')}]))`;}
  if(n.type==='frame'&&n.clipContent)child=`ClipRRect(borderRadius: ${radius(n)}, child: ${child})`;
  if(text&&!complex&&!n.textAutoHeight&&!n.textAutoWidth&&text.verticalAlign&&text.verticalAlign!=='top'){
   const align=(text.verticalAlign==='middle'?'center':'bottom')+(text.align==='right'?'Right':text.align==='center'?(text.verticalAlign==='middle'?'':'Center'):'Left');
   child=`Align(alignment: Alignment.${align}, child: SizedBox(width: ${num(n.width)}, child: ${child}))`;
  }
  if(n.opacity<1)child=`Opacity(opacity: ${num(n.opacity)}, child: ${child})`;
  if(n.flipX||n.flipY)child=`Transform.flip(flipX: ${!!n.flipX}, flipY: ${!!n.flipY}, child: ${child})`;
  if(n.rotation)child=`Transform.rotate(angle: ${num(n.rotation*Math.PI/180)}, alignment: Alignment.topLeft, child: ${child})`;
  return child;
 }
 let code:string;if(platform==='React'){const body=react(nodes[0]);code=`// Place exported resources in public/assets.\nexport default function DesignView() {\n  return <>\n    <style>{${JSON.stringify(css.join('\n\n'))}}</style>\n    ${body}\n  </>;\n}`;}
 else code=`${nodes.some(n=>n.text?.kerning||n.text?.ligatures)?"import 'dart:ui' show FontFeature;\n":""}import 'package:flutter/material.dart';\n\nclass DesignView extends StatelessWidget {\n  const DesignView({super.key});\n  @override\n  Widget build(BuildContext context) => SizedBox(width: ${num(nodes[0].width)}, height: ${num(nodes[0].height)}, child: ${flutter(nodes[0])});\n}`;
 return {code,warnings:[...warnings],assets:[...assets.values()]};
}
