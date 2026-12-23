import test from 'node:test';
import assert from 'node:assert/strict';
import {DocumentStore,DesignerCommands,makeNode,transformPoint,worldMatrix} from '../src';
import {measurementHoverTarget,measureLayers} from '../src/layer-measurement';
import {createMoveSnapContext,snapMove,type MoveSnapContext} from '../src/smart-spacing';
import {dragDelta} from '../../renderer-konva/src/drag-delta';
const setup=()=>{
 const store=new DocumentStore({schemaVersion:3,pages:[{id:'page',name:'页面',children:[]}],nodes:{},styles:{}}),c=new DesignerCommands(store);
 const add=(id:string,x:number,y:number,width=80,height=60,parentId='page',type:'frame'|'rect'|'group'='rect')=>{const n=makeNode(type,parentId,{x,y,width,height});n.id=id;c.add(n);return n;};
 return {store,c,add};
};
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
const distances=(value:ReturnType<typeof measureLayers>)=>value?.lines.map(l=>Number(l.distance.toFixed(6)));
const context=(moving={x:208,y:0,width:80,height:60},targets=[{id:'a',x:0,y:0,width:80,height:60},{id:'b',x:104,y:0,width:80,height:60}]):MoveSnapContext=>({moving,targets,references:{x:[],y:[]},automatic:false});

