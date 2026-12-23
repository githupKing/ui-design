import test from 'node:test';
import assert from 'node:assert/strict';
import {DocumentStore,DesignerCommands,makeNode,nodeBounds,transformPoint,invert} from '../src';
import type {DesignDocument} from '@design/document';
import {smartArrangement,arrangementSelection,arrangementHandles,arrangementUpdates,arrangementTarget,arrangementGaps,tidyDefaults,usableTrack} from '../src/smart-arrangement';
import {assertDocument,diffScene} from '@design/document';
import {packNativeFile,unpackNativeFile} from '../src/native-file';
import {editorMenu} from '../src/context-menu';

const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<.00001,`${a} != ${b}`);
function fixture(vertical=false){
  const doc:DesignDocument={schemaVersion:3,pages:[{id:'page',name:'页面',children:['frame']}],nodes:{},styles:{}};
  const frame=makeNode('frame','page',{x:100,y:100,width:900,height:700});frame.id='frame';frame.children=['a','b','c'];doc.nodes.frame=frame;
  for(const [i,id]of ['a','b','c'].entries()){const n=makeNode('rect','frame',{x:vertical?20:20+i*100,y:vertical?20+i*100:20,width:80,height:60});n.id=id;n.name=id;doc.nodes[id]=n;}
  return doc;
}
const entries=(doc:DesignDocument)=>Object.fromEntries(['a','b','c'].map(id=>[id,doc.nodes[id]]));
function added(doc:DesignDocument,id:string,x:number,y:number,width=80,height=60,parent='frame'){
  const n=makeNode('rect',parent,{x,y,width,height});n.id=id;doc.nodes[id]=n;doc.nodes[parent].children.push(id);return n;
}

