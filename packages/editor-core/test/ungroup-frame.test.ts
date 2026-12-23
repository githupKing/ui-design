import test from 'node:test';
import assert from 'node:assert/strict';
import {DocumentStore,DesignerCommands,makeNode,worldMatrix} from '../src';
import {importSVG} from '../src/import/svg';

function setup(){const store=new DocumentStore({schemaVersion:3,pages:[{id:'page',name:'Page',children:[]}],nodes:{},styles:{}}),c=new DesignerCommands(store);return {store,c};}
function near(a:number[],b:number[]){a.forEach((v,i)=>assert.ok(Math.abs(v-b[i])<1e-7,`${v} != ${b[i]}`));}

test('ungrouping a container keeps child world placement, opacity and sibling order',()=>{
 const {store,c}=setup(),frame=makeNode('frame','page',{x:100,y:80,width:300,height:200}),a=makeNode('rect',frame.id,{x:10,y:20,width:50,height:40}),b=makeNode('rect',frame.id,{x:100,y:20,width:50,height:40});
 frame.rotation=31;frame.opacity=.5;frame.clipContent=true;
 c.add(frame);c.add(a);c.add(b);
 const before=store.getSnapshot(),wa=worldMatrix(before,a.id),wb=worldMatrix(before,b.id);
 const result=c.ungroup([frame.id]),after=store.getSnapshot();
 assert.deepEqual(result,[a.id,b.id]);
 assert.equal(after.nodes[frame.id],undefined);
 assert.equal(after.nodes[a.id].parentId,'page');
 assert.equal(after.nodes[a.id].opacity,.5);
 assert.equal(after.nodes[a.id].visible,true);
 near(worldMatrix(after,a.id),wa);near(worldMatrix(after,b.id),wb);
 assert.deepEqual(after.pages[0].children,[a.id,b.id]);
 store.undo();assert.deepEqual(store.getSnapshot(),before);
});

test('a locked container still refuses to ungroup',()=>{
 const {store,c}=setup(),frame=makeNode('frame','page',{width:100,height:100}),child=makeNode('rect',frame.id,{width:40,height:40});
 c.add(frame);c.add(child);c.lock([frame.id]);
 const before=store.getSnapshot();
 assert.throws(()=>c.ungroup([frame.id]),/解锁/);
 assert.deepEqual(store.getSnapshot(),before);
});

test('an imported SVG container dissolves into editable vector layers',()=>{
 const imported=importSVG(`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><g fill="#ff0000"><rect x="10" y="10" width="40" height="30"/><path d="M60 10 L110 40 L60 70 Z" fill="#0000ff"/></g></svg>`,'图标');
 const store=new DocumentStore(imported.scene),c=new DesignerCommands(store),page=store.getSnapshot().pages[0],frame=page.children[0];
 assert.equal(store.getSnapshot().nodes[frame].type,'frame');
 const first=c.ungroup([frame]),afterFirst=store.getSnapshot();
 assert.equal(afterFirst.nodes[frame],undefined);
 assert.ok(first.length>=1);
 assert.ok(first.every(id=>afterFirst.nodes[id].parentId===page.id));
 const second=c.ungroup(first),afterSecond=store.getSnapshot();
 assert.equal(second.length,2);
 assert.ok(second.every(id=>afterSecond.nodes[id].type==='path'&&afterSecond.nodes[id].parentId===page.id));
 assert.deepEqual(afterSecond.pages[0].children,second);
});
