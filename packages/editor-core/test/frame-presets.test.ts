import test from 'node:test';
import assert from 'node:assert/strict';
import {DocumentStore,DesignerCommands,makeNode,nodeBounds,worldMatrix} from '../src';
import {framePresetGroups,presetFrame} from '../src/frame-presets';

test('presets create named independent frames without covering rotated roots; one undo removes only the new frame',()=>{
 const store=new DocumentStore({schemaVersion:3,pages:[{id:'p',name:'Page',children:[]}],nodes:{},styles:{}}),c=new DesignerCommands(store);
 const existing=makeNode('frame','p',{x:100,y:100,width:300,height:400});existing.rotation=25;c.add(existing);const baseline=store.getSnapshot(),preset={name:'Phone',width:390,height:844};
 const n=presetFrame(baseline,'p',preset,{x:250,y:250},[existing.id]);c.add(n);
 assert.equal(n.parentId,'p');assert.equal(n.name,'Phone - 1');const b=nodeBounds(existing,worldMatrix(baseline,existing.id));assert.ok(n.x>=b.x+b.width+80);assert.equal(n.y,b.y);
 const second=presetFrame(store.getSnapshot(),'p',preset,{x:n.x+195,y:n.y+422});assert.equal(second.name,'Phone - 2');assert.ok(second.x>=n.x+n.width+80);
 store.undo();assert.deepEqual(store.getSnapshot(),baseline);store.redo();assert.equal(store.getSnapshot().nodes[n.id].width,390);
});

test('preset dimensions and all categories create valid documents; invalid custom sizes are rejected before mutation',()=>{
 const store=new DocumentStore({schemaVersion:3,pages:[{id:'p',name:'Page',children:[]}],nodes:{},styles:{}}),c=new DesignerCommands(store);
 assert.deepEqual(framePresetGroups.map(g=>g.name),['手机','平板','桌面','幻灯片','手表','纸张','社媒']);
 for(const group of framePresetGroups)for(const preset of group.items){const baseline=store.getSnapshot();c.add(presetFrame(baseline,'p',preset,{x:0,y:0}));store.undo();assert.deepEqual(store.getSnapshot(),baseline);}
 for(const width of [0,-1,NaN,Infinity,100001])assert.throws(()=>presetFrame(store.getSnapshot(),'p',{name:'Custom',width,height:100},{x:0,y:0}),/宽高/);
 assert.equal(Object.keys(store.getSnapshot().nodes).length,0);
});
