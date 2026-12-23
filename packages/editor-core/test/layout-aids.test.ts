import test from 'node:test';
import assert from 'node:assert/strict';
import {assertDocument,type DesignDocument} from '@design/document';
import {DocumentStore,DesignerCommands,makeNode,worldMatrix,transformPoint,invert} from '../src';
import {defaultGrid,gridBands,gridMetrics,rulerTicks,guideEndpoints,referenceSnapValues,localRulers} from '../src/layout-aids';
import {captureTransferredLayers} from '../src/transfer-layers';
import {packNativeFile,unpackNativeFile} from '../src/native-file';
import {resolveShortcut} from '../src/shortcuts';
const setup=()=>{const store=new DocumentStore({schemaVersion:3,pages:[{id:'page',name:'页面',children:[]}],nodes:{},styles:{}});return {store,c:new DesignerCommands(store)};};
test('guides and grids are atomic history edits and page duplication retains page/frame configuration',()=>{
 const {store,c}=setup(),f=makeNode('frame','page',{width:390,height:844});c.add(f);const before=store.getSnapshot();const guide=c.addGuide('page','x',-30);store.undo();assert.deepEqual(store.getSnapshot(),before);store.redo();assert.equal(store.getSnapshot().pages[0].guides?.[0].position,-30);
 c.updateGuide('page',guide,48);c.addGuide(f.id,'y',64);const grid=c.addGrid(f.id,'columns');c.updateGrid(f.id,grid,{count:4,margin:20,gutter:12});const copy=c.duplicatePage('page'),doc=store.getSnapshot(),p=doc.pages.find(p=>p.id===copy)!;assert.deepEqual(p.guides,doc.pages[0].guides);assert.deepEqual(doc.nodes[p.children[0]].layoutGrids,doc.nodes[f.id].layoutGrids);c.removeGuide('page',guide);store.undo();assert.equal(store.getSnapshot().pages[0].guides?.length,1);assertDocument(store.getSnapshot());
});
test('invalid targets, locked ancestors and malformed grid configuration cannot change the document',()=>{
 const {store,c}=setup(),f=makeNode('frame','page'),r=makeNode('rect',f.id);c.add(f);c.add(r);const g=c.addGrid(f.id),before=store.getSnapshot();for(const edit of [()=>c.addGuide(r.id,'x',1),()=>c.addGrid(r.id),()=>c.updateGrid(f.id,g,{count:-1}),()=>c.updateGrid(f.id,g,{gutter:-1}),()=>c.addGuide('page','y',Infinity)]){assert.throws(edit);assert.equal(store.getSnapshot(),before);}c.toggle(f.id,'locked');assert.throws(()=>c.addGuide(f.id,'x',10),/解锁/);assert.throws(()=>c.removeGrid(f.id,g),/解锁/);
 const d=structuredClone(before);d.nodes[f.id].guides=[{id:'same',axis:'x',position:1},{id:'same',axis:'y',position:2}];assert.throws(()=>assertDocument(d),/Duplicate/);
});
test('frame guides/grid component propagation supports local overrides',()=>{
 const {store,c}=setup(),f=makeNode('frame','page');c.add(f);const guide=c.addGuide(f.id,'x',20),grid=c.addGrid(f.id);c.createComponent([f.id]);const instance=c.insertInstance(f.id,'page');c.updateGuide(f.id,guide,30);assert.equal(store.getSnapshot().nodes[instance].guides![0].position,30);c.updateGrid(instance,grid,{size:40});c.updateGrid(f.id,grid,{size:80});assert.equal(store.getSnapshot().nodes[instance].layoutGrids![0].size,40);assert.equal(store.getSnapshot().nodes[f.id].layoutGrids![0].size,80);
});
test('cross-file and native archives preserve layout aids without copying page guides into unrelated files',async()=>{
 const s=setup(),f=makeNode('frame','page');s.c.add(f);s.c.addGuide('page','y',44);s.c.addGuide(f.id,'x',20);s.c.addGrid(f.id,'rows');const capture=captureTransferredLayers(s.store.getSnapshot(),[f.id]),d=setup(),[id]=d.c.pasteTransferred(capture,{parentId:'page',inPlace:true});assert.equal(d.store.getSnapshot().pages[0].guides,undefined);assert.deepEqual(d.store.getSnapshot().nodes[id].guides,s.store.getSnapshot().nodes[f.id].guides);const packed=packNativeFile(s.store.getSnapshot(),'排版测试',[]),unpacked=unpackNativeFile(new Uint8Array(await packed.arrayBuffer()));assert.deepEqual(unpacked.scene,s.store.getSnapshot());
});
test('grid geometry responds to frame resizing and fixed bands align without generating unbounded rectangles',()=>{
 const g=defaultGrid('grid','columns');Object.assign(g,{count:4,margin:20,gutter:10});assert.deepEqual(gridBands(g,390),[{start:20,size:80},{start:110,size:80},{start:200,size:80},{start:290,size:80}]);assert.equal(gridBands(g,430)[0].size,90);assert.deepEqual(gridBands(g,20),[]);Object.assign(g,{alignment:'center',size:40});assert.equal(gridBands(g,390)[0].start,100);g.alignment='end';assert.equal(gridBands(g,390)[0].start,180);
});
test('ruler ticks preserve negative origins and remain bounded from 1% to 800%',()=>{
 for(const zoom of [.01,.07,.77,1,8]){const ticks=rulerTicks(-338,zoom,1920);assert.ok(ticks.length<200);assert.ok(ticks.every(t=>t.position>=0&&t.position<=1920));const major=ticks.filter(t=>t.major);assert.ok(major.length>5);assert.ok(major[1].position-major[0].position>=70-1e-8);}
 assert.ok(rulerTicks(140,1,600).some(t=>t.value<0));assert.deepEqual(rulerTicks(0,0,100),[]);
});
test('guide endpoints honor nested rotation/mirroring; snapping excludes unrelated frames',()=>{
 const {store,c}=setup(),a=makeNode('frame','page',{x:100,y:60,width:300,height:200}),b=makeNode('frame','page',{x:700});c.add(a);c.add(b);c.addGuide('page','x',15);c.addGuide(a.id,'y',40);c.addGuide(b.id,'x',77);let doc=store.getSnapshot();assert.deepEqual(referenceSnapValues(doc,'page',a.id),{x:[15],y:[100]});const changed=structuredClone(doc);changed.nodes[a.id].rotation=90;changed.nodes[a.id].flipX=true;const g=changed.nodes[a.id].guides![0];const pts=guideEndpoints(changed,a.id,g,{x:0,y:0,width:100,height:100}),m=worldMatrix(changed,a.id);assert.deepEqual(pts,[transformPoint(m,{x:0,y:40}),transformPoint(m,{x:300,y:40})]);assert.ok(referenceSnapValues(changed,'page',a.id).x.length===2);
});
test('layout shortcuts do not shadow group/replace/native input commands',()=>{
 const event={key:'R',code:'KeyR',shiftKey:true,ctrlKey:false,metaKey:false,altKey:false};assert.equal(resolveShortcut(event),'rulers');assert.equal(resolveShortcut({...event,metaKey:true}),'pasteReplace');assert.equal(resolveShortcut({...event,key:'G',code:'KeyG'}),'layoutGrids');assert.equal(resolveShortcut({...event,key:':',code:'Semicolon'}),undefined);
});

