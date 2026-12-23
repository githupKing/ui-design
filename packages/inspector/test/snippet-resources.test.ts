import test from 'node:test';
import assert from 'node:assert/strict';
import {makeNode} from '@design/editor-core';
import type {DesignDocument} from '@design/document';
import {generateCode} from '../src';

test('snippet paths are portable, unique per source and de-duplicated by identity',()=>{
 const root=makeNode('frame','page');
 const images=['photo','photo','PHOTO','../shot','con'].map(assetId=>({...makeNode('image',root.id),assetId}));
 const vector={...makeNode('rect',root.id),id:'photo'};
 vector.paint.effects=[{type:'blur',blur:1,visible:true}];
 const children=[...images,vector];root.children=children.map(n=>n.id);
 const doc:DesignDocument={schemaVersion:3,pages:[{id:'page',name:'Page',children:[root.id]}],nodes:Object.fromEntries([root,...children].map(n=>[n.id,n])),styles:{}};
 for(const platform of ['React','Flutter'] as const){
  const {code,assets}=generateCode(doc,root.id,platform);
  const paths=assets.map(a=>a.path);
  assert.equal(paths.length,platform==='Flutter'?5:4);
  assert.equal(new Set(paths.map(p=>p.toLowerCase())).size,paths.length);
  assert.equal(code.split('assets/photo.png').length-1,2);
  assert.ok(paths.every(p=>/^assets\/[\w-]+\.png$/.test(p)&&code.includes(p)));
  assert.ok(!paths.includes('assets/con.png'));
  assert.equal(assets[0].source,'image');
  if(platform==='Flutter')assert.equal(assets.at(-1)?.source,'layer');
 }
});
