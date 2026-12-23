import test from 'node:test';
import assert from 'node:assert/strict';
import {assertDocument,coverCrop,zoomCrop,zoomCropAt,type DesignDocument} from '@design/document';
import {DocumentStore,DesignerCommands,makeNode,worldMatrix} from '../src';
import {importLibrary} from '../src/libraries';
function setup(){const doc:DesignDocument={schemaVersion:3,pages:[{id:'page_test',name:'Test',children:[]}],nodes:{},styles:{}};const store=new DocumentStore(doc),c=new DesignerCommands(store);const image=makeNode('image','page_test',{width:200,height:100});image.assetId='12345678-1234-4234-8234-123456789abc';image.imageFit='cover';c.add(image);const shape=makeNode('ellipse','page_test',{x:25,y:15,width:100,height:70});c.add(shape);return {store,c,image,shape};}
test('crop preserves the asset, validates source bounds, and resets with single-step undo',()=>{
 const {store,c,image}=setup(),crop=zoomCrop(coverCrop(1000,500,200,100),2,{x:.8,y:.4});c.cropImage(image.id,crop);const saved=store.getSnapshot();assert.deepEqual(saved.nodes[image.id].imageCrop,crop);assert.equal(saved.nodes[image.id].assetId,image.assetId);assertDocument(saved);
 assert.throws(()=>c.cropImage(image.id,{x:.9,y:0,width:.5,height:1}));assert.equal(store.getSnapshot(),saved);
 c.cropImage(image.id,undefined,'contain');assert.equal(store.getSnapshot().nodes[image.id].imageCrop,undefined);store.undo();assert.deepEqual(store.getSnapshot().nodes[image.id].imageCrop,crop);store.undo();assert.equal(store.getSnapshot().nodes[image.id].imageCrop,undefined);store.redo();assert.deepEqual(store.getSnapshot().nodes[image.id].imageCrop,crop);
});
test('resizing a cropped image preserves source aspect, focal point and zoom',()=>{
 const {store,c,image}=setup();c.cropImage(image.id,{x:.4,y:.2,width:.5,height:.5});c.patch([image.id],{width:100});const crop=store.getSnapshot().nodes[image.id].imageCrop!;
 assert.ok(Math.abs(crop.width*1000/(crop.height*500)-1)<1e-8);assert.ok(Math.abs(crop.x+crop.width/2-.65)<1e-8);assert.ok(Math.abs(crop.y+crop.height/2-.45)<1e-8);store.undo();assert.deepEqual(store.getSnapshot().nodes[image.id].imageCrop,{x:.4,y:.2,width:.5,height:.5});
});
test('mask uses the top sibling, preserves coordinates, remains editable and is undoable',()=>{
 const {store,c,image,shape}=setup(),before=worldMatrix(store.getSnapshot(),shape.id),id=c.createMask([shape.id,image.id],'vector');let doc=store.getSnapshot();assert.equal(doc.nodes[id].mask?.sourceId,shape.id);assert.deepEqual(worldMatrix(doc,shape.id),before);assert.deepEqual(doc.nodes[id].children,[image.id,shape.id]);c.reorder([shape.id],'back');assert.equal(store.getSnapshot().nodes[id].mask?.sourceId,shape.id);c.setMask(id,{type:'alpha',sourceId:image.id});assertDocument(store.getSnapshot());c.setMask(id);assert.equal(store.getSnapshot().nodes[id].mask,undefined);store.undo();assert.equal(store.getSnapshot().nodes[id].mask?.type,'alpha');
});
test('deleting or moving a mask source releases only its mask and undo restores it',()=>{
 const {store,c,image,shape}=setup(),id=c.createMask([image.id,shape.id]);c.remove([shape.id]);assert.equal(store.getSnapshot().nodes[id].mask,undefined);assert.ok(store.getSnapshot().nodes[image.id]);store.undo();assert.equal(store.getSnapshot().nodes[id].mask?.sourceId,shape.id);c.reparent([shape.id],'page_test');assert.equal(store.getSnapshot().nodes[id].mask,undefined);store.undo();assertDocument(store.getSnapshot());
});
test('nested masks remap on duplicate, component instances and library import',()=>{
 const {store,c,image,shape}=setup();c.cropImage(image.id,{x:.1,y:.1,width:.8,height:.8});const inner=c.createMask([image.id,shape.id]);const outerSource=makeNode('rect','page_test',{width:180,height:100});c.add(outerSource);const outer=c.createMask([inner,outerSource.id],'alpha');const [copy]=c.duplicate([outer]);let doc=store.getSnapshot();assert.notEqual(doc.nodes[copy].mask?.sourceId,outerSource.id);const child=doc.nodes[copy].children.find(id=>doc.nodes[id].mask)!;assert.notEqual(doc.nodes[child].mask?.sourceId,shape.id);assertDocument(doc);
 c.createComponent([outer]);const instance=c.insertInstance(outer,'page_test');doc=store.getSnapshot();assert.equal(doc.nodes[instance].mask?.sourceId,doc.nodes[instance].instance?.mapping[outerSource.id]);assertDocument(doc);
 const target:DesignDocument={schemaVersion:3,pages:[{id:'page_lib',name:'Library',children:[]}],nodes:{},styles:{}};let counter=0;importLibrary(target,doc,'11111111-1111-4111-8111-111111111111',1,'page_lib',type=>type+'_'+(++counter));assertDocument(target);const root=Object.values(target.nodes).find(n=>n.library)!;assert.equal(target.nodes[root.mask!.sourceId].parentId,root.id);
});
test('invalid mask sources and leaf masks are rejected atomically',()=>{
 const {store,c,image,shape}=setup();c.reorder([image.id],'front');const before=store.getSnapshot();assert.throws(()=>c.createMask([image.id,shape.id]));assert.equal(store.getSnapshot(),before);const id=c.createMask([image.id,shape.id],'alpha');assert.throws(()=>c.setMask(id,{type:'vector',sourceId:image.id}));const invalid=structuredClone(store.getSnapshot());invalid.nodes[shape.id].mask={type:'alpha',sourceId:image.id};assert.throws(()=>assertDocument(invalid));
});
test('resized instance image crop survives later main-component changes',()=>{
 const {store,c,image,shape}=setup();c.cropImage(image.id,{x:.25,y:0,width:.5,height:1});const main=c.createMask([image.id,shape.id]);c.createComponent([main]);const instance=c.insertInstance(main,'page_test'),copy=store.getSnapshot().nodes[instance].instance!.mapping[image.id];
 c.patch([copy],{width:100});const crop=store.getSnapshot().nodes[copy].imageCrop;
 c.patch([shape.id],{paint:{...shape.paint,fill:'#FF0000FF'}});assert.deepEqual(store.getSnapshot().nodes[copy].imageCrop,crop);assertDocument(store.getSnapshot());
});

