import test from 'node:test';import assert from 'node:assert/strict';import {DecodedImages,PreviewImageURLs} from '../src/decoded-images';

test('SVG previews own independent, reusable URLs after canvas decode and eviction',async()=>{
 const original=globalThis.Image;
 globalThis.Image=class {naturalWidth=10;naturalHeight=10;src='';async decode(){}} as unknown as typeof Image;
 const canvas=new DecodedImages(async id=>new Blob([id],{type:'image/png'}));
 const a=new PreviewImageURLs(),b=new PreviewImageURLs();
 try{
  const img=await canvas.load('photo');
  await assert.rejects(fetch(img.src));
  const first=a.source(img),second=b.source(img);
  assert.notEqual(first,second);
  assert.equal(a.source(img),first);
  canvas.retain(new Set());
  assert.equal(await (await fetch(first)).text(),'photo');
  a.dispose();
  await assert.rejects(fetch(first));
  assert.equal(await (await fetch(second)).text(),'photo');
  const reopened=a.source(img);
  assert.notEqual(first,reopened);
  const commit=a.beginSnapshot();
  const other=a.source(await canvas.load('new'));
  const commitLater=a.beginSnapshot();
  const newest=a.source(img);
  commit();
  assert.equal(await (await fetch(other)).text(),'new');
  commitLater();
  await assert.rejects(fetch(other));
  assert.equal(await (await fetch(newest)).text(),'photo');
  a.dispose();
  await assert.rejects(fetch(reopened));
  b.dispose();
  await assert.rejects(fetch(second));
 }finally{a.dispose();b.dispose();canvas.dispose();globalThis.Image=original;}
});
test('decoded LRU evicts cold entries by bytes, deduplicates pending and rejects disposed loads',async()=>{
 const original=globalThis.Image;let decodes=0;class FakeImage{naturalWidth=10;naturalHeight=10;src='';async decode(){decodes++;}}
 globalThis.Image=FakeImage as unknown as typeof Image;
 try{let fetches=0;const cache=new DecodedImages(async()=>{fetches++;return new Blob(['image'],{type:'image/png'});},800);await Promise.all([cache.load('a'),cache.load('a')]);assert.equal(fetches,1);await cache.load('b');await cache.load('a');await cache.load('c');assert.equal(cache.stats.bytes,800);await cache.load('b');assert.equal(fetches,4);assert.equal(decodes,4);cache.retain(new Set(['b']));assert.equal(cache.stats.entries,1);cache.dispose();assert.equal(cache.stats.bytes,0);await assert.rejects(cache.load('b'));}finally{globalThis.Image=original;}
});
test('retired image requests never repopulate the LRU or delete a newer load',async()=>{
 const original=globalThis.Image;
 globalThis.Image=class {naturalWidth=10;naturalHeight=10;src='';async decode(){}} as unknown as typeof Image;
 const release:(()=>void)[]=[];
 const cache=new DecodedImages(async()=>{await new Promise<void>(done=>release.push(done));return new Blob(['test'],{type:'image/png'});});
 try{
  const stale=cache.load('photo');cache.retain(new Set());
  const current=cache.load('photo');release[0]();await stale;
  assert.equal(cache.stats.entries,0);assert.equal(cache.stats.pending,1);
  release[1]();assert.equal(await current,await cache.load('photo'));
  assert.equal(cache.stats.entries,1);
 }finally{cache.dispose();globalThis.Image=original;}
});
