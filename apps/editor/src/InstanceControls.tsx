import type {DesignDocument,DesignNode,OverrideField} from '@design/document';
import {instanceRoot,isLocked,type DesignerCommands} from '@design/editor-core';
import {documentationURL} from '../../../packages/editor-core/src/component-handoff';
import {instanceOverrides,variantAxes} from '../../../packages/editor-core/src/instance-controls';
import {InstancePropertyValues} from './ExposedComponentProperties';
import styles from './designer.module.css';
import ui from './precision.module.css';

const names:Record<OverrideField,string>={connector:'连接线',
 text:'文字',visible:'显隐',paint:'外观',opacity:'不透明度',x:'X',y:'Y',rotation:'旋转',width:'宽度',height:'高度',
 effectStyleId:'特效样式',strokeStyleId:'描边样式',textStyleId:'文字样式',colorStyleId:'颜色样式',variableBindings:'变量绑定',variableModes:'变量模式',
 textAutoHeight:'自动高度',textAutoWidth:'自动宽度',textAutoName:'图层名称',textAutoLineHeight:'自动行高',textList:'列表',textEllipsis:'省略',
 layout:'自动布局',layoutItem:'子项尺寸',constraints:'约束',clipContent:'裁剪',layoutGrids:'布局网格',guides:'参考线',gridStyleId:'网格样式',
 ellipseArc:'弧形',shape:'图形参数',path:'矢量路径',boolean:'布尔运算',blendMode:'混合模式',mask:'蒙版',
 imageFit:'图片填充',imageCrop:'图片裁剪',imageTile:'图片平铺',imageAdjustments:'图片调整',
 interactions:'交互',prototypePosition:'固定行为',prototypeScroll:'滚动',prototypeWidget:'交互控件',exportAlias:'交付别名',exportSettings:'导出设置',
 constrainProportions:'宽高比',flipX:'水平翻转',flipY:'垂直翻转'
};
export function InstanceControls({doc,selected,commands,run,locate}:{
 doc:DesignDocument;selected:DesignNode;commands:DesignerCommands;run:(task:()=>void)=>void;locate:(id:string)=>void
}){
 const root=instanceRoot(doc,selected.id);
 if(!root?.instance)return null;
 const source=doc.nodes[root.instance.componentId];
 if(!source)return null;
 const link=documentationURL(source.componentInfo?.url);
 const candidates=Object.values(doc.nodes).filter(n=>n.component&&n.type===root.type);
 const axes=variantAxes(source,candidates);
 const rows=instanceOverrides(doc,root),overridden=rows.some(r=>r.id===selected.id);
 const switchTo=(id:string)=>run(()=>commands.switchInstance(root.id,id));
 const title=source.componentVariant?.setId||source.name;
 return <section className={styles.propertySection+' '+ui.instance} key={root.id} aria-label="实例属性">
   <div className={ui.sectionHeading}>
    <strong title={title}>◇ {title}</strong>
    <button onClick={()=>locate(source.id)}>定位主组件</button>
   </div>
   {axes.map(({key,choices})=><label key={key} className={styles.selectField}><span>{key}</span>
     <select aria-label={'变体 '+key} value={source.id} onChange={e=>switchTo(e.target.value)}>
       {choices.map(c=><option key={c.name} value={c.id||''} disabled={!c.id}>{c.name}{!c.id?'（无此组合）':''}</option>)}
     </select>
   </label>)}
   <label className={styles.selectField}><span>替换组件</span>
     <select aria-label="实例组件" value={source.id} onChange={e=>switchTo(e.target.value)}>
       {candidates.map(n=><option key={n.id} value={n.id}>{n.name}{n.componentVariant&&!Object.values(n.componentVariant.values).every(v=>n.name.includes(v))?' · '+Object.values(n.componentVariant.values).join(' / '):''}</option>)}
     </select>
   </label>
   <InstancePropertyValues doc={doc} root={root} commands={commands} run={run}/>
   {!!rows.length&&<details key={root.id+'-overrides'}><summary>覆盖明细 · {rows.length}</summary>
     <div className={ui.overrideList}>
       {rows.map(({id,field,name})=><div key={id+':'+field} className={ui.overrideRow}>
         <button title={name} aria-label={'定位覆盖图层 '+name+' '+names[field]} onClick={()=>locate(id)}>{name}</button>
         <span>{names[field]}</span>
         <button aria-label={'重置覆盖 '+name+' '+names[field]} disabled={isLocked(doc,id)} title="恢复主组件的这项属性" onClick={()=>run(()=>commands.resetLayerOverrides(id,field))}>重置</button>
       </div>)}
     </div>
     {overridden&&<button onClick={()=>run(()=>commands.resetLayerOverrides(selected.id))}>仅重置此图层</button>}
   </details>}
   <div className={styles.buttonRow}>
     <button disabled={!rows.length&&!Object.keys(root.instance.swaps||{}).length} onClick={()=>run(()=>commands.resetInstance(root.id))}>重置覆盖</button>
     <button onClick={()=>run(()=>commands.detachInstance(root.id))}>分离实例</button>
   </div>
   {source.componentInfo?.description&&<p className={styles.help}>{source.componentInfo.description}</p>}
   {link&&<a href={link} target="_blank" rel="noopener noreferrer">查看组件文档 ↗</a>}
 </section>;
}
