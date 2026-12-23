import test from 'node:test';
import assert from 'node:assert/strict';
import {imageQueue} from '../src/image-queue';
test('image queue bounds concurrent decoding, drops stale work, and recovers after failures',async()=>{
 const started:string[]=[],finish:(()=>void)[]=[];const image={} as HTMLImageElement;
 const queue=imageQueue(async id=>{started.push(id);await new Promise<void>(resolve=>finish.push(resolve));if(id==='bad')throw Error('decode');return image;},2);
 let valid=true;const a=queue.load('a',()=>true),b=queue.load('bad',()=>true).catch(()=>undefined),stale=queue.load('stale',()=>valid),c=queue.load('c',()=>true);valid=false;
 await new Promise(setImmediate);assert.deepEqual(started,['a','bad']);finish.shift()!();finish.shift()!();await a;await b;await new Promise(setImmediate);
 assert.deepEqual(started,['a','bad','c']);assert.equal(await stale,undefined);finish.shift()!();assert.equal(await c,image);queue.close();assert.equal(await queue.load('closed',()=>true),undefined);
});
test('repeated layer images share a queue slot and closing releases all waiting callers immediately',async()=>{
 const active:string[]=[],image={} as HTMLImageElement;
 const finish:(()=>void)[]=[];
 const q=imageQueue(async id=>{active.push(id);await new Promise<void>(resolve=>finish.push(resolve));return image;},2);
 let live=true;
 const old=q.load('same',()=>live),other=q.load('same',()=>true),next=q.load('next',()=>true),pending=q.load('last',()=>true);
 await new Promise(setImmediate);
 assert.deepEqual(active,['same','next']);live=false;
 finish[0]();assert.equal(await other,image);assert.equal(await old,undefined);
 q.close();assert.equal(await next,undefined);assert.equal(await pending,undefined);
 for(const end of finish)end();
});
