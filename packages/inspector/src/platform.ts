import {handoffText,visibleLineLimit} from './handoff-text';
import {textSegments} from './text-segments';
import type {DesignNode,DesignDocument} from '@design/document';
import {resolveNode} from '@design/document';
import type {CodePlatform,GeneratedCode} from './codegen';

export interface UnitSettings {web:'px'|'rem'|'rpx';remRoot:number;rpxScale:number;nativeDensity:number}
export const defaultUnits:UnitSettings={web:'px',remRoot:16,rpxScale:1,nativeDensity:1};
export const webPlatform=(platform:CodePlatform)=>platform==='CSS'||platform==='Sass'||platform==='Less';
export function validatedUnits(input?:Partial<UnitSettings>|null):UnitSettings{
 const valid=(n:number|undefined,fallback:number)=>n!==undefined&&Number.isFinite(n)&&n>=.01&&n<=10000?n:fallback;
 return {web:input?.web==='rem'||input?.web==='rpx'?input.web:'px',remRoot:valid(input?.remRoot,16),rpxScale:valid(input?.rpxScale,1),nativeDensity:valid(input?.nativeDensity,1)};
}
const num=(value:number)=>String(Number(value.toFixed(6)));
export function lengthValue(value:number,platform:CodePlatform,settings:UnitSettings,font=false){
 if(platform==='Android'||platform==='iOS')return num(value/settings.nativeDensity)+(platform==='iOS'?'pt':font?'sp':'dp');
 if(!webPlatform(platform)||settings.web==='px')return String(Number(value.toFixed(4)))+'px';
 return settings.web==='rem'?num(value/settings.remRoot)+'rem':num(value*settings.rpxScale)+'rpx';
}
const xml=(s:string)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const androidColor=(s:string)=>'#'+(s.slice(7,9)||'FF')+s.slice(1,7);
const swiftColor=(s:string)=>{
 const channel=(start:number)=>num(parseInt(s.slice(start,start+2)||'FF',16)/255);
 return 'UIColor(red: '+channel(1)+', green: '+channel(3)+', blue: '+channel(5)+', alpha: '+channel(7)+')';
};
const swiftText=(s:string)=>'"'+s.replace(/["\\\x00-\x1f]/g,c=>{
 if(c==='"'||c==='\\')return '\\'+c;
 return c==='\n'?'\\n':c==='\r'?'\\r':c==='\t'?'\\t':'\\u{'+c.charCodeAt(0).toString(16)+'}';
})+'"';
// Keep a pasteable XML layout. The optional Kotlin block is an XML comment.
// Use the original string (before Android's whitespace normalization) for UTF-16 offsets.
function androidRanges(text:NonNullable<DesignNode['text']>,u:UnitSettings){
 const parts=textSegments(text);
 const spacing=text.paragraphSpacing||0;
 if(!parts.length&&!spacing)return '';
 const literal=(s:string)=>JSON.stringify(s).replaceAll('$','\\$').replaceAll('-','\\u002d').replaceAll('<','\\u003c');
 const lines=['','<!-- Kotlin · API 28+ · layerView: TextView',
   'val content = android.text.SpannableString('+literal(text.content)+')',
   'val scale = layerView.resources.displayMetrics.scaledDensity'];
 for(const {style:s,start,end} of parts){
   const span=(value:string)=>lines.push('content.setSpan(android.text.style.'+value+', '+start+', '+end+', android.text.Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)');
   span('ForegroundColorSpan(android.graphics.Color.parseColor("'+androidColor(s.color)+'"))');
   span('TypefaceSpan(android.graphics.Typeface.create(android.graphics.Typeface.create('+literal(s.fontFamily)+', 0), '+s.fontWeight+', '+!!s.italic+'))');
   span('AbsoluteSizeSpan(('+num(s.fontSize/u.nativeDensity)+'f * scale + 0.5f).toInt())');
   if(s.decoration==='underline')span('UnderlineSpan()');
   if(s.decoration==='line-through')span('StrikethroughSpan()');
 }
 if(spacing)lines.push(
  'val paragraphGap = ('+num(spacing/u.nativeDensity)+'f * scale + 0.5f).toInt()',
  'val paragraphSpacing = android.text.style.LineHeightSpan { value, _, end, _, _, metrics ->',
  "    if (end > 0 && end < value.length && value[end - 1] == '\\n') {",
  '        metrics.descent += paragraphGap',
  '        metrics.bottom += paragraphGap',
  '    }',
  '}',
  'content.setSpan(paragraphSpacing, 0, content.length, android.text.Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)');
 return [...lines,'layerView.text = content','-->'].join('\n');
}
function android(n:DesignNode,parent:DesignNode|undefined,u:UnitSettings){
 const t=handoffText(n),maxLines=visibleLineLimit(n),tag=t?'TextView':n.assetId?'ImageView':n.children.length?'FrameLayout':'View';
 const dp=(v:number)=>lengthValue(v,'Android',u),sp=(v:number)=>lengthValue(v,'Android',u,true);
 const center=parent&&Math.abs(n.x*2+n.width-parent.width)<.01;
 const attrs:Record<string,string>={layout_width:dp(n.width),layout_height:dp(n.height),layout_gravity:center?'top|center_horizontal':'top|start',layout_marginTop:dp(n.y)};
 if(!center)attrs.layout_marginStart=dp(n.x);
 if(n.opacity!==1)attrs.alpha=num(n.opacity);
 if(n.rotation){attrs.rotation=num(n.rotation);attrs.transformPivotX='0dp';attrs.transformPivotY='0dp';}
 if(t){
  attrs.text=t.content.replace(/\\/g,'\\\\').replace(/(["'@?])/g,'\\$1').replace(/\n/g,'\\n').replace(/\r/g,'\\r').replace(/\t/g,'\\t');
  attrs.textColor=androidColor(t.color);attrs.textSize=sp(t.fontSize);attrs.lineHeight=sp(t.lineHeight);
  attrs.fontFamily=t.fontFamily;attrs.includeFontPadding='false';attrs.gravity=(n.textAutoWidth||n.textAutoHeight?'top':t.verticalAlign==='middle'?'center_vertical':t.verticalAlign||'top')+'|'+({left:'start',right:'end',center:'center_horizontal',justify:'start'}[t.align]);
  if(maxLines){attrs.maxLines=String(maxLines);attrs.ellipsize='end';}
  attrs.textFontWeight=String(t.fontWeight);
  if(t.italic)attrs.textStyle='italic';
  if(t.letterSpacing)attrs.letterSpacing=num(t.letterSpacing/t.fontSize);
  if(t.align==='justify')attrs.justificationMode='inter_word';
 }else if(n.assetId)attrs.scaleType=n.imageFit==='contain'?'fitCenter':n.imageFit==='stretch'?'fitXY':'centerCrop';
 else attrs.background=androidColor(n.paint.fill);
 return '<'+tag+' xmlns:android="http://schemas.android.com/apk/res/android"\n'+Object.entries(attrs).map(([k,v])=>'    android:'+k+'="'+xml(v)+'"').join('\n')+' />'+(t?androidRanges(t,u):'');
}
function ios(n:DesignNode,u:UnitSettings){
 const pt=(v:number)=>num(v/u.nativeDensity);
 const t=handoffText(n),maxLines=visibleLineLimit(n),kind=t?'UILabel':n.assetId?'UIImageView':'UIView';
 const lines=['let layerView = '+kind+'(frame: CGRect(x: '+pt(n.x)+', y: '+pt(n.y)+', width: '+pt(n.width)+', height: '+pt(n.height)+'))'];
 if(t){
  const weights=['ultraLight','thin','light','regular','medium','semibold','bold','heavy','black'];
  const weightFor=(v:number)=>weights[Math.min(8,Math.max(0,Math.round(v/100)-1))];
  const weight=weightFor(t.fontWeight),parts=textSegments(t);
  lines.push('layerView.numberOfLines = '+(maxLines||0),
   ...(maxLines?['layerView.lineBreakMode = .byTruncatingTail']:[]),
   'let font = UIFont(name: '+swiftText(t.fontFamily)+', size: '+pt(t.fontSize)+') ?? UIFont.systemFont(ofSize: '+pt(t.fontSize)+', weight: .'+weight+')',
   'let paragraph = NSMutableParagraphStyle()',
   ...(t.paragraphSpacing?['paragraph.paragraphSpacing = '+pt(t.paragraphSpacing)]:[]),
   'paragraph.minimumLineHeight = '+pt(t.lineHeight),'paragraph.maximumLineHeight = '+pt(t.lineHeight),
   'paragraph.alignment = .'+(t.align==='justify'?'justified':t.align),
   (parts.length?'let content = NSMutableAttributedString':'layerView.attributedText = NSAttributedString')+'(string: '+swiftText(t.content)+', attributes: [',
   '    .font: font, .foregroundColor: '+swiftColor(t.color)+',',
   '    .kern: '+pt(t.letterSpacing)+', .paragraphStyle: paragraph',' ])');
  for(const {style:s,start,end} of parts){
   const attrs=['.font: segmentFont','.foregroundColor: '+swiftColor(s.color),'.kern: '+pt(s.letterSpacing),'.paragraphStyle: segmentParagraph'];
   if(s.decoration==='underline')attrs.push('.underlineStyle: NSUnderlineStyle.single.rawValue');
   if(s.decoration==='line-through')attrs.push('.strikethroughStyle: NSUnderlineStyle.single.rawValue');
   lines.push('do {',
    '    let descriptor = UIFontDescriptor(fontAttributes: [.family: '+swiftText(s.fontFamily)+', .traits: [UIFontDescriptor.TraitKey.weight: UIFont.Weight.'+weightFor(s.fontWeight)+']])',
    '    let segmentFont = UIFont(descriptor: '+(s.italic?'descriptor.withSymbolicTraits(.traitItalic) ?? descriptor':'descriptor')+', size: '+pt(s.fontSize)+')',
    '    let segmentParagraph = NSMutableParagraphStyle()',
    '    segmentParagraph.alignment = paragraph.alignment',
    ...(t.paragraphSpacing?['    segmentParagraph.paragraphSpacing = paragraph.paragraphSpacing']:[]),
    '    segmentParagraph.minimumLineHeight = '+pt(s.lineHeight),'    segmentParagraph.maximumLineHeight = '+pt(s.lineHeight),
    '    content.addAttributes(['+attrs.join(', ')+'], range: NSRange(location: '+start+', length: '+(end-start)+'))','}');
  }
  if(parts.length)lines.push('layerView.attributedText = content');
 }else if(n.assetId)lines.push('layerView.contentMode = .'+(n.imageFit==='contain'?'scaleAspectFit':n.imageFit==='stretch'?'scaleToFill':'scaleAspectFill'),'layerView.clipsToBounds = true');
 else lines.push('layerView.backgroundColor = '+swiftColor(n.paint.fill));
 if(n.opacity!==1)lines.push('layerView.alpha = '+num(n.opacity));
 const radius=n.type==='ellipse'?Math.min(n.width,n.height)/2:n.paint.radius;
 if(radius)lines.push('layerView.layer.cornerRadius = '+pt(radius),'layerView.clipsToBounds = true');
 if(n.paint.strokeWidth)lines.push('layerView.layer.borderWidth = '+pt(n.paint.strokeWidth),'layerView.layer.borderColor = '+swiftColor(n.paint.stroke)+'.cgColor');
 lines.push('parentView.addSubview(layerView)','layerView.translatesAutoresizingMaskIntoConstraints = false','NSLayoutConstraint.activate([',
  '    layerView.leftAnchor.constraint(equalTo: parentView.leftAnchor, constant: '+pt(n.x)+'),',
  '    layerView.topAnchor.constraint(equalTo: parentView.topAnchor, constant: '+pt(n.y)+'),',
  '    layerView.widthAnchor.constraint(equalToConstant: '+pt(n.width)+'),',
  '    layerView.heightAnchor.constraint(equalToConstant: '+pt(n.height)+')','])');
 return lines.join('\n');
}
export function nativeSnippet(doc:DesignDocument,id:string,platform:'Android'|'iOS',u:UnitSettings):GeneratedCode{
 const n=resolveNode(doc,id),warnings=[platform==='Android'?'XML 按 FrameLayout 父容器定位。行高和字重属性需要 API 28+。':'Swift 片段需要 UIKit 和已有的 parentView。'];
 if(platform==='iOS'&&n.text?.verticalAlign&&n.text.verticalAlign!=='middle'&&!n.textAutoWidth&&!n.textAutoHeight)warnings.push('UILabel 默认垂直居中，需按文字高度调整至'+(n.text.verticalAlign==='bottom'?'底部':'顶部')+'。');
 if(n.text)warnings.push('请核对项目字体、字重和文字基线。');
 if(platform==='Android'&&n.text?.paragraphSpacing)warnings.push('段间距由 XML 注释中的 Kotlin 实现，请一并应用到 TextView。');
 if(platform==='Android'&&n.text?.runs?.length)warnings.push('将 XML 注释中的 Kotlin 应用到 TextView 以保留分段颜色、字体、字号和装饰。行高与字距使用整层值。');
 if(n.children.length)warnings.push('仅输出所选容器的布局，子图层需分别查看。');
 if(n.assetId||n.path||n.mask||n.paint.fills?.length||n.paint.effects?.length||n.paint.strokes?.length||n.flipX||n.flipY||n.rotation||n.text?.italic||n.paint.cornerRadii||n.type==='ellipse'||(platform==='Android'&&(n.paint.strokeWidth||n.paint.radius)))warnings.push('复杂外观或图片需配合导出资源，局部文字样式可在标注中逐段复制。');
 return {code:platform==='Android'?android(n,doc.nodes[n.parentId],u):ios(n,u),warnings,assets:[]};
}
