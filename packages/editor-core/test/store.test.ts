import test from 'node:test';
import assert from 'node:assert/strict';
import { createSampleDocument } from '@design/document';
import { DocumentStore, DesignerCommands, ResourceScope, makeNode } from '../src';
test('commits undo atomically, reject invalid state and expose no viewer commands', () => {
  const store = new DocumentStore(createSampleDocument());
  const before = store.getSnapshot();
  store.updateGeometry('rect_button', { x: 80, width: 200 });
  assert.equal(store.getSnapshot().nodes.rect_button.x, 80);
  store.undo(); assert.deepEqual(store.getSnapshot(), before);
  store.redo(); assert.equal(store.getSnapshot().nodes.rect_button.width, 200);
  assert.throws(() => store.updateGeometry('rect_button', { width: -1 }));
  assert.equal(store.getSnapshot().nodes.rect_button.width, 200);
  assert.equal('execute' in store.asReadonly(), false);
  assert.equal(Object.isFrozen(store.getSnapshot().nodes.rect_button), true);
});
test('resource scope aborts pending work and releases owned resources once', () => {
  const scope = new ResourceScope(); const signal = scope.request(); let disposed = 0;
  scope.own(() => disposed++); scope.dispose(); scope.dispose();
  assert.equal(signal.aborted, true); assert.equal(disposed, 1);
});
test('editor fast path can skip per-edit schema validation and validate explicitly', () => {
  const store = new DocumentStore(createSampleDocument(), { validateEdits: false });
  store.execute(draft => { draft.nodes.rect_button.width = -1; });
  assert.equal(store.getSnapshot().nodes.rect_button.width, -1);
  assert.throws(() => store.validateNow());
});
test('appearance-only edits share untouched frozen nodes and undo restores the prior snapshot', () => {
  const store = new DocumentStore({schemaVersion:3,pages:[{id:'p',name:'Page',children:[]}],nodes:{},styles:{}}), commands = new DesignerCommands(store);
  const a = makeNode('rect','p',{x:10,y:10,width:20,height:20}), b = makeNode('rect','p',{x:40,y:10,width:20,height:20});
  commands.add(a); commands.add(b);
  const before = store.getSnapshot();
  commands.patch([a.id],{opacity:.5});
  const after = store.getSnapshot();
  assert.notEqual(after.nodes[a.id],before.nodes[a.id]);
  assert.equal(after.nodes[b.id],before.nodes[b.id]);
  assert.equal(after.nodes[a.id].opacity,.5);
  assert.equal(Object.isFrozen(after.nodes[a.id]),true);
  assert.equal(Object.isFrozen(after.nodes[b.id]),true);
  assert.equal(Object.isFrozen(after.nodes),true);
  store.undo();
  assert.equal(store.getSnapshot(),before);
});

test('an appearance-only no-op does not create an undo entry', () => {
  const a = makeNode('rect','p',{width:20,height:20});
  const store = new DocumentStore({schemaVersion:3,pages:[{id:'p',name:'Page',children:[a.id]}],nodes:{[a.id]:a},styles:{}}), commands = new DesignerCommands(store);
  const before = store.getSnapshot();
  commands.patch([a.id],{opacity:1});
  assert.equal(store.getSnapshot(),before);
  assert.equal(store.canUndo,false);
});

test('free-layout leaf geometry stays local even when unrelated layout features exist',()=>{
 const store=new DocumentStore({schemaVersion:3,pages:[{id:'p',name:'Page',children:[]}],nodes:{},styles:{}}),commands=new DesignerCommands(store);
 const layout=makeNode('frame','p',{x:0,y:0,width:300,height:300});layout.layout={mode:'vertical',gap:8,padding:[8,8,8,8],align:'start',widthMode:'fixed',heightMode:'fixed'};
 const child=makeNode('rect',layout.id,{x:0,y:0,width:100,height:40});
 commands.add(layout);commands.add(child);
 const a=makeNode('rect','p',{x:10,y:400,width:20,height:20}),b=makeNode('rect','p',{x:40,y:400,width:20,height:20});
 commands.add(a);commands.add(b);
 const before=store.getSnapshot();
 commands.patch([a.id],{x:25});
 const after=store.getSnapshot();
 assert.equal(after.nodes[a.id].x,25);
 assert.equal(after.nodes[b.id],before.nodes[b.id]);
 assert.equal(after.nodes[layout.id],before.nodes[layout.id]);
 store.undo();assert.equal(store.getSnapshot(),before);
 commands.patch([child.id],{rotation:10});
 assert.notEqual(store.getSnapshot().nodes[b.id],before.nodes[b.id]);
});