test('recognizes horizontal/vertical tracks and precise gap handles without changing the scene',()=>{
  for(const vertical of [false,true]){const doc=fixture(vertical),before=structuredClone(doc),p=smartArrangement(doc,['c','a','b'])!;
    assert.equal(p.primary,vertical?'y':'x');const gaps=arrangementHandles(p).filter(h=>h.kind==='gap');assert.deepEqual(gaps.map(h=>h.value),vertical?[40,40]:[20,20]);assert.equal(arrangementHandles(p).filter(h=>h.kind==='swap').length,3);assert.deepEqual(doc,before);}
});
test('gap edits anchor the first edge and preserve dimensions and the perpendicular axis',()=>{
  const doc=fixture(),store=new DocumentStore(doc),c=new DesignerCommands(store);c.arrange(['a','b','c'],{kind:'gap',axis:'x',value:32});
  const next=store.getSnapshot();assert.deepEqual(['a','b','c'].map(id=>next.nodes[id].x),[20,132,244]);for(const n of Object.values(entries(next))){assert.equal(n.y,20);assert.equal(n.width,80);assert.equal(n.height,60);}
  store.undo();assert.deepEqual(store.getSnapshot(),doc);assert.equal(store.canUndo,false);store.redo();assert.equal(store.getSnapshot().nodes.c.x,244);
});
test('mixed dimensions and mixed gaps become one explicit edge gap',()=>{
  const doc=fixture();doc.nodes.b.width=110;doc.nodes.c.x=280;const p=smartArrangement(doc,['a','b','c'])!;
  assert.deepEqual(p.tracks.x[0].gaps,[20,50]);const updates=arrangementUpdates(p,{kind:'gap',axis:'x',value:12.5});assert.deepEqual(updates.map(n=>n.x),[20,112.5,235]);
  assert.deepEqual(arrangementHandles(p,updates).filter(h=>h.kind==='gap').map(h=>h.value),[12.5,12.5]);
});
test('multi-row gaps are uniform while each row retains its own origin',()=>{
  const doc=fixture();added(doc,'d',35,180);added(doc,'e',155,180);added(doc,'f',275,180);const p=smartArrangement(doc,['a','b','c','d','e','f'])!;
  const updates=arrangementUpdates(p,{kind:'gap',axis:'x',value:16});assert.deepEqual(updates.map(n=>n.x),[20,116,212,35,131,227]);assert.deepEqual(updates.map(n=>n.y),[20,20,20,180,180,180]);
});
test('diagonal or coincident layers require explicit tidy; advancing overlapping rows remain editable',()=>{
  const doc=fixture();doc.nodes.b.y=100;doc.nodes.c.y=200;assert.equal(smartArrangement(doc,['a','b','c']),undefined);
  doc.nodes.b.x=30;doc.nodes.b.y=20;doc.nodes.c.x=40;doc.nodes.c.y=20;assert.deepEqual(arrangementGaps(smartArrangement(doc,['a','b','c'])!,'x'),[-70,-70]);
  doc.nodes.b.x=doc.nodes.c.x=20;assert.equal(smartArrangement(doc,['a','b','c']),undefined);assert.ok(arrangementSelection(doc,['a','b','c']));
});
test('cross-axis clustering requires a shared span instead of a chain',()=>{
  const doc=fixture();doc.nodes.b.y=65;doc.nodes.c.y=110;const p=smartArrangement(doc,['a','b','c'])!;
  assert.equal(p.tracks.x.filter(usableTrack).length,1);assert.deepEqual(p.tracks.x[0].ids,['a','b']);const u=arrangementUpdates(p,{kind:'gap',axis:'x',value:40});assert.deepEqual(u.map(v=>v.id),['a','b']);
});
test('invalid, locked, hidden, mixed-parent and auto-layout selections cannot create a plan',()=>{
  for(const change of [(d:DesignDocument)=>{d.nodes.b.locked=true;},(d:DesignDocument)=>{d.nodes.frame.locked=true;},(d:DesignDocument)=>{d.nodes.b.visible=false;},(d:DesignDocument)=>{d.nodes.frame.visible=false;},(d:DesignDocument)=>{d.nodes.c.parentId='page';},(d:DesignDocument)=>{d.nodes.frame.layout!.mode='horizontal';},(d:DesignDocument)=>{d.nodes.b.width=0;}]){const d=fixture();change(d);assert.equal(smartArrangement(d,['a','b','c']),undefined);}
  const d=fixture();assert.equal(smartArrangement(d,['a','b']),undefined);assert.equal(smartArrangement(d,['a','b','missing']),undefined);
});
test('parent/descendant duplicate selection does not create duplicate handles',()=>{
  const doc=fixture();doc.nodes.a.type='frame';added(doc,'nested',1,1,20,20,'a');const p=smartArrangement(doc,['a','b','c','nested','a'])!;
  assert.deepEqual(p.ids,['a','b','c']);assert.equal(arrangementHandles(p).filter(h=>h.kind==='swap').length,3);
});
test('swap uses stable original slots and preserves the document while previewing',()=>{
  const doc=fixture(),p=smartArrangement(doc,['a','b','c'])!,before=structuredClone(doc);
  assert.equal(arrangementTarget(p,'a',{x:260,y:40}),'c');assert.equal(arrangementTarget(p,'a',{x:60,y:40}),undefined);assert.equal(arrangementTarget(p,'a',{x:500,y:40}),undefined);
  assert.deepEqual(arrangementUpdates(p,{kind:'swap',sourceId:'a',targetId:'c'}).map(n=>[n.id,n.x]),[['c',20],['b',120],['a',220]]);assert.deepEqual(doc,before);
});
test('unequal-width swap reflows the row without changing dimensions or edge gaps',()=>{
  const doc=fixture();doc.nodes.b.width=110;doc.nodes.c.x=260;const store=new DocumentStore(doc),c=new DesignerCommands(store);c.arrange(['a','b','c'],{kind:'swap',sourceId:'a',targetId:'b'});
  const d=store.getSnapshot();assert.equal(d.nodes.b.x,20);assert.equal(d.nodes.a.x,150);assert.equal(d.nodes.c.x,260);assert.equal(d.nodes.b.width,110);assert.deepEqual(d.nodes.frame.children,doc.nodes.frame.children);
  store.undo();assert.deepEqual(store.getSnapshot(),doc);
});
test('grid swap exchanges rows and preserves each affected row spacing',()=>{
  const doc=fixture();added(doc,'d',20,160);added(doc,'e',120,160);added(doc,'f',220,160);const store=new DocumentStore(doc),c=new DesignerCommands(store);
  c.arrange(['a','b','c','d','e','f'],{kind:'swap',sourceId:'a',targetId:'e'});const d=store.getSnapshot();assert.deepEqual([d.nodes.a.x,d.nodes.a.y,d.nodes.e.x,d.nodes.e.y],[120,160,20,20]);assert.equal(d.nodes.d.x,20);assert.equal(d.nodes.c.x,220);
});
test('vertical swap preserves gaps and perpendicular positions',()=>{
  const doc=fixture(true),p=smartArrangement(doc,['a','b','c'])!;const u=arrangementUpdates(p,{kind:'swap',sourceId:'a',targetId:'c'});assert.deepEqual(u.map(n=>[n.id,n.x,n.y]),[['c',20,20],['b',20,120],['a',20,220]]);
});
test('rotated and mirrored parents keep local design-pixel gaps',()=>{
  const doc=fixture();doc.nodes.frame.rotation=33;doc.nodes.frame.flipX=true;doc.nodes.b.rotation=10;const p=smartArrangement(doc,['a','b','c'])!;
  const h=arrangementHandles(p).find(h=>h.kind==='gap')!;const world=transformPoint(p.matrix,h.point),local=transformPoint(invert(p.matrix),world);near(local.x,h.point.x);near(local.y,h.point.y);
  const u=arrangementUpdates(p,{kind:'gap',axis:'x',value:25});const boxes=u.map(n=>nodeBounds({...doc.nodes[n.id],...n}));near(boxes[1].x-boxes[0].x-boxes[0].width,25);near(boxes[2].x-boxes[1].x-boxes[1].width,25);
});
test('zero gap is valid; invalid gaps, foreign targets and out-of-range coordinates fail atomically',()=>{
  const d=fixture(),store=new DocumentStore(d),c=new DesignerCommands(store);c.arrange(['a','b','c'],{kind:'gap',axis:'x',value:0});assert.equal(store.getSnapshot().nodes.b.x,100);store.undo();
  for(const value of [-80,NaN,Infinity,100001])assert.throws(()=>c.arrange(['a','b','c'],{kind:'gap',axis:'x',value}));
  assert.throws(()=>c.arrange(['a','b','c'],{kind:'swap',sourceId:'a',targetId:'absent'}));assert.deepEqual(store.getSnapshot(),d);
  const edge=fixture();for(const n of Object.values(entries(edge)))n.x+=999500;const p=smartArrangement(edge,['a','b','c'])!;assert.throws(()=>arrangementUpdates(p,{kind:'gap',axis:'x',value:100000}),/坐标范围/);
});

