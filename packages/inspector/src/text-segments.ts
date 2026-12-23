import type {DesignNode} from '@design/document';
/** Text run offsets use UTF-16 like the editable selection. Include the unstyled gaps. */
export function textSegments(text:NonNullable<DesignNode['text']>){
  const {content,runs,...base}=text;
  const result:{start:number;end:number;content:string;style:typeof base}[]=[];
  if(!runs?.length)return result;
  let pos=0;
  function append(end:number,style:typeof base){
    if(end<=pos)return;
    result.push({start:pos,end,content:content.slice(pos,end),style});pos=end;
  }
  for(const run of runs){
    append(run.start,base);
    append(run.end,{...base,...run.style});
  }
  append(content.length,base);
  return result;
}
