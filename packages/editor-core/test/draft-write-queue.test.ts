import test from 'node:test';
import assert from 'node:assert/strict';
import {createSampleDocument} from '@design/document';
import {DraftWriteQueue} from '../src/draft-write-queue';
const scene=createSampleDocument();
const draft=(localSequence:number)=>({scene,localSequence,baseVersion:1,savedAt:''});

test('slow storage keeps one active write, drains the latest edit and waits for edits during leave',async()=>{
 let release!:()=>void;
 const writes:number[]=[];
 const q=new DraftWriteQueue(async d=>{
  writes.push(d.localSequence);
  if(d.localSequence===1)await new Promise<void>(resolve=>{release=resolve;});
 });
 const first=q.enqueue(()=>draft(1));
 await new Promise(resolve=>setTimeout(resolve,0));
 const leave=q.settled();
 const second=q.enqueue(()=>draft(2));
 for(let i=3;i<=10000;i++)assert.equal(q.enqueue(()=>draft(i)),second);
 assert.equal(q.busy,true);assert.deepEqual(writes,[1]);release();
 await Promise.all([first,leave]);assert.deepEqual(writes,[1,10000]);assert.equal(q.busy,false);
});
test('failure reaches every waiting caller, newest retry clears the failure',async()=>{
 const q=new DraftWriteQueue(async d=>{if(d.localSequence<3)throw Error('quota');});
 const a=q.enqueue(()=>draft(1)),b=q.enqueue(()=>draft(2));
 for(const task of [a,b,q.settled()])await assert.rejects(task,/保存失败/);
 assert.equal(q.failed,true);assert.equal(q.busy,false);
 await q.enqueue(()=>draft(3));await q.settled();assert.equal(q.failed,false);
});
