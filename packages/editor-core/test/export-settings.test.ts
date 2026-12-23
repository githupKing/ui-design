import test from 'node:test';
import assert from 'node:assert/strict';
import {assertDocument,applyChanges,diffScene,type DesignDocument} from '@design/document';
import {DocumentStore,DesignerCommands,makeNode} from '../src';
const rules=[{scale:2,suffix:'@2x',format:'PNG' as const},{scale:1,suffix:'',format:'SVG' as const}];
function setup(){const n=makeNode('frame','page_main');const scene:DesignDocument={schemaVersion:3,pages:[{id:'page_main',name:'Page',children:[n.id]}],nodes:{[n.id]:n},styles:{}};const store=new DocumentStore(scene);return {scene,store,commands:new DesignerCommands(store),id:n.id};}
test('export settings and named slices survive serialization, undo and redo',()=>{
 const {store,commands,id}=setup();commands.exportSettings([id],rules);const slice=commands.createSlice('page_main',{x:-20,y:4,width:80,height:90});commands.updateSlice(slice,{name:'点赞',exportSettings:rules});
 const snapshot=JSON.parse(JSON.stringify(store.getSnapshot()));assertDocument(snapshot);assert.deepEqual(snapshot.nodes[id].exportSettings,rules);assert.equal(snapshot.slices?.[slice].name,'点赞');store.undo();assert.equal(store.getSnapshot().slices?.[slice].name,'切图 1');store.redo();assert.deepEqual(store.getSnapshot(),snapshot);
 commands.removeSlice(slice);assert.equal(store.getSnapshot().slices?.[slice],undefined);store.undo();assert.ok(store.getSnapshot().slices?.[slice]);
});
test('export metadata merges independently of another author’s geometry',()=>{
 const {scene,store,commands,id}=setup();commands.exportSettings([id],rules);const remote=structuredClone(scene);remote.nodes[id].x=500;const merged=applyChanges(remote,diffScene(scene,store.getSnapshot()));assertDocument(merged);assert.equal(merged.nodes[id].x,500);assert.deepEqual(merged.nodes[id].exportSettings,rules);
});
test('deleting a page removes only its slices and undo restores them',()=>{
 const {store,commands}=setup();const page=commands.addPage();const a=commands.createSlice('page_main',{x:0,y:0,width:20,height:20}),b=commands.createSlice(page,{x:0,y:0,width:30,height:30});commands.removePage(page);assert.ok(store.getSnapshot().slices?.[a]);assert.equal(store.getSnapshot().slices?.[b],undefined);store.undo();assert.ok(store.getSnapshot().slices?.[b]);
});
test('invalid slice references, IDs and export presets are rejected',()=>{
 const {store,commands,id}=setup();const slice=commands.createSlice('page_main',{x:0,y:0,width:20,height:20});const snapshot=store.getSnapshot();for(const mutate of [(d:DesignDocument)=>{d.slices![slice].pageId=id;},(d:DesignDocument)=>{d.slices![slice].id='different';},(d:DesignDocument)=>{d.slices![slice].width=0;},(d:DesignDocument)=>{d.nodes[id].exportSettings=[{scale:9,suffix:'',format:'PNG'}];},(d:DesignDocument)=>{d.nodes[id].exportSettings=[{scale:1,suffix:'../secret',format:'PNG'}];}]){const copy=structuredClone(snapshot);mutate(copy);assert.throws(()=>assertDocument(copy));}
});

test('JPG and WebP export presets validate and survive document serialization',()=>{
 const {store,commands,id}=setup();const formats=[{scale:2,suffix:'@2x',format:'JPG' as const},{scale:1,suffix:'',format:'WEBP' as const},{scale:1,suffix:'',format:'PDF' as const}];commands.exportSettings([id],formats);
 const snapshot=JSON.parse(JSON.stringify(store.getSnapshot()));assertDocument(snapshot);assert.deepEqual(snapshot.nodes[id].exportSettings,formats);
});
