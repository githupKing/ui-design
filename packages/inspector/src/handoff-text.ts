import {displayText,type DesignNode,type TextRun} from '@design/document';

type Text=NonNullable<DesignNode['text']>;

/** Native labels have no list model. Index runs in the actual output string,
 * including any inserted markers, Unicode case expansion and normalised CRLF. */
export function handoffText(n:DesignNode):Text|undefined{
 if(!n.text)return;
 const t=displayText(n.text);
 if(!n.textList&&!t.content.includes('\r'))return t;
 let value='',start=0,paragraph=1,cursor=0;
 const runs:TextRun[]=[];
 for(const line of t.content.split(/\r\n?|\n/)){
  if(paragraph>1)value+='\n';
  if(n.textList)value+=n.textList==='ordered'?paragraph+'. ':'• ';
  const end=start+line.length,offset=value.length-start;
  while(cursor<(t.runs?.length||0)&&t.runs![cursor].end<=start)cursor++;
  for(let i=cursor;i<(t.runs?.length||0);i++){
   const run=t.runs![i];
   if(run.start>=end)break;
   const a=Math.max(start,run.start),b=Math.min(end,run.end);
   if(a<b)runs.push({...run,start:a+offset,end:b+offset});
  }
  value+=line;
  start=end+(t.content.startsWith('\r\n',end)?2:1);
  paragraph++;
 }
 return {...t,content:value,runs};
}

/** Fixed line cap with explicit paragraph gaps. Each platform wraps using its own fonts. */
export function visibleLineLimit(n:DesignNode){
 if(!n.text||!n.textEllipsis||n.textAutoWidth||n.textAutoHeight)return;
 const {lineHeight,paragraphSpacing=0,content}=n.text;
 const breaks=content.split(/\r\n?|\n/).length-1;
 // Count only gaps between visible lines, never a trailing gap after the last one.
 const spaced=Math.floor((n.height+paragraphSpacing+.001)/(lineHeight+paragraphSpacing));
 return Math.max(1,spaced<=breaks?spaced:Math.floor((n.height-breaks*paragraphSpacing+.001)/lineHeight));
}
