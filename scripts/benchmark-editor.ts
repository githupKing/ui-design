import {performance} from 'node:perf_hooks';
import {DocumentStore,DesignerCommands,makeNode} from '../packages/editor-core/src/index';
import type {DesignDocument,DesignNode} from '@design/document';

type Row={layers:number;openMs:number;editMs:number;styleMs:number;undoMs:number;saveMs:number;heapMb:number};

function build(layers:number):DesignDocument{
  const page='page_bench',nodes:Record<string,DesignNode>={},frame=makeNode('frame',page,{x:0,y:0,width:4800,height:4800});
  frame.name='基准画板';nodes[frame.id]=frame;
  const children:string[]=[];
  for(let i=0;i<Math.max(1,layers-1);i++){
    const column=i%20,row=Math.floor(i/20),n=makeNode('rect',frame.id,{x:16+column*104,y:16+row*84,width:88,height:64});
    nodes[n.id]=n;children.push(n.id);
  }
  frame.children=children;
  return {schemaVersion:3,pages:[{id:page,name:'基准页',children:[frame.id]}],nodes,styles:{}};
}

function median(values:number[]){const sorted=[...values].sort((a,b)=>a-b);return sorted[Math.floor(sorted.length/2)];}
function measure(run:()=>void,samples=3){const values:number[]=[];for(let i=0;i<samples;i++){const start=performance.now();run();values.push(performance.now()-start);}return median(values);}
function measureUndo(before:()=>void,undo:()=>void,samples=3){const values:number[]=[];for(let i=0;i<samples;i++){before();const start=performance.now();undo();values.push(performance.now()-start);}return median(values);}
function measureCommit(run:()=>void,undo:()=>void,samples=3){const values:number[]=[];for(let i=0;i<samples;i++){const start=performance.now();run();values.push(performance.now()-start);undo();}return median(values);}

function run(layers:number):Row{
  const scene=build(layers);
  const openStart=performance.now(),store=new DocumentStore(scene,{validateEdits:false}),openMs=performance.now()-openStart;
  const commands=new DesignerCommands(store);
  const first=store.getSnapshot().pages[0].children[0],child=store.getSnapshot().nodes[first].children[0];
  const bump=()=>{const n=store.getSnapshot().nodes[child];commands.patch([child],{x:n.x+1});};
  const editMs=measureCommit(bump,()=>store.undo());
  const styleMs=measureCommit(()=>{const n=store.getSnapshot().nodes[child];commands.patch([child],{opacity:n.opacity===1?.5:1});},()=>store.undo());
  const undoMs=measureUndo(bump,()=>store.undo());
  const saveMs=measure(()=>{JSON.stringify(store.getSnapshot());});
  return {layers:Object.keys(store.getSnapshot().nodes).length,openMs,editMs,styleMs,undoMs,saveMs,heapMb:process.memoryUsage().heapUsed/1048576};
}

const check=process.argv.includes('--check'),sizes=[1000,5000,10000],rows:Row[]=[];
for(const size of sizes){const row=run(size);rows.push(row);console.log(`${String(row.layers).padStart(6)} 层  open ${row.openMs.toFixed(1)} ms  geometry ${row.editMs.toFixed(1)} ms  appearance ${row.styleMs.toFixed(1)} ms  undo ${row.undoMs.toFixed(1)} ms  save ${row.saveMs.toFixed(1)} ms  heap ${row.heapMb.toFixed(0)} MiB`);}
if(check){
  const limits={openMs:8000,editMs:2500,styleMs:300,undoMs:1500,saveMs:2500};
  const failures=rows.flatMap(row=>Object.entries(limits).filter(([key,limit])=>row[key as keyof typeof limits]>limit).map(([key,limit])=>`${row.layers} 层 ${key}=${row[key as keyof typeof limits].toFixed(0)}ms > ${limit}ms`));
  if(failures.length){console.error('性能基线超出阈值：\n'+failures.join('\n'));process.exitCode=1;}
  else console.log('性能基线在阈值内');
}