test('Option measurement reports sibling gaps, diagonal extension lines and touching edges without document writes',()=>{
 const {store,add}=setup();add('a',0,0);add('b',112,0);add('c',132,100);add('touch',80,0);
 const doc=store.getSnapshot();assert.deepEqual(distances(measureLayers(doc,['a'],'b')),[32]);
 const diagonal=measureLayers(doc,['a'],'c')!;assert.deepEqual(distances(diagonal),[52,40]);assert.equal(diagonal.lines[0].extensions?.length,1);
 assert.deepEqual(distances(measureLayers(doc,['a'],'touch')),[0]);assert.equal(store.getSnapshot(),doc);
});
test('hover respects group editing scope, selected-self fallback, locked reference layers and hidden ancestors',()=>{
 const {store,c,add}=setup();add('f',0,0,400,300,'page','frame');add('g',20,20,200,200,'f','group');add('a',0,0,40,40,'g');add('b',60,0,40,40,'g');add('outside',350,50,20,20,'f');
 let doc=store.getSnapshot();assert.equal(measurementHoverTarget(doc,['outside'],'a'),'g');assert.equal(measurementHoverTarget(doc,['a'],'b'),'b');assert.equal(measurementHoverTarget(doc,['a'],'a'),'g');assert.equal(measurementHoverTarget(doc,['g'],'a'),'a');
 c.toggle('b','locked');doc=store.getSnapshot();assert.equal(measurementHoverTarget(doc,['a'],'b'),'b');
 c.toggle('g','visible');doc=store.getSnapshot();assert.equal(measurementHoverTarget(doc,['outside'],'a'),undefined);assert.equal(measureLayers(doc,['outside'],'b'),undefined);
});
test('parent padding, inverse containment and partial overlap show edge distances',()=>{
 const {store,add}=setup();add('f',100,100,300,200,'page','frame');add('a',20,30,80,60,'f');add('b',50,50,100,80,'f');const doc=store.getSnapshot();
 assert.deepEqual(distances(measureLayers(doc,['a'],'f')),[20,200,30,110]);assert.deepEqual(distances(measureLayers(doc,['f'],'a')),[20,200,30,110]);
 assert.deepEqual(distances(measureLayers(doc,['a'],'b')),[30,50,20,40]);
});
test('nested rotated/mirrored measurements use common container axes and world endpoints',()=>{
 const {store,c,add}=setup();add('f',500,100,400,300,'page','frame');add('a',20,40,80,60,'f');add('b',132,40,80,60,'f');c.patch(['f'],{rotation:90});c.flip(['f'],'x');const doc=store.getSnapshot(),m=measureLayers(doc,['a'],'b')!;
 assert.deepEqual(distances(m),[32]);const start=transformPoint(worldMatrix(doc,'f'),{x:100,y:70});near(m.lines[0].from.x,start.x);near(m.lines[0].from.y,start.y);
 near(Math.hypot(m.lines[0].to.x-m.lines[0].from.x,m.lines[0].to.y-m.lines[0].from.y),32);
});
test('multi-selection measurement uses outer bounds and rejects self, hidden selections and other pages',()=>{
 const {store,add}=setup();add('a',0,0,40,60);add('b',60,0,40,60);add('c',132,0,40,60);let doc=store.getSnapshot();assert.deepEqual(distances(measureLayers(doc,['a','b'],'c')),[32]);assert.equal(measureLayers(doc,['a'],'a'),undefined);assert.equal(measureLayers(doc,[],'a'),undefined);
 const copy=structuredClone(doc);copy.pages.push({id:'other',name:'other',children:['c']});copy.pages[0].children=copy.pages[0].children.filter(id=>id!=='c');copy.nodes.c.parentId='other';assert.equal(measureLayers(copy,['a'],'c'),undefined);
});
test('moving between two neighbours snaps to equal positive gaps',()=>{
 const ctx=context({x:101,y:0,width:80,height:60},[{id:'left',x:0,y:0,width:80,height:60},{id:'right',x:208,y:0,width:80,height:60}]);
 const result=snapMove(ctx,{x:0,y:0},1);near(result.delta.x,3);assert.deepEqual(result.gaps.filter(g=>g.axis==='x').map(g=>g.distance),[24,24]);
});
test('repeated spacing extends to either side and vertically with unequal layer sizes',()=>{
 const right=snapMove(context(),{x:4,y:0},1);near(right.delta.x,0);assert.deepEqual(right.gaps.map(g=>g.distance),[24,24]);
 const left=snapMove(context({x:-132,y:0,width:104,height:60}),{x:0,y:0},1);near(left.delta.x,4);assert.deepEqual(left.gaps.map(g=>g.distance),[24,24]);
 const vertical=snapMove(context({x:0,y:172,width:80,height:90},[{id:'a',x:0,y:0,width:80,height:60},{id:'b',x:0,y:84,width:80,height:60}]),{x:0,y:0},1);near(vertical.delta.y,-4);assert.deepEqual(vertical.gaps.map(g=>g.distance),[24,24]);
});
test('snap tolerance remains six screen pixels and labels remain design pixels across zooms',()=>{
 for(const scale of [.07,.5,1,2,8]){const result=snapMove(context(),{x:5/scale,y:0},scale);near(result.delta.x,0);assert.deepEqual(result.gaps.filter(g=>g.axis==='x').map(g=>g.distance),[24,24]);}
 const outside=snapMove(context(),{x:7,y:0},1);near(outside.delta.x,7);assert.equal(outside.gaps.length,0);
});
test('unrelated rows and overlapping reference layers cannot produce false equal gaps',()=>{
 const far=context(undefined,[{id:'a',x:0,y:100,width:80,height:60},{id:'b',x:104,y:100,width:80,height:60}]);assert.equal(snapMove(far,{x:2,y:0},1).gaps.length,0);
 const overlapping=context(undefined,[{id:'a',x:0,y:0,width:130,height:60},{id:'b',x:104,y:0,width:80,height:60}]);assert.equal(snapMove(overlapping,{x:2,y:0},1).gaps.length,0);
});
test('same-row spacing wins over an unrelated heading center, while a closer explicit guide still wins',()=>{
 const ctx=context({x:208,y:140,width:80,height:60},[{id:'a',x:0,y:140,width:80,height:60},{id:'b',x:104,y:140,width:80,height:60},{id:'heading',x:0,y:0,width:500,height:36}]);
 near(snapMove(ctx,{x:3,y:0},1).delta.x,0);ctx.references.x=[212];near(snapMove(ctx,{x:3,y:0},1).delta.x,4);
});
test('horizontal multi-drag retains exact row alignment instead of jumping to a vertical midpoint',()=>{
 const ctx=context({x:137,y:270,width:80,height:60},[{id:'left',x:40,y:270,width:80,height:60},{id:'right',x:248,y:270,width:80,height:60},{id:'above',x:144,y:140,width:80,height:60},{id:'below',x:100,y:390,width:280,height:180}]);
 const result=snapMove(ctx,{x:10,y:0},.34);near(result.delta.x,7);near(result.delta.y,0);assert.deepEqual(result.gaps.filter(g=>g.axis==='x').map(g=>g.distance),[24,24]);
});
test('Shift keeps the locked axis unchanged even with a nearby reference guide',()=>{
 const ctx=context();ctx.references.y=[3];const result=dragDelta({x:4,y:2},true,(d,locked)=>snapMove(ctx,d,1,locked).delta);near(result.x,0);near(result.y,0);
 const locked=snapMove(ctx,{x:0,y:50},1,'x');near(locked.delta.x,0);
});
test('alignment and reference guide snapping coexist; disabling guides excludes only reference candidates',()=>{
 const ctx=context({x:310,y:200,width:80,height:60});ctx.references.x=[314];near(snapMove(ctx,{x:0,y:0},1).delta.x,4);near(snapMove(ctx,{x:0,y:0},1,undefined,false).delta.x,0);
 const edge=snapMove(context({x:85,y:200,width:80,height:60}),{x:0,y:0},1);near(edge.delta.x,-5);assert.ok(edge.alignments.some(a=>a.axis==='x'&&a.value===80));
});
test('multi-layer drag is snapped as a whole, excludes moved roots, and commits/undoes atomically',()=>{
 const {store,c,add}=setup();add('left',0,0);add('right',208,0);add('one',95,0,30,60);add('two',145,0,30,60);const before=store.getSnapshot(),ctx=createMoveSnapContext(before,'page',['one','two']);
 assert.deepEqual(ctx.targets.map(b=>b.id),['left','right']);near(ctx.moving.width,80);
 const result=snapMove(ctx,{x:6,y:0},1);near(result.delta.x,9);
 c.drag(['one','two'].map(id=>({id,x:before.nodes[id].x+result.delta.x,y:before.nodes[id].y})),{parentId:'page'});
 near(store.getSnapshot().nodes.one.x,104);near(store.getSnapshot().nodes.two.x,154);store.undo();assert.deepEqual(store.getSnapshot(),before);store.redo();near(store.getSnapshot().nodes.one.x,104);
});
test('Option duplication uses original layers as references and undo removes only the new copy',()=>{
 const {store,c,add}=setup();add('a',0,0);add('b',104,0);const before=store.getSnapshot(),ctx=createMoveSnapContext(before,'page',['b'],undefined,true);assert.deepEqual(ctx.targets.map(t=>t.id),['a','b']);
 const snapped=snapMove(ctx,{x:108,y:0},1);near(snapped.delta.x,104);const [copy]=c.drag([{id:'b',x:104+snapped.delta.x,y:0}],{duplicate:true,parentId:'page'});
 near(store.getSnapshot().nodes[copy].x,208);near(store.getSnapshot().nodes.b.x,104);store.undo();assert.deepEqual(store.getSnapshot(),before);
});
test('snap context excludes hidden children and follows the destination container',()=>{
 const {store,c,add}=setup();add('f',500,0,600,300,'page','frame');add('hidden',0,0,80,60,'f');add('a',104,0,80,60,'f');add('move',100,200);c.toggle('hidden','visible');
 const ctx=createMoveSnapContext(store.getSnapshot(),'page',['move'],'f');assert.deepEqual(ctx.targets.map(b=>b.id),['a']);near(ctx.targets[0].x,604);near(ctx.parent!.x,500);
});
test('auto-layout sorting keeps its own preview instead of free-placement snapping',()=>{
 const ctx=context();ctx.automatic=true;const result=snapMove(ctx,{x:4,y:3},1);assert.deepEqual(result,{delta:{x:4,y:3},alignments:[],gaps:[]});
});
test('a projected rotated layer can snap without changing its shape or rotation',()=>{
 const {store,c,add}=setup();add('a',0,0);add('b',104,0);add('move',270,0,60,80);c.patch(['move'],{rotation:90});const before=store.getSnapshot(),ctx=createMoveSnapContext(before,'page',['move']);near(ctx.moving.x,190);near(ctx.moving.width,80);
 const result=snapMove(ctx,{x:15,y:0},1);near(result.delta.x,18);assert.deepEqual(result.gaps.map(g=>g.distance),[24,24]);assert.equal(store.getSnapshot(),before);
});
