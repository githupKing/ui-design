import test from 'node:test';
import assert from 'node:assert/strict';
import {ImageCache} from '../src/image-cache';
import * as assetModule from '../../../apps/editor/src/assets';
import {makeNode,type DraftRepository} from '@design/editor-core';
import type {DesignDocument} from '@design/document';
const {LocalAssets}=(assetModule as unknown as {default?:typeof assetModule}).default||assetModule;

function mocks(){
 const image=globalThis.Image,reader=globalThis.FileReader;
 class FakeImage{naturalWidth=10;naturalHeight=10;src='';async decode(){}}
 class FakeReader{result='';onload?:()=>void;readAsDataURL(blob:Blob){void blob.arrayBuffer().then(value=>{this.result=`data:${blob.type};base64,${Buffer.from(value).toString('base64')}`;this.onload?.();});}}
 globalThis.Image=FakeImage as unknown as typeof Image;globalThis.FileReader=FakeReader as unknown as typeof FileReader;
 return ()=>{globalThis.Image=image;globalThis.FileReader=reader;};
}
const png=()=>new Blob([new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0])],{type:'image/png'});
test('canvas and multiple overview previews share one in-flight download per asset and account scope',async()=>{
 const restore=mocks();try{
  for(const kind of ['editor','viewer']){
   let calls=0;const stored=new Map<string,Blob>(),fetchBlob=async()=>{calls++;await new Promise(r=>setTimeout(r,10));return png();};
   const repo={getAsset:async(_scope:string,id:string)=>stored.get(id),putAsset:async(_scope:string,id:string,b:Blob)=>{stored.set(id,b);}} as unknown as DraftRepository;
   const cache=kind==='editor'?new LocalAssets(repo,'scope',{load:fetchBlob,upload:async()=>'',dispose:()=>{}}):new ImageCache(fetchBlob);
   const results=await Promise.all([cache.dataURL('a'),cache.dataURL('a'),cache.load('a')]);
   assert.equal(calls,1,kind+' duplicated the same network download');assert.equal(results[0],results[1]);cache.dispose();
  }
  let calls=0;const first=new ImageCache(async()=>{calls++;return png();}),second=new ImageCache(async()=>{calls++;return png();});
  await Promise.all([first.dataURL('same-id'),second.dataURL('same-id')]);assert.equal(calls,2);first.dispose();second.dispose();
 }finally{restore();}
});
test('failed shared image downloads can retry and closing an editor prevents late asset writes',async()=>{
 const restore=mocks();try{
  let calls=0;const cache=new ImageCache(async()=>{if(++calls===1)throw new Error('network');return png();});
  const failures=await Promise.allSettled([cache.dataURL('a'),cache.dataURL('a')]);assert.ok(failures.every(r=>r.status==='rejected'));assert.equal(calls,1);await cache.dataURL('a');assert.equal(calls,2);cache.dispose();
  let release!:(b:Blob)=>void,writes=0,started!:(v?:unknown)=>void;const ready=new Promise(r=>started=r);
  const repo={getAsset:async()=>undefined,putAsset:async()=>{writes++;}} as unknown as DraftRepository;
  const editor=new LocalAssets(repo,'scope',{load:()=>{started();return new Promise(r=>release=r);},upload:async()=>'',dispose:()=>{}});
  const pending=editor.dataURL('a');await ready;editor.dispose();release(png());await assert.rejects(pending);assert.equal(writes,0);
 }finally{restore();}
});
test('asset preparation shares unchanged layers, remaps all references once and keeps the draft intact',async()=>{
 let uploads=0;
 const repo={getAsset:async()=>png(),putAsset:async()=>{},linkAsset:async()=>{},assetLink:async()=>undefined} as unknown as DraftRepository;
 const editor=new LocalAssets(repo,'scope',{load:async()=>png(),upload:async()=>{uploads++;return 'published';},dispose:()=>{}},new Set(['known']));
 try{
   const items=['known','new','new'].map(assetId=>({...makeNode('image','page'),assetId}));
   const source:DesignDocument={schemaVersion:3,pages:[{id:'page',name:'Page',children:items.map(n=>n.id)}],styles:{},nodes:Object.fromEntries(items.map(n=>[n.id,n]))};
   const next=await editor.prepare(source);
   assert.equal(uploads,1);
   assert.deepEqual(items.map(n=>n.assetId),['known','new','new']);
   assert.deepEqual(items.map(n=>next.nodes[n.id].assetId),['known','published','published']);
   assert.equal(next.nodes[items[0].id],items[0]);
   assert.equal(await editor.prepare(next),next);
   assert.equal(uploads,1);
 }finally{editor.dispose();}
});
