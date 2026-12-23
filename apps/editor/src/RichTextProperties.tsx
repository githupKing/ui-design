import {TextLinkControl} from './TextLinkControl';
import {TeamFontContext} from '../../../packages/shared-ui/src/team-fonts';
import {commonFonts,loadedFontFamilies} from '../../../packages/editor-core/src/fonts';
import {useEffect,useState,useContext,useRef} from 'react';
import {editTextContent,formatTextRange,textStyleAt,type DesignNode,type TextRun} from '@design/document';
import {ColorField,Field} from './controls';
import styles from './designer.module.css';

export function RichTextProperties({node,onChange,compact=false}:{node:DesignNode;onChange:(text:NonNullable<DesignNode['text']>)=>void;compact?:boolean}){
  const teamFonts=useContext(TeamFontContext),latest=useRef(node),[fontError,setFontError]=useState('');latest.current=node;
  const text=node.text!,[draft,setDraft]=useState(text.content),[range,setRange]=useState({start:0,end:0});
  useEffect(()=>setDraft(text.content),[node.id,text.content]);
  useEffect(()=>setRange({start:0,end:0}),[node.id]);
  const current=editTextContent(text,draft),selected=range.end>range.start&&range.end<=draft.length,style=textStyleAt(current,range.start);
  const apply=(value:TextRun['style'])=>{if(selected)onChange({...current,runs:formatTextRange(current,range.start,range.end,value)});};
  return <><label className={styles.textField}>{!compact&&<span>文本内容 · 选择文字设置局部样式</span>}<textarea aria-label="文本内容" rows={compact?3:5} value={draft} onChange={e=>setDraft(e.target.value)} onSelect={e=>{const target=e.currentTarget;setRange({start:target.selectionStart,end:target.selectionEnd});}} onBlur={()=>{if(draft!==text.content)onChange(current);}}/></label>
    {!!draft.length&&<TextLinkControl key={node.id+'-'+range.start+'-'+range.end} whole={!selected}
     value={textStyleAt(current,selected?range.start:0).href}
     hasLink={!!current.runs?.some(r=>r.style.href&&(!selected||r.start<range.end&&r.end>range.start))}
     change={href=>onChange({...current,runs:formatTextRange(current,selected?range.start:0,selected?range.end:draft.length,{href})})}/>}
    {(!compact||selected)&&<><p className={styles.help}>{selected?`已选择 ${range.end-range.start} 个字符；下方仅修改选中文字。`:'在上方选择一段文字，可单独设置字体、字号和颜色。'}</p>
    <fieldset disabled={!selected} className={styles.rangeFormatting}>
      <div className={styles.buttonRow}><button aria-pressed={style.fontWeight>=700} onClick={()=>apply({fontWeight:style.fontWeight>=700?400:700})}>局部加粗</button><button aria-pressed={!!style.italic} onClick={()=>apply({italic:!style.italic})}>局部斜体</button><button aria-pressed={style.decoration==='underline'} onClick={()=>apply({decoration:style.decoration==='underline'?'none':'underline'})}>局部下划线</button></div>
      <Field label="选中文字字号" value={style.fontSize} min={1} max={1000} onChange={fontSize=>apply({fontSize,lineHeight:Math.max(style.lineHeight,fontSize*1.4)})}/>
      <label className={styles.selectField}><span>选中文字字体</span><select aria-label="选中文字字体" value={style.fontFamily} onChange={e=>{const fontFamily=e.target.value,snapshot=node;setFontError('');void teamFonts.ensure(fontFamily).then(()=>{if(latest.current!==snapshot)throw new Error('文字已变化，请重新选择范围');apply({fontFamily});}).catch(e=>setFontError(e.message));}}>{[...new Set([style.fontFamily,...commonFonts,...teamFonts.families,...loadedFontFamilies()])].map(name=><option key={name}>{name}</option>)}</select></label>
      <ColorField label="选中文字颜色" value={style.color} onChange={color=>apply({color})}/>
    </fieldset></>}{fontError&&<p role="alert">{fontError}</p>}
    {!!text.runs?.length&&<button onClick={()=>onChange({...current,runs:[]})}>清除全部局部样式</button>}
    {!compact&&<div className={styles.buttonRow}><button aria-pressed={!!text.italic} onClick={()=>onChange({...current,italic:!text.italic})}>整段斜体</button><button aria-pressed={text.decoration==='underline'} onClick={()=>onChange({...current,decoration:text.decoration==='underline'?'none':'underline'})}>整段下划线</button></div>}
  </>;
}
