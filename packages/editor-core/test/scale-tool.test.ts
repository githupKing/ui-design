import test from 'node:test';
import assert from 'node:assert/strict';
import {DocumentStore,DesignerCommands,makeNode} from '../src';

function setup(){const store=new DocumentStore({schemaVersion:3,pages:[{id:'p',name:'Page',children:[]}],nodes:{},styles:{}}),c=new DesignerCommands(store);return {store,c};}

test('K rescale scales a container, its children and text metrics as one undo step',()=>{
 const {store,c}=setup(),frame=makeNode('frame','p',{x:10,y:20,width:100,height:50}),child=makeNode('rect',frame.id,{x:10,y:5,width:20,height:10}),label=makeNode('text',frame.id,{x:40,y:5,width:60,height:20});
 label.text={...label.text!,fontSize:14};c.add(frame);c.add(child);c.add(label);
 const before=store.getSnapshot();
 c.scaleGeometry([{id:frame.id,x:10,y:20,scale:2}]);
 const d=store.getSnapshot(),f=d.nodes[frame.id],k=d.nodes[child.id],t=d.nodes[label.id];
 assert.equal(f.width,200);assert.equal(f.height,100);
 assert.equal(k.x,20);assert.equal(k.y,10);assert.equal(k.width,40);assert.equal(k.height,20);
 assert.equal(t.x,80);assert.equal(t.width,120);assert.equal(t.text!.fontSize,28);
 store.undo();assert.deepEqual(store.getSnapshot(),before);
});

test('rescaling refuses a child whose position is controlled by auto layout',()=>{
 const {store,c}=setup(),frame=makeNode('frame','p',{x:0,y:0,width:200,height:100}),child=makeNode('rect',frame.id,{x:10,y:10,width:40,height:20});
 frame.layout={mode:'horizontal',gap:8,padding:[8,8,8,8],align:'start',widthMode:'fixed',heightMode:'fixed'};
 c.add(frame);c.add(child);
 const before=store.getSnapshot();
 assert.throws(()=>c.scaleGeometry([{id:child.id,x:10,y:10,scale:2}]),/自动布局/);
 assert.deepEqual(store.getSnapshot(),before);
});