test('explicit tidy arranges scattered unequal layers without resizing or changing their stack order',()=>{
  const d=fixture();d.nodes.a.x=200;d.nodes.a.y=20;d.nodes.b.x=20;d.nodes.b.y=160;d.nodes.b.height=110;d.nodes.c.x=400;d.nodes.c.y=330;
  const before=structuredClone(d),p=arrangementSelection(d,['c','b','a'])!;assert.equal(smartArrangement(d,['a','b','c']),undefined);assert.equal(tidyDefaults(p).columns,2);
  const store=new DocumentStore(d),c=new DesignerCommands(store);c.arrange(['c','b','a'],{kind:'tidy',columns:2,horizontalGap:24,verticalGap:32});const next=store.getSnapshot();
  assert.deepEqual(['a','b','c'].map(id=>[next.nodes[id].x,next.nodes[id].y]),[[20,20],[124,20],[20,162]]);assert.equal(next.nodes.b.height,110);assert.deepEqual(next.nodes.frame.children,d.nodes.frame.children);assert.deepEqual(d,before);
  store.undo();assert.deepEqual(store.getSnapshot(),before);assert.equal(store.canUndo,false);store.redo();assert.deepEqual(store.getSnapshot(),next);
});

test('tidy permits one row or column and a ragged final row with stable spatial order',()=>{
  const d=fixture();added(d,'d',20,160);added(d,'e',140,160);const ids=['e','c','a','d','b'],p=arrangementSelection(d,ids)!;
  for(const columns of [1,2,5]){const u=arrangementUpdates(p,{kind:'tidy',columns,horizontalGap:10,verticalGap:20});assert.deepEqual(u.map(n=>n.id),['a','b','c','d','e']);for(const [i,n]of u.entries()){near(n.x,20+i%columns*90);near(n.y,20+Math.floor(i/columns)*80);}}
});

