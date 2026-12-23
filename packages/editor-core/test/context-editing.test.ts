import test from 'node:test';
import assert from 'node:assert/strict';
import {assertDocument,type DesignDocument} from '@design/document';
import {DocumentStore,DesignerCommands,makeNode,worldMatrix,nodeBounds,unionBounds,multiply,localMatrix,marqueeSelection,resizedTransform,renderTransform} from '../src';
import {commandEnabled,editorMenu,type MenuItem} from '../src/context-menu';
import {resolveShortcut,shortcutLabel} from '../src/shortcuts';
import {selectionSVG} from '../../renderer-konva/src/svg';
import {exportPlan,exportScene,exportTransform} from '../../renderer-konva/src/export-plan';
import {toCSS,measureBetween} from '../../inspector/src';
function setup(){const store=new DocumentStore({schemaVersion:3,pages:[{id:'page',name:'页面',children:[]}],nodes:{},styles:{}}),c=new DesignerCommands(store);return {store,c,add(type:Parameters<typeof makeNode>[0]='rect',parent='page',x=10,y=20,width=80,height=40){const n=makeNode(type,parent,{x,y,width,height});if(type==='image'){n.assetId='11111111-1111-4111-8111-111111111111';n.imageFit='cover';}c.add(n);return n.id;}};}
const close=(a:number[],b:number[])=>a.forEach((v,i)=>assert.ok(Math.abs(v-b[i])<1e-6,`${i}: ${v} != ${b[i]}`));
const values=(b:ReturnType<typeof nodeBounds>)=>[b.x,b.y,b.width,b.height];

