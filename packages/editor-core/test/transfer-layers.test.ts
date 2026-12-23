import test from 'node:test';
import assert from 'node:assert/strict';
import {assertDocument,type DesignDocument} from '@design/document';
import {DocumentStore,DesignerCommands,makeNode,worldMatrix,nodeBounds} from '../src';
import {captureTransferredLayers,assertTransferredLayers} from '../src/transfer-layers';
import {packNativeFile,unpackNativeFile} from '../src/native-file';
const setup=()=>{const store=new DocumentStore({schemaVersion:3,pages:[{id:'page',name:'页面',children:[]}],nodes:{},styles:{}});return {store,c:new DesignerCommands(store)};};
const near=(a:number[],b:number[])=>a.forEach((v,i)=>assert.ok(Math.abs(v-b[i])<1e-7,`${v} != ${b[i]}`));

test('portable selection excludes unrelated nodes, assets and metadata, preserving world transforms',()=>{
 const {store,c}=setup(),f=makeNode('frame','page',{x:120,y:70}),r=makeNode('rect',f.id,{x:12,y:25}),secret=makeNode('text','page');f.rotation=23;f.flipX=true;c.add(f);c.add(r);c.add(secret);
 const captured=captureTransferredLayers(store.getSnapshot(),[r.id]);assert.deepEqual(Object.keys(captured.document.nodes),[r.id]);assert.equal(captured.dependencies.length,0);near(worldMatrix(captured.document,r.id),worldMatrix(store.getSnapshot(),r.id));
 const dest=setup(),before=dest.store.getSnapshot(),[copy]=dest.c.pasteTransferred(captured,{parentId:'page',inPlace:true});near(worldMatrix(dest.store.getSnapshot(),copy),worldMatrix(store.getSnapshot(),r.id));dest.store.undo();assert.deepEqual(dest.store.getSnapshot(),before);dest.store.redo();assert.equal(Object.keys(dest.store.getSnapshot().nodes).length,1);
});
test('instance-only transfer brings nested component dependencies and keeps overrides editable',()=>{
 const source=setup(),icon=makeNode('frame','page'),shape=makeNode('rect',icon.id),button=makeNode('frame','page');source.c.add(icon);source.c.add(shape);source.c.createComponent([icon.id]);source.c.add(button);source.c.insertInstance(icon.id,button.id);source.c.createComponent([button.id]);const instance=source.c.insertInstance(button.id,'page');source.c.patch([instance],{width:200});
 const captured=captureTransferredLayers(source.store.getSnapshot(),[instance]);assert.equal(captured.dependencies.length,2);
 const dest=setup(),before=dest.store.getSnapshot(),[copy]=dest.c.pasteTransferred(captured,{parentId:'page',center:{x:200,y:200}}),doc=dest.store.getSnapshot(),main=doc.nodes[copy].instance!.componentId;
 assert.equal(doc.pages.find(p=>p.name==='粘贴组件')?.children.length,2);assert.equal(doc.nodes[copy].width,200);assert.ok(doc.nodes[main].component);assert.notEqual(main,button.id);assertDocument(doc);
 dest.c.patch([main],{paint:{...doc.nodes[main].paint,fill:'#FF0000FF'}});assert.equal(dest.store.getSnapshot().nodes[copy].paint.fill,'#FF0000FF');dest.store.undo();dest.store.undo();assert.deepEqual(dest.store.getSnapshot(),before);
});
test('selected main plus instance is imported as one connected pair without extra dependency page',()=>{
 const s=setup(),main=makeNode('frame','page'),label=makeNode('text',main.id);s.c.add(main);s.c.add(label);s.c.createComponent([main.id]);const instance=s.c.insertInstance(main.id,'page');const child=s.store.getSnapshot().nodes[instance].children[0];s.c.patch([child],{text:{...label.text!,content:'独立文案'}});
 const bundle=captureTransferredLayers(s.store.getSnapshot(),[instance,main.id]),d=setup(),ids=d.c.pasteTransferred(bundle,{parentId:'page'}),doc=d.store.getSnapshot();assert.equal(doc.pages.length,1);assert.equal(doc.nodes[ids[1]].instance?.componentId,ids[0]);assert.equal(doc.nodes[doc.nodes[ids[1]].children[0]].text!.content,'独立文案');
});
test('selecting part of a dependency and an instance creates distinct standalone and dependency nodes',()=>{
 const s=setup(),main=makeNode('frame','page'),text=makeNode('text',main.id);s.c.add(main);s.c.add(text);s.c.createComponent([main.id]);const instance=s.c.insertInstance(main.id,'page');const bundle=captureTransferredLayers(s.store.getSnapshot(),[text.id,instance]);assertTransferredLayers(bundle);
 const d=setup(),ids=d.c.pasteTransferred(bundle,{parentId:'page'});assert.equal(ids.length,2);assertDocument(d.store.getSnapshot());assert.equal(d.store.getSnapshot().nodes[ids[0]].type,'text');
});
test('style and variable IDs cannot collide; current appearance and inactive modes survive transfer',()=>{
 const s=setup(),r=makeNode('rect','page');s.c.add(r);s.c.setVariable('brand',{name:'品牌',type:'color',values:{默认:'#FF0000FF'}});s.c.bindVariable([r.id],'fill','brand');s.c.variableMode('深色',true);s.c.setVariable('brand',{name:'品牌',type:'color',values:{默认:'#FF0000FF',深色:'#000000FF'}});
 const d=setup(),existing=makeNode('rect','page');d.c.add(existing);d.c.setVariable('brand',{name:'目标品牌',type:'color',values:{默认:'#00FF00FF'}});d.c.bindVariable([existing.id],'fill','brand');const before=d.store.getSnapshot();const [copy]=d.c.pasteTransferred(captureTransferredLayers(s.store.getSnapshot(),[r.id]),{parentId:'page'}),doc=d.store.getSnapshot();
 assert.equal(doc.nodes[copy].paint.fill,'#000000FF');assert.equal(doc.nodes[existing.id].paint.fill,'#00FF00FF');assert.notEqual(doc.nodes[copy].variableBindings!.fill,'brand');assert.equal(doc.variables!.mode,'默认');assert.equal(doc.variables!.modes.length,2);d.store.undo();assert.deepEqual(d.store.getSnapshot(),before);
});
test('masks, mirror, crop, exports, locked children and internal prototype links survive',()=>{
 const s=setup(),a=makeNode('frame','page',{x:10,y:20}),b=makeNode('frame','page',{x:500,y:20}),image=makeNode('image',a.id),mask=makeNode('rect',a.id);image.assetId='00000000-0000-4000-8000-000000000001';image.imageFit='cover';image.imageCrop={x:.1,y:.2,width:.5,height:.4};a.flipX=true;image.exportSettings=[{scale:2,suffix:'@2x',format:'PNG'}];s.c.add(a);s.c.add(b);s.c.add(image);s.c.add(mask);const group=s.c.createMask([image.id,mask.id]);s.c.toggle(image.id,'locked');s.store.execute(doc=>doc.nodes[a.id].interactions=[{trigger:'click',delay:100,action:'navigate',targetId:b.id,transition:'instant',duration:0}]);
 const bundle=captureTransferredLayers(s.store.getSnapshot(),[a.id,b.id]),d=setup(),ids=d.c.pasteTransferred(bundle,{parentId:'page',point:{x:100,y:100}}),doc=d.store.getSnapshot();const g=doc.nodes[doc.nodes[ids[0]].children[0]],im=doc.nodes[g.children[0]];assert.ok(g.mask?.sourceId&&g.children.includes(g.mask.sourceId));assert.equal(doc.nodes[ids[0]].interactions?.[0].targetId,ids[1]);assert.equal(doc.nodes[ids[0]].flipX,true);assert.deepEqual(im.imageCrop,image.imageCrop);assert.equal(im.locked,true);assert.equal(im.exportSettings?.[0].scale,2);assertDocument(doc);
});
test('cross-file replace preserves target stack, rejects locks and undoes dependency pages atomically',()=>{
 const s=setup(),r=makeNode('rect','page',{width:80,height:40});s.c.add(r);const bundle=captureTransferredLayers(s.store.getSnapshot(),[r.id]),d=setup(),a=makeNode('rect','page',{x:30,y:50,width:200,height:100}),b=makeNode('rect','page');d.c.add(a);d.c.add(b);const before=d.store.getSnapshot(),[copy]=d.c.pasteTransferred(bundle,{parentId:'page',replace:[a.id]});let doc=d.store.getSnapshot();assert.deepEqual(doc.pages[0].children,[copy,b.id]);assert.equal(doc.nodes[copy].x,90);assert.equal(doc.nodes[copy].y,80);d.store.undo();assert.deepEqual(d.store.getSnapshot(),before);d.c.toggle(a.id,'locked');const locked=d.store.getSnapshot();assert.throws(()=>d.c.pasteTransferred(bundle,{parentId:'page',replace:[a.id]}),/解锁/);assert.equal(d.store.getSnapshot(),locked);
});
test('malformed clipboard roots and unsupported target changes leave the document untouched',()=>{
 const s=setup(),r=makeNode('rect','page');s.c.add(r);const b=captureTransferredLayers(s.store.getSnapshot(),[r.id]),d=setup(),before=d.store.getSnapshot();assert.throws(()=>d.c.pasteTransferred({...b,roots:['missing']},{parentId:'page'}));assert.equal(d.store.getSnapshot(),before);assert.throws(()=>d.c.pasteTransferred(b,{parentId:'missing'}));assert.equal(d.store.getSnapshot(),before);
});
test('native clipboard archive contains only the selected image and rejects missing image bytes',async()=>{
 const s=setup(),im=makeNode('image','page');im.assetId='00000000-0000-4000-8000-000000000001';im.imageFit='cover';s.c.add(im);const bundle=captureTransferredLayers(s.store.getSnapshot(),[im.id]);
 const png=new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==','base64'));
 const blob=packNativeFile(bundle.document,'剪贴板',[{id:im.assetId!,type:'image/png',bytes:png}]);const result=unpackNativeFile(new Uint8Array(await blob.arrayBuffer()));assert.equal(result.assets.length,1);assert.deepEqual(result.assets[0].bytes,png);assert.throws(()=>packNativeFile(bundle.document,'剪贴板',[]));
});