test('negative gaps survive rebuilding the plan, undo and native file round trip',async()=>{
  const d=fixture(),store=new DocumentStore(d),c=new DesignerCommands(store);c.arrange(['a','b','c'],{kind:'gap',axis:'x',value:-16});const next=store.getSnapshot();assert.deepEqual(['a','b','c'].map(id=>next.nodes[id].x),[20,84,148]);
  assert.deepEqual(arrangementGaps(smartArrangement(next,['a','b','c'])!,'x'),[-16,-16]);assertDocument(next);assert.ok(diffScene(d,next).length);
  const blob=packNativeFile(next,'Negative spacing',[]);assert.deepEqual(unpackNativeFile(new Uint8Array(await blob.arrayBuffer())).scene,next);store.undo();assert.deepEqual(store.getSnapshot(),d);
});

test('a grid with negative gaps on both axes retains all handles after refresh',()=>{
  const d=fixture();for(const [i,id]of ['d','e','f'].entries())added(d,id,20+i*100,160);const ids=['a','b','c','d','e','f'],store=new DocumentStore(d),c=new DesignerCommands(store);
  c.arrange(ids,{kind:'tidy',columns:3,horizontalGap:-16,verticalGap:-12});const p=smartArrangement(store.getSnapshot(),ids)!;assert.ok(p);assert.deepEqual(arrangementGaps(p,'x'),[-16,-16,-16,-16]);assert.deepEqual(arrangementGaps(p,'y'),[-12]);assert.equal(arrangementHandles(p).filter(h=>h.kind==='swap').length,6);
  c.arrange(ids,{kind:'gap',axis:'y',value:30});assert.deepEqual(ids.map(id=>store.getSnapshot().nodes[id].y),[20,20,20,110,110,110]);
});

test('unequal-height cross-row swap moves later rows while retaining original row gaps',()=>{
  const d=fixture();d.nodes.b.height=100;for(const [i,id]of ['d','e','f'].entries())added(d,id,20+i*100,160,80,id==='e'?180:60);added(d,'g',20,380);added(d,'h',120,380);const ids=['a','b','c','d','e','f','g','h'],store=new DocumentStore(d),c=new DesignerCommands(store);
  c.arrange(ids,{kind:'swap',sourceId:'a',targetId:'e'});const next=store.getSnapshot();assert.deepEqual([next.nodes.e.x,next.nodes.e.y,next.nodes.a.x,next.nodes.a.y],[20,20,120,240]);assert.equal(next.nodes.d.y,240);assert.equal(next.nodes.f.y,240);assert.equal(next.nodes.g.y,340);assert.equal(next.nodes.h.y,340);assert.equal(next.nodes.e.height,180);assert.deepEqual(next.nodes.frame.children,d.nodes.frame.children);
  store.undo();assert.deepEqual(store.getSnapshot(),d);
});

