import test from 'node:test';
import assert from 'node:assert/strict';
import {assertDocument,type DesignDocument} from '@design/document';
import {DocumentStore,DesignerCommands,makeNode,canvasDropParent,droppedTransform,worldMatrix,transformPoint} from '../src';

function setup(){const store=new DocumentStore({schemaVersion:3,pages:[{id:'p',name:'Page',children:[]}],nodes:{},styles:{}}),c=new DesignerCommands(store);return {store,c};}
function near(a:number[],b:number[]){a.forEach((v,i)=>assert.ok(Math.abs(v-b[i])<1e-7,`${v} != ${b[i]}`));}
function nearWithin(a:number[],b:number[],tolerance:number){a.forEach((v,i)=>assert.ok(Math.abs(v-b[i])<=tolerance+1e-9,`${v} != ${b[i]}`));}

test('ratio lock survives serialization, changes the other dimension and undoes both dimensions together',()=>{
 const {store,c}=setup(),a=makeNode('rect','p',{width:120,height:60}),b=makeNode('image','p',{width:60,height:120});b.assetId='00000000-0000-4000-8000-000000000001';b.imageFit='cover';c.add(a);c.add(b);c.patch([a.id,b.id],{constrainProportions:true});
 const locked=store.getSnapshot();assertDocument(JSON.parse(JSON.stringify(locked)));
 c.patch([a.id,b.id],{width:180});let d=store.getSnapshot();assert.equal(d.nodes[a.id].height,90);assert.equal(d.nodes[b.id].height,360);
 store.undo();assert.deepEqual(store.getSnapshot(),locked);c.patch([a.id],{height:90});assert.equal(store.getSnapshot().nodes[a.id].width,180);
 c.patch([a.id],{constrainProportions:false});c.patch([a.id],{width:200});assert.equal(store.getSnapshot().nodes[a.id].height,90);
 const invalid=structuredClone(store.getSnapshot()) as any;invalid.nodes[a.id].constrainProportions='true';assert.throws(()=>assertDocument(invalid));
});

test('instance ratio lock is a supported override and reset follows the main component',()=>{
 const {store,c}=setup(),main=makeNode('frame','p',{width:200,height:100});c.add(main);c.createComponent([main.id]);const copy=c.insertInstance(main.id,'p');
 c.patch([copy],{constrainProportions:true});c.patch([copy],{width:300});let d=store.getSnapshot();assert.equal(d.nodes[copy].height,150);assert.ok(d.nodes[copy].instance!.overrides[main.id].includes('constrainProportions'));
 c.resetInstance(copy);d=store.getSnapshot();assert.equal(d.nodes[copy].constrainProportions,undefined);assert.equal(d.nodes[copy].width,200);assert.equal(d.nodes[copy].height,100);
});

test('dragging into and out of a rotated frame preserves world position and rotation with one undo',()=>{
 const {store,c}=setup(),frame=makeNode('frame','p',{x:300,y:150,width:300,height:200}),n=makeNode('rect','p',{x:30,y:50,width:80,height:40});frame.rotation=35;n.rotation=-15;c.add(frame);c.add(n);
 const before=store.getSnapshot(),update={id:n.id,x:340,y:220},expected=droppedTransform(before,update,'p');c.drag([update],{parentId:frame.id});let d=store.getSnapshot();near(worldMatrix(d,n.id),expected);assert.equal(d.nodes[n.id].parentId,frame.id);assert.ok(!d.pages[0].children.includes(n.id));
 store.undo();assert.deepEqual(store.getSnapshot(),before);store.redo();d=store.getSnapshot();const local={id:n.id,x:d.nodes[n.id].x+400,y:d.nodes[n.id].y+20},world=droppedTransform(d,local,'p');c.drag([local],{parentId:'p'});const dropped=store.getSnapshot().nodes[n.id];assert.equal(dropped.parentId,'p');
 // The destination is the page's pixel grid, so local coordinates snap to whole
 // pixels; exact world placement may shift by less than half a design pixel.
 assert.ok(Number.isInteger(dropped.x)&&Number.isInteger(dropped.y));nearWithin(worldMatrix(store.getSnapshot(),n.id),world,.5);
});

