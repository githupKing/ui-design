import {fontFamilyCSS} from '@design/document';
import {useContext,useLayoutEffect,useRef,useState} from 'react';
import {TextLinkControl} from './TextLinkControl';
import {textTransform,verticalTextOffset,editTextContent,formatTextRange,textStyleAt,type DesignNode,type TextRun} from '@design/document';
import {measureTextHeight,measureTextWidth,measureListIndent} from '@design/renderer-konva';
import {TeamFontContext} from '../../../packages/shared-ui/src/team-fonts';
import {commonFonts,loadedFontFamilies} from '../../../packages/editor-core/src/fonts';
import {commonTextStyle} from '../../../packages/editor-core/src/typography';
import type {createInlineFormat} from './inline-format';
import {paintRuns,readRange,restoreRange,type TextRange} from './editable-runs';
import styles from './designer.module.css';

export interface TextSession {
  node:DesignNode;
  pending?:boolean;
  previousSelection?:string[];
  draft:NonNullable<DesignNode['text']>;
  matrix:number[];
  selectAll:boolean;
}

/** Keep keystrokes and formatting in a local draft until the user leaves the editor. */
export function InlineText({session,finish,save,channel}:{channel:ReturnType<typeof createInlineFormat>;session:TextSession;finish:(save?:boolean)=>void;save:()=>void}){
  const {node,matrix}=session,area=useRef<HTMLTextAreaElement>(null),fonts=useContext(TeamFontContext);
  const [text,setText]=useState(session.draft),[message,setMessage]=useState('');
  const [range,setRange]=useState<TextRange>({start:0,end:0}),fontRequest=useRef(0);
  const [linkRequest,setLinkRequest]=useState(0);
  const [rich,setRich]=useState(!!text.runs?.length);
  const surface=useRef<HTMLDivElement>(null),composing=useRef(false);
  const pendingRange=useRef<TextRange>(),switching=useRef(false);
  type Entry={text:typeof text;range:TextRange};
  const history=useRef<{undo:Entry[];redo:Entry[]}>({undo:[],redo:[]});
  const update=(next:typeof text)=>{session.draft=next;setText(next);};
  function checkpoint(){
    const list=history.current.undo;
    list.push({text:session.draft,range});
    if(list.length>50)list.shift();
    history.current.redo=[];
  }
  function focusRange(value:TextRange){
    if(switching.current&&!surface.current){pendingRange.current=value;return;}
    const el=surface.current||area.current;
    el?.focus({preventScroll:true});
    if(surface.current)restoreRange(surface.current,value);
    else area.current?.setSelectionRange(value.start,value.end,value.backward?'backward':'forward');
  }
  function rememberRange(value?:TextRange){
    if(!value||composing.current)return;
    setRange(old=>old.start===value.start&&old.end===value.end&&!!old.backward===!!value.backward?old:value);
  }
  function edit(content:string,caret:TextRange){
    // Some IMEs emit both compositionend and a final input with the same value.
    if(content===session.draft.content){rememberRange(caret);return;}
    const next=editTextContent(session.draft,content);
    checkpoint();pendingRange.current=caret;rememberRange(caret);update(next);
  }
  function insert(value:string){
    if(!surface.current)return;
    const {start,end}=readRange(surface.current)||range;
    const offset=start+value.length;
    edit(text.content.slice(0,start)+value+text.content.slice(end),{start:offset,end:offset});
  }
  function acceptInput(el:HTMLDivElement){
    const content=el.textContent||'',at=readRange(el)||{start:content.length,end:content.length};
    edit(content,at);
  }
  function areaRange(el:HTMLTextAreaElement):TextRange{
    return {start:el.selectionStart,end:el.selectionEnd,backward:el.selectionDirection==='backward'};
  }
  function acceptPlain(el:HTMLTextAreaElement){
    const before=session.draft;
    const next=editTextContent(before,el.value);
    // Display the intermediate IME string, but checkpoint only the entire composition.
    if(composing.current){setText(next);return;}
    if(before.content!==el.value)checkpoint();
    update(before.content===el.value?before:next);
    rememberRange(areaRange(el));
  }
  const draft={...node,text};
  const width=node.textAutoWidth?Math.max(text.fontSize,Math.ceil(measureTextWidth(draft)+Math.max(0,text.letterSpacing))+3):node.width;
  const height=Math.max(text.lineHeight,node.textAutoHeight||node.textAutoWidth?measureTextHeight({...draft,width})+2:node.height);
  const paddingTop=text.verticalAlign?verticalTextOffset(draft,measureTextHeight({...draft,width})):0;
  const advancedStyle:React.CSSProperties={paddingTop,fontKerning:text.kerning,fontVariantLigatures:text.ligatures==='none'?'none':'normal',
    textTransform:[textTransform(text),text.textWidth==='full'?'full-width':''].filter(a=>a&&a!=='none').join(' ') as React.CSSProperties['textTransform']};
  const gutter=measureListIndent(draft),markers=useRef<HTMLDivElement>(null);
  const typeStyle={fontStyle:text.italic?'italic':'normal',fontFamily:fontFamilyCSS(text.fontFamily),fontSize:text.fontSize,
    fontWeight:text.fontWeight,lineHeight:text.lineHeight+'px',letterSpacing:text.letterSpacing};
  const selection=range.end>range.start&&range.end<=text.content.length;
  const current=textStyleAt(text,range.start);
  useLayoutEffect(()=>{
    const el=surface.current;
    if(composing.current)return;
    if(!el){
      if(area.current&&pendingRange.current){
        focusRange(pendingRange.current);
        pendingRange.current=undefined;
      }
      return;
    }
    // Inspector key handlers can restore the DOM selection during the same event
    // that changes a run. Re-apply that range after replacing its text nodes.
    const caret=pendingRange.current||(document.activeElement===el?range:undefined);
    paintRuns(el,text);
    if(caret)focusRange(caret);
    pendingRange.current=undefined;
    switching.current=false;
  },[rich,text]);
  useLayoutEffect(()=>{
    const end=session.draft.content.length,start=session.selectAll?0:end;
    // The first character of direct typing was inserted before this control mounted.
    const previous=session.node.text;
    history.current={undo:!session.pending&&!session.selectAll&&previous&&previous.content!==session.draft.content?
      [{text:previous,range:{start:0,end:previous.content.length}}]:[],redo:[]};
    focusRange({start,end});setRange({start,end});
    return ()=>{fontRequest.current++;};
  },[session]);
  function apply(style:TextRun['style'],refocus=true){
    const el=surface.current||area.current;
    if(!el||!selection||session.draft!==text||composing.current)return;
    try{
      const runs=formatTextRange(text,range.start,range.end,style);
      checkpoint();
      switching.current=!rich;
      if(refocus||document.activeElement===el)pendingRange.current=range;
      setRich(true);
      update({...text,runs});
      setMessage('');
    }catch(error){setMessage((error as Error).message);}
  }
  useLayoutEffect(()=>{
    if(!selection||session.pending||composing.current){channel.publish();return;}
    const {start,end}=range;
    const active={id:node.id,start,end,value:commonTextStyle(text,start,end),
      restore:()=>focusRange(range),
      apply:(style:TextRun['style'])=>{
        // A font may finish loading after the user has picked a different range.
        if(channel.read()===active&&!composing.current)apply(style,false);
      }};
    channel.publish(active);
  },[channel,session,text,range]);
  useLayoutEffect(()=>()=>channel.publish(),[channel]);
  useLayoutEffect(()=>{
    if(!selection||session.pending)return;
    // Treat the inspector's character controls and floating bar as one editing surface.
    // Numeric fields commit on blur, so flush the field before committing the draft.
    const outside=(e:Event)=>{
      if(!(e.target instanceof Element)||e.target.closest('[data-inline-text],[data-inline-format]'))return;
      const focused=document.activeElement;
      if(focused instanceof HTMLElement&&focused.closest('[data-inline-format]'))focused.blur();
      finish();
    };
    document.addEventListener('pointerdown',outside,true);
    document.addEventListener('focusin',outside,true);
    return ()=>{
      document.removeEventListener('pointerdown',outside,true);
      document.removeEventListener('focusin',outside,true);
    };
  },[selection,session,finish]);
  const overlayStyle={width,height,...advancedStyle,'--text-offset':paddingTop+'px','--list-indent':gutter+'px',whiteSpace:node.textAutoWidth?'pre':'pre-wrap',overflowWrap:node.textAutoWidth?'normal':'break-word',
        fontStyle:text.italic?'italic':'normal',transform:'matrix('+matrix.join(',')+')',fontFamily:fontFamilyCSS(text.fontFamily),fontSize:text.fontSize,
        fontWeight:text.fontWeight,lineHeight:text.lineHeight+'px',letterSpacing:text.letterSpacing,textAlign:text.align,color:text.color,
        textDecoration:text.runs?.length?'none':text.decoration} as React.CSSProperties;
  const syncScroll=(e:React.UIEvent<HTMLElement>)=>{if(markers.current)markers.current.scrollTop=e.currentTarget.scrollTop;};
  const startComposition=()=>{composing.current=true;channel.publish();};
  return <div data-inline-text onBlur={e=>{
    if(switching.current)return;
    if(composing.current){
      composing.current=false;
      if(surface.current)acceptInput(surface.current);
      if(area.current)acceptPlain(area.current);
    }
    if(e.currentTarget.contains(e.relatedTarget as Node|null))return;
    if(channel.read()&&e.relatedTarget instanceof Element&&e.relatedTarget.closest('[data-inline-format]'))return;
    finish();
  }} onKeyDown={e=>{
    e.stopPropagation();
    if(composing.current||e.nativeEvent.isComposing||e.keyCode===229)return;
    // Exit text mode with the same undoable commit as clicking the canvas.
    // Empty new layers are discarded by finishText; an IME owns Escape above.
    if(e.key==='Escape'){e.preventDefault();finish();return;}
    if(e.target===surface.current&&e.key==='Enter'&&!e.metaKey&&!e.ctrlKey){
      e.preventDefault();insert('\n');return;
    }
    if(e.metaKey||e.ctrlKey){
      if((e.target===area.current||e.target===surface.current)&&!e.altKey&&['z','y'].includes(e.key.toLowerCase())){
        const redo=e.shiftKey||e.key.toLowerCase()==='y',stack=history.current;
        const previous=(redo?stack.redo:stack.undo).pop();
        e.preventDefault();
        if(previous){
          if(previous.text.runs?.length&&!rich){switching.current=true;setRich(true);}
          (redo?stack.undo:stack.redo).push({text,range});
          pendingRange.current=previous.range;
          rememberRange(previous.range);
          update(previous.text);
        }
        return;
      }
      if(e.key.toLowerCase()==='s'&&!e.shiftKey&&!e.altKey){e.preventDefault();save();}
      if(e.key==='Enter'){e.preventDefault();finish();}
      if((e.target===area.current||e.target===surface.current)&&!e.altKey&&!e.shiftKey){
        const key=e.key.toLowerCase();
        if(key==='k'&&selection){e.preventDefault();setLinkRequest(r=>r+1);return;}
        if(key==='b'||key==='i'||key==='u'){
          // Never let the browser add transient <b>/<i>/<u> elements to a run.
          e.preventDefault();
          if(!selection||e.repeat)return;
          const style=commonTextStyle(text,range.start,range.end);
          if(key==='b')apply({fontWeight:(style.fontWeight??0)>=700?400:700});
          if(key==='i')apply({italic:!style.italic});
          if(key==='u')apply({decoration:style.decoration==='underline'?'none':'underline'});
        }
      }
    }
  }}>
    {rich?<div ref={surface} aria-label="画布文本编辑" role="textbox" aria-multiline="true"
      className={styles.textOverlay} style={{...overlayStyle,userSelect:'text',cursor:'text'}}
      contentEditable suppressContentEditableWarning spellCheck={false} onScroll={syncScroll}
      onCompositionStart={startComposition}
      onCompositionEnd={e=>{composing.current=false;acceptInput(e.currentTarget);}}
      onInput={e=>{if(!composing.current)acceptInput(e.currentTarget);}}
      onSelect={e=>{if(document.activeElement===e.currentTarget)rememberRange(readRange(e.currentTarget));}}
      onPaste={e=>{e.preventDefault();const value=e.clipboardData.getData('text/plain');if(value)insert(value.replace(/\r\n?/g,'\n'));}}
      onDrop={e=>e.preventDefault()}/>:
    <textarea ref={area} aria-label="画布文本编辑" className={styles.textOverlay}
      value={text.content} spellCheck={false} wrap={node.textAutoWidth?'off':'soft'}
      style={overlayStyle} onScroll={syncScroll}
      onCompositionStart={startComposition}
      onCompositionEnd={e=>{composing.current=false;acceptPlain(e.currentTarget);}}
      onChange={e=>acceptPlain(e.currentTarget)}
      onSelect={e=>rememberRange(areaRange(e.currentTarget))}/>}
    {node.textList&&<div ref={markers} aria-hidden="true" className={styles.listMarkers}
      style={{width,height,...typeStyle,...advancedStyle,transform:'matrix('+matrix.join(',')+')',color:text.color}}>
      {text.content.split(/\r\n|\n|\r/).map((line,i)=><div key={i} style={{display:'flex'}}>
        <span style={{width:gutter,flexShrink:0}}>{node.textList==='ordered'?(i+1)+'.':'•'}</span>
        <span style={{visibility:'hidden',whiteSpace:node.textAutoWidth?'pre':'pre-wrap',overflowWrap:'anywhere',minWidth:0}}>{line}</span>
      </div>)}
    </div>}
    {selection&&<div role="toolbar" aria-label="选中文字样式" className={styles.inlineFormat}
      style={{left:'clamp(6px, '+matrix[4]+'px, max(6px, 100% - 405px))',top:matrix[5]>54?matrix[5]-48:Math.max(6,matrix[5]+height*Math.abs(matrix[3])+6)}}
      onMouseDown={e=>{if(e.target===e.currentTarget)e.preventDefault();}}>
      <select aria-label="局部字体" value={current.fontFamily} onChange={e=>{
        const fontFamily=e.target.value,seq=++fontRequest.current;
        void fonts.ensure(fontFamily).then(()=>{if(seq===fontRequest.current)apply({fontFamily});}).catch(err=>setMessage(err.message));
      }}>{[...new Set([current.fontFamily,...commonFonts,...fonts.families,...loadedFontFamilies()])].map(f=><option key={f}>{f}</option>)}</select>
      <input aria-label="局部字号" type="number" min={1} max={1000} key={range.start+'-'+range.end+'-'+current.fontSize}
        defaultValue={current.fontSize} onKeyDown={e=>{
          if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();focusRange(range);}
        }}
        onBlur={e=>{const fontSize=e.target.valueAsNumber;if(fontSize>=1&&fontSize<=1000&&fontSize!==current.fontSize)apply({fontSize,lineHeight:Math.max(fontSize*1.4,current.lineHeight)});}}/>
      <select aria-label="局部字重" value={current.fontWeight} onChange={e=>apply({fontWeight:Number(e.target.value)})}>
        {[100,200,300,400,500,600,700,800,900].map(w=><option key={w} value={w}>{w===400?'常规':w===700?'粗体':w}</option>)}
      </select>
      <input type="color" title="选中文字颜色" aria-label="局部颜色" value={current.color.slice(0,7)} onChange={e=>apply({color:e.target.value+current.color.slice(7)})}/>
      <TextLinkControl key={range.start+'-'+range.end} openRequest={linkRequest} value={current.href} hasLink={!!text.runs?.some(r=>r.style.href&&r.start<range.end&&r.end>range.start)} change={href=>apply({href})} restore={()=>{setLinkRequest(0);focusRange(range);}}/>
      <button type="button" aria-label="完成文字编辑" onClick={()=>finish()}>完成</button>
      {message&&<span role="alert">{message}</span>}
    </div>}
  </div>;
}
