import test from 'node:test';
import assert from 'node:assert/strict';
import {assertDocument} from '@design/document';
import {DocumentStore,DesignerCommands,makeNode,defaultLayoutItem} from '../src';
function setup(wrap=false){
 const store=new DocumentStore({schemaVersion:3,pages:[{id:'page',name:'Page',children:[]}],nodes:{},styles:{}}),c=new DesignerCommands(store);
 const frame=makeNode('frame','page',{width:wrap?220:500,height:180});frame.layout={...frame.layout!,mode:'horizontal',padding:[10,10,10,10],gap:10,wrap};c.add(frame);
 const ids=Array.from({length:4},(_,i)=>{const n=makeNode('rect',frame.id,{width:90,height:40});n.name='Card '+i;c.add(n);return n.id;});return {store,c,frame,ids};
}
test('manual resize fixes the edited fill/hug axis and undo restores responsive sizing',()=>{
 const {store,c,frame,ids}=setup();c.patch([ids[0]],{layoutItem:{...defaultLayoutItem(),widthMode:'fill'}});const before=store.getSnapshot();
 c.patch([ids[0]],{width:120});let doc=store.getSnapshot();assert.equal(doc.nodes[ids[0]].width,120);assert.equal(doc.nodes[ids[0]].layoutItem?.widthMode,'fixed');
 store.undo();assert.deepEqual(store.getSnapshot(),before);store.redo();assert.equal(store.getSnapshot().nodes[ids[0]].width,120);
 c.patch([frame.id],{layout:{...frame.layout!,widthMode:'hug'}});c.geometry([{id:frame.id,x:frame.x,y:frame.y,width:600,height:180}]);
 doc=store.getSnapshot();assert.equal(doc.nodes[frame.id].width,600);assert.equal(doc.nodes[frame.id].layout?.widthMode,'fixed');assertDocument(doc);
});
test('arrow movement reorders auto-layout siblings once, skips hidden items and preserves block order',()=>{
 const {store,c,frame,ids}=setup();c.toggle(ids[2],'visible');const before=store.getSnapshot();
 c.nudge([ids[0],ids[1]],10,0);let doc=store.getSnapshot();assert.deepEqual(doc.nodes[frame.id].children.filter(id=>doc.nodes[id].visible),[ids[3],ids[0],ids[1]]);
 store.undo();assert.deepEqual(store.getSnapshot(),before);c.nudge([ids[0]],0,10);assert.equal(store.getSnapshot(),before);
 c.patch([frame.id],{rotation:90});c.nudge([ids[0]],0,1);doc=store.getSnapshot();assert.deepEqual(doc.nodes[frame.id].children.filter(id=>doc.nodes[id].visible),[ids[1],ids[0],ids[3]]);
});
test('dragging auto-layout children reorders linear and wrapped rows without storing free positions',()=>{
 for(const wrap of [false,true]){const {store,c,frame,ids}=setup(wrap),before=store.getSnapshot();
  c.geometry([{id:ids[0],x:wrap?130:430,y:wrap?70:10}]);const doc=store.getSnapshot();assert.deepEqual(doc.nodes[frame.id].children,[ids[1],ids[2],ids[3],ids[0]]);
  assert.equal(doc.nodes[ids[0]].x,wrap?110:310);assert.equal(doc.nodes[ids[0]].y,wrap?60:10);assertDocument(doc);
  store.undo();assert.deepEqual(store.getSnapshot(),before);
 }
});
test('resized nested instances retain explicit size and still receive main changes and reset',()=>{
 const {store,c,frame}=setup();const main=makeNode('frame','page',{width:120,height:60});main.name='Button';c.add(main);const label=makeNode('text',main.id,{width:80});c.add(label);c.createComponent([main.id]);
 const outer=makeNode('frame','page',{width:300,height:100});c.add(outer);c.createComponent([outer.id]);const nested=c.insertInstance(main.id,outer.id),copy=c.insertInstance(outer.id,frame.id);
 const mapped=store.getSnapshot().nodes[copy].instance!.mapping[nested];
 c.patch([copy],{layoutItem:{...defaultLayoutItem(),widthMode:'fill'}});c.patch([copy],{width:250});
 c.patch([mapped],{width:160});c.patch([main.id],{paint:{...main.paint,fill:'#FF0000FF'},width:140});
 let doc=store.getSnapshot();assert.equal(doc.nodes[copy].width,250);assert.equal(doc.nodes[mapped].width,160);assert.equal(doc.nodes[mapped].paint.fill,'#FF0000FF');assertDocument(doc);
 c.resetInstance(copy);doc=store.getSnapshot();assert.equal(doc.nodes[mapped].width,140);assertDocument(doc);
});
test('stretch-controlled size and locked or inherited instance structure reject edits atomically',()=>{
 const {store,c,frame,ids}=setup();c.patch([frame.id],{layout:{...frame.layout!,align:'stretch'}});let before=store.getSnapshot();
 assert.throws(()=>c.patch([ids[0]],{height:25}),/拉伸/);assert.equal(store.getSnapshot(),before);
 c.toggle(ids[0],'locked');before=store.getSnapshot();assert.throws(()=>c.nudge([ids[0]],1,0),/解锁/);assert.equal(store.getSnapshot(),before);
 c.toggle(ids[0],'locked');c.createComponent([frame.id]);const instance=c.insertInstance(frame.id,'page'),copy=store.getSnapshot().nodes[instance].instance!.mapping[ids[0]];before=store.getSnapshot();
 assert.throws(()=>c.nudge([copy],1,0),/内部结构/);assert.equal(store.getSnapshot(),before);
});
test('moving a hug frame without changing size keeps its responsive rules',()=>{
 const {store,c,frame}=setup();c.patch([frame.id],{layout:{...frame.layout!,widthMode:'hug',heightMode:'hug'}});const current=store.getSnapshot().nodes[frame.id];
 c.geometry([{id:frame.id,x:50,y:70,width:current.width,height:current.height,rotation:30}]);const updated=store.getSnapshot().nodes[frame.id];assert.equal(updated.layout?.widthMode,'hug');assert.equal(updated.layout?.heightMode,'hug');assert.equal(updated.x,50);assert.equal(updated.rotation,30);
});
test('rotation keeps bound dimensions, while an actual resize only unbinds the edited dimension',()=>{
 const {store,c,ids}=setup();c.setVariable('width_var',{name:'Width',type:'number',values:{默认:90}});c.bindVariable([ids[0]],'width','width_var');
 let n=store.getSnapshot().nodes[ids[0]];c.geometry([{id:n.id,x:n.x,y:n.y,width:n.width,height:n.height,rotation:20}]);assert.equal(store.getSnapshot().nodes[n.id].variableBindings?.width,'width_var');
 n=store.getSnapshot().nodes[n.id];c.geometry([{id:n.id,x:n.x,y:n.y,width:120,height:n.height,rotation:20}]);assert.equal(store.getSnapshot().nodes[n.id].variableBindings?.width,undefined);assert.equal(store.getSnapshot().nodes[n.id].width,120);
});
test('vertical wrapped drops preserve block order and round-trip through undo',()=>{
 const {store,c,frame,ids}=setup();c.patch([frame.id],{height:110,layout:{...frame.layout!,mode:'vertical',wrap:true}});const before=store.getSnapshot();
 c.geometry([{id:ids[0],x:125,y:75},{id:ids[1],x:125,y:125}]);const doc=store.getSnapshot();assert.deepEqual(doc.nodes[frame.id].children,[ids[2],ids[3],ids[0],ids[1]]);assertDocument(doc);store.undo();assert.deepEqual(store.getSnapshot(),before);
});