test('free-layout containers move locally but resizing with children stays full',()=>{
 const store=new DocumentStore({schemaVersion:3,pages:[{id:'p',name:'Page',children:[]}],nodes:{},styles:{}}),commands=new DesignerCommands(store);
 const layout=makeNode('frame','p',{x:0,y:0,width:300,height:300});layout.layout={mode:'vertical',gap:8,padding:[8,8,8,8],align:'start',widthMode:'fixed',heightMode:'fixed'};
 const child=makeNode('rect',layout.id,{x:0,y:0,width:100,height:40});commands.add(layout);commands.add(child);
 const group=makeNode('group','p',{x:10,y:400,width:60,height:60}),inside=makeNode('rect',group.id,{x:0,y:0,width:60,height:60});
 commands.add(group);commands.add(inside);
 const empty=makeNode('frame','p',{x:100,y:400,width:50,height:50});commands.add(empty);
 const before=store.getSnapshot();
 commands.patch([group.id],{x:20});
 const afterGroup=store.getSnapshot();
 assert.equal(afterGroup.nodes[layout.id],before.nodes[layout.id]);
 assert.equal(afterGroup.nodes[empty.id],before.nodes[empty.id]);
 commands.patch([empty.id],{width:70});
 assert.equal(store.getSnapshot().nodes[layout.id],before.nodes[layout.id]);
 assert.equal(store.getSnapshot().nodes[group.id],afterGroup.nodes[group.id]);
 const afterEmpty=store.getSnapshot();
 commands.patch([group.id],{width:80});
 assert.notEqual(store.getSnapshot().nodes[layout.id],afterEmpty.nodes[layout.id]);
});

test('free-layout frame resize is local when descendants need no constraints or layout',()=>{
 const store=new DocumentStore({schemaVersion:3,pages:[{id:'p',name:'Page',children:[]}],nodes:{},styles:{}}),commands=new DesignerCommands(store);
 const layout=makeNode('frame','p',{x:0,y:0,width:300,height:300});layout.layout={mode:'vertical',gap:8,padding:[8,8,8,8],align:'start',widthMode:'fixed',heightMode:'fixed'};
 const child=makeNode('rect',layout.id,{x:0,y:0,width:100,height:40});commands.add(layout);commands.add(child);
 const frame=makeNode('frame','p',{x:400,y:0,width:200,height:200}),inside=makeNode('rect',frame.id,{x:10,y:10,width:80,height:30});
 commands.add(frame);commands.add(inside);
 const before=store.getSnapshot();
 commands.patch([frame.id],{width:260});
 assert.equal(store.getSnapshot().nodes[layout.id],before.nodes[layout.id]);
 assert.equal(store.getSnapshot().nodes[inside.id],before.nodes[inside.id]);
 // A constrained child must fall back to the full pass.
 const constrained=makeNode('rect',frame.id,{x:20,y:20,width:40,height:20});constrained.constraints={horizontal:'end',vertical:'start'};
 commands.add(constrained);
 const after=store.getSnapshot();
 commands.patch([frame.id],{width:300});
 assert.notEqual(store.getSnapshot().nodes[layout.id],after.nodes[layout.id]);
});

test('patching grouped auto-sized text matches full layout and keeps untouched snapshots immutable',()=>{
  const empty={schemaVersion:3 as const,pages:[{id:'page',name:'Page',children:[]}],nodes:{},styles:{}};
  const measure=(text:ReturnType<typeof makeNode>)=>text.text!.content.length*12;
  const seed=new DocumentStore(empty),cmd=new DesignerCommands(seed,()=>20,measure);
  const board=makeNode('frame','page'),group=makeNode('group',board.id),label=makeNode('text',group.id);
  const sibling=makeNode('rect',group.id,{x:180,y:14,width:25,height:30});
  label.textAutoWidth=true;
  cmd.add(board);
  // Form a valid group atomically so validation never sees an empty group.
  seed.execute(d=>{
    d.nodes[board.id].children.push(group.id);d.nodes[group.id]={...group,children:[label.id,sibling.id]};
    d.nodes[label.id]=label;d.nodes[sibling.id]=sibling;
  });
  const slow=new DocumentStore(seed.getSnapshot()),full=new DesignerCommands(slow,()=>20,measure);
  const before=seed.getSnapshot(),text={...label.text!,content:'新的标题'};
  cmd.patch([label.id],{x:-12,y:9,text});
  full.commit(d=>Object.assign(d.nodes[label.id],{x:-12,y:9,text}));
  const after=seed.getSnapshot();
  assert.deepEqual(after,slow.getSnapshot());
  assert.equal(after.nodes[board.id],before.nodes[board.id]);
  assert.equal(after.nodes[label.id].width,48);
  assert.ok(Object.isFrozen(after.nodes[label.id].text));
  seed.execute(()=>{});assert.equal(seed.getSnapshot(),after);
  seed.undo();assert.equal(seed.getSnapshot(),before);
  seed.redo();assert.equal(seed.getSnapshot(),after);
  assert.throws(()=>cmd.patch([label.id],{opacity:2}));
  assert.equal(seed.getSnapshot(),after);
});
