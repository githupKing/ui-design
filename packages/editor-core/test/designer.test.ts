import test from 'node:test';
import assert from 'node:assert/strict';
import { assertDocument, type DesignDocument } from '@design/document';
import { DesignerCommands, DocumentStore, makeNode, marqueeSelection, nodeBounds, transformPoint, worldMatrix } from '../src';
import { designerSample } from '../src/sample';
function setup(){const doc:DesignDocument={schemaVersion:1,pages:[{id:'page_test',name:'Test',children:[]}],nodes:{},styles:{}};const store=new DocumentStore(doc);return {store,c:new DesignerCommands(store)};}
const close=(a:number[],b:number[])=>a.forEach((n,i)=>assert.ok(Math.abs(n-b[i])<.00001,`${n} != ${b[i]}`));
test('keyboard nudges follow canvas axes across rotated ancestors, once per selected subtree',()=>{
 const {store,c}=setup(),a=makeNode('frame','page_test',{x:200,y:100}),b=makeNode('frame',a.id,{x:50,y:40}),rect=makeNode('rect',b.id,{x:20,y:30});
 a.rotation=30;b.rotation=60;c.add(a);c.add(b);c.add(rect);
 const original=store.getSnapshot(),before=worldMatrix(original,rect.id);c.nudge([rect.id],10,0);
 const after=worldMatrix(store.getSnapshot(),rect.id);close(after,[...before.slice(0,4),before[4]+10,before[5]]);
 store.undo();assert.deepEqual(store.getSnapshot(),original);store.redo();close(worldMatrix(store.getSnapshot(),rect.id),after);
 const local=store.getSnapshot().nodes[rect.id];c.nudge([a.id,rect.id],0,1);
 close([store.getSnapshot().nodes[rect.id].x,store.getSnapshot().nodes[rect.id].y],[local.x,local.y]);
 const shifted=worldMatrix(store.getSnapshot(),rect.id);close([shifted[4],shifted[5]],[after[4],after[5]+1]);
 c.toggle(a.id,'locked');const locked=store.getSnapshot();assert.throws(()=>c.nudge([rect.id],1,0));assert.equal(store.getSnapshot(),locked);
});
test('designer starter scene conforms to the shared schema',()=>assertDocument(designerSample()));
test('grouping, rotating and ungrouping preserves world coordinates with one undo step',()=>{
  const {store,c}=setup(),a=makeNode('rect','page_test',{x:80,y:40,width:100,height:60}),b=makeNode('ellipse','page_test',{x:250,y:160,width:80,height:80});a.rotation=20;c.add(a);c.add(b);
  const before=worldMatrix(store.getSnapshot(),a.id),group=c.group([a.id,b.id]);close(worldMatrix(store.getSnapshot(),a.id),before);
  c.patch([group],{rotation:37});const rotated=worldMatrix(store.getSnapshot(),a.id);c.ungroup([group]);close(worldMatrix(store.getSnapshot(),a.id),rotated);assert.equal(store.getSnapshot().nodes[a.id].rotation,57);
  store.undo();assert.ok(store.getSnapshot().nodes[group]);store.redo();assert.equal(store.getSnapshot().nodes[group],undefined);
});
test('reparenting between rotated frames preserves world geometry and rejects cycles atomically',()=>{
  const {store,c}=setup(),a=makeNode('frame','page_test',{x:100,y:200}),b=makeNode('frame','page_test',{x:400,y:80});a.rotation=30;b.rotation=-15;c.add(a);c.add(b);const child=makeNode('rect',a.id,{x:20,y:15});c.add(child);
  const before=worldMatrix(store.getSnapshot(),child.id);c.reparent([child.id],b.id);close(worldMatrix(store.getSnapshot(),child.id),before);
  c.reparent([a.id],b.id);const state=store.getSnapshot();assert.throws(()=>c.reparent([b.id],a.id));assert.equal(store.getSnapshot(),state);
});
test('locked ancestors block edit, duplicate IDs are remapped and delete removes subtrees',()=>{
  const {store,c}=setup(),frame=makeNode('frame','page_test');c.add(frame);const rect=makeNode('rect',frame.id);c.add(rect);c.toggle(frame.id,'locked');assert.throws(()=>c.patch([rect.id],{x:50}));assert.throws(()=>c.remove([rect.id]));c.toggle(frame.id,'locked');
  const [copy]=c.duplicate([frame.id,rect.id]);assert.notEqual(copy,frame.id);const copied=store.getSnapshot().nodes[copy];assert.notEqual(copied.children[0],rect.id);assert.equal(store.getSnapshot().nodes[copied.children[0]].parentId,copy);
  c.remove([copy]);assert.equal(store.getSnapshot().nodes[copied.children[0]],undefined);store.undo();assert.ok(store.getSnapshot().nodes[copied.children[0]]);
});
test('auto layout, padding, hug size, child changes and undo are one transaction',()=>{
  const {store,c}=setup(),f=makeNode('frame','page_test'),a=makeNode('rect',f.id,{width:80,height:40}),b=makeNode('rect',f.id,{width:120,height:70});c.add(f);c.add(a);c.add(b);
  c.patch([f.id],{layout:{...f.layout!,mode:'horizontal',gap:10,padding:[10,20,30,40],widthMode:'hug',heightMode:'hug'}});
  let doc=store.getSnapshot();assert.equal(doc.nodes[f.id].width,270);assert.equal(doc.nodes[f.id].height,110);assert.equal(doc.nodes[b.id].x,130);
  c.patch([a.id],{width:100});assert.equal(store.getSnapshot().nodes[b.id].x,150);store.undo();assert.equal(store.getSnapshot().nodes[b.id].x,130);
  c.patch([a.id],{rotation:20});assert.equal(store.getSnapshot().nodes[a.id].rotation,20);assert.ok(store.getSnapshot().nodes[f.id].height>0);assertDocument(store.getSnapshot());
});
test('alignment and equal gaps use rotated bounds; page delete remains undoable',()=>{
  const {store,c}=setup(),ids=[0,150,400].map(x=>{const n=makeNode('rect','page_test',{x,y:x/2,width:50,height:40});c.add(n);return n.id;});
  c.align(ids,'top');assert.ok(ids.every(id=>store.getSnapshot().nodes[id].y===0));c.distribute(ids,'x');assert.equal(store.getSnapshot().nodes[ids[1]].x,200);
  const page=c.addPage();c.reparent(ids,page);c.removePage(page);assert.equal(Object.keys(store.getSnapshot().nodes).length,0);store.undo();assert.equal(store.getSnapshot().pages.length,2);assertDocument(store.getSnapshot());
});
test('layer tree drops preserve paint order, world geometry, and one-step undo',()=>{
  const {store,c}=setup();const ids=[20,90,150,220].map(x=>{const n=makeNode('rect','page_test',{x,y:10,width:20,height:20});c.add(n);return n.id;});
  c.dropLayers([ids[0]],ids[2],'before');assert.deepEqual(store.getSnapshot().pages[0].children,[ids[1],ids[2],ids[0],ids[3]]);
  store.undo();assert.deepEqual(store.getSnapshot().pages[0].children,ids);
  c.dropLayers([ids[2],ids[0]],ids[3],'after');assert.deepEqual(store.getSnapshot().pages[0].children,[ids[1],ids[0],ids[2],ids[3]]);
  const frame=makeNode('frame','page_test',{x:350,y:200});frame.rotation=35;c.add(frame);
  const before=worldMatrix(store.getSnapshot(),ids[0]);c.dropLayers([ids[0]],frame.id,'inside');close(worldMatrix(store.getSnapshot(),ids[0]),before);
  const state=store.getSnapshot();assert.throws(()=>c.dropLayers([frame.id],ids[0],'after'));assert.equal(store.getSnapshot(),state);
  c.toggle(frame.id,'locked');assert.throws(()=>c.dropLayers([ids[1]],frame.id,'inside'));assert.throws(()=>c.dropLayers([ids[0]],ids[2],'before'));
});
test('reordering auto layout children recalculates positions and rolls back together',()=>{
  const {store,c}=setup(),f=makeNode('frame','page_test');c.add(f);
  const a=makeNode('rect',f.id,{width:30,height:20}),b=makeNode('rect',f.id,{width:70,height:20});c.add(a);c.add(b);
  c.patch([f.id],{layout:{...f.layout!,mode:'horizontal'}});const before=store.getSnapshot();
  c.dropLayers([b.id],a.id,'after');assert.deepEqual(store.getSnapshot().nodes[f.id].children,[b.id,a.id]);assert.equal(store.getSnapshot().nodes[a.id].x,110);
  store.undo();assert.deepEqual(store.getSnapshot(),before);
});
test('uniform multi-scale includes descendants, typography and layout across rotated parents',()=>{
  const {store,c}=setup(),a=makeNode('frame','page_test',{x:70,y:100}),b=makeNode('frame','page_test',{x:500,y:300});a.rotation=25;b.rotation=-40;c.add(a);c.add(b);
  const rect=makeNode('rect',a.id,{x:20,y:30,width:60,height:40}),text=makeNode('text',b.id,{x:10,y:15,width:180,height:34});c.add(rect);c.add(text);
  const initial=store.getSnapshot(),point=transformPoint(worldMatrix(initial,text.id),{x:0,y:0});
  const boxes=[rect.id,text.id].map(id=>nodeBounds(initial.nodes[id],worldMatrix(initial,id))),origin={x:Math.min(...boxes.map(b=>b.x)),y:Math.min(...boxes.map(b=>b.y))};
  c.scale([rect.id,text.id],2);const scaled=store.getSnapshot(),after=transformPoint(worldMatrix(scaled,text.id),{x:0,y:0});
  close([after.x,after.y],[origin.x+(point.x-origin.x)*2,origin.y+(point.y-origin.y)*2]);assert.equal(scaled.nodes[text.id].text!.fontSize,48);assert.equal(scaled.nodes[rect.id].width,120);
  store.undo();assert.deepEqual(store.getSnapshot(),initial);
  c.scale([a.id,b.id],.5);assert.equal(store.getSnapshot().nodes[rect.id].width,30);assert.equal(store.getSnapshot().nodes[a.id].layout!.padding[0],12);
  c.patch([a.id],{layout:{...a.layout!,mode:'horizontal'}});const protectedState=store.getSnapshot();assert.throws(()=>c.scale([rect.id,text.id],2));assert.equal(store.getSnapshot(),protectedState);
});
test('nested marquee selects visible clipped content without selecting both parent and child',()=>{
  const {store,c}=setup(),frame=makeNode('frame','page_test',{x:100,y:100,width:300,height:300});c.add(frame);
  const child=makeNode('rect',frame.id,{x:20,y:20,width:40,height:40}),outside=makeNode('rect',frame.id,{x:400,y:20,width:30,height:30}),hidden=makeNode('rect',frame.id,{x:22,y:22,width:10,height:10});hidden.visible=false;
  c.add(child);c.add(outside);c.add(hidden);
  assert.deepEqual(marqueeSelection(store.getSnapshot(),'page_test',{x:110,y:110,width:60,height:60}),[child.id]);
  assert.deepEqual(marqueeSelection(store.getSnapshot(),'page_test',{x:490,y:110,width:60,height:60}),[]);
  assert.deepEqual(marqueeSelection(store.getSnapshot(),'page_test',{x:90,y:90,width:320,height:320}),[frame.id]);
  c.patch([frame.id],{rotation:45});const doc=store.getSnapshot(),b=nodeBounds(doc.nodes[child.id],worldMatrix(doc,child.id));
  assert.deepEqual(marqueeSelection(doc,'page_test',{x:b.x-1,y:b.y-1,width:b.width+2,height:b.height+2}),[child.id]);
  c.toggle(frame.id,'locked');assert.deepEqual(marqueeSelection(store.getSnapshot(),'page_test',{x:-1000,y:-1000,width:3000,height:3000}),[]);
});
test('text auto height and hugging parent resize in the same edit; old fixed text stays fixed',()=>{
  const {store}=setup(),c=new DesignerCommands(store,n=>n.text!.content.split('\n').length*n.text!.lineHeight);
  const frame=makeNode('frame','page_test');c.add(frame);const text=makeNode('text',frame.id,{height:200});c.add(text);
  c.patch([frame.id],{layout:{...frame.layout!,mode:'vertical',heightMode:'hug'}});const initial=store.getSnapshot();assert.equal(initial.nodes[text.id].height,34);
  c.patch([text.id],{text:{...text.text!,content:'第一行\n第二行\n第三行'}});assert.equal(store.getSnapshot().nodes[text.id].height,102);assert.equal(store.getSnapshot().nodes[frame.id].height,150);
  store.undo();assert.deepEqual(store.getSnapshot(),initial);
  c.patch([text.id],{textAutoHeight:false,height:90});c.patch([text.id],{text:{...text.text!,content:'甲\n乙'}});assert.equal(store.getSnapshot().nodes[text.id].height,90);
  const old=structuredClone(store.getSnapshot());delete old.nodes[text.id].textAutoHeight;assertDocument(old);
  const invalid=structuredClone(old);invalid.nodes[frame.id].textAutoHeight=true;assert.throws(()=>assertDocument(invalid));
});