test('image replacements keep styles and crop zoom across aspect ratios, and undo as a unit',()=>{
 const {store,c,image,shape}=setup();
 c.adjustImage(image.id,{brightness:10,contrast:-5,saturation:30});
 c.cropImage(image.id,zoomCrop(coverCrop(200,100,200,100),2,{x:.7,y:.5}));
 const original=store.getSnapshot(),nextAsset='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
 const batch=[{id:image.id,assetId:nextAsset,size:{width:100,height:200}},{id:shape.id,assetId:nextAsset,size:{width:100,height:200}}];
 c.replaceImages(batch);const changed=store.getSnapshot(),n=changed.nodes[image.id],crop=n.imageCrop!;
 assertDocument(changed);
 assert.equal(n.width,200);assert.equal(n.height,100);
 assert.equal(crop.width,.5);assert.equal(crop.height,.125);
 assert.equal(crop.x+crop.width/2,.7);assert.equal(crop.y+crop.height/2,.5);
 assert.deepEqual(n.imageAdjustments,original.nodes[image.id].imageAdjustments);
 assert.equal(changed.nodes[shape.id].assetId,nextAsset);
 store.undo();assert.equal(store.getSnapshot(),original);store.redo();assert.equal(store.getSnapshot(),changed);
 store.undo();c.toggle(shape.id,'locked');const locked=store.getSnapshot();
 assert.throws(()=>c.replaceImages(batch),/解锁/);assert.equal(store.getSnapshot(),locked);
});
test('wheel zoom keeps the pixel under the pointer anchored and clips to normalized bounds',()=>{
 const base=coverCrop(200,100,200,100),anchor={x:.25,y:.75};
 const crop=zoomCropAt(base,base,2,anchor);
 assert.equal(crop.x+anchor.x*crop.width,anchor.x);assert.equal(crop.y+anchor.y*crop.height,anchor.y);
 assert.deepEqual(zoomCropAt(base,crop,.1,anchor),base);
});
