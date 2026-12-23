import test from 'node:test';
import assert from 'node:assert/strict';
import {assertDocument,editTextContent,formatTextRange,gradientGeometry,type DesignDocument,type Fill} from '@design/document';
import {DesignerCommands,DocumentStore,makeNode,defaultLayoutItem,nodeBounds} from '../src';
function setup(){const scene:DesignDocument={schemaVersion:3,pages:[{id:'page_test',name:'Test',children:[]}],nodes:{},styles:{}};const store=new DocumentStore(scene);return {store,c:new DesignerCommands(store)};}
test('v3 appearance is validated while legacy versions cannot silently accept new effects',()=>{
  const {store,c}=setup(),n=makeNode('rect','page_test');c.add(n);const fill:Fill={type:'linear',angle:0,center:[.5,.5],radius:.5,visible:true,stops:[{offset:0,color:'#FF0000FF'},{offset:1,color:'#0000FFFF'}]};c.patch([n.id],{paint:{...n.paint,fills:[fill],effects:[{type:'shadow',x:3,y:4,blur:5,color:'#00000080',visible:true}]}});
  const doc=structuredClone(store.getSnapshot());assertDocument(doc);assert.throws(()=>assertDocument({...doc,schemaVersion:2}));
  (doc.nodes[n.id].paint.fills![0] as Exclude<Fill,{type:'solid'}>).stops.reverse();assert.throws(()=>assertDocument(doc));
  const geometry=gradientGeometry(fill,200,100);assert.deepEqual(geometry.start,{x:0,y:50});assert.deepEqual(geometry.end,{x:200,y:50});
});
test('rich text preserves styled suffixes and emoji boundaries across insertions and deletions',()=>{
  const n=makeNode('text','page_test');n.text!.content='A😀BC';n.text!.runs=formatTextRange(n.text!,3,5,{color:'#FF0000FF',fontWeight:700});
  assert.throws(()=>formatTextRange(n.text!,1,2,{italic:true}));
  const inserted=editTextContent(n.text!,'ZA😀BC');assert.deepEqual(inserted.runs,[{start:4,end:6,style:{color:'#FF0000FF',fontWeight:700}}]);
  const deleted=editTextContent(inserted,'ZABC');assert.deepEqual(deleted.runs,[{start:2,end:4,style:{color:'#FF0000FF',fontWeight:700}}]);
  const {store,c}=setup();c.add(n);const invalid=structuredClone(store.getSnapshot());invalid.nodes[n.id].text!.runs=[{start:2,end:4,style:{italic:true}}];assert.throws(()=>assertDocument(invalid));
});
test('fill distributes bounded remaining space by weight and resize is one undo operation',()=>{
  const {store,c}=setup(),f=makeNode('frame','page_test',{width:500,height:100});f.layout={...f.layout!,mode:'horizontal',padding:[0,0,0,0],gap:10};c.add(f);
  const fixed=makeNode('rect',f.id,{width:100,height:30}),a=makeNode('rect',f.id,{width:10,height:30}),b=makeNode('rect',f.id,{width:10,height:30});a.layoutItem={...defaultLayoutItem(),widthMode:'fill',maxWidth:80};b.layoutItem={...defaultLayoutItem(),widthMode:'fill',grow:2};c.add(fixed);c.add(a);c.add(b);
  let scene=store.getSnapshot();assert.equal(scene.nodes[a.id].width,80);assert.equal(scene.nodes[b.id].width,300);assert.equal(scene.nodes[b.id].x,200);
  c.patch([f.id],{width:600});assert.equal(store.getSnapshot().nodes[b.id].width,400);store.undo();assert.deepEqual(store.getSnapshot(),scene);
});
test('wrapping, hugging cross axis and rotated children use visible bounds',()=>{
  const {store,c}=setup(),f=makeNode('frame','page_test',{width:220,height:50});f.layout={...f.layout!,mode:'horizontal',padding:[10,10,10,10],gap:10,lineGap:20,wrap:true,heightMode:'hug'};c.add(f);
  const a=makeNode('rect',f.id,{width:90,height:30}),b=makeNode('rect',f.id,{width:90,height:30}),d=makeNode('rect',f.id,{width:90,height:30});c.add(a);c.add(b);c.add(d);
  assert.equal(store.getSnapshot().nodes[d.id].y,60);assert.equal(store.getSnapshot().nodes[f.id].height,100);
  c.patch([a.id],{rotation:90});const scene=store.getSnapshot(),bounds=nodeBounds(scene.nodes[a.id]);assert.ok(Math.abs(bounds.x-10)<.001);assert.ok(Math.abs(bounds.y-10)<.001);assertDocument(scene);
});
test('free-layout constraints propagate through nested frames and preserve explicit edits',()=>{
  const {store,c}=setup(),outer=makeNode('frame','page_test',{width:400,height:300});c.add(outer);const inner=makeNode('frame',outer.id,{x:20,y:20,width:360,height:260});inner.constraints={horizontal:'stretch',vertical:'stretch'};c.add(inner);
  const child=makeNode('rect',inner.id,{x:300,y:200,width:40,height:40});child.constraints={horizontal:'end',vertical:'end'};c.add(child);
  c.patch([outer.id],{width:500,height:400});const scene=store.getSnapshot();assert.equal(scene.nodes[inner.id].width,460);assert.equal(scene.nodes[child.id].x,400);assert.equal(scene.nodes[child.id].y,300);
  c.scale([outer.id],2);assert.equal(store.getSnapshot().nodes[child.id].x,800,'explicit scale must not apply constraints twice');
});
test('hug/fill circular sizing is rejected atomically',()=>{
  const {store,c}=setup(),f=makeNode('frame','page_test');f.layout={...f.layout!,mode:'horizontal',widthMode:'hug'};c.add(f);const child=makeNode('rect',f.id);c.add(child);const before=store.getSnapshot();
  assert.throws(()=>c.patch([child.id],{layoutItem:{...defaultLayoutItem(),widthMode:'fill'}}));assert.equal(store.getSnapshot(),before);
});