test('drag copy keeps its original subtree and remaps masks in one transaction',()=>{
 const {store,c}=setup(),frame=makeNode('frame','p',{width:300,height:200});c.add(frame);const a=makeNode('rect',frame.id),b=makeNode('rect',frame.id,{x:30,y:20});c.add(a);c.add(b);const masked=c.createMask([a.id,b.id]);
 const before=store.getSnapshot(),root=before.nodes[masked],copy=c.drag([{id:masked,x:root.x+320,y:root.y}],{duplicate:true,parentId:'p'})[0],after=store.getSnapshot();
 assert.deepEqual(after.nodes[masked],before.nodes[masked]);assert.equal(after.nodes[copy].parentId,'p');assert.notEqual(after.nodes[copy].mask!.sourceId,root.mask!.sourceId);assert.ok(after.nodes[copy].children.includes(after.nodes[copy].mask!.sourceId));
 assertDocument(after);store.undo();assert.deepEqual(store.getSnapshot(),before);store.redo();assert.deepEqual(store.getSnapshot(),after);
});

test('copied instances retain independent overrides and still follow their main component',()=>{
 const {store,c}=setup(),main=makeNode('frame','p',{width:150,height:100});c.add(main);const label=makeNode('text',main.id);c.add(label);c.createComponent([main.id]);const instance=c.insertInstance(main.id,'p');c.patch([instance],{width:200,constrainProportions:true});
 const copy=c.drag([{id:instance,x:500,y:100}],{duplicate:true})[0];c.patch([main.id],{paint:{...main.paint,fill:'#FF0000FF'}});
 const d=store.getSnapshot();assert.equal(d.nodes[copy].instance!.componentId,main.id);assert.equal(d.nodes[copy].width,200);assert.equal(d.nodes[copy].constrainProportions,true);assert.equal(d.nodes[copy].paint.fill,'#FF0000FF');assert.notEqual(d.nodes[copy].children[0],d.nodes[instance].children[0]);
});

test('drag copies retain variable bindings and locked children and remap links between copied boards',()=>{
 const {store,c}=setup(),a=makeNode('frame','p',{width:250,height:150}),b=makeNode('frame','p',{x:300,width:250,height:150});c.add(a);c.add(b);
 const child=makeNode('rect',a.id,{width:100,height:60});c.add(child);c.setVariable('brand',{name:'品牌',type:'color',values:{默认:'#FF0000FF'}});c.bindVariable([child.id],'fill','brand');c.toggle(child.id,'locked');
 c.interactions(a.id,[{trigger:'click',delay:1000,action:'navigate',targetId:b.id,transition:'instant',duration:0}]);
 const before=store.getSnapshot(),[one,two]=c.drag([{id:a.id,x:0,y:250},{id:b.id,x:300,y:250}],{duplicate:true,parentId:'p'}),after=store.getSnapshot(),copyChild=after.nodes[after.nodes[one].children[0]];
 assert.equal(after.nodes[one].interactions![0].targetId,two);assert.equal(copyChild.variableBindings?.fill,'brand');assert.equal(copyChild.locked,true);assert.deepEqual(after.nodes[a.id],before.nodes[a.id]);
 c.setVariable('brand',{name:'品牌',type:'color',values:{默认:'#00FF00FF'}});assert.equal(store.getSnapshot().nodes[copyChild.id].paint.fill,'#00FF00FF');assert.equal(store.getSnapshot().nodes[child.id].paint.fill,'#00FF00FF');
 store.undo();store.undo();assert.deepEqual(store.getSnapshot(),before);
});

test('moving a child inside its containing frame retains a normal group until it crosses the frame boundary',()=>{
 const {store,c}=setup(),frame=makeNode('frame','p',{width:300,height:200}),a=makeNode('rect',frame.id,{width:60,height:60}),b=makeNode('rect',frame.id,{x:80,width:60,height:60});c.add(frame);c.add(a);c.add(b);const group=c.group([a.id,b.id]),doc=store.getSnapshot();
 assert.equal(canvasDropParent(doc,'p',[a.id],{x:100,y:50}),undefined);
 assert.equal(canvasDropParent(doc,'p',[a.id],{x:400,y:50}),'p');
 c.drag([{id:a.id,x:10,y:10}],{});assert.equal(store.getSnapshot().nodes[a.id].parentId,group);
});

