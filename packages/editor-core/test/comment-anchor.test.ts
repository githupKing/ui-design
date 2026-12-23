import test from 'node:test';
import assert from 'node:assert/strict';
import type {DesignDocument} from '@design/document';
import {commentPosition,makeNode} from '../src';
test('comment anchors follow nested rotations and cross-page moves, retaining a deleted layer fallback',()=>{
  const parent=makeNode('frame','page_one',{x:100,y:50}),child=makeNode('rect',parent.id,{x:20,y:30,width:40,height:20});parent.rotation=90;parent.children=[child.id];
  const doc:DesignDocument={schemaVersion:3,pages:[{id:'page_one',name:'One',children:[parent.id]},{id:'page_two',name:'Two',children:[]}],nodes:{[parent.id]:parent,[child.id]:child},styles:{}};
  const anchor={pageId:'page_one',nodeId:child.id,x:8,y:9},position=commentPosition(doc,anchor);
  assert.ok(Math.abs(position.x-70)<1e-8);assert.ok(Math.abs(position.y-110)<1e-8);
  parent.parentId='page_two';assert.equal(commentPosition(doc,anchor).pageId,'page_two');
  delete doc.nodes[child.id];assert.deepEqual(commentPosition(doc,anchor),anchor);
  assert.deepEqual(commentPosition(doc,{...anchor,nodeId:''}),{...anchor,nodeId:''});
});
