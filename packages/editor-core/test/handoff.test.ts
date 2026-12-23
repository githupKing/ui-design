import test from 'node:test';
import assert from 'node:assert/strict';
import {assertDocument,applyChanges,diffScene,type DesignDocument} from '@design/document';
import {DocumentStore,DesignerCommands,makeNode} from '../src';
import {handoffIndex,selectionContainers,matchesDevelopment} from '../src/handoff';
import {packNativeFile,unpackNativeFile} from '../src/native-file';
function fixture(){
 const a=makeNode('frame','page_a'),b=makeNode('group',a.id),text=makeNode('text',b.id),image=makeNode('image','page_b');image.assetId='00000000-0000-4000-8000-000000000001';image.imageFit='cover';a.children=[b.id];b.children=[text.id];
 const doc:DesignDocument={schemaVersion:3,pages:[{id:'page_a',name:'移动端',children:[a.id]},{id:'page_b',name:'桌面端',children:[image.id]}],nodes:Object.fromEntries([a,b,text,image].map(n=>[n.id,n])),styles:{}};
 const store=new DocumentStore(doc);return {a,b,text,image,doc,store,commands:new DesignerCommands(store)};
}
test('handoff status survives independent remote geometry, JSON, undo, clear and redo',()=>{
 const {a,doc,store,commands}=fixture();commands.developmentStatus([a.id],'ready');const remote=structuredClone(doc);remote.nodes[a.id].x=400;
 const merged=applyChanges(remote,diffScene(doc,store.getSnapshot()));assertDocument(merged);assert.equal(merged.nodes[a.id].x,400);assert.equal(merged.nodes[a.id].developmentStatus,'ready');
 commands.developmentStatus([a.id],'done');store.undo();assert.equal(store.getSnapshot().nodes[a.id].developmentStatus,'ready');store.redo();commands.developmentStatus([a.id]);assert.ok(!('developmentStatus' in store.getSnapshot().nodes[a.id]));store.undo();assert.equal(JSON.parse(JSON.stringify(store.getSnapshot())).nodes[a.id].developmentStatus,'done');
});
test('only unlocked containers accept valid states; instances keep local handoff state across component updates',()=>{
 const {a,b,text,store,commands}=fixture();assert.throws(()=>commands.developmentStatus([text.id],'ready'));assert.throws(()=>commands.developmentStatus([a.id],'unexpected' as never));commands.toggle(a.id,'locked');assert.throws(()=>commands.developmentStatus([b.id],'done'));commands.toggle(a.id,'locked');
 commands.createComponent([a.id]);commands.developmentStatus([a.id],'done');const instance=commands.insertInstance(a.id,'page_a');assert.equal(store.getSnapshot().nodes[instance].developmentStatus,undefined);commands.developmentStatus([instance],'in_progress');commands.patch([a.id],{name:'新的组件名称'});assert.equal(store.getSnapshot().nodes[instance].developmentStatus,'in_progress');
 assert.deepEqual(selectionContainers(store.getSnapshot(),[text.id,b.id]),[b.id]);
});
test('resource index covers all pages and saved slices, deduplicates configured images and handles ancestor visibility/status',()=>{
 const {a,b,image,store,commands}=fixture();commands.developmentStatus([a.id],'ready');commands.exportSettings([b.id],[{scale:2,suffix:'@2x',format:'PNG'}]);const slice=commands.createSlice('page_b',{x:0,y:0,width:50,height:40});commands.exportSettings([image.id],[{scale:1,suffix:'',format:'SVG'}]);
 let index=handoffIndex(store.getSnapshot());assert.equal(index.resources.length,3);assert.deepEqual(index.resources.map(r=>r.pageId),['page_a','page_b','page_b']);assert.equal(index.resources[0].status,'ready');assert.equal(index.resources[1].source,'configured');assert.equal(index.resources[2].sliceId,slice);
 commands.toggle(a.id,'visible');index=handoffIndex(store.getSnapshot());assert.equal(index.resources[0].hidden,true);assert.equal(index.resources[1].hidden,false);assert.equal(matchesDevelopment(undefined,'none'),true);assert.equal(matchesDevelopment('ready','marked'),true);
});
test('native source export preserves development status and resource presets',async()=>{
 const {a,store,commands,image}=fixture();commands.remove([image.id]);commands.developmentStatus([a.id],'ready');commands.exportSettings([a.id],[{scale:3,suffix:'@3x',format:'PNG'}]);
 const blob=await packNativeFile(store.getSnapshot(),'研发交付',[]),restored=unpackNativeFile(new Uint8Array(await blob.arrayBuffer()));assert.equal(restored.scene.nodes[a.id].developmentStatus,'ready');assert.equal(restored.scene.nodes[a.id].exportSettings?.[0].scale,3);
});

test('icon discovery is read only, respects saved and image presets, and emits a single job group per icon',()=>{
 const {store,commands:c,a}=fixture(),icon=makeNode('group',a.id,{width:24,height:24}),leaf=makeNode('path',a.id,{width:24,height:24});
 icon.name='icon_like';c.add(icon);
 for(let k=0;k<2;k++)c.add(makeNode('path',icon.id,{width:12,height:12,x:k*12}));
 c.add(leaf);c.add(makeNode('path',a.id,{width:400,height:300}));c.add(makeNode('rect',a.id,{width:24,height:24}));
 c.exportSettings([a.id],[{format:'PNG',scale:3,suffix:'@3x'}]);
 const d=store.getSnapshot(),before=structuredClone(d),index=handoffIndex(d),icons=index.resources.filter(r=>r.source==='icon');
 assert.deepEqual(icons.map(r=>r.nodeId),[icon.id,leaf.id]);
 assert.deepEqual(icons[0].rules.map(r=>[r.format,r.scale]),[['SVG',1],['PNG',2]]);
 assert.deepEqual(d,before);
 c.exportSettings([icon.id],[{format:'PNG',scale:3,suffix:'@3x'}]);
 const next=handoffIndex(store.getSnapshot()).resources;
 assert.equal(next.filter(r=>r.source==='icon').length,1);
 assert.equal(next.find(r=>r.nodeId===icon.id)!.rules[0].scale,3);
 assert.equal(next.filter(r=>r.nodeId===icon.id).length,1);assert.equal(next.filter(r=>r.source==='image').length,1);
});
