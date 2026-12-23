import test from 'node:test';
import assert from 'node:assert/strict';
import {assertDocument,parametricPath,blendModes} from '@design/document';
import {DocumentStore,DesignerCommands,makeNode} from '../src';
import {drawnShapeGeometry} from '../src/shape-creation';
import {captureTransferredLayers} from '../src/transfer-layers';
import {inspectNode,toCSS} from '../../inspector/src';
const setup=()=>{const store=new DocumentStore({schemaVersion:3,pages:[{id:'page',name:'Page',children:[]}],nodes:{},styles:{}});return {store,c:new DesignerCommands(store)};};
test('polygon and star creation uses integer boxes, editable parameters survive resize, copy and undo',()=>{
 const {store,c}=setup();for(const kind of ['polygon','star'] as const){const bounds=drawnShapeGeometry(kind,{x:20.42,y:30.2},{x:177.6,y:160.7}),n=makeNode('path','page',bounds);n.shape={kind,count:5,innerRatio:.45,cornerRadius:6};c.add(n);assert.deepEqual([n.x,n.y,n.width,n.height],[20,30,158,131]);const a=store.getSnapshot().nodes[n.id];assert.deepEqual(a.path,parametricPath(a.width,a.height,a.shape!));
 c.geometry([{id:n.id,x:n.x,y:n.y,width:220,height:190}]);const b=store.getSnapshot().nodes[n.id];assert.deepEqual(b.path,parametricPath(220,190,b.shape!));const before=store.getSnapshot();c.setShape(n.id,{...b.shape!,count:9});assert.equal(store.getSnapshot().nodes[n.id].shape?.count,9);store.undo();assert.deepEqual(store.getSnapshot(),before);
 const dest=setup();const result=dest.c.pasteTransferred(captureTransferredLayers(store.getSnapshot(),[n.id]),{parentId:'page'});assert.ok(Object.values(dest.store.getSnapshot().nodes).some(v=>v.shape?.kind===kind));assertDocument(dest.store.getSnapshot());c.editPath(n.id,b.path!);assert.equal(store.getSnapshot().nodes[n.id].shape,undefined);store.undo();assert.equal(store.getSnapshot().nodes[n.id].shape?.kind,kind);
 }
});
test('invalid shape parameters and shape metadata on a non-path are rejected atomically',()=>{const {store,c}=setup(),n=makeNode('path','page');n.shape={kind:'star',count:5,innerRatio:.4,cornerRadius:0};c.add(n);const before=store.getSnapshot();for(const shape of [{...n.shape,count:2},{...n.shape,count:3.5},{...n.shape,innerRatio:0},{...n.shape,cornerRadius:-1}]){assert.throws(()=>c.setShape(n.id,shape));assert.equal(store.getSnapshot(),before);}const bad=structuredClone(before);bad.nodes[n.id].type='rect';assert.throws(()=>assertDocument(bad));});
test('layer blend and angular paint persist, copy as appearance and expose the correct developer parameters',()=>{
 const {store,c}=setup(),a=makeNode('rect','page'),b=makeNode('rect','page');a.blendMode='multiply';a.paint.fills=[{type:'angular',visible:true,angle:30,center:[.4,.6],radius:.5,stops:[{offset:0,color:'#FF000080'},{offset:1,color:'#0000FFFF'}]}];c.add(a);c.add(b);c.pasteProperties([b.id],c.captureProperties(a.id));assert.equal(store.getSnapshot().nodes[b.id].blendMode,'multiply');assert.deepEqual(store.getSnapshot().nodes[b.id].paint.fills,a.paint.fills);assert.match(toCSS(store.getSnapshot(),b.id),/conic-gradient\(from 120deg at 64px 60px/);assert.match(toCSS(store.getSnapshot(),b.id),/mix-blend-mode: multiply/);assert.equal(inspectNode(store.getSnapshot(),b.id).blendMode,'multiply');for(const mode of Object.keys(blendModes))c.patch([b.id],{blendMode:mode as keyof typeof blendModes});assertDocument(JSON.parse(JSON.stringify(store.getSnapshot())));
});