test('pointer paste aligns world bounds under rotated mirrored parents; one undo',()=>{
 const {store,c,add}=setup(),frame=add('frame'),source=add('rect');c.patch([frame],{rotation:30});c.flip([frame],'x');
 const before=store.getSnapshot(),ids=c.pasteAt(c.capture([source]),frame,{x:320,y:460}),doc=store.getSnapshot();
 const box=nodeBounds(doc.nodes[ids[0]],worldMatrix(doc,ids[0]));close([box.x,box.y],[320,460]);assert.equal(doc.nodes[ids[0]].parentId,frame);
 assertDocument(doc);store.undo();assert.deepEqual(store.getSnapshot(),before);store.redo();assert.deepEqual(store.getSnapshot(),doc);
});
test('replace paste preserves parent and stack slots and is atomic across targets',()=>{
 const {store,c,add}=setup(),source=add('ellipse','page',10,20,30,20),a=add('rect','page',100,100,100,60),b=add('rect','page',300,100,80,80);
 const before=store.getSnapshot(),copies=c.pasteReplace(c.capture([source]),[a,b]),doc=store.getSnapshot();
 assert.deepEqual(doc.pages[0].children,[source,...copies]);assert.equal(doc.nodes[a],undefined);assert.equal(doc.nodes[b],undefined);
 close([doc.nodes[copies[0]].x,doc.nodes[copies[0]].y,doc.nodes[copies[0]].width],[135,120,30]);assert.equal(doc.nodes[copies[1]].parentId,'page');
 store.undo();assert.deepEqual(store.getSnapshot(),before);store.redo();assert.deepEqual(store.getSnapshot(),doc);
 c.toggle(copies[1],'locked');const locked=store.getSnapshot();assert.throws(()=>c.pasteReplace(c.capture([source]),copies),/解锁/);assert.equal(store.getSnapshot(),locked);
});
test('paste appearance changes style while preserving text, geometry, assets and names',()=>{
 const {store,c,add}=setup(),a=add('text'),b=add('text','page',250,120);c.patch([a],{opacity:.4,paint:{fill:'#FF0000FF',stroke:'#00FF00FF',strokeWidth:2,radius:4},text:{...store.getSnapshot().nodes[a].text!,fontSize:36,content:'不要替换内容'}});
 c.patch([b],{name:'目标名称',text:{...store.getSnapshot().nodes[b].text!,content:'保留目标文本'}});const before=store.getSnapshot();c.pasteProperties([b],c.captureProperties(a));const after=store.getSnapshot().nodes[b];
 assert.equal(after.text!.content,'保留目标文本');assert.equal(after.text!.fontSize,36);assert.equal(after.x,250);assert.equal(after.name,'目标名称');assert.equal(after.opacity,.4);assert.equal(after.paint.strokeWidth,2);
 store.undo();assert.deepEqual(store.getSnapshot(),before);
});
test('flip preserves positive dimensions and descendants, survives reparent and undo',()=>{
 const {store,c,add}=setup(),frame=add('frame','page',100,100,300,400),child=add('text',frame,20,30,80,40),other=add('frame','page',700,300,400,400);c.patch([frame],{rotation:25});
 const before=store.getSnapshot(),bounds=nodeBounds(before.nodes[frame],worldMatrix(before,frame));c.flip([frame],'x');const flipped=store.getSnapshot();
 close(values(nodeBounds(flipped.nodes[frame],worldMatrix(flipped,frame))),values(bounds));assert.equal(flipped.nodes[frame].flipX,true);assert.equal(flipped.nodes[child].x,20);
 const matrix=worldMatrix(flipped,child);c.moveLayers([child],other);close(worldMatrix(store.getSnapshot(),child),matrix);
 store.undo();assert.deepEqual(store.getSnapshot(),flipped);store.undo();assert.deepEqual(store.getSnapshot(),before);store.redo();assert.deepEqual(store.getSnapshot(),flipped);
});
test('mirrored transformer resize recovers rotation and position from its reflected matrix',()=>{
 const {store,c,add}=setup(),id=add('frame','page',40,60,240,160);c.flip([id],'x');const n=store.getSnapshot().nodes[id];
 // Konva reports rotation=180, scaleX=1.25, scaleY=-1.25 with compensating offsets.
 const matrix:[number,number,number,number,number,number]=[-1.25,0,0,1.25,340,60],pose=resizedTransform(n,matrix);
 close([pose.x,pose.y,pose.width,pose.height,pose.rotation],[40,60,300,200,0]);c.geometry([{id,...pose}]);
 assert.equal(store.getSnapshot().nodes[id].flipX,true);close(values(nodeBounds(store.getSnapshot().nodes[id])),[40,60,300,200]);
});
test('multi flip reflects world geometry under different rotated parents and double flip restores',()=>{
 const {store,c,add}=setup(),a=add('frame'),b=add('frame','page',350,100),x=add('rect',a),y=add('text',b);c.patch([a],{rotation:20});c.patch([b],{rotation:-30});
 const before=store.getSnapshot(),ids=[x,y],box=unionBounds(ids.map(id=>nodeBounds(before.nodes[id],worldMatrix(before,id))));
 c.flip(ids,'x');const after=store.getSnapshot(),reflection:[number,number,number,number,number,number]=[-1,0,0,1,2*box.x+box.width,0];
 for(const id of ids)close(worldMatrix(after,id),multiply(reflection,worldMatrix(before,id)));
 c.flip(ids,'x');for(const id of ids)close(worldMatrix(store.getSnapshot(),id),worldMatrix(before,id));assertDocument(store.getSnapshot());
});
test('flipped automatic layout retains layout order and reflects rendered children',()=>{
 const {store,c,add}=setup(),f=add('frame'),a=add('rect',f),b=add('rect',f);c.autoLayout([f]);const before=store.getSnapshot();c.flip([f],'x');const doc=store.getSnapshot();
 assert.deepEqual(doc.nodes[f].children,[a,b]);assert.equal(doc.nodes[a].x,before.nodes[a].x);assert.ok(nodeBounds(doc.nodes[a],worldMatrix(doc,a)).x>nodeBounds(doc.nodes[b],worldMatrix(doc,b)).x);
 assert.throws(()=>c.flip([a,b],'x'),/自动布局/);
});
test('flipped frame clipping and hit selection retain polygon orientation',()=>{
 const {store,c,add}=setup(),f=add('frame','page',100,100,200,200),a=add('rect',f,20,20,40,40);c.flip([f],'x');const doc=store.getSnapshot(),b=nodeBounds(doc.nodes[a],worldMatrix(doc,a));
 assert.deepEqual(marqueeSelection(doc,'page',{x:b.x-1,y:b.y-1,width:b.width+2,height:b.height+2}),[a]);
});
test('reflected exports and inspector report the same transforms including normalized frames',()=>{
 const {store,c,add}=setup(),f=add('frame'),a=add('text',f);c.flip([f],'x');c.flip([a],'y');const doc=store.getSnapshot(),svg=selectionSVG(doc,{ids:[f]},{imageData:{},textLayout:()=>[]});
 assert.match(svg,/matrix\(-1 0 0 1 80 0\)/);assert.match(toCSS(doc,f),/scale\(-1, 1\)/);
 const plan=exportPlan(doc,{ids:[a]}),pose=exportTransform(doc,a,plan),scene=exportScene(doc,plan).scene;
 close(localMatrix({...doc.nodes[a],...pose}),localMatrix(scene.nodes[a]));const m=worldMatrix(doc,a);m[4]-=plan.bounds.x;m[5]-=plan.bounds.y;close(localMatrix({...doc.nodes[a],...pose}),m);
 assert.ok(measureBetween(doc,f,a));
});
test('flip override persists on component instances and resets with the master',()=>{
 const {store,c,add}=setup(),f=add('frame'),a=add('rect',f);const main=c.createComponent([f]),instance=c.insertInstance(main,'page');c.flip([instance],'x');
 assert.equal(store.getSnapshot().nodes[instance].flipX,true);assert.ok(store.getSnapshot().nodes[instance].instance!.overrides[main].includes('flipX'));
 c.patch([a],{paint:{...store.getSnapshot().nodes[a].paint,fill:'#ABCDEFff'}});assert.equal(store.getSnapshot().nodes[instance].flipX,true);c.resetInstance(instance);assert.equal(store.getSnapshot().nodes[instance].flipX,undefined);
});
test('integer alignment and wrapper preserve undo, locked objects and page copies',()=>{
 const {store,c,add}=setup(),a=add('rect','page',10.4,20.6,80.2,40.8),b=add('rect','page',120,40);c.roundGeometry([a],'position');assert.equal(store.getSnapshot().nodes[a].y,21);c.roundGeometry([a],'size');assert.equal(store.getSnapshot().nodes[a].height,41);
 const before=store.getSnapshot(),m=worldMatrix(before,a),frame=c.wrap([a,b]);close(worldMatrix(store.getSnapshot(),a),m);store.undo();assert.deepEqual(store.getSnapshot(),before);
 const slice=c.createSlice('page',{x:0,y:0,width:40,height:40}),withSlice=store.getSnapshot();
 const page=c.duplicatePage('page'),doc=store.getSnapshot();assert.equal(doc.pages.length,2);assert.equal(doc.pages.find(p=>p.id===page)!.children.length,2);assert.equal(Object.values(doc.slices!).find(s=>s.pageId===page)?.width,40);assertDocument(doc);store.undo();assert.deepEqual(store.getSnapshot(),withSlice);store.undo();assert.deepEqual(store.getSnapshot(),before);
 c.setFlag([a,b],'locked',true);const locked=store.getSnapshot();assert.throws(()=>c.roundGeometry([a,b],'position'));assert.equal(store.getSnapshot(),locked);c.setFlag([a,b],'locked',false);
});
const flatten=(items:MenuItem[]):MenuItem[]=>items.flatMap(i=>[i,...flatten(i.children||[])]);
test('menus expose contextual commands with readonly and ancestor-lock restrictions',()=>{
 const {store,c,add}=setup(),f=add('frame'),a=add('rect',f),b=add('image',f);const options={canEdit:true,clipboard:true,properties:true};
 let menu=flatten(editorMenu(store.getSnapshot(),[b],options));assert.ok(menu.find(i=>i.id==='crop'&&!i.disabled));assert.equal(menu.find(i=>i.id==='editText'),undefined);
 c.toggle(f,'locked');menu=flatten(editorMenu(store.getSnapshot(),[a,b],options));for(const action of ['pasteReplace','group','flipX','lock'])assert.ok(menu.find(i=>i.id===action)!.disabled);assert.equal(menu.find(i=>i.id==='copy')!.disabled,false);
 const readonly=flatten(editorMenu(store.getSnapshot(),[f],{...options,canEdit:false}));for(const action of ['pasteReplace','rename','lock','flipY','autoLayout'])assert.ok(readonly.find(i=>i.id===action)!.disabled);
 assert.equal(flatten(editorMenu(store.getSnapshot(),[],{...options,pageId:'page'})).find(i=>i.id==='deletePage')!.disabled,true);
});
test('new shortcuts handle macOS Option characters, IME and Windows modifiers',()=>{
 const key=(key:string,extra:object={})=>resolveShortcut({key,ctrlKey:false,metaKey:false,altKey:false,shiftKey:false,...extra});
 assert.equal(key('ç',{code:'KeyC',metaKey:true,altKey:true}),'copyProperties');assert.equal(key('v',{ctrlKey:true,altKey:true}),'pasteProperties');assert.equal(key('r',{metaKey:true,shiftKey:true}),'pasteReplace');
 assert.equal(key('H',{shiftKey:true}),'flipX');assert.equal(key('V',{shiftKey:true}),'flipY');assert.equal(key('a',{shiftKey:true}),'autoLayout');assert.equal(key('l',{ctrlKey:true,shiftKey:true}),'lock');assert.equal(key('v',{ctrlKey:true,altKey:true,isComposing:true}),undefined);
});

