import {fillLayers,strokeLayers,strokeMaxWidth,strokeWidths,cornerRadii,blendModes,type DesignNode} from '@design/document';
export const displayNumber=(value:number)=>String(Number(value.toFixed(4)));
const pixels=(value:number)=>displayNumber(value)+'px';
/** Copyable values come from the same effective paint stacks as the renderer. */
export function appearanceParameters(node:DesignNode,px:(v:number)=>string=pixels):{label:string;value:string}[]{
 const rows:{label:string;value:string}[]=[],add=(label:string,value:string)=>rows.push({label,value});
 if(node.blendMode)add('混合模式',blendModes[node.blendMode]);if(node.shape){add('图形',node.shape.kind==='star'?'星形':'多边形');add('边数',String(node.shape.count));if(node.shape.kind==='star')add('内径',displayNumber(node.shape.innerRatio*100)+'%');add('图形圆角',px(node.shape.cornerRadius));}
 if(node.text)add('填充',node.text.color);
 else if(node.path?.regions)node.path.regions.forEach((region,i)=>{const visible=region.fills.filter(f=>f.visible);if(!visible.length)add(`区域 ${i+1} 填充`,'无');visible.forEach((f,j)=>add(`区域 ${i+1} 填充 ${j+1}`,f.type==='solid'?f.color:(f.type==='linear'?'线性渐变':f.type==='angular'?'角度渐变':'径向渐变')+' · '+f.stops.map(s=>s.color+' '+displayNumber(s.offset*100)+'%').join(' / ')));});
 else if(!['line','image','group'].includes(node.type)){const fills=fillLayers(node.paint).filter(f=>f.visible);if(!fills.length)add('填充','无');fills.forEach((f,i)=>add('填充'+(fills.length>1?' '+(i+1):''),f.type==='solid'?f.color:(f.type==='linear'?'线性渐变 '+displayNumber(f.angle)+'°':f.type==='angular'?'角度渐变 '+displayNumber(f.angle)+'°':'径向渐变')+' · '+f.stops.map(s=>s.color+' '+displayNumber(s.offset*100)+'%').join(' / ')));}
 const strokes=strokeLayers(node.paint).filter(s=>s.visible&&strokeMaxWidth(s)>0);if(!strokes.length)add('描边','无');
 strokes.forEach((s,i)=>{const prefix='描边'+(strokes.length>1?' '+(i+1):'');add(prefix,s.color);if(s.sides){add(prefix+'上 / 右 / 下 / 左',strokeWidths(s).map(px).join(' '));}else add(prefix+'宽度',px(s.width));add(prefix+'位置',s.align==='inside'?'内部':s.align==='outside'?'外部':'居中');});
 for(const [i,s] of strokes.entries()){const prefix='描边 '+(i+1);if(s.dash?.length){add(prefix+'虚线 / 间隔',s.dash.map(px).join(' '));add(prefix+'虚线偏移',px(s.dashOffset||0));}add(prefix+'端点',s.cap||'butt');add(prefix+'连接',s.join||'miter');add(prefix+'尖角限制',String(s.miterLimit||10));if(s.startArrow&&s.startArrow!=='none')add(prefix+'起点箭头',s.startArrow);if(s.endArrow&&s.endArrow!=='none')add(prefix+'终点箭头',s.endArrow);}
 if(['rect','frame','image'].includes(node.type))add(node.paint.cornerRadii?'圆角 左上 / 右上 / 右下 / 左下':'圆角',node.paint.cornerRadii?cornerRadii(node.paint).map(px).join(' '):px(node.paint.radius));
 (node.paint.effects||[]).filter(e=>e.visible).forEach((e,i)=>{const label={shadow:'投影',innerShadow:'内阴影',blur:'图层模糊',backgroundBlur:'背景模糊',motionBlur:'动感模糊',glass:'液态玻璃'}[e.type]+' '+(i+1);add(label,('color' in e?`X ${px(e.x)} / Y ${px(e.y)} / ${e.color} / `:'')+'模糊 '+px(e.blur)+('spread' in e?' / 扩散 '+px(e.spread||0):'')+(e.type==='motionBlur'?' / 角度 '+displayNumber(e.angle)+'°':'')+(e.type==='glass'?` / 饱和度 ${e.saturation} / 折射 ${e.refraction} / 厚度 ${e.depth} / 色散 ${e.dispersion} / 光照 ${e.lightAngle}° / 强度 ${e.lightIntensity}`:''));});
 return rows;
}
