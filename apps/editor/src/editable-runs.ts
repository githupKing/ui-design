import {fontFamilyCSS} from '@design/document';
import type {DesignNode} from '@design/document';
import {textSegments} from '@design/inspector';

export type TextRange={start:number;end:number;backward?:boolean};
type TextValue=NonNullable<DesignNode['text']>;

// Only text nodes contribute to offsets. DOM Range and document runs both use UTF-16.
export function readRange(root:HTMLElement):TextRange|undefined{
 const selection=root.ownerDocument.getSelection();
 if(!selection?.rangeCount||!root.contains(selection.anchorNode)||!root.contains(selection.focusNode))return;
 const prefix=root.ownerDocument.createRange();
 prefix.selectNodeContents(root);
 const offset=(node:Node,index:number)=>{
  prefix.setEnd(node,index);
  return prefix.toString().length;
 };
 const anchor=offset(selection.anchorNode!,selection.anchorOffset);
 const focus=offset(selection.focusNode!,selection.focusOffset);
 return {start:Math.min(anchor,focus),end:Math.max(anchor,focus),backward:anchor>focus};
}
export function restoreRange(root:HTMLElement,range:TextRange){
 const point=(index:number):[Node,number]=>{
  const walker=root.ownerDocument.createTreeWalker(root,NodeFilter.SHOW_TEXT);
  let remaining=index,child;
  while((child=walker.nextNode())){
   const length=child.textContent?.length??0;
   if(remaining<=length)return [child,remaining];
   remaining-=length;
  }
  return [root,root.childNodes.length];
 };
 const from=point(range.backward?range.end:range.start),to=point(range.backward?range.start:range.end);
 root.ownerDocument.getSelection()?.setBaseAndExtent(...from,...to);
}

// The editable subtree belongs to the browser during composition. Never replace
// its nodes while a native IME is updating the candidate string.
export function paintRuns(root:HTMLElement,text:TextValue){
 const parts=textSegments(text);
 const children:Node[]=[];
 if(!parts.length)children.push(document.createTextNode(text.content));
 for(const {content,style} of parts){
  const span=document.createElement('span');
  span.textContent=content;
  Object.assign(span.style,{
   fontFamily:fontFamilyCSS(style.fontFamily),fontSize:style.fontSize+'px',fontWeight:String(style.fontWeight),
   fontStyle:style.italic?'italic':'normal',lineHeight:style.lineHeight+'px',
   letterSpacing:style.letterSpacing+'px',color:style.color,textDecoration:style.decoration||'none'
  });
  children.push(span);
 }
 if(!text.content||text.content.endsWith('\n'))children.push(document.createElement('br'));
 root.replaceChildren(...children);
}