test('context menus and keyboard actions share selection, clipboard, lock and platform rules',()=>{
 const {store,c,add}=setup(),f=add('frame'),a=add('rect',f),b=add('ellipse',f),options={canEdit:true,clipboard:true,properties:true};
 const menu=(ids:string[],overrides:Partial<typeof options>&{canvas?:boolean}={})=>editorMenu(store.getSnapshot(),ids,{...options,...overrides});
 for(const canvas of [true,false]){
  const list=menu([a,b],{canvas});
  assert.deepEqual(list.slice(0,5).map(i=>i.id),['copy','cut','paste','pasteInPlace','duplicate']);
  assert.equal(commandEnabled(list,'pasteHere'),canvas);
  assert.equal(commandEnabled(list,'group'),true);
  assert.equal(commandEnabled(list,'editText'),false);
  assert.equal(commandEnabled(list,'copyProperties'),false);
  for(const action of ['cut','paste','pasteInPlace','group','rename','delete','flipX','up','pasteReplace','pasteProperties'])
   assert.equal(commandEnabled(menu([a,b],{canEdit:false,canvas}),action),false,action);
 }
 assert.equal(commandEnabled(menu([]),'selectAll'),true);
 assert.equal(commandEnabled(menu([]),'cut'),false);
 assert.equal(commandEnabled(menu([a]),'group'),false);
 assert.equal(commandEnabled(menu([a],{clipboard:false}),'pasteInPlace'),false);
 assert.equal(commandEnabled(menu([a],{properties:false}),'pasteProperties'),false);
 c.toggle(a,'locked');
 assert.equal(commandEnabled(menu([a]),'copy'),true);
 assert.equal(commandEnabled(menu([a]),'lock'),true);
 for(const action of ['cut','delete','group','flipX','visibility','duplicate'])assert.equal(commandEnabled(menu([a,b]),action),false);
 assert.equal(commandEnabled([{id:'parent',label:'',disabled:true,children:[{id:'child',label:''}]}],'child'),false);
 assert.equal(shortcutLabel('Mod+Alt+Shift+V','MacIntel'),'⌘+⌥+⇧+V');
 assert.equal(shortcutLabel('Mod+Alt+Shift+V','Win32'),'Ctrl+Alt+Shift+V');
});

test('all menu shortcut hints resolve to the same command on Mac and Windows',()=>{
 const {store,add}=setup(),f=add('frame'),a=add('text',f),b=add('ellipse',f);
 const check=(items:MenuItem[])=>{for(const i of items){
   if(i.children)check(i.children);
   if(!i.shortcut)continue;
   const keys=i.shortcut.split('+'),key=keys.at(-1)!;
   for(const mac of [false,true]){
     const mod=keys.includes('Mod');
     assert.equal(resolveShortcut({key,metaKey:mod&&mac,ctrlKey:mod&&!mac,altKey:keys.includes('Alt'),shiftKey:keys.includes('Shift')}),i.id,i.shortcut);
   }
 }};
 for(const ids of [[],[a],[a,b]])check(editorMenu(store.getSnapshot(),ids,{canEdit:true,clipboard:true,properties:true,canvas:true}));
});
