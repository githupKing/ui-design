import test from 'node:test';
import assert from 'node:assert/strict';
import {makeNode,DesignerCommands,DocumentStore,worldMatrix} from '../src';
import type {DesignDocument} from '@design/document';
import {prototypeScrollExtent,prototypeScrollPositions} from '../src/prototype-scroll';
function fixture():DesignDocument{
 const frame={...makeNode('frame','page',{width:300,height:200}),id:'frame',children:['content','header','sticky'],prototypeScroll:'vertical' as const};
 return {schemaVersion:3,pages:[{id:'page',name:'Page',children:['frame']}],nodes:{frame,content:{...makeNode('frame','frame',{width:300,height:900}),id:'content',children:['nested']},nested:{...makeNode('rect','content',{x:40,y:80,width:80,height:40}),id:'nested'},header:{...makeNode('rect','frame',{x:0,y:0,width:300,height:50}),id:'header',prototypePosition:{mode:'fixed'}},sticky:{...makeNode('rect','frame',{x:0,y:100,width:300,height:30}),id:'sticky',prototypePosition:{mode:'sticky',top:50}}},styles:{}};
}
test('fixed content stays visible and does not enlarge scroll extents; sticky content clamps to top inset',()=>{const d=fixture();d.nodes.header.height=1000;assert.equal(prototypeScrollExtent(d,'frame').y,700);const p=prototypeScrollPositions(d,'frame',{x:0,y:120});assert.equal(p.get('content')!.y,-120);assert.equal(p.get('header')!.y,0);assert.equal(p.get('sticky')!.y,50);assert.equal(p.get('nested')!.y,80);});
test('nested fixed content compensates rotated and mirrored parent motion without changing hierarchy',()=>{const d=fixture();d.nodes.content.rotation=25;d.nodes.content.flipX=true;d.nodes.nested.flipX=true;d.nodes.nested.prototypePosition={mode:'fixed'};const before=worldMatrix(d,'nested'),poses=prototypeScrollPositions(d,'frame',{x:30,y:170}),next=structuredClone(d);for(const [id,p]of poses)Object.assign(next.nodes[id],p);const after=worldMatrix(next,'nested');before.forEach((v,i)=>assert.ok(Math.abs(v-after[i])<.00001));assert.equal(next.nodes.nested.parentId,'content');});
test('nested scroll frames isolate their own offsets from outer scrolling',()=>{const d=fixture();d.nodes.content.prototypeScroll='vertical';d.nodes.nested.prototypePosition={mode:'fixed'};assert.equal(prototypeScrollPositions(d,'frame',{x:0,y:80}).has('nested'),false);assert.equal(prototypeScrollPositions(d,'content',{x:0,y:80}).get('nested')!.y,80);});
test('prototype positioning roundtrips through command schema, one undo and instance override field',()=>{const d=fixture(),s=new DocumentStore(d),c=new DesignerCommands(s);c.prototypePosition('nested',{mode:'sticky',top:18,left:4});assert.deepEqual(s.getSnapshot().nodes.nested.prototypePosition,{mode:'sticky',top:18,left:4});s.undo();assert.deepEqual(s.getSnapshot(),d);assert.throws(()=>c.prototypePosition('nested',{mode:'sticky',top:-1}));});

import {initialPrototypeState,prototypeWidgetStep,prototypeScene,prototypeStep,overlayStack,prototypeMorph,type PrototypeInteraction} from '@design/document';
test('scrollable form keeps runtime input across overlay, animated navigation and back; restart clears it',()=>{
 const store=new DocumentStore(fixture()),c=new DesignerCommands(store);
 const next=makeNode('frame','page'),popup=makeNode('frame','page');c.add(next);c.add(popup);
 const input=c.insertPrototypeWidget('input','frame'),doc=store.getSnapshot();
 const go=(action:PrototypeInteraction['action'],targetId?:string):PrototypeInteraction=>({trigger:'click',delay:100,action,targetId,transition:'smart',duration:250});
 let state=prototypeWidgetStep(doc,initialPrototypeState(doc,'frame'),input,'上海');
 const positions=prototypeScrollPositions(doc,'frame',{x:0,y:137});
 state=prototypeStep(state,go('overlay',popup.id));assert.equal(overlayStack(state).length,1);
 state=prototypeStep(state,go('back'));assert.equal(overlayStack(state).length,0);
 state=prototypeStep(state,go('navigate',next.id));assert.equal(state.frame,next.id);
 const transition=prototypeMorph(prototypeScene(doc,state),'frame',next.id,.5);
 assert.ok(transition.nodes[next.id]);state=prototypeStep(state,go('back'));assert.equal(state.frame,'frame');
 const restored=prototypeScene(doc,state);
 assert.equal(restored.nodes[input].prototypeWidget!.value,'上海');
 assert.deepEqual(prototypeScrollPositions(restored,'frame',{x:0,y:137}),positions);
 assert.equal(prototypeScene(doc,initialPrototypeState(doc,'frame')).nodes[input].prototypeWidget!.value,'');
});

import {prototypeDestinations} from '../src/prototype-scroll';
import {assertDocument as validatePrototype} from '@design/document';
test('滚动到图层时避开固定及吸顶栏，额外间距生效，滚动和打开网页均不污染历史',()=>{
 const doc=fixture();doc.nodes.nested.y=450;
 const scroll:PrototypeInteraction={action:'scrollTo',trigger:'click',targetId:'nested',scrollMargin:12,transition:'instant',duration:0,delay:500};
 const link:PrototypeInteraction={action:'openUrl',trigger:'click',url:'https://example.org/help',transition:'instant',duration:0,delay:500};
 doc.nodes.header.interactions=[scroll];doc.nodes.sticky.interactions=[link];
 validatePrototype(doc);
 const state=initialPrototypeState(doc,'frame'),called:string[]=[];
 for(const a of [scroll,link])assert.equal(prototypeStep(state,a,doc,'header',v=>called.push(v.action)),state);
 assert.deepEqual(called,['scrollTo','openUrl']);
 assert.equal(prototypeDestinations(doc,'frame','nested',12).get('frame')!.y,358);
 link.trigger='hover';assert.throws(()=>validatePrototype(doc));
 link.trigger='click';link.url='javascript:alert(0)';assert.throws(()=>validatePrototype(doc));
 link.url='https://example.org/help';scroll.targetId='frame';assert.throws(()=>validatePrototype(doc));
});
