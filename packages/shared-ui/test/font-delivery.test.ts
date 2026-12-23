import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {fileFontLoader} from '../src/team-fonts';
import {bundledFontFailed} from '../../editor-core/src/fonts';
import {makeNode} from '../../editor-core/src';
import {bundledFamilies,type DesignDocument} from '@design/document';

test('a failed team face is visible even with a locally installed namesake, retries once, then releases on close',async()=>{
 const bytes=Buffer.from('test font');
 const face={id:'regular',family:'Arial',style:'normal',weight:400,size:bytes.length,archived:false,
  sha256:createHash('sha256').update(bytes).digest('hex')};
 const text=makeNode('text','page');
 text.text!.fontFamily=face.family;
 const doc:DesignDocument={schemaVersion:3,pages:[{id:'page',name:'P',children:[text.id]}],nodes:{[text.id]:text},styles:{}};
 const faces=new Set<unknown>();
 const previous=['document','FontFace'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)] as const);
 let requests=0;
 try{
  Object.defineProperty(globalThis,'document',{configurable:true,value:{fonts:faces}});
  Object.defineProperty(globalThis,'FontFace',{configurable:true,value:class {async load(){return this;}}});
  const api={request:async(path:string)=>{
    if(path==='/font-media/example')return {items:[face]};
    assert.equal(path,'/font-media/example/regular');
    requests++;
    return {data:bytes.toString('base64'),sha256:requests===1?'wrong':face.sha256};
  }} as Parameters<typeof fileFontLoader>[0];
  const loader=fileFontLoader(api,'example',()=>new AbortController().signal);
  try{
   await loader.prepare(doc);
   assert.deepEqual(loader.families(),[face.family]);
   assert.equal(loader.failed(face.family),true);
   assert.equal(faces.size,0);
   await loader.prepare(doc);
   assert.equal(requests,1);
   await Promise.all([loader.ensure(face.family),loader.ensure(face.family)]);
   assert.equal(loader.failed(face.family),false);
   assert.equal(requests,2);
   assert.equal(faces.size,1);
  }finally{loader.dispose();}
  assert.equal(faces.size,0);
  faces.add({family:bundledFamilies[0],status:'loaded'});
  faces.add({family:JSON.stringify(bundledFamilies[0]),status:'error'});
  assert.equal(bundledFontFailed(bundledFamilies[0]),true);
  assert.equal(bundledFontFailed(bundledFamilies[1]),false);
 }finally{
  for(const [key,old] of previous){
   if(old)Object.defineProperty(globalThis,key,old);
   else Reflect.deleteProperty(globalThis,key);
  }
 }
});
