import {frameColumns,type DesignDocument,type DesignNode,type Constraints,type LayoutItem} from '@design/document';
import {defaultLayout,defaultLayoutItem,type DesignerCommands} from '@design/editor-core';
import {flowSizing,type FlowSizing} from '../../../packages/editor-core/src/layout-editing';
import {FlowControls} from './FlowControls';
import {Field} from './controls';
import {InspectorSection} from './InspectorControls';
import styles from './designer.module.css';
type Patch=Parameters<DesignerCommands['patch']>[1];
function ConstraintProperties({node,parent,onChange,onPosition}:{node:DesignNode;parent:DesignNode;onChange:(patch:Patch)=>void;onPosition:(position:DesignNode['prototypePosition'])=>void}){
 const constraints={horizontal:'start' as const,vertical:'start' as const,...node.constraints},position=node.prototypePosition||{mode:'scroll' as const};
 const change=(value:Partial<Constraints>)=>onChange({constraints:{...constraints,...value}});
 return <InspectorSection title="约束"><div className={styles.constraintControls}>
   <div className={styles.constraintDiagram} role="group" aria-label="约束锚点">
    <button aria-label="靠左固定" title="靠左固定" data-side="left" aria-pressed={['start','stretch'].includes(constraints.horizontal)} onClick={()=>change({horizontal:constraints.horizontal==='end'?'stretch':'start'})}/>
    <button aria-label="靠右固定" title="靠右固定" data-side="right" aria-pressed={['end','stretch'].includes(constraints.horizontal)} onClick={()=>change({horizontal:constraints.horizontal==='start'?'stretch':'end'})}/>
    <button aria-label="顶端固定" title="顶端固定" data-side="top" aria-pressed={['start','stretch'].includes(constraints.vertical)} onClick={()=>change({vertical:constraints.vertical==='end'?'stretch':'start'})}/>
    <button aria-label="底端固定" title="底端固定" data-side="bottom" aria-pressed={['end','stretch'].includes(constraints.vertical)} onClick={()=>change({vertical:constraints.vertical==='start'?'stretch':'end'})}/>
    <button aria-label="水平垂直居中" title="水平垂直居中" data-side="center" aria-pressed={constraints.horizontal==='center'&&constraints.vertical==='center'} onClick={()=>change({horizontal:'center',vertical:'center'})}>＋</button>
   </div><div className={styles.constraintSelects}>{(['horizontal','vertical'] as const).map((axis,i)=><select key={axis} aria-label={i?'垂直约束':'水平约束'} value={constraints[axis]} onChange={e=>change({[axis]:e.target.value as Constraints['horizontal']})}><option value="start">{i?'顶端固定':'靠左固定'}</option><option value="end">{i?'底端固定':'靠右固定'}</option><option value="center">居中</option><option value="stretch">两端拉伸</option><option value="scale">按比例缩放</option></select>)}</div>
   </div><label className={styles.selectField}><span>固定行为</span><select aria-label="固定行为" value={position.mode} onChange={e=>onPosition({...position,mode:e.target.value as typeof position.mode})}><option value="scroll">随父级滚动</option><option value="fixed">固定位置</option><option value="sticky">粘性定位</option></select></label>
   {position.mode!=='scroll'&&<div className={styles.fieldGrid}><Field label="固定上边距" value={position.top||0} min={0} max={100000} onChange={top=>onPosition({...position,top})}/><Field label="固定左边距" value={position.left||0} min={0} max={100000} onChange={left=>onPosition({...position,left})}/></div>}
   {parent.layoutGrids?.some(g=>g.type!=='grid')&&<p className={styles.help}>约束按最近的行列网格计算。</p>}
 </InspectorSection>;
}
export function LayoutProperties({doc,node,parent,onChange,onPosition,onSizing}:{doc:DesignDocument;onSizing:(axis:'width'|'height',mode:FlowSizing)=>void;node:DesignNode;parent?:DesignNode;onChange:(patch:Patch)=>void;onPosition:(position:DesignNode['prototypePosition'])=>void}){
  const layout=node.layout||defaultLayout(),item=node.layoutItem||defaultLayoutItem(),parentLayout=parent?.type==='frame'?parent.layout||defaultLayout():undefined;
  const select=(label:string,value:string,options:[string,string][],change:(value:string)=>void)=><label key={label} className={styles.selectField}><span>{label}</span><select aria-label={label} value={value} onChange={e=>change(e.target.value)}>{options.map(([v,name])=><option key={v} value={v}>{name}</option>)}</select></label>;
  const grid=frameColumns(doc,node),parentGrid=frameColumns(doc,parent);
  const flowing=parentLayout&&parentLayout.mode!=='none'&&item.position!=='absolute';
  const sizing=(axis:'width'|'height')=>{
    const label=axis==='width'?'宽度':'高度',options:[string,string][]=[['fixed','固定'+label],['fill','填充可用'+label]];
    if(node.text||layout.mode!=='none')options.push(['hug','适应内容']);
    return select('子项'+label,flowSizing(node,axis),options,value=>onSizing(axis,value as FlowSizing));
  };
  const changeItem=(patch:Partial<LayoutItem>)=>{const next={...item,...patch};onChange({layoutItem:next,...(node.layout?{layout:{...node.layout,...(next.widthMode==='fill'?{widthMode:'fixed' as const}:{}),...(next.heightMode==='fill'?{heightMode:'fixed' as const}:{})}}:{}),...(node.textAutoHeight&&next.heightMode==='fill'?{textAutoHeight:false}:{}),...(node.textAutoWidth&&(next.widthMode==='fill'||next.heightMode==='fill')?{textAutoWidth:false,textAutoHeight:next.heightMode!=='fill'}:{})});};
  return <>
    {parentLayout&&parentLayout.mode!=='none'&&<section className={styles.propertySection}><h3>在自动布局中</h3>{select('定位方式',item.position||'flow',[['flow','跟随自动布局'],['absolute','绝对定位']],value=>changeItem({position:value as LayoutItem['position'],...(value==='absolute'?{widthMode:'fixed',heightMode:'fixed'}:{})}))}{item.position==='absolute'?<p className={styles.help}>自由移动并覆盖其他图层，使用约束响应父容器尺寸。</p>:<><p className={styles.help}>拖动或沿排列方向按方向键调整顺序。直接修改宽高会将对应方向设为固定。</p>{parentLayout.align==='stretch'&&<p className={styles.help}>交叉轴尺寸由父容器拉伸控制；修改前请先调整父容器对齐方式。</p>}{sizing('width')}{sizing('height')}{(parentLayout.widthMode==='hug'||parentLayout.heightMode==='hug')&&<small className={styles.help}>选择填充时，父容器对应的自适应尺寸将转为固定。</small>}{select('单独对齐',item.alignSelf??'',[['','跟随容器'],['start','起点'],['center','居中'],['end','终点'],['stretch','拉伸']],v=>changeItem({alignSelf:(v||undefined) as LayoutItem['alignSelf']}))}
      {parentGrid?<Field label="跨列数" value={item.columnSpan??1} min={1} max={parentLayout.columns} onChange={columnSpan=>changeItem({columnSpan:Math.round(columnSpan)})}/>:<Field label="填充分配权重" value={item.grow} min={.001} max={1000} step={.1} onChange={grow=>changeItem({grow})}/>}
      <details><summary>最小与最大尺寸</summary><div className={styles.fieldGrid}>{(['minWidth','maxWidth','minHeight','maxHeight'] as const).map((key,index)=><Field key={key} label={['最小宽度','最大宽度','最小高度','最大高度'][index]} value={item[key]} min={0} max={100000} onChange={value=>changeItem({[key]:value})}/>)}</div></details></>}</section>}
    {parentLayout&&(parentLayout.mode==='none'||item.position==='absolute')&&<ConstraintProperties node={node} parent={parent!} onChange={onChange} onPosition={onPosition}/>}
    {node.type==='frame'&&<section className={styles.propertySection}><h3>自动布局</h3>{select('布局方向',layout.mode,[['none','自由布局'],['horizontal','水平排列'],['vertical','垂直排列']],value=>onChange({layout:{...layout,mode:value as typeof layout.mode}}))}
      {layout.mode!=='none'&&<><FlowControls key={node.id} layout={layout} change={layout=>onChange({layout})}/>
        {select('主轴分布',layout.justify||'start',[['start','起点'],['center','居中'],['end','终点'],...(!grid?[['space-between','两端均匀分布'] as [string,string]]:[])],value=>onChange({layout:{...layout,justify:value as typeof layout.justify}}))}
        {select('交叉轴对齐',layout.align,[['start','起点'],['center','居中'],['end','终点'],['stretch','拉伸']],value=>onChange({layout:{...layout,align:value as typeof layout.align}}))}
        <label className={styles.checkField}><input type="checkbox" aria-label="自动换行" checked={!!layout.wrap} onChange={e=>onChange({layout:{...layout,wrap:e.target.checked,...(e.target.checked?(layout.mode==='horizontal'?{widthMode:'fixed' as const}:{heightMode:'fixed' as const}):{})}})}/>自动换行</label>

        {layout.mode==='horizontal'&&<label className={styles.checkField}><input type="checkbox" aria-label="等分网格" checked={!!grid} onChange={e=>onChange({layout:e.target.checked?{...layout,columns:layout.columns||3,widthMode:'fixed',wrap:true,justify:layout.justify==='space-between'?'start':layout.justify}:{...layout,columns:undefined}})}/>等分网格</label>}
        {grid&&<>
          <div className={styles.fieldGrid}>
            <Field label="列数" min={1} max={24} value={layout.columns!} onChange={v=>onChange({layout:{...layout,columns:Math.round(v)}})}/>
            <Field label="最小列宽" displayLabel="列宽≥" min={0} max={100000} value={layout.minColumnWidth??0} onChange={minColumnWidth=>onChange({layout:{...layout,minColumnWidth}})}/>
          </div>
          <small className={styles.help}>当前 {grid.count} 列。{grid.overflow?'子项宽度超过可用空间，请扩大容器或减小子项宽度。':grid.count!==layout.columns?'已按子项宽度和最小列宽自动减列。':'子项宽度设为填充可铺满所在列。'}</small>
        </>}
        {layout.wrap&&select('多行分布',layout.alignContent??'',[['','跟随对齐'],['start','起点'],['center','居中'],['end','终点'],['space-between','两端分布'],['space-around','环绕分布'],['space-evenly','等间距']],v=>onChange({layout:{...layout,alignContent:(v||undefined) as typeof layout.alignContent}}))}
        {!flowing&&<>{select('画板宽度',layout.widthMode,[['fixed','固定'],['hug','适应内容']],value=>onChange({layout:{...layout,widthMode:value as typeof layout.widthMode}}))}{select('画板高度',layout.heightMode,[['fixed','固定'],['hug','适应内容']],value=>onChange({layout:{...layout,heightMode:value as typeof layout.heightMode}}))}</>}
      </>}
      <label className={styles.checkField}><input type="checkbox" checked={!!node.clipContent} onChange={e=>onChange({clipContent:e.target.checked})}/>裁剪超出画板的内容</label>
    </section>}
  </>;
}
