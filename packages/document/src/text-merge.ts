import type {DesignNode,TextRun} from './types';
import {normalizeTextRuns,validTextBoundary} from './appearance';
type Text=NonNullable<DesignNode['text']>;
interface Edit {start:number;end:number;insert:string}
const equal=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const conflict=():never=>{throw new Error('CONFLICT');};
function edit(before:string,after:string):Edit{
 let start=0,end=before.length,nextEnd=after.length;while(start<end&&start<nextEnd&&before[start]===after[start])start++;
 while(start&&(!validTextBoundary(before,start)||!validTextBoundary(after,start)))start--;
 while(end>start&&nextEnd>start&&before[end-1]===after[nextEnd-1]){end--;nextEnd--;}
 while(end<before.length&&(!validTextBoundary(before,end)||!validTextBoundary(after,nextEnd))){end++;nextEnd++;}
 return {start,end,insert:after.slice(start,nextEnd)};
}
/** Bounded Myers diff over Unicode code points; coordinates stay UTF-16 for text runs. */
function edits(before:string,after:string):Edit[]{
 if(before===after)return [];const whole=edit(before,after),a=Array.from(before.slice(whole.start,whole.end)),b=Array.from(whole.insert),limit=Math.min(512,a.length+b.length),offset=limit+1,v=new Int32Array(limit*2+3).fill(-1),trace:Int32Array[]=[];v[offset+1]=0;let work=0;
 for(let d=0;d<=limit;d++){trace.push(v.slice());for(let k=-d;k<=d;k+=2){if(++work>2_000_000)return [whole];let x=k===-d||k!==d&&v[offset+k-1]<v[offset+k+1]?v[offset+k+1]:v[offset+k-1]+1,y=x-k;
  while(x<a.length&&y<b.length&&a[x]===b[y]){x++;y++;if(++work>2_000_000)return [whole];}v[offset+k]=x;
  if(x<a.length||y<b.length)continue;
  const steps:{kind:'='|'+'|'-';char:string}[]=[];x=a.length;y=b.length;
  for(let depth=d;depth>=0;depth--){const previous=trace[depth],diagonal=x-y,pk=diagonal===-depth||diagonal!==depth&&previous[offset+diagonal-1]<previous[offset+diagonal+1]?diagonal+1:diagonal-1,px=previous[offset+pk],py=px-pk;
   while(x>px&&y>py){steps.push({kind:'=',char:a[--x]});y--;}if(!depth)break;if(x===px)steps.push({kind:'+',char:b[--y]});else steps.push({kind:'-',char:a[--x]});
  }
  const output:Edit[]=[];let position=whole.start,current:Edit|undefined;
  for(const step of steps.reverse()){if(step.kind==='='){if(current){output.push(current);current=undefined;}position+=step.char.length;}else{current??={start:position,end:position,insert:''};if(step.kind==='-'){position+=step.char.length;current.end=position;}else current.insert+=step.char;}}
  if(current)output.push(current);return output;
 }}return [whole];
}
const sameEdit=(a:Edit,b:Edit)=>a.start===b.start&&a.end===b.end&&a.insert===b.insert;
function projectMany(text:Text,changes:Edit[]):Text{for(const e of [...changes].sort((a,b)=>b.start-a.start))text=project(text,e);return text;}
function transformEdit(e:Edit,applied:Edit[]){const shift=applied.filter(a=>a.end<=e.start&&a.start!==e.start).reduce((n,a)=>n+a.insert.length-(a.end-a.start),0);return {...e,start:e.start+shift,end:e.end+shift};}
function project(text:Text,e:Edit):Text{
 if(e.start===e.end&&!e.insert)return structuredClone(text);
 const content=text.content.slice(0,e.start)+e.insert+text.content.slice(e.end),delta=e.insert.length-(e.end-e.start),runs:TextRun[]=[];
 for(const run of text.runs||[]){if(run.start<e.start)runs.push({...run,end:Math.min(run.end,e.start)});if(run.end>e.end)runs.push({...run,start:Math.max(run.start,e.end)+delta,end:run.end+delta});}
 const inherited=text.runs?.find(r=>r.start<=e.start&&r.end>=e.end);if(e.insert&&inherited){
  const style={...inherited.style};
  if(e.start===e.end&&(e.start===inherited.start||e.start===inherited.end))delete style.href;
  runs.push({start:e.start,end:e.start+e.insert.length,style});
 }
 return {...text,content,runs:normalizeTextRuns(runs,content.length)};
}
function fields(before:Record<string,unknown>,local:Record<string,unknown>,remote:Record<string,unknown>){
 const result:Record<string,unknown>={};for(const key of new Set([...Object.keys(before),...Object.keys(local),...Object.keys(remote)])){
  const b=before[key],a=local[key],c=remote[key];if(!equal(a,b)&&!equal(c,b)&&!equal(a,c))conflict();const value=equal(a,b)?c:a;if(value!==undefined)result[key]=structuredClone(value);
 }return result;
}
/** Multiple non-overlapping character edits and disjoint rich-text style changes merge; ambiguous overlaps fail closed. */
export function mergeText(before:Text,local:Text,remote:Text):Text{
 if([before,local,remote].some(t=>!t||typeof t.content!=='string'||t.content.length>10000||(t.runs?.length||0)>2000))conflict();
 const a=edits(before.content,local.content),b=edits(before.content,remote.content);
 for(const x of a)for(const y of b)if(!sameEdit(x,y)&&(x.start===y.start||!(x.end<=y.start||y.end<=x.start)))conflict();
 const onlyA=a.filter(x=>!b.some(y=>sameEdit(x,y))),onlyB=b.filter(y=>!a.some(x=>sameEdit(x,y))),onLeft=onlyB.map(e=>transformEdit(e,a)),onRight=onlyA.map(e=>transformEdit(e,b));
 const base=projectMany(projectMany(before,a),onLeft),left=projectMany(local,onLeft),right=projectMany(remote,onRight);
 if(left.content!==right.content||base.content!==left.content)conflict();
 const strip=(t:Text)=>Object.fromEntries(Object.entries(t).filter(([k])=>k!=='content'&&k!=='runs')),styles=fields(strip(before),strip(local),strip(remote));
 const streams=[base.runs||[],left.runs||[],right.runs||[]],points=[...new Set([0,left.content.length,...streams.flatMap(runs=>runs.flatMap(r=>[r.start,r.end]))])].sort((a,b)=>a-b),positions=[0,0,0],runs:TextRun[]=[];
 for(let i=0;i<points.length-1;i++){const start=points[i],end=points[i+1],values=streams.map((stream,j)=>{while(positions[j]<stream.length&&stream[positions[j]].end<=start)positions[j]++;const run=stream[positions[j]];return run&&run.start<=start&&run.end>=end?run.style:{};});const style=fields(values[0],values[1],values[2]);if(Object.keys(style).length)runs.push({start,end,style});}
 const result={...styles,content:left.content} as Text,normalized=normalizeTextRuns(runs,left.content.length);if(normalized.length)result.runs=normalized;return result;
}
