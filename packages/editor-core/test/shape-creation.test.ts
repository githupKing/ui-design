import test from 'node:test';
import assert from 'node:assert/strict';
import {drawnShapeGeometry,pixelDrawingPoint} from '../src/shape-creation';
import {DocumentStore,DesignerCommands,makeNode,worldMatrix,transformPoint,invert,nodeBounds} from '../src';

test('shape drawing uses whole local pixels in either direction, including negative coordinates and click defaults',()=>{
 for(const type of ['rect','ellipse','frame','line','text'] as const)for(const [a,b] of [[{x:10.2,y:15.7},{x:89.6,y:100.3}],[{x:22.7,y:80.6},{x:-43.4,y:-12.2}],[{x:.1,y:.2},{x:.3,y:.4}]]){
  const g=drawnShapeGeometry(type,a,b);for(const key of ['x','y','width','height'] as const)assert.ok(Number.isInteger(g[key]),`${type} ${key}`);
  assert.ok(g.width>=1);assert.ok(g.height>0||type==='line');
 }
 assert.deepEqual(drawnShapeGeometry('frame',{x:12.6,y:16.1},{x:12.6,y:16.1},true),{x:13,y:16,width:390,height:844,rotation:0});
 assert.equal(drawnShapeGeometry('line',{x:0,y:0},{x:-30,y:0}).rotation,-180);
});
test('drawing rounds in a rotated nested frame coordinate system without rounding the existing frame',()=>{
 const store=new DocumentStore({schemaVersion:3,pages:[{id:'p',name:'p',children:[]}],nodes:{},styles:{}}),c=new DesignerCommands(store),frame=makeNode('frame','p',{x:12.3,y:34.8});frame.rotation=31;c.add(frame);
 const before=store.getSnapshot(),m=worldMatrix(before,frame.id),p=transformPoint(m,{x:33.6,y:-12.2}),snapped=pixelDrawingPoint(before,frame.id,p),local=transformPoint(invert(m),snapped);
 assert.ok(Math.abs(local.x-34)<1e-9);assert.ok(Math.abs(local.y+12)<1e-9);assert.equal(store.getSnapshot(),before);
});
test('single selection aligns against its parent frame, preserves rotation and is undoable',()=>{
 const store=new DocumentStore({schemaVersion:3,pages:[{id:'p',name:'p',children:[]}],nodes:{},styles:{}}),c=new DesignerCommands(store),f=makeNode('frame','p',{width:400,height:300}),n=makeNode('rect',f.id,{x:90,y:70,width:70,height:30});n.rotation=25;c.add(f);c.add(n);const before=store.getSnapshot();
 c.align([n.id],'right');assert.ok(Math.abs(nodeBounds(store.getSnapshot().nodes[n.id]).x+nodeBounds(store.getSnapshot().nodes[n.id]).width-400)<1e-8);assert.equal(store.getSnapshot().nodes[n.id].rotation,25);
 store.undo();assert.deepEqual(store.getSnapshot(),before);assert.throws(()=>c.align([f.id],'left'),/父容器/);
});
test('replacing an image preserves layer geometry and identity, resets crop and undoes atomically',()=>{
 const store=new DocumentStore({schemaVersion:3,pages:[{id:'p',name:'p',children:[]}],nodes:{},styles:{}}),c=new DesignerCommands(store),n=makeNode('image','p',{x:30,y:40,width:300,height:200});n.assetId='11111111-1111-4111-8111-111111111111';n.imageFit='cover';n.imageCrop={x:.2,y:.2,width:.5,height:.5};n.rotation=15;c.add(n);const before=store.getSnapshot();
 c.replaceImage(n.id,'22222222-2222-4222-8222-222222222222');const after=store.getSnapshot().nodes[n.id];assert.equal(after.assetId,'22222222-2222-4222-8222-222222222222');assert.equal(after.imageCrop,undefined);assert.deepEqual([after.x,after.y,after.width,after.height,after.rotation],[30,40,300,200,15]);
 store.undo();assert.deepEqual(store.getSnapshot(),before);c.toggle(n.id,'locked');assert.throws(()=>c.replaceImage(n.id,'33333333-3333-4333-8333-333333333333'),/解锁/);
});
