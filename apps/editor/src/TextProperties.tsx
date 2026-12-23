import {useMemo,useState} from 'react';
import {copyText} from '@design/shared-ui';
import {resolveNode,type DesignNode,type TextRun} from '@design/document';
import {measureTextHeight} from '@design/renderer-konva';
import {textSizingPatch} from '../../../packages/editor-core/src/layout-editing';
import type {DesignerCommands} from '@design/editor-core';
import {useInlineFormat} from './inline-format';
import {commonTextStyle,textStyleChange,selectionTypography,typographyChanges,type Typography} from '../../../packages/editor-core/src/typography';
import {TextLayoutSettings} from './TextLayoutSettings';
import {FontPicker} from './FontPicker';
import {Field} from './controls';
import {InspectorButton,InspectorColor,InspectorSection} from './InspectorControls';
import {RichTextProperties} from './RichTextProperties';
import styles from './designer.module.css';

function TypographyFields({value,change,commands,ids}:{ids:string[];value:Partial<Typography>;change:(update:Partial<Typography>)=>void;commands:DesignerCommands}){
 return <>
   <FontPicker ids={ids} value={value.fontFamily} commands={commands} change={fontFamily=>change({fontFamily})}/>
   <div className={styles.typographyGrid}>
     <select aria-label="字重" title="字重" value={value.fontWeight??''} onChange={e=>change({fontWeight:Number(e.target.value)})}>
       {value.fontWeight===undefined&&<option value="" disabled>多值</option>}
       {['Thin','Extra Light','Light','Regular','Medium','Semi Bold','Bold','Extra Bold','Black'].map((name,i)=><option key={name} value={(i+1)*100}>{name}</option>)}
     </select>
     <Field mixedLabel="多值" label="字号" displayLabel="T" min={1} max={1000} value={value.fontSize} onChange={fontSize=>change({fontSize})}/>
     <Field mixedLabel="多值" label="行高" displayLabel="↕" min={1} max={2000} value={value.lineHeight} onChange={lineHeight=>change({lineHeight})}/>
     <Field mixedLabel="多值" label="字间距" displayLabel="↔" min={-100} max={1000} step={.1} value={value.letterSpacing} onChange={letterSpacing=>change({letterSpacing})}/>
   </div>
 </>;
}
export function BatchTextProperties({ids,commands,run,total}:{ids:string[];total:number;commands:DesignerCommands;run:(fn:()=>void)=>void}){
 const doc=commands.store.getSnapshot();
 const common=useMemo(()=>selectionTypography(doc,ids),[doc,ids]);
 const [lastChange,setLastChange]=useState<{selection:string;skipped:number;overflow:DesignNode[]}>();
 const selection=JSON.stringify(ids);
 const feedback=lastChange?.selection===selection?lastChange:undefined;
 const overflow=feedback?.overflow.filter(node=>doc.nodes[node.id]===node)??[];
 return <InspectorSection title="文字" actions={<small title={ids.slice(0,12).map(id=>doc.nodes[id].name).join('、')}>可编辑 {ids.length} / {total} 层</small>}><TypographyFields ids={ids} value={common} commands={commands}
   change={update=>run(()=>{
     const changes=typographyChanges(doc,ids,update);
     if(changes.length)commands.patchMany(changes);
     const next=commands.store.getSnapshot();
     // Measure only the affected layers on commit, using the same wrapping rules as the canvas.
     const overflow=changes.map(({id})=>next.nodes[id]).filter(node=>{
       if(!node?.text||node.textAutoHeight||node.textAutoWidth||node.textEllipsis)return false;
       const rendered=resolveNode(next,node.id);
       return measureTextHeight(rendered)>rendered.height+.01;
     });
     setLastChange({selection,skipped:ids.length-changes.length,overflow});
   })}/>
   {!!feedback?.skipped&&<small role="status">跳过 {feedback.skipped} 个已绑定样式或变量的文字层</small>}
   {overflow.length>0&&<small role="status" title={overflow.slice(0,12).map(n=>n.name).join('、')}>{overflow.length} 个固定文本框可能显示不全，请调整宽高或字号。</small>}
 </InspectorSection>;
}

