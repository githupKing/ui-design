import test from 'node:test';
import assert from 'node:assert/strict';
import {createSampleDocument,type DesignDocument} from '@design/document';
import {pageRoot} from '../src/viewport-plan';
import {changedSceneRoots,translationChanges} from '../src/translation-changes';
test('only leaf translation can reuse the canvas graph; style, clipping and structure changes force a rebuild',()=>{
 const before=createSampleDocument(),id=Object.values(before.nodes).find(n=>n.type==='rect'&&!n.children.length)!.id;
 const moved=structuredClone(before);moved.nodes[id].x+=10;assert.deepEqual(translationChanges(before,moved),[id]);
 const changes:((doc:DesignDocument)=>void)[]=[d=>{d.nodes[id].paint.fill='#FF0000FF';},d=>{d.nodes[id].width+=10;},d=>{d.nodes[id].visible=false;},d=>{d.nodes[id].rotation=10;},d=>{d.nodes[id].parentId='different';},d=>{d.pages[0].children.reverse();d.pages[0].name='changed';},d=>{const f=Object.values(d.nodes).find(n=>n.type==='frame')!;f.x+=1;},d=>{delete d.nodes[id];}];
 for(const mutate of changes){const after=structuredClone(moved);mutate(after);assert.equal(translationChanges(before,after),undefined);}
 assert.equal(translationChanges(before,before),undefined,'gesture cancellation must restore transient Konva geometry');
});

test('local repaint retains other artboards and invalidates both owners after reparenting',()=>{
 const before=createSampleDocument(),id=Object.values(before.nodes).find(n=>n.type==='rect'&&!n.children.length)!.id;
 const owner=pageRoot(before,id);
 before.nodes.other={...structuredClone(before.nodes[owner]),id:'other',children:[]};
 before.pages[0].children.push('other');
 const after=structuredClone(before);after.nodes[id].paint.fill='#AA5511FF';
 assert.deepEqual(changedSceneRoots(before,after),new Set([owner]));
 after.nodes[id].parentId='other';after.nodes.other.children=[id];
 assert.deepEqual(changedSceneRoots(before,after),new Set([owner,'other']));
 after.nodes.other.paint.effects=[{type:'backgroundBlur',visible:true,blur:8}];
 assert.equal(changedSceneRoots(before,after),undefined);
 assert.equal(changedSceneRoots(before,before),undefined);
});
