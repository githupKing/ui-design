import {appearanceSummary,editSelectionAppearance} from '../../../packages/editor-core/src/selection-appearance';
import {MultiPaint,SelectionColors} from './SelectionColors';
import {EllipseProperties} from './EllipseProperties';
import {useMemo,useState,type ReactNode} from 'react';
import {vectorContainer} from '../../../packages/editor-core/src/vector-container';
import type {PathEditState,PathEditMode,PathConfiguration} from '@design/renderer-konva';
import {LayoutAidProperties} from '@design/shared-ui';
import {blendModes,resolveNode,type DesignDocument,type DesignNode,type EditableBoolean} from '@design/document';
import {worldMatrix,isDescendant,isLocked,topLevelSelection,type DesignerCommands,type Point} from '@design/editor-core';
import type {LocalAssets} from './assets';
import {Field,TextField} from './controls';
import {InspectorSection,InspectorButton,InspectorIcon} from './InspectorControls';
import {TextProperties} from './TextProperties';
import {AssetSummary} from './AssetSummary';
import {BatchProperties} from './BatchProperties';
import {ImageProperties} from './ImageProperties';
import {PaintStylePicker} from './PaintStylePicker';
import {AppearanceProperties} from './AppearanceProperties';
import {BatchInstances} from './BatchInstances';
import {InstanceControls} from './InstanceControls';
import {ComponentProperties} from './ComponentProperties';
import {OutlineTextControls} from './OutlineTextControls';
import {ConnectorProperties} from './ConnectorProperties';
import {VectorProperties} from './VectorProperties';
import {VectorContent} from './VectorContent';
import {RotationPivotProperties} from './RotationPivotProperties';
import {LayoutProperties} from './LayoutProperties';
import {SmartArrangementProperties} from './SmartArrangementProperties';
import {VariableProperties} from './VariableProperties';
import {BooleanProperties} from './BooleanProperties';
import {StyleProperties} from './StyleProperties';
import {CornerControls} from './StrokeControls';
import styles from './designer.module.css';
export function Properties({activeGradient,onGradient,pathEditing,configurePath,rotationPivot,onRotationPivot,doc,ids,pageId,commands,run,createFrame,onExport,onSelection,onLocate,editPath,onBoolean,onUpdateBoolean,onOutline,onOutlineText,onCrop,onOpenLibrary,assets,onReplaceImage,exportPanel}:{activeGradient?:number;onGradient?:(index?:number)=>void;assets:LocalAssets;onReplaceImage:(ids:string[])=>void;exportPanel:ReactNode;pathEditing?:PathEditState;configurePath:(value:PathConfiguration)=>void;rotationPivot?:Point;onRotationPivot:(point:Point|undefined)=>void;doc:DesignDocument;ids:string[];pageId:string;commands:DesignerCommands;run:(task:()=>void)=>void;createFrame:(width:number,height:number)=>void;onExport:()=>void;onSelection:(ids:string[])=>void;onLocate:(id:string)=>void;editPath:(id:string,mode?:PathEditMode)=>void;onUpdateBoolean:(id:string,value:EditableBoolean)=>Promise<boolean>;onOutline:(id:string)=>void;onOutlineText:(ids:string[],file?:File)=>void;onCrop:(id:string)=>void;onOpenLibrary:()=>void;onBoolean:(op:'unite'|'subtract'|'intersect'|'exclude')=>void}){
  const [exportOpen,setExportOpen]=useState(false);
  const n=ids.length===1&&doc.nodes[ids[0]]?resolveNode(doc,ids[0]):undefined;
  const vectorId=n?.id;
  const vector=useMemo(()=>vectorId?vectorContainer(doc,vectorId):undefined,[doc,vectorId]);
  const locked=ids.some(id=>isLocked(doc,id)),parent=n&&doc.nodes[n.parentId];
  const flow=n?.layoutItem?.position!=='absolute'&&parent?.type==='frame'&&parent.layout&&parent.layout.mode!=='none'?parent.layout:undefined;
  const patch=(value:Parameters<DesignerCommands['patch']>[1])=>run(()=>commands.patch(ids,value));
  const numeric=(label:string,key:'x'|'y'|'width'|'height'|'rotation',displayLabel:ReactNode,min?:number,max?:number)=><Field label={label} displayLabel={displayLabel} value={n![key]} min={min} max={max} disabled={!!flow&&(key==='x'||key==='y'||flow.align==='stretch'&&key===(flow.mode==='horizontal'?'height':'width'))||key==='height'&&(n?.type==='line'||!!n?.textAutoHeight||!!n?.textAutoWidth)} onChange={value=>key==='rotation'&&rotationPivot?run(()=>commands.rotateSelection(ids,(value-n!.rotation)*(worldMatrix(doc,n!.parentId)[0]*worldMatrix(doc,n!.parentId)[3]-worldMatrix(doc,n!.parentId)[1]*worldMatrix(doc,n!.parentId)[2]<0?-1:1),rotationPivot)):patch({[key]:value})}/>;
  const select=<T extends string>(label:string,value:T,choices:[T,string][],change:(next:T)=>void)=><label className={styles.selectField}><span>{label}</span><select aria-label={label} value={value} onChange={e=>change(e.target.value as T)}>{choices.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>;
  const section=(title:string,children:ReactNode)=><InspectorSection title={title}>{children}</InspectorSection>;
  const components=<ComponentProperties doc={doc} ids={ids} pageId={pageId} commands={commands} run={run} select={onSelection} locate={onLocate}/>;
  const variables=<VariableProperties doc={doc} ids={ids} commands={commands} run={run}/>;
  if(!ids.length)return <aside className={styles.properties} aria-label="设计属性">{section('页面',<><p className={styles.help}>选择图层查看属性，或创建画板开始设计。</p><div className={styles.presets}>{[[1440,900,'桌面'],[390,844,'手机'],[768,1024,'平板']].map(([w,h,label])=><button key={label} onClick={()=>createFrame(Number(w),Number(h))}><InspectorIcon name="frame"/><span>{label}<small>{w} × {h}</small></span><InspectorIcon name="plus"/></button>)}</div></>)}<details className={styles.advancedProperties}><summary>页面组件与变量</summary>{components}{variables}</details></aside>;
  const roots=topLevelSelection(doc,ids),commonParent=doc.nodes[roots[0]]?.parentId,siblings=roots.every(id=>doc.nodes[id]?.parentId===commonParent),inLayout=commonParent&&doc.nodes[commonParent]?.layout?.mode&&doc.nodes[commonParent].layout!.mode!=='none';
  const alignable=siblings&&!inLayout&&(roots.length>1||doc.nodes[commonParent]?.type==='frame');
  const editing=n?.path&&!n.boolean&&pathEditing?.id===n.id;
  const mask=n?.mask;
  const summary=appearanceSummary(doc,ids);
  const appearanceLocked=locked&&roots.every(id=>isLocked(doc,id));
  return <aside className={`${styles.properties} ${styles.inspector}`} aria-label="设计属性">
    {locked&&<div className={styles.lockNotice}>{appearanceLocked?'图层已锁定':'批量编辑将跳过锁定图层'}{n?.locked&&<button onClick={()=>run(()=>commands.toggle(n.id,'locked'))}>解锁</button>}</div>}
    <fieldset disabled={locked} className={styles.propertyFields}>
      {editing?<VectorProperties key={n.id} node={n} commands={commands} run={run} state={pathEditing} configure={configurePath} edit={mode=>editPath(n.id,mode)}/>:<>
      <div className={styles.alignmentToolbar} role="group" aria-label="图层对齐">{(['left','center','right','top','middle','bottom'] as const).map((mode,i)=><InspectorButton key={mode} label={['左对齐','水平居中','右对齐','顶部对齐','垂直居中','底部对齐'][i]} icon={mode} disabled={!alignable} onClick={()=>run(()=>commands.align(ids,mode))}/>)}{(['x','y'] as const).map((axis,i)=><InspectorButton key={axis} label={i?'垂直等距':'水平等距'} icon={i?'distributeY':'distributeX'} disabled={!alignable||roots.length<3} onClick={()=>run(()=>commands.distribute(ids,axis))}/>)}</div>
      </>}
    </fieldset>
    {n&&!editing&&!n.text&&!vector&&<AssetSummary doc={doc} id={n.id} images={assets} onExport={onExport}/>}
    {ids.length>1&&<BatchProperties key={ids.join(',')} doc={doc} ids={ids} commands={commands} run={run} select={onSelection}/>}
    <fieldset disabled={locked} className={styles.propertyFields}>
      {!editing&&<>
      {n&&<section className={`${styles.propertySection} ${styles.inspectorGeometry}`} aria-label="位置与尺寸">
        <div className={styles.geometryGrid}>{numeric('X','x','X',-1000000,1000000)}{numeric('Y','y','Y',-1000000,1000000)}<span/>{numeric('宽度','width','W',n.type==='group'?.1:0,100000)}{numeric('高度','height','H',n.type==='group'?.1:0,100000)}<InspectorButton label="锁定宽高比例" icon="link" pressed={n.type==='group'||!!n.constrainProportions} disabled={n.type==='group'||n.type==='line'||n.width<=0||n.height<=0||!!n.textAutoHeight||!!n.textAutoWidth||flow?.align==='stretch'} onClick={()=>patch({constrainProportions:!n.constrainProportions})}/>{numeric('旋转','rotation',<InspectorIcon name="rotate"/>,-360,360)}<div className={styles.flipControls}><InspectorButton label="水平翻转" icon="flipX" pressed={!!n.flipX} disabled={!!flow} onClick={()=>run(()=>commands.flip(ids,'x'))}/><InspectorButton label="垂直翻转" icon="flipY" pressed={!!n.flipY} disabled={!!flow} onClick={()=>run(()=>commands.flip(ids,'y'))}/></div></div>
        {['frame','rect','image'].includes(n.type)&&<CornerControls compact paint={n.paint} onChange={paint=>patch({paint})}/>}
      </section>}
      {n&&vector&&<>
        <VectorContent key={n.id} info={vector} id={n.id} commands={commands} run={run} select={onSelection}/>
        <AssetSummary doc={doc} id={n.id} images={assets} onExport={onExport}/>
      </>}
      {!n&&<BatchInstances key={ids.join(',')} doc={doc} ids={ids} commands={commands} run={run}/>}
      {n&&<InstanceControls doc={doc} selected={doc.nodes[n.id]} commands={commands} run={run} locate={onLocate}/>}
      {n?.type==='ellipse'&&section('圆弧',<EllipseProperties node={n} commands={commands} run={run}/>)}
      {n?.shape&&section(n.shape.kind==='star'?'星形':'多边形',<><div className={styles.fieldGrid}><Field label={n.shape.kind==='star'?'角数':'边数'} value={n.shape.count} min={3} max={60} onChange={value=>run(()=>commands.setShape(n.id,{...n.shape!,count:Math.round(value)}))}/>{n.shape.kind==='star'&&<Field label="内径 %" value={n.shape.innerRatio*100} min={1} max={100} onChange={value=>run(()=>commands.setShape(n.id,{...n.shape!,innerRatio:value/100}))}/>}<Field label="图形圆角" value={n.shape.cornerRadius} min={0} max={100000} onChange={value=>run(()=>commands.setShape(n.id,{...n.shape!,cornerRadius:value}))}/></div><button onClick={()=>run(()=>commands.setShape(n.id,undefined))}>转为普通路径</button></>)}
      {ids.length>1&&ids.every(id=>doc.nodes[id]?.assetId)&&section('图片',<>
        <button onClick={()=>onReplaceImage(ids)}>批量替换图片</button>
        <p className={styles.help}>选择一张应用到全部，或选择 {ids.length} 张，按图层选中顺序逐一替换。</p>
      </>)}
      {ids.length>1&&section('整体变换',<><div className={styles.fieldGrid}><Field label="整体旋转增量 °" displayLabel="旋转 °" value={0} min={-360} max={360} onChange={v=>run(()=>commands.rotateSelection(ids,v,rotationPivot))}/><Field label="缩放比例 %" displayLabel="缩放 %" value={100} min={1} max={1000} onChange={v=>run(()=>commands.scale(ids,v/100))}/></div><SmartArrangementProperties doc={doc} ids={ids} commands={commands} run={run}/></>)}
      {n?.text&&<TextProperties key={n.id} node={n} commands={commands} onChange={patch}/>}
      {!!ids.length&&ids.every(id=>doc.nodes[id]?.text)&&<OutlineTextControls convert={file=>onOutlineText(ids,file)} linked={ids.some(id=>doc.nodes[id].text?.runs?.some(r=>r.style.href))}/>}
      {n&&<LayoutProperties doc={doc} node={n} onSizing={(axis,mode)=>run(()=>commands.setFlowSizing(n.id,axis,mode))} parent={parent} onChange={value=>{
        const mode=value.layout?.mode;
        if(mode&&mode!=='none'&&(!n.layout||n.layout.mode==='none'))run(()=>commands.autoLayout([n.id],mode));
        else patch(value);
      }} onPosition={position=>run(()=>commands.prototypePosition(n.id,position))}/>}
      {n?.type==='frame'&&<LayoutAidProperties onOpenLibrary={onOpenLibrary} doc={doc} ownerId={n.id} commands={commands} run={run}/>}
      </>}
    </fieldset>
    <fieldset disabled={appearanceLocked} className={styles.propertyFields}>
      {section('图层',<><div className={styles.layerControls}><select aria-label="图层混合模式" value={summary.blend??''} onChange={e=>{const value=e.target.value as NonNullable<DesignNode['blendMode']>;if(n)patch({blendMode:value});else run(()=>commands.commit(draft=>editSelectionAppearance(draft,ids,{kind:'blendMode',value})));}}>{!summary.blend&&<option value="" disabled>混合</option>}{Object.entries(blendModes).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select><Field label="不透明度 %" displayLabel="%" min={0} max={100} value={summary.opacity} disabled={!n&&!summary.opacityCount} onChange={value=>n?patch({opacity:value/100}):run(()=>commands.commit(draft=>editSelectionAppearance(draft,ids,{kind:'opacity',value})))}/><InspectorButton disabled={locked} label={n?.visible===false?'显示图层':'隐藏图层'} icon={n?.visible===false?'hide':'eye'} pressed={n?.visible===false} onClick={()=>run(()=>commands.setFlag(ids,'visible',ids.every(id=>!doc.nodes[id].visible)))}/><InspectorButton disabled={locked} label="锁定图层" icon="unlock" onClick={()=>run(()=>commands.lock(ids))}/></div>
        <details className={styles.inspectorMore}><summary>图层信息</summary>{n&&<><TextField label="名称" value={n.name} onChange={name=>patch({name})}/>{select('所在容器',n.parentId,[[pageId,'当前页面'],...Object.values(doc.nodes).filter(v=>['frame','group'].includes(v.type)&&v.id!==n.id&&!isDescendant(doc,v.id,n.id)&&!isLocked(doc,v.id)&&isDescendant(doc,v.id,pageId)).map(v=>[v.id,v.name] as [string,string])],parent=>run(()=>commands.reparent(ids,parent)))}{parent&&<button onClick={()=>onSelection([parent.id])}>选择父级图层</button>}{n.children.length>0&&<div className={styles.childLayerList}>{[...n.children].reverse().map(id=><button key={id} onClick={()=>onSelection([id])}><InspectorIcon name={doc.nodes[id].type}/>{doc.nodes[id].name}</button>)}</div>}</>}</details>
      </>)}
      {!n&&<MultiPaint key={ids.join(',')} doc={doc} summary={summary} ids={ids} commands={commands} run={run}/>}
    </fieldset>
    <fieldset disabled={locked} className={styles.propertyFields}>
      {n?.boolean&&<BooleanProperties key={n.id} node={n} commands={commands} run={run} update={onUpdateBoolean} select={onSelection}/>}
      {n?.type==='line'&&<button type="button" disabled={!n.width} onClick={()=>run(()=>commands.convertLineToConnector(n.id))}>转为连接线</button>}
      {n?.connector&&<ConnectorProperties doc={doc} node={n} change={value=>run(()=>commands.configureConnector(n.id,value))}/>}
      {!editing&&n?.path&&!n.connector&&!n.boolean&&!n.shape&&<VectorProperties key={n.id} node={n} commands={commands} run={run} state={pathEditing?.id===n.id?pathEditing:undefined} configure={configurePath} edit={mode=>editPath(n.id,mode)}/>}
      {n&&<AppearanceProperties
        strokeTools={<PaintStylePicker key={'s'+n.id} doc={doc} nodes={[n]} kind="stroke" commands={commands} run={run}/>}
        effectTools={<PaintStylePicker key={'e'+n.id} doc={doc} nodes={[n]} kind="effect" commands={commands} run={run}/>}
        activeGradient={activeGradient} onGradient={onGradient} node={n} onChange={paint=>patch({paint})} image={n.assetId?<ImageProperties node={n} assets={assets} onCrop={()=>onCrop(n.id)} onReplace={()=>onReplaceImage([n.id])} onFit={(fit,tile)=>run(()=>commands.cropImage(n.id,undefined,fit,tile))} onAdjust={value=>run(()=>commands.adjustImage(n.id,value))} onRemove={n.type==='image'?undefined:()=>run(()=>commands.removeImageFill(n.id))}/>:undefined} onOutline={['rect','ellipse','line','path'].includes(n.type)?()=>onOutline(n.id):undefined}/>}
    </fieldset>
      {(!n||n.children.length>0||n.path?.regions?.length||n.text?.runs?.length||(n.paint.fills?.length??0)>1||(n.paint.strokes?.length??0)>1)?<SelectionColors doc={doc} ids={ids} commands={commands} run={run}/>:null}
    <details className={styles.inspectorExport} onToggle={e=>setExportOpen(e.currentTarget.open)}><summary>导出<span><InspectorIcon name="plus"/></span></summary>{exportOpen&&exportPanel}</details>
    <fieldset disabled={locked} className={styles.propertyFields}>
      <details className={styles.advancedProperties}><summary>更多图层工具</summary>
        <RotationPivotProperties doc={doc} ids={ids} pivot={rotationPivot} change={onRotationPivot} rotate={degrees=>run(()=>commands.rotateSelection(ids,degrees,rotationPivot))}/>
      {ids.length>1&&section('布尔运算',<div className={styles.buttonGrid}>{(['unite','subtract','intersect','exclude'] as const).map((op,i)=><button key={op} onClick={()=>onBoolean(op)}>{['并集','减去','交集','排除'][i]}</button>)}</div>)}
        {n?.type==='rect'&&section('容器层级',<button onClick={()=>run(()=>onSelection([commands.containerFromRectangle(n.id)]))}>创建容器并收纳内部图层</button>)}
        {section('排列',<><div className={styles.buttonGrid}>{(['back','down','up','front'] as const).map((direction,i)=><button key={direction} onClick={()=>run(()=>commands.reorder(ids,direction))}>{['置底','下移','上移','置顶'][i]}</button>)}</div><div className={styles.buttonRow}>{n&&(n.type==='group'||n.type==='frame')?<button onClick={()=>run(()=>onSelection(commands.ungroup(ids)))}>取消编组</button>:<button disabled={ids.length<2} onClick={()=>run(()=>onSelection([commands.group(ids)]))}>编组</button>}<button onClick={()=>run(()=>onSelection(commands.duplicate(ids)))}>创建副本</button></div></>)}
      {ids.length>1&&section('蒙版',<div className={styles.buttonRow}><button onClick={()=>run(()=>onSelection([commands.createMask(ids,'vector')]))}>创建轮廓蒙版</button><button onClick={()=>run(()=>onSelection([commands.createMask(ids,'alpha')]))}>创建透明蒙版</button></div>)}
        {n&&mask&&section('蒙版',<>{select('蒙版类型',mask.type,[['vector','轮廓蒙版'],['alpha','透明蒙版']],type=>run(()=>commands.setMask(n.id,{...mask,type})))}{select('蒙版来源',mask.sourceId,n.children.map(id=>[id,doc.nodes[id].name]),sourceId=>run(()=>commands.setMask(n.id,{...mask,sourceId})))}<div className={styles.buttonRow}><button onClick={()=>onSelection([mask.sourceId])}>编辑蒙版图层</button><button onClick={()=>run(()=>commands.setMask(n.id))}>移除蒙版</button></div></>)}
        {n&&parent?.mask?.sourceId===n.id&&section('蒙版来源',<button onClick={()=>onSelection([parent.id])}>返回蒙版容器</button>)}
        {section('操作',<div className={styles.buttonRow}><button onClick={()=>run(()=>commands.lock(ids))}>锁定</button><button className={styles.danger} onClick={()=>run(()=>{commands.remove(ids);onSelection([]);})}>删除</button></div>)}
      </details>
      {n&&<StyleProperties doc={doc} node={n} commands={commands} run={run}/>}
      <details className={styles.advancedProperties}><summary>组件与变量</summary>{components}{variables}</details>
    </fieldset>
  </aside>;
}
