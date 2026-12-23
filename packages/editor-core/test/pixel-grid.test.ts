import test from 'node:test';
import assert from 'node:assert/strict';
import {DocumentStore,DesignerCommands,makeNode,pixelAlignedPoint,pixelAlignedPose} from '../src';

function setup(){const store=new DocumentStore({schemaVersion:3,pages:[{id:'page',name:'Page',children:[]}],nodes:{},styles:{}}),c=new DesignerCommands(store);return {store,c};}
function near(actual:number,expected:number){assert.ok(Math.abs(actual-expected)<1e-7,`${actual} != ${expected}`);}

test('dragging on an axis-aligned page snaps the dropped layer to whole design pixels',()=>{
 const {store,c}=setup(),n=makeNode('rect','page',{x:10.4,y:20.6,width:80,height:40});c.add(n);
 c.drag([{id:n.id,x:120.4,y:80.6}],{});
 const dropped=store.getSnapshot().nodes[n.id];
 assert.deepEqual([dropped.x,dropped.y],[120,81]);
});

test('dragging into an axis-aligned frame snaps local coordinates without losing the reparent',()=>{
 const {store,c}=setup(),frame=makeNode('frame','page',{x:300,y:150,width:300,height:200}),n=makeNode('rect','page',{x:10.4,y:20.6,width:80,height:40});
 c.add(frame);c.add(n);
 c.drag([{id:n.id,x:330.4,y:170.6}],{parentId:frame.id});
 const dropped=store.getSnapshot().nodes[n.id];
 assert.equal(dropped.parentId,frame.id);
 assert.deepEqual([dropped.x,dropped.y],[30,21]);
});

test('a rotated or skewed container keeps exact sub-pixel placement instead of guessing a grid',()=>{
 const {store,c}=setup(),frame=makeNode('frame','page',{x:300,y:150,width:300,height:200}),n=makeNode('rect',frame.id,{x:10.4,y:20.6,width:80,height:40});
 frame.rotation=35;c.add(frame);c.add(n);
 const before=store.getSnapshot();
 assert.deepEqual(pixelAlignedPoint(before,frame.id,{x:10.4,y:20.6}),{x:10.4,y:20.6});
 c.drag([{id:n.id,x:11.4,y:21.6}],{});
 const dropped=store.getSnapshot().nodes[n.id];
 near(dropped.x,11.4);near(dropped.y,21.6);
});

test('a quarter-turned container still snaps because its axes remain on the pixel grid',()=>{
 const {store,c}=setup(),frame=makeNode('frame','page',{x:300,y:150,width:300,height:200}),n=makeNode('rect',frame.id,{x:10.4,y:20.6,width:80,height:40});
 frame.rotation=90;c.add(frame);c.add(n);
 c.drag([{id:n.id,x:11.4,y:21.6}],{});
 const dropped=store.getSnapshot().nodes[n.id];
 assert.deepEqual([dropped.x,dropped.y],[11,22]);
});

test('resize poses snap x/y/width/height while preserving rotation and line semantics',()=>{
 const {store,c}=setup(),rect=makeNode('rect','page',{x:10,y:20,width:100,height:40}),line=makeNode('line','page',{x:0,y:0,width:100,height:0});
 c.add(rect);c.add(line);
 const doc=store.getSnapshot();
 const pose=pixelAlignedPose(doc,rect.id,{x:10.6,y:20.4,width:100.5,height:40.4,rotation:15});
 assert.deepEqual([pose.x,pose.y,pose.width,pose.height,pose.rotation],[11,20,101,40,15]);
 const straight=pixelAlignedPose(doc,line.id,{x:10.6,y:20.4,width:100.6,height:2.4,rotation:0});
 assert.deepEqual([straight.x,straight.y,straight.width,straight.height],[11,20,101,0]);
});

test('resize poses inside a rotated container stay exact',()=>{
 const {store,c}=setup(),frame=makeNode('frame','page',{x:300,y:150,width:300,height:200}),n=makeNode('rect',frame.id,{x:10,y:20,width:100,height:40});
 frame.rotation=35;c.add(frame);c.add(n);
 const doc=store.getSnapshot(),pose={x:10.6,y:20.4,width:100.5,height:40.4};
 assert.deepEqual(pixelAlignedPose(doc,n.id,pose),pose);
});
