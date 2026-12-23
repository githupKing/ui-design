import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {clipboardId,clipboardText,saveClipboard,getClipboard,latestClipboard,readyClipboard,clearClipboard,CLIPBOARD_TTL,CLIPBOARD_LIMIT,type ClipboardEntry} from '../src/shared-clipboard';
const entry=(owner:string,extra:Partial<ClipboardEntry>={}):ClipboardEntry=>({id:crypto.randomUUID(),owner,sourceScope:'source',createdAt:Date.now(),status:'ready',kind:'layers',data:new Blob(['snapshot']),roots:['a'],dependencies:[],...extra});
test('a second editor reads durable bytes, and another account cannot read its token or latest entry',async()=>{
 const record=entry('a');await saveClipboard(record);const text=clipboardText(record.id),id=clipboardId(text)!;assert.equal(id,record.id);assert.equal(await (await readyClipboard('a',id)).data!.text(),'snapshot');assert.equal(await getClipboard('b',id),undefined);assert.equal(await latestClipboard('b'),undefined);assert.equal(clipboardId('random copied text'),undefined);assert.equal(clipboardId(text+'extra'),undefined);await clearClipboard('a');assert.equal(await getClipboard('a',id),undefined);
});
test('pending copy never exposes partial data and ready state wakes a paste in another tab',async()=>{
 const record=entry('pending',{status:'pending',data:undefined});await saveClipboard(record);const pending=readyClipboard(record.owner,record.id);await saveClipboard({...record,status:'ready',data:new Blob(['complete'])});assert.equal(await (await pending).data!.text(),'complete');await clearClipboard(record.owner);
});
test('resource copy failures are explicit and do not replace a successful recent copy',async()=>{
 const good=entry('failed',{createdAt:Date.now()-10}),bad=entry('failed',{status:'failed',data:undefined,error:'图片读取失败'});await saveClipboard(good);await saveClipboard(bad);await assert.rejects(readyClipboard('failed',bad.id),/图片读取失败/);assert.equal((await latestClipboard('failed'))?.id,good.id);await clearClipboard('failed');
});
test('expiry, retention and account logout keep clipboard storage bounded and isolated',async()=>{
 const old=entry('limit',{createdAt:Date.now()-CLIPBOARD_TTL-1});await saveClipboard(old);assert.equal(await getClipboard('limit',old.id),undefined);
 const other=entry('other');await saveClipboard(other);const copies:ClipboardEntry[]=[];for(let i=0;i<11;i++){const next=entry('limit',{createdAt:Date.now()+i});copies.push(next);await saveClipboard(next);}assert.equal(await getClipboard('limit',copies[0].id),undefined);assert.equal((await latestClipboard('limit'))?.id,copies[10].id);await clearClipboard('limit');assert.equal(await latestClipboard('limit'),undefined);assert.ok(await getClipboard('other',other.id));await clearClipboard('other');
});
test('properties are separated from layer recent history and oversized records are rejected',async()=>{
 const layers=entry('props'),properties=entry('props',{kind:'properties',data:undefined,properties:{opacity:.5}});await saveClipboard(layers);await saveClipboard(properties);assert.equal((await latestClipboard('props'))?.id,layers.id);assert.equal((await latestClipboard('props','properties'))?.id,properties.id);
 await assert.rejects(saveClipboard(entry('props',{data:new Blob([new Uint8Array(CLIPBOARD_LIMIT+1)])})),/50 MB/);await clearClipboard('props');
});
