import test from 'node:test';
import assert from 'node:assert/strict';
import type {DesignDocument,PrototypeInteraction} from '@design/document';
import {makeNode,worldMatrix,transformPoint} from '@design/editor-core';
import {connectPrototype,linkFrames,linkTarget} from '../../editor-core/src/prototype-connector';
import {resolveShortcut,textInputStart} from '../../editor-core/src/shortcuts';
import {repaintPlan} from '../src/translation-changes';
import {fitZoom,regionView} from '../src/region-zoom';
import {retainsViewport} from '../src/viewport-plan';

test('zoom to selection fits tiny paths without changing file opening or prototype zoom',()=>{
 const area={width:820,height:720},icon={width:24,height:12};
 assert.equal(fitZoom(area,icon,true),30);
 assert.equal(fitZoom(area,{width:.5,height:.3},true),200);
 assert.equal(fitZoom(area,icon,false),1.5);
 assert.equal(fitZoom(area,icon,true,true),1.5);
 assert.equal(fitZoom(area,{width:0,height:0},true),1.5);
 assert.equal(fitZoom(area,{width:1440,height:900},true),.5);
});

function fixture(){
 const page={id:'page',name:'首页',children:['a','b']};
 const a={...makeNode('frame','page'),id:'a',children:['box']};
 const b={...makeNode('frame','page',{x:400}),id:'b',rotation:60};
 const box={...makeNode('group','a'),id:'box',children:['icon','label']};
 const icon={...makeNode('rect','box'),id:'icon'},label={...makeNode('text','box'),id:'label'};
 const doc:DesignDocument={schemaVersion:3,pages:[page],nodes:{a,b,box,icon,label},styles:{}};
 return doc;
}

test('pan can reuse a buffered view only if its safety margin is covered in both axes',()=>{
 const view={x:0,y:0,width:900,height:600},buffer={x:-160,y:-160,width:1220,height:920};
 for(const d of [-128,0,128])assert.equal(retainsViewport(buffer,{...view,x:d,y:-d},32),true);
 for(const d of [-129,129])for(const axis of ['x','y'])assert.equal(retainsViewport(buffer,{...view,[axis]:d},32),false);
 assert.equal(retainsViewport(buffer,{...view,height:740},32),false);
});
test('marquee zoom centers a reversed region and pointer zoom preserves the same design point',()=>{
 const view={x:100,y:-70,zoom:.5},area={width:800,height:600},a={x:400,y:300},b={x:200,y:150};
 assert.deepEqual(regionView(view,area,a,b,false),regionView(view,area,b,a,false));
 assert.deepEqual(regionView(view,area,a,b,false),{x:-400,y:-880,zoom:2});
 const zoom=regionView(view,area,b,b,false);assert.equal(zoom.zoom,1);
 assert.deepEqual(regionView(zoom,area,b,b,true),view);
 assert.equal(regionView({...view,zoom:199},area,b,b,false).zoom,200);
});
test('a localized paint edit rebuilds only that leaf, including multiple edits inside one artboard',()=>{
 const doc=fixture(),copy=structuredClone(doc);
 copy.nodes.icon.paint.fill='#1250FFFF';
 assert.deepEqual(repaintPlan(doc,copy)?.get('a'),['icon']);
 copy.nodes.label.text!.content='好友';
 assert.deepEqual(repaintPlan(doc,copy)?.get('a'),['icon','label']);
 copy.nodes.box.x++;
 assert.equal(repaintPlan(doc,copy)?.get('a'),null);
 assert.ok(!repaintPlan(doc,copy)?.has('b'));
});
test('repaint falls back for masks, composite ancestors, backdrop sampling and owner changes',()=>{
 for(const patch of [{opacity:.5},{mask:{sourceId:'icon',type:'alpha'}},{paint:{...fixture().nodes.box.paint,effects:[{type:'blur',visible:true,blur:4}]}}]){
  const doc=fixture();Object.assign(doc.nodes.box,patch);
  const after=structuredClone(doc);after.nodes.icon.width++;
  assert.equal(repaintPlan(doc,after)?.get('a'),null);
 }
 const doc=fixture(),after=structuredClone(doc);after.nodes.label.parentId='b';
 after.nodes.b.children.push('label');after.nodes.box.children.pop();
 assert.deepEqual(repaintPlan(doc,after),new Map([['a',null],['b',null]]));
 after.nodes.b.paint.effects=[{type:'backgroundBlur',visible:true,blur:2}];
 assert.equal(repaintPlan(doc,after),undefined);
});
test('wire target uses the topmost visible board and its exact transformed area',()=>{
 const doc=fixture(),p=transformPoint(worldMatrix(doc,'b'),{x:90,y:20});
 assert.equal(linkTarget(linkFrames(doc,'page'),p)?.id,'b');
 assert.equal(linkTarget(linkFrames(doc,'page'),{x:470,y:5}),undefined);
 doc.nodes.b.visible=false;assert.equal(linkTarget(linkFrames(doc,'page'),p),undefined);
 assert.throws(()=>connectPrototype(doc,'icon','b'));
});
test('creating a prototype preserves other triggers and prevents loops or locked edits',()=>{
 const doc=fixture(),hover:PrototypeInteraction={trigger:'hover',action:'back',delay:0,transition:'instant',duration:0};
 doc.nodes.icon.interactions=[hover];
 const items=connectPrototype(doc,'icon','b');
 assert.deepEqual(items.map(i=>i.trigger),['hover','click']);
 assert.equal(items[1].targetId,'b');assert.deepEqual(doc.nodes.icon.interactions,[hover]);
 assert.throws(()=>connectPrototype(doc,'icon','a'));
 doc.nodes.box.locked=true;assert.throws(()=>connectPrototype(doc,'icon','b'));
});
test('retargeting keeps overlay settings and never overwrites a variable action',()=>{
 const doc=fixture(),click:PrototypeInteraction={trigger:'click',action:'overlay',targetId:'a',transition:'slide',duration:300,delay:0,
   condition:{variableId:'flag',operator:'eq',value:true},assignment:{variableId:'count',value:1}};
 doc.nodes.label.interactions=[click];
 assert.deepEqual(connectPrototype(doc,'label','b'),[{...click,targetId:'b'}]);
 click.action='setVariable';delete click.targetId;
 assert.throws(()=>connectPrototype(doc,'label','b'));assert.equal(click.action,'setVariable');
});
test('batch export shortcut is distinct from text, composition and undo',()=>{
 const e={key:'e',ctrlKey:true,metaKey:false,shiftKey:true,altKey:false};
 assert.equal(resolveShortcut(e),'allSlices');
 assert.equal(resolveShortcut({...e,ctrlKey:false,metaKey:true}),'allSlices');
 assert.equal(resolveShortcut({...e,isComposing:true}),undefined);
 assert.equal(resolveShortcut({...e,key:'z'}),'redo');
 const letter={...e,key:'z',ctrlKey:false,shiftKey:false};
 assert.deepEqual(textInputStart(letter),{kind:'text',value:'z'});
 assert.equal(textInputStart(letter,true),undefined);
});
