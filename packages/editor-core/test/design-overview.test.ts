import test from 'node:test';
import assert from 'node:assert/strict';
import type {DesignDocument} from '@design/document';
import {makeNode} from '../src';
import {designBoards,validDesignFocus} from '../src/design-overview';
function scene(){
 const a=makeNode('frame','page_a',{width:390,height:844}),nested=makeNode('frame',a.id),text=makeNode('text',nested.id),b=makeNode('frame','page_b'),loose=makeNode('text','page_a');
 a.name='首页';a.children=[nested.id];nested.children=[text.id];b.name='设置页';b.visible=false;
 const doc:DesignDocument={schemaVersion:3,pages:[{id:'page_a',name:'移动端',children:[a.id,loose.id]},{id:'page_b',name:'桌面端',children:[b.id]},{id:'page_empty',name:'空页面',children:[]}],nodes:Object.fromEntries([a,nested,text,b,loose].map(n=>[n.id,n])),styles:{}};
 return {doc,a,nested,text,b,loose};
}
test('overview covers every page, preserves loose layers, and does not count nested containers as separate screens',()=>{
 const {doc,a,b,loose}=scene(),before=structuredClone(doc),boards=designBoards(doc);
 assert.deepEqual(boards.map(b=>b.pageId),['page_a','page_a','page_b','page_empty']);
 assert.deepEqual(boards.map(b=>b.ids),[[a.id],[loose.id],[b.id],[]]);
 assert.equal(boards[2].hidden,true);assert.equal(boards[0].width,390);assert.deepEqual(doc,before);
});
test('mode focus keeps nested selections while dropping deleted or cross-page nodes',()=>{
 const {doc,a,text,b}=scene();
 assert.deepEqual(validDesignFocus(doc,{pageId:'page_a',selection:[a.id,text.id,b.id,'deleted']}),{pageId:'page_a',selection:[a.id,text.id]});
 assert.deepEqual(validDesignFocus(doc,{pageId:'deleted_page',selection:[b.id]}),{pageId:'page_a',selection:[]});
 assert.deepEqual(validDesignFocus(doc,{pageId:'page_b',selection:[b.id]}),{pageId:'page_b',selection:[b.id]});
});
test('switching edit and dev preserves the viewport and collapsed panels without altering document data',()=>{
 const {doc,text}=scene(),before=structuredClone(doc);
 const focus={pageId:'page_a',selection:[text.id],viewport:{x:-123.75,y:82.5,zoom:.77},panels:{left:false,right:true},pagesOpen:false};
 const dev=validDesignFocus(doc,focus),edit=validDesignFocus(doc,dev);
 assert.deepEqual(edit,focus);assert.deepEqual(doc,before);
 assert.notEqual(dev.viewport,focus.viewport);assert.notEqual(dev.panels,focus.panels);
 delete doc.nodes[text.id];
 assert.deepEqual(validDesignFocus(doc,dev),{...focus,selection:[]});
});
test('a removed page or invalid camera cannot restore a stale canvas location',()=>{
 const {doc}=scene();
 const focus={pageId:'removed',selection:[],viewport:{x:-900,y:500,zoom:.5},panels:{left:true,right:false}};
 assert.deepEqual(validDesignFocus(doc,focus),{pageId:'page_a',selection:[],panels:focus.panels});
 for(const viewport of [{x:NaN,y:0,zoom:1},{x:0,y:Infinity,zoom:1},{x:0,y:0,zoom:0},{x:0,y:0,zoom:0.0001},{x:0,y:0,zoom:200.0001}])assert.equal(validDesignFocus(doc,{...focus,pageId:'page_a',viewport}).viewport,undefined);
 for(const zoom of [0.0002,1,8,200])assert.equal(validDesignFocus(doc,{...focus,pageId:'page_a',viewport:{x:0,y:0,zoom}}).viewport?.zoom,zoom);
});
