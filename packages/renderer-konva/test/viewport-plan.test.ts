import test from 'node:test';
import assert from 'node:assert/strict';
import type {DesignDocument} from '@design/document';
import {makeNode} from '@design/editor-core';
import {pageBounds,viewportRoots,previewRatio,sceneBounds,viewportNodes} from '../src/viewport-plan';
import {localBounds,transformed} from '../src/export-plan';
import {worldMatrix} from '@design/editor-core';
test('viewport culling preserves overflowing children, rotations, effects, pinned selection and painter order',()=>{
 const frame=makeNode('frame','page',{x:2000,y:0,width:200,height:200}),child=makeNode('rect',frame.id,{x:-1950,y:20,width:40,height:40});frame.children=[child.id];frame.clipContent=false;
 const shadow=makeNode('rect','page',{x:210,y:20,width:10,height:10});shadow.paint.effects=[{type:'shadow',x:-120,y:0,blur:5,color:'#000000ff',visible:true}];
 const rotated=makeNode('rect','page',{x:110,y:80,width:100,height:20});rotated.rotation=90;
 const hidden=makeNode('rect','page');hidden.visible=false;
 const doc:DesignDocument={schemaVersion:3,pages:[{id:'page',name:'Page',children:[frame.id,shadow.id,rotated.id,hidden.id]}],nodes:Object.fromEntries([frame,child,shadow,rotated,hidden].map(n=>[n.id,n])),styles:{}};
 const view={x:0,y:0,width:100,height:100};
 assert.deepEqual([...viewportRoots(pageBounds(doc,'page'),view)],[frame.id,shadow.id,rotated.id]);
 frame.clipContent=true;assert.equal(viewportRoots(pageBounds(doc,'page'),view).has(frame.id),false);
 assert.equal(viewportRoots(pageBounds(doc,'page'),view,[frame.id]).has(frame.id),true);
 child.visible=false;frame.clipContent=false;assert.equal(viewportRoots(pageBounds(doc,'page'),view).has(frame.id),false);
});
test('thumbnail resolution is stable within a zoom band and bounded',()=>{
 assert.equal(previewRatio(.07,2),.25);assert.equal(previewRatio(.1,2),.25);assert.equal(previewRatio(.14,2),.5);assert.equal(previewRatio(.01,8),.03125);
});

function nested(){
 const root=makeNode('frame','page',{width:500,height:10000}),group=makeNode('group',root.id,{x:20,y:20,width:400,height:9000}),near=makeNode('rect',group.id,{x:0,y:0,width:50,height:50}),far=makeNode('text',group.id,{x:0,y:8000,width:200,height:40});
 root.children=[group.id];group.children=[near.id,far.id];
 const doc:DesignDocument={schemaVersion:3,pages:[{id:'page',name:'Page',children:[root.id]}],nodes:Object.fromEntries([root,group,near,far].map(n=>[n.id,n])),styles:{}};
 return {doc,root,group,near,far};
}
test('descendant culling keeps only intersecting branches and the ancestor chain of an offscreen selection',()=>{
 const {doc,root,group,near,far}=nested(),b=sceneBounds(doc,'page'),view={x:0,y:0,width:300,height:200};
 assert.deepEqual([...viewportNodes(doc,b,view)],[root.id,group.id,near.id]);
 assert.deepEqual([...viewportNodes(doc,b,view,[far.id])],[root.id,group.id,near.id,far.id]);
 assert.deepEqual([...viewportNodes(doc,b,{...view,y:7990})],[root.id,group.id,far.id]);
 assert.deepEqual([...viewportNodes(doc,b,view,[group.id])],[root.id,group.id,near.id,far.id]);
 // The original document and independent export geometry still include all descendants.
 assert.equal(doc.nodes[group.id].children.length,2);assert.equal(localBounds(doc,root.id).height,10000);
});
test('selected hidden branches and nodes from another page cannot leak into the scene',()=>{
 const {doc,root,group,far}=nested();group.visible=false;
 assert.deepEqual([...viewportNodes(doc,sceneBounds(doc,'page'),{x:0,y:0,width:300,height:200},[far.id,'missing'])],[root.id]);
 assert.equal(sceneBounds(doc,'other').nodes.size,0);
});
test('clipped descendants are excluded even inside a large viewport, but selected descendants stay available',()=>{
 const {doc,root,group,near,far}=nested();root.clipContent=true;root.height=200;
 const b=sceneBounds(doc,'page'),view={x:0,y:0,width:500,height:10000};
 assert.deepEqual([...viewportNodes(doc,b,view)],[root.id,group.id,near.id]);
 assert.equal(viewportNodes(doc,b,view,[far.id]).has(far.id),true);
 root.clipContent=false;assert.equal(viewportNodes(doc,sceneBounds(doc,'page'),view).has(far.id),true);
});
test('composite effects preserve every visible input and include shadows reaching into the viewport',()=>{
 const {doc,root,group,near,far}=nested();group.paint.effects=[{type:'blur',blur:10,visible:true}];
 assert.deepEqual([...viewportNodes(doc,sceneBounds(doc,'page'),{x:0,y:0,width:100,height:100})],[root.id,group.id,near.id,far.id]);
 group.paint.effects=[];near.x=150;near.paint.effects=[{type:'shadow',x:-80,y:0,blur:10,color:'#000000ff',visible:true}];
 assert.equal(viewportNodes(doc,sceneBounds(doc,'page'),{x:0,y:0,width:100,height:100}).has(near.id),true);
});
test('nested rotated and overflowing nodes use the same conservative bounds as full scene exports',()=>{
 const {doc,root,group,near}=nested();root.rotation=30;group.rotation=-75;group.x=700;near.x=-600;
 const b=sceneBounds(doc,'page');
 for(const id of b.nodes.keys())assert.deepEqual(b.nodes.get(id),transformed(localBounds(doc,id),worldMatrix(doc,id)));
 const n=b.nodes.get(near.id)!;assert.equal(viewportNodes(doc,b,{x:n.x,y:n.y,width:5,height:5}).has(near.id),true);
});