export function TextProperties({node,commands,onChange}:{node:DesignNode;commands:DesignerCommands;onChange:(value:Parameters<DesignerCommands['patch']>[1])=>void}){
 const text=node.text!;
 const range=useInlineFormat(node.id);
 const [scope,setScope]=useState<'all'|'base'>('all');
 const [more,setMore]=useState(false);
 const [copyStatus,setCopyStatus]=useState<{value:string;ok:boolean}>();
 const rich=!!text.runs?.length;
 const baseOnly=rich&&scope==='base';
 const value=range?.value??(baseOnly?text:commonTextStyle(text));
 const format=(update:TextRun['style'])=>{
   if(range)range.apply(update);
   else onChange(textStyleChange(text,update,baseOnly));
 };
 const scopeControl=range?<small data-inline-format>已选 {range.end-range.start} 字符</small>:rich?
   <select aria-label="文字样式范围" title="统一全文只统一当前修改的属性，默认样式保留局部覆盖" value={scope}
     onChange={e=>setScope(e.target.value==='base'?'base':'all')}>
     <option value="all">统一全文</option><option value="base">默认样式</option>
   </select>:null;
 const ellipsis=!!node.textEllipsis&&!node.textAutoHeight&&!node.textAutoWidth;
 const sizing=(mode:'width'|'auto'|'fixed',truncate=false)=>onChange({...textSizingPatch(node,mode),textEllipsis:truncate});
 const change=(value:Partial<typeof text>)=>onChange({text:{...text,...value}});
 return <><InspectorSection title="文字" actions={scopeControl}>
   <div data-inline-format className={styles.characterFields}>
     <TypographyFields ids={[node.id]} value={value} commands={commands} change={format}/>
   </div>
   <div className={styles.formatRow}>
    <div className={styles.fontTools} data-inline-format role="group" aria-label="文字样式">
     <button type="button" title="加粗 (⌘/Ctrl B)" aria-label="加粗" aria-pressed={(value.fontWeight??0)>=700} onClick={()=>format({fontWeight:(value.fontWeight??0)>=700?400:700})}><b>B</b></button>
     <button type="button" title="斜体 (⌘/Ctrl I)" aria-label="斜体" aria-pressed={!!value.italic} onClick={()=>format({italic:!value.italic})}><i>I</i></button>
     <button type="button" title="下划线 (⌘/Ctrl U)" aria-label="下划线" aria-pressed={value.decoration==='underline'} onClick={()=>format({decoration:value.decoration==='underline'?'none':'underline'})}><u>U</u></button>
     <button type="button" title="删除线" aria-label="删除线" aria-pressed={value.decoration==='line-through'} onClick={()=>format({decoration:value.decoration==='line-through'?'none':'line-through'})}><s>S</s></button>
    </div>
    <label className={styles.autoLeading}><input type="checkbox" checked={!!node.textAutoLineHeight&&!node.textStyleId&&!node.variableBindings?.lineHeight} onChange={e=>onChange({text,textAutoLineHeight:e.target.checked})}/>自动行高</label>
   </div>
   <div className={styles.textSource}>
    <div><strong>文本内容</strong>
     <button type="button" aria-label="复制文本内容" onClick={async()=>setCopyStatus({value:text.content,ok:await copyText(text.content)})}>复制原文</button>
    </div>
    {copyStatus?.value===text.content&&<small role="status">{copyStatus.ok?'已复制':'请选中文字后手动复制'}</small>}
    <RichTextProperties node={node} compact onChange={text=>onChange({text})}/>
   </div>
   <div data-inline-format><InspectorColor label="文字颜色" value={value.color} onChange={color=>format({color})}/></div>
   <div className={styles.textControlRow}><div className={styles.segmentedControls} role="group" aria-label="文字对齐">{(['left','center','right','justify'] as const).map((align,i)=><InspectorButton key={align} label={['文字左对齐','文字居中','文字右对齐','文字两端对齐'][i]} icon={['textLeft','textCenter','textRight','textJustify'][i]} pressed={text.align===align} onClick={()=>change({align})}/>)}</div>
   <div className={styles.segmentedControls} role="group" aria-label="文本尺寸">{(['width','auto','fixed'] as const).map((mode,i)=><InspectorButton key={mode} label={['自动宽度','固定宽度 · 自动高度','固定宽高'][i]} icon={['autoWidth','autoHeight','fixedSize'][i]} pressed={(node.textAutoWidth?'width':node.textAutoHeight?'auto':'fixed')===mode} onClick={event=>sizing(mode,mode==='fixed'&&event.altKey&&!ellipsis)}/>)}</div></div>
   <div className={styles.textOptions}>
    <select aria-label="段落列表" value={node.textList||'none'} onChange={e=>onChange({textList:e.target.value==='none'?undefined:e.target.value as DesignNode['textList']})}>
     <option value="none">无列表</option><option value="bullet">无序列表</option><option value="ordered">有序列表</option>
    </select>
    <label title="也可按住 Option / Alt 点击固定宽高"><input type="checkbox" checked={ellipsis} onChange={e=>sizing('fixed',e.target.checked)}/>省略文本</label>
   </div>
   {ellipsis&&<Field label="可见行数" displayLabel="行数" min={1} max={1000} value={Math.max(1,Math.floor(node.height/text.lineHeight))} onChange={lines=>onChange({height:Math.round(lines)*text.lineHeight})}/>}
   <details className={styles.inspectorMore} onToggle={e=>setMore(e.currentTarget.open)}><summary data-inline-format>更多文字设置</summary>{more&&<TextLayoutSettings node={node} onChange={text=>onChange({text})}/>}<Field label="段落间距" value={text.paragraphSpacing||0} min={0} max={10000} onChange={paragraphSpacing=>change({paragraphSpacing})}/></details>
 </InspectorSection></>;
}