test('automatic columns derive count from width and remain a bounded pattern plan',()=>{const g={...defaultGrid('g','columns'),count:0,size:64,gutter:16,margin:24};assert.deepEqual(gridMetrics(g,390),{count:4,size:64,total:304,offset:24});assert.equal(gridMetrics({...g,size:1,gutter:0,margin:0},100000).count,100000);assert.equal(gridBands({...g,size:1,gutter:0,margin:0},100000).length,64);});

test('local ruler ticks read exact local coordinates through rotation, mirroring and zoom',()=>{
 for(const angle of [0,30,45,89.99,90,135,180,270])for(const flip of [1,-1])for(const zoom of [.1,1,8]){
  const a=angle*Math.PI/180,m:[number,number,number,number,number,number]=[Math.cos(a)*flip*zoom,Math.sin(a)*flip*zoom,-Math.sin(a)*zoom,Math.cos(a)*zoom,230,320];
  const rulers=localRulers(m),inv=invert(m);
  for(const [side,r] of Object.entries(rulers)){
   assert.ok(Number.isFinite(r.scale));const ticks=rulerTicks(r.origin,r.scale,1000);assert.ok(ticks.length<200);
   for(const t of ticks){const p=side==='top'?{x:t.position+22,y:22}:{x:22,y:t.position+22};assert.ok(Math.abs(transformPoint(inv,p)[r.axis]-t.value)<1e-5);}
  }
 }
 assert.equal(localRulers([0,1,-1,0,100,100]).top.axis,'y');assert.ok(localRulers([-1,0,0,1,400,100]).top.scale<0);
});