test('moving or copying into an automatic frame uses the pointer order and undoes atomically',()=>{
 for(const duplicate of [false,true]){const {store,c}=setup(),frame=makeNode('frame','p',{width:500,height:150}),outside=makeNode('rect','p',{x:600,width:70,height:60});frame.layout={...frame.layout!,mode:'horizontal',gap:10,padding:[10,10,10,10]};c.add(frame);const a=makeNode('rect',frame.id,{width:100,height:60}),b=makeNode('rect',frame.id,{width:100,height:60});c.add(a);c.add(b);c.add(outside);
  const before=store.getSnapshot(),id=c.drag([{id:outside.id,x:100,y:10}],{parentId:frame.id,duplicate})[0],d=store.getSnapshot();assert.deepEqual(d.nodes[frame.id].children,[a.id,id,b.id]);assert.equal(d.nodes[id].x,120);if(duplicate)assert.deepEqual(d.nodes[outside.id],before.nodes[outside.id]);store.undo();assert.deepEqual(store.getSnapshot(),before);
 }
});

test('locked targets, cycles and instance structure changes leave the document intact',()=>{
 const {store,c}=setup(),outer=makeNode('frame','p'),inner=makeNode('frame',outer.id),a=makeNode('rect','p');c.add(outer);c.add(inner);c.add(a);
 let before=store.getSnapshot();assert.throws(()=>c.drag([{id:outer.id,x:0,y:0}],{parentId:inner.id}),/自己的子/);assert.equal(store.getSnapshot(),before);
 c.toggle(outer.id,'locked');before=store.getSnapshot();assert.throws(()=>c.drag([{id:a.id,x:0,y:0}],{duplicate:true,parentId:inner.id}),/锁定/);assert.equal(store.getSnapshot(),before);c.toggle(outer.id,'locked');
 c.createComponent([outer.id]);const copy=c.insertInstance(outer.id,'p'),child=store.getSnapshot().nodes[copy].children[0];before=store.getSnapshot();
 assert.throws(()=>c.drag([{id:a.id,x:0,y:0}],{parentId:copy}),/分离实例/);assert.throws(()=>c.drag([{id:child,x:0,y:0}],{duplicate:true}),/内部结构/);assert.equal(store.getSnapshot(),before);
});

test('canvas drop finds nested rotated frames and respects clipping, locks, instances and selected descendants',()=>{
 const {store,c}=setup(),frame=makeNode('frame','p',{x:300,y:100,width:400,height:400}),inner=makeNode('frame',frame.id,{x:50,y:50,width:100,height:100}),n=makeNode('rect','p');frame.rotation=25;c.add(frame);c.add(inner);c.add(n);
 const point=(doc:DesignDocument,id:string)=>transformPoint(worldMatrix(doc,id),{x:40,y:40});let d=store.getSnapshot();assert.equal(canvasDropParent(d,'p',[n.id],point(d,inner.id)),inner.id);assert.equal(canvasDropParent(d,'p',[frame.id],point(d,inner.id)),'p');
 c.toggle(inner.id,'locked');d=store.getSnapshot();assert.equal(canvasDropParent(d,'p',[n.id],point(d,inner.id)),frame.id);c.toggle(inner.id,'locked');c.patch([inner.id],{x:450});d=store.getSnapshot();assert.equal(canvasDropParent(d,'p',[n.id],point(d,inner.id)),'p');
 c.patch([frame.id],{clipContent:false});d=store.getSnapshot();assert.equal(canvasDropParent(d,'p',[n.id],point(d,inner.id)),inner.id);
 c.createComponent([inner.id]);const instance=c.insertInstance(inner.id,'p');d=store.getSnapshot();assert.notEqual(canvasDropParent(d,'p',[n.id],point(d,instance)),instance);
});