test('cross-axis gap uses row envelopes so shorter items never split their row',()=>{
  const d=fixture();d.nodes.a.height=120;added(d,'d',20,190,80,90);added(d,'e',120,190,80,30);added(d,'f',220,190,80,40);const ids=['a','b','c','d','e','f'],p=smartArrangement(d,ids)!;
  assert.deepEqual(arrangementGaps(p,'y'),[50]);const u=arrangementUpdates(p,{kind:'gap',axis:'y',value:16});assert.deepEqual(u.map(n=>n.y),[20,20,20,156,156,156]);const handle=arrangementHandles(p,u).find(h=>h.kind==='gap'&&h.axis==='y')!;assert.ok(handle.kind==='gap');assert.equal(handle.value,16);
});

test('ragged single-item rows participate in stable swaps and their following band reflow',()=>{
  const d=fixture();added(d,'d',20,160,120,140);added(d,'e',20,340);const ids=['a','b','c','d','e'],p=smartArrangement(d,ids)!;
  assert.equal(arrangementTarget(p,'a',{x:50,y:210}),'d');assert.equal(arrangementHandles(p).filter(h=>h.kind==='swap').length,5);const updates=arrangementUpdates(p,{kind:'swap',sourceId:'a',targetId:'d'});assert.equal(updates.find(n=>n.id==='e')!.y,340);assert.equal(updates.find(n=>n.id==='a')!.y,240);
});

test('tidy uses rotated bounds in mirrored containers without altering node transforms or children',()=>{
  const d=fixture();d.nodes.frame.rotation=42;d.nodes.frame.flipX=true;d.nodes.a.rotation=30;d.nodes.b.flipY=true;d.nodes.a.type='frame';d.nodes.a.layout=structuredClone(d.nodes.frame.layout);d.nodes.a.clipContent=false;added(d,'nested',4,8,20,20,'a');const store=new DocumentStore(d),c=new DesignerCommands(store);
  c.arrange(['a','b','c'],{kind:'tidy',columns:2,horizontalGap:15,verticalGap:20});const next=store.getSnapshot(),a=nodeBounds(next.nodes.a),b=nodeBounds(next.nodes.b),last=nodeBounds(next.nodes.c);near(b.x-a.x-a.width,15);near(last.y-Math.max(a.y+a.height,b.y+b.height),20);assert.equal(next.nodes.a.rotation,30);assert.equal(next.nodes.b.flipY,true);assert.deepEqual(next.nodes.nested,d.nodes.nested);
});

test('tidy refuses invalid layout parameters or locked ancestors atomically and menu respects edit permission',()=>{
  const d=fixture(),store=new DocumentStore(d),c=new DesignerCommands(store),ids=['a','b','c'];
  for(const options of [{columns:0},{columns:1.5},{columns:4},{horizontalGap:NaN},{verticalGap:Infinity},{horizontalGap:-1000},{columns:1,verticalGap:-1000}])assert.throws(()=>c.arrange(ids,{kind:'tidy',...options}));assert.deepEqual(store.getSnapshot(),d);assert.equal(store.canUndo,false);
  assert.equal(editorMenu(d,ids,{canEdit:false,clipboard:false,properties:false}).find(m=>m.id==='tidy')!.disabled,true);assert.equal(editorMenu(d,ids,{canEdit:true,clipboard:false,properties:false}).find(m=>m.id==='tidy')!.disabled,false);
  const locked=structuredClone(d);locked.nodes.frame.locked=true;assert.throws(()=>new DesignerCommands(new DocumentStore(locked)).arrange(ids,{kind:'tidy'}));
});
test('arranging component instances preserves child content and references',()=>{
  const doc=fixture(),store=new DocumentStore(doc),c=new DesignerCommands(store),main=c.createComponent(['a']);
  const first=c.insertInstance(main,'frame'),second=c.insertInstance(main,'frame');c.geometry([{id:main,x:20,y:250},{id:first,x:140,y:250},{id:second,x:260,y:250}]);const before=store.getSnapshot();
  c.arrange([main,first,second],{kind:'gap',axis:'x',value:30});const next=store.getSnapshot();assert.equal(next.nodes[first].instance!.componentId,main);assert.equal(next.nodes[second].x,240);assert.deepEqual(next.nodes[first].children,before.nodes[first].children);
  store.undo();assert.deepEqual(store.getSnapshot(),before);
});
