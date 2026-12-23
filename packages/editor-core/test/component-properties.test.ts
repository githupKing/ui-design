import test from 'node:test';
import assert from 'node:assert/strict';
import {assertDocument,type DesignDocument} from '@design/document';
import {DocumentStore,DesignerCommands,makeNode} from '../src';
import {captureTransferredLayers} from '../src/transfer-layers';
function setup(){const store=new DocumentStore({schemaVersion:3,pages:[{id:'page_main',name:'组件',children:[]}],nodes:{},styles:{}});return {store,c:new DesignerCommands(store)};}
function fixture(){const {store,c}=setup(),icon=makeNode('frame','page_main'),shape=makeNode('rect',icon.id);shape.name='图形';c.add(icon);c.add(shape);c.createComponent([icon.id]);const other=makeNode('frame','page_main'),alt=makeNode('ellipse',other.id);c.add(other);c.add(alt);c.createComponent([other.id]);const main=makeNode('frame','page_main'),text=makeNode('text',main.id);text.name='Label';c.add(main);c.add(text);c.createComponent([main.id]);const slot=c.insertInstance(icon.id,main.id);c.setComponentProperties(main.id,[{id:'label',name:'文案',type:'text',targetId:text.id},{id:'show',name:'显示图标',type:'boolean',targetId:slot},{id:'icon',name:'图标',type:'instance',targetId:slot,preferredValues:[icon.id,other.id]}]);const instance=c.insertInstance(main.id,'page_main');return {store,c,icon,shape,other,alt,main,text,slot,instance};}
test('component text and visibility properties inherit defaults, preserve overrides, reset and undo',()=>{
 const f=fixture(),{store,c,main,text,instance,slot}=f,ref=()=>store.getSnapshot().nodes[instance].instance!;
 c.setComponentValue(instance,'label','保存');c.setComponentValue(instance,'show',false);assert.equal(store.getSnapshot().nodes[ref().mapping[text.id]].text?.content,'保存');assert.equal(store.getSnapshot().nodes[ref().mapping[slot]].visible,false);
 c.patch([text.id],{text:{...text.text!,content:'默认文案'}});assert.equal(store.getSnapshot().nodes[ref().mapping[text.id]].text?.content,'保存');
 const before=store.getSnapshot();c.resetComponentValue(instance,'label');assert.equal(store.getSnapshot().nodes[ref().mapping[text.id]].text?.content,'默认文案');store.undo();assert.deepEqual(store.getSnapshot(),before);store.redo();assertDocument(store.getSnapshot());
 assert.throws(()=>c.setComponentProperties(main.id,[{id:'a',name:'重复',type:'text',targetId:text.id},{id:'b',name:'重复',type:'text',targetId:text.id}]),/Invalid component property/);
});
test('two exposed nested slots swap independently, follow alternative main changes and reset without orphan layers',()=>{
 const {store,c,main,slot,instance,other,alt,icon}=fixture();const second=c.insertInstance(icon.id,main.id);c.setComponentProperties(main.id,[...store.getSnapshot().nodes[main.id].componentProperties!,{id:'second',name:'第二图标',type:'instance',targetId:second}]);
 c.setComponentValue(instance,'icon',other.id);c.setComponentValue(instance,'second',other.id);let doc=store.getSnapshot(),ref=doc.nodes[instance].instance!,a=ref.swaps![slot].mapping[alt.id],b=ref.swaps![second].mapping[alt.id];assert.notEqual(a,b);assert.equal(doc.nodes[a].type,'ellipse');
 c.patch([a],{opacity:.4});c.patch([alt.id],{opacity:.8});doc=store.getSnapshot();assert.equal(doc.nodes[a].opacity,.4);assert.equal(doc.nodes[b].opacity,.8);assertDocument(doc);
 const before=doc;c.resetComponentValue(instance,'icon');doc=store.getSnapshot();assert.equal(doc.nodes[a],undefined);assert.ok(doc.nodes[b]);assert.equal(doc.nodes[ref.mapping[slot]].children.length,1);assertDocument(doc);store.undo();assert.deepEqual(store.getSnapshot(),before);
 c.resetInstance(instance);doc=store.getSnapshot();assert.equal(doc.nodes[a],undefined);assert.equal(doc.nodes[b],undefined);assert.equal(doc.nodes[instance].instance!.swaps,undefined);assertDocument(doc);
});
test('swapped nested instances survive cross-file transfer and source property removal',()=>{
 const {store,c,instance,other,main,slot}=fixture();c.setComponentValue(instance,'icon',other.id);const payload=captureTransferredLayers(store.getSnapshot(),[instance]),dest=setup();
 const ids=dest.c.pasteTransferred(payload,{parentId:'page_main'});const copied=dest.store.getSnapshot().nodes[ids[0]];assert.ok(copied.instance?.swaps);assertDocument(dest.store.getSnapshot());
 c.setComponentProperties(main.id,store.getSnapshot().nodes[main.id].componentProperties!.filter(p=>p.id!=='icon'));assert.equal(store.getSnapshot().nodes[instance].instance?.swaps?.[slot],undefined);assertDocument(store.getSnapshot());
});
test('malformed swaps and property targets are rejected atomically',()=>{
 const {store,c,instance,main,other,slot}=fixture(),before=store.getSnapshot();assert.throws(()=>c.setComponentValue(instance,'label',true));assert.equal(store.getSnapshot(),before);
 c.setComponentValue(instance,'icon',other.id);const doc=structuredClone(store.getSnapshot());doc.nodes[instance].instance!.swaps![slot].mapping[other.id]=main.id;assert.throws(()=>assertDocument(doc));
});
test('visibility properties continue to control an alternative nested instance and reset its default',()=>{
 const {store,c,instance,slot,other}=fixture();c.setComponentValue(instance,'show',false);c.setComponentValue(instance,'icon',other.id);const id=store.getSnapshot().nodes[instance].instance!.mapping[slot];assert.equal(store.getSnapshot().nodes[id].visible,false);c.resetComponentValue(instance,'show');assert.equal(store.getSnapshot().nodes[id].visible,true);c.setComponentValue(instance,'show',false);assert.equal(store.getSnapshot().nodes[id].visible,false);assertDocument(store.getSnapshot());
});
test('selective library updates keep unselected main definitions and pull exposed swap dependencies',()=>{
 const source=fixture(),dest=setup(),file='11111111-1111-4111-8111-111111111111';const roots=dest.c.importLibrary(source.store.getSnapshot(),file,1,'page_main',[source.main.id]);assert.equal(roots.length,3);let d=dest.store.getSnapshot(),localMain=Object.values(d.nodes).find(n=>n.library?.sourceId===source.main.id)!,other=Object.values(d.nodes).find(n=>n.library?.sourceId===source.other.id)!;
 const consumer=dest.c.insertInstance(localMain.id,'page_main');dest.c.setComponentValue(consumer,'icon',other.id);source.c.patch([source.main.id],{name:'已更新按钮'});source.c.patch([source.other.id],{name:'已更新圆图标'});dest.c.importLibrary(source.store.getSnapshot(),file,2,'page_main',[source.other.id]);d=dest.store.getSnapshot();assert.equal(d.nodes[localMain.id].name,'画板');assert.equal(d.nodes[localMain.id].library?.version,1);assert.equal(d.nodes[other.id].name,'已更新圆图标');assertDocument(d);
 const before=d;dest.c.importLibrary(source.store.getSnapshot(),file,3,'page_main',[source.main.id]);d=dest.store.getSnapshot();assert.equal(d.nodes[localMain.id].name,'已更新按钮');assert.equal(d.nodes[other.id].library?.version,3);assertDocument(d);dest.store.undo();assert.deepEqual(dest.store.getSnapshot(),before);
});
test('nested swaps serialize as valid cloud deltas, including absent optional layout fields',async()=>{
 const {diffScene,applyChanges,sameSceneValue}=await import('@design/document');const {store,c,instance,other}=fixture(),before=structuredClone(store.getSnapshot());c.setComponentValue(instance,'icon',other.id);const after=store.getSnapshot(),wire=JSON.parse(JSON.stringify(diffScene(before,after))),rebuilt=applyChanges(JSON.parse(JSON.stringify(before)),wire);assertDocument(rebuilt);assert.ok(sameSceneValue(rebuilt,after));
 const sparse=structuredClone(after),node=sparse.nodes[instance];node.constraints=undefined;assert.deepEqual(diffScene(after,sparse),[]);node.constraints={horizontal:'end',vertical:'end'};const withValue=structuredClone(sparse);node.constraints=undefined;const deletion=JSON.parse(JSON.stringify(diffScene(withValue,sparse)));assert.equal(deletion[0].hasAfter,false);assertDocument(applyChanges(withValue,deletion));
});
