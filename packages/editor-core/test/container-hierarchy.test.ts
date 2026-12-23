import test from 'node:test';
import assert from 'node:assert/strict';
import {DocumentStore,DesignerCommands,makeNode,worldMatrix,creationParent} from '../src';
import type {DesignDocument} from '@design/document';
function setup(){const doc:DesignDocument={schemaVersion:3,pages:[{id:'page',name:'页面',children:[]}],nodes:{},styles:{}};const store=new DocumentStore(doc);return {store,c:new DesignerCommands(store)};}
const close=(a:number[],b:number[])=>a.forEach((value,i)=>assert.ok(Math.abs(value-b[i])<1e-8));
test('rectangle background and text become children of a real container in one undo step',()=>{
 const {store,c}=setup(),screen=makeNode('frame','page',{x:200,y:150,width:390,height:844});screen.rotation=12;c.add(screen);
 const rect=makeNode('rect',screen.id,{x:20,y:20,width:340,height:120});rect.opacity=.5;rect.paint.effects=[{type:'blur',blur:4,visible:true}];c.add(rect);
 const text=makeNode('text',screen.id,{x:45,y:40,width:180,height:40});c.add(text);const outside=makeNode('rect',screen.id,{x:20,y:300,width:340,height:120});c.add(outside);
 const before=structuredClone(store.getSnapshot()),position=worldMatrix(before,text.id),background=worldMatrix(before,rect.id),id=c.containerFromRectangle(rect.id),doc=store.getSnapshot();
 assert.equal(doc.nodes[id].type,'frame');assert.deepEqual(doc.nodes[id].children,[rect.id,text.id]);assert.equal(doc.nodes[text.id].parentId,id);assert.deepEqual(doc.nodes[screen.id].children,[id,outside.id]);
 close(worldMatrix(doc,text.id),position);close(worldMatrix(doc,rect.id),background);assert.equal(doc.nodes[text.id].opacity,1);assert.equal(doc.nodes[id].opacity,1);assert.deepEqual(doc.nodes[rect.id].paint,before.nodes[rect.id].paint);
 c.patch([id],{x:40});assert.notDeepEqual(worldMatrix(store.getSnapshot(),text.id),position);store.undo();store.undo();assert.deepEqual(store.getSnapshot(),before);store.redo();assert.equal(store.getSnapshot().nodes[text.id].parentId,id);
});
test('adoption stops at an intervening or locked sibling and does not reorder unrelated layers',()=>{
 const {store,c}=setup(),rect=makeNode('rect','page',{width:300,height:200}),locked=makeNode('text','page',{x:20,y:20,width:100,height:40}),next=makeNode('text','page',{x:20,y:80,width:100,height:40});locked.locked=true;c.add(rect);c.add(locked);c.add(next);
 const id=c.containerFromRectangle(rect.id);assert.deepEqual(store.getSnapshot().nodes[id].children,[rect.id]);assert.deepEqual(store.getSnapshot().pages[0].children,[id,locked.id,next.id]);
 const before=store.getSnapshot();assert.throws(()=>c.containerFromRectangle(locked.id));assert.equal(store.getSnapshot(),before);
});
test('container creation nests into a hit frame, while drawing on the page ignores an old selection',()=>{
 const {store,c}=setup(),frame=makeNode('frame','page');c.add(frame);const text=makeNode('text',frame.id);c.add(text);let doc=store.getSnapshot();
 assert.equal(creationParent(doc,'page',[],frame.id),frame.id);assert.equal(creationParent(doc,'page',[frame.id],'page'),'page');assert.equal(creationParent(doc,'page',[text.id]),frame.id);
 const nested=makeNode('frame',creationParent(doc,'page',[],frame.id));c.add(nested);assert.equal(store.getSnapshot().nodes[nested.id].parentId,frame.id);
 c.toggle(frame.id,'locked');doc=store.getSnapshot();assert.equal(creationParent(doc,'page',[],frame.id),'page');
});
test('a wrapped background fills its container while outer resize constraints are preserved',()=>{
 const {store,c}=setup(),screen=makeNode('frame','page',{width:390,height:844});c.add(screen);
 const rect=makeNode('rect',screen.id,{x:20,y:20,width:350,height:100});rect.constraints={horizontal:'stretch',vertical:'start'};c.add(rect);
 const text=makeNode('text',screen.id,{x:35,y:40,width:200,height:40});c.add(text);
 const id=c.containerFromRectangle(rect.id);c.patch([screen.id],{width:490});let doc=store.getSnapshot();
 assert.equal(doc.nodes[id].width,450);assert.equal(doc.nodes[rect.id].width,450);assert.equal(doc.nodes[text.id].x,15);
 c.patch([id],{height:140});doc=store.getSnapshot();assert.equal(doc.nodes[rect.id].height,140);assert.equal(doc.nodes[text.id].y,20);
 store.undo();assert.equal(store.getSnapshot().nodes[rect.id].height,100);
});
