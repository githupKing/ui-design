import test from 'node:test';
import assert from 'node:assert/strict';
import {assertDocument,initialPrototypeState,overlayStack,prototypeStep,prototypeMorph,triggerInteraction,type DesignDocument,type PrototypeInteraction} from '@design/document';
import {DocumentStore,DesignerCommands,makeNode} from '../src';
function setup(){const doc:DesignDocument={schemaVersion:3,pages:[{id:'page_main',name:'Page',children:[]}],nodes:{},styles:{},variables:{modes:['默认'],mode:'默认',items:{count:{name:'Count',type:'number',values:{默认:0}}}}},store=new DocumentStore(doc),c=new DesignerCommands(store),a=makeNode('frame','page_main'),b=makeNode('frame','page_main');c.add(a);c.add(b);return {store,c,a,b};}
const action=(targetId?:string):PrototypeInteraction=>({trigger:'click',delay:100,action:'navigate',targetId,transition:'smart',duration:250});
test('prototype variables guard actions, select fallback destinations and reset without editing the design',()=>{
 const {store,a,b}=setup(),doc=store.getSnapshot(),original=structuredClone(doc);let state=initialPrototypeState(doc,a.id);
 const gated={...action(b.id),condition:{variableId:'count',operator:'gte' as const,value:1},assignment:{variableId:'count',value:2}};
 assert.equal(prototypeStep(state,gated),state);state=prototypeStep(state,{...action(),action:'setVariable',assignment:{variableId:'count',value:1}});state=prototypeStep(state,gated);
 assert.equal(state.frame,b.id);assert.equal(state.variables!.count,2);assert.equal(initialPrototypeState(doc,a.id).variables!.count,0);assert.deepEqual(doc,original);
 const fallback=prototypeStep(initialPrototypeState(doc,a.id),{...gated,elseTargetId:b.id});assert.equal(fallback.frame,b.id);assert.equal(fallback.variables!.count,0);
});
test('stacked overlays close one at a time, keep variables, and cap cyclic opening at ten',()=>{
 const {store,a,b}=setup();let state=initialPrototypeState(store.getSnapshot(),a.id);for(let i=0;i<20;i++)state=prototypeStep(state,{...action(i%2?a.id:b.id),action:'overlay'});
 assert.equal(overlayStack(state).length,10);assert.equal(state.history.length,0);
 state=prototypeStep(state,{...action(),action:'back'});assert.equal(overlayStack(state).length,9);
 state=prototypeStep(state,action(b.id));assert.equal(overlayStack(state).length,0);assert.equal(state.frame,b.id);assert.equal(state.history[0],a.id);
});
test('hover and directional interactions bubble, conditional links remap, removed variables clean actions',()=>{
 const {store,c,a,b}=setup(),child=makeNode('rect',a.id);c.add(child);c.interactions(a.id,[{...action(b.id),trigger:'hover',condition:{variableId:'count',value:1,operator:'eq'},elseTargetId:a.id},{...action(b.id),trigger:'dragLeft'}]);
 assert.equal(triggerInteraction(store.getSnapshot(),child.id,a.id,'dragLeft')?.targetId,b.id);
 const [aa,bb]=c.duplicate([a.id,b.id]);assert.equal(store.getSnapshot().nodes[aa].interactions![0].elseTargetId,aa);assert.equal(store.getSnapshot().nodes[aa].interactions![0].targetId,bb);
 c.prototypeScroll(a.id,'vertical');assertDocument(store.getSnapshot());c.prototypeScroll(a.id,undefined);assert.ok(!Object.hasOwn(store.getSnapshot().nodes[a.id],'prototypeScroll'));
 c.removeVariable('count');assert.equal(store.getSnapshot().nodes[a.id].interactions!.length,1);store.undo();assert.equal(store.getSnapshot().nodes[a.id].interactions!.length,2);
});
test('prototype assignments respect bound property limits and condition types',()=>{
 const {store,c,a,b}=setup();c.patch([a.id],{opacity:0});const doc=structuredClone(store.getSnapshot());doc.nodes[a.id].variableBindings={opacity:'count'};doc.nodes[b.id].interactions=[{...action(),action:'setVariable',assignment:{variableId:'count',value:2}}];assert.throws(()=>assertDocument(doc));
 doc.nodes[b.id].interactions![0].assignment!.value=.5;assertDocument(doc);doc.nodes[b.id].interactions![0].condition={variableId:'count',value:'wrong',operator:'gt'};assert.throws(()=>assertDocument(doc));
});
test('smart animation matches names within hierarchy, interpolates geometry and colors, and preserves source',()=>{
 const {store,c,a,b}=setup(),one=makeNode('rect',a.id,{x:10,y:20,width:100,height:50}),two=makeNode('rect',b.id,{x:110,y:80,width:200,height:100});one.name=two.name='Card';one.paint.fill='#FF0000FF';two.paint.fill='#0000FFFF';c.add(one);c.add(two);
 const doc=store.getSnapshot(),before=structuredClone(doc),half=prototypeMorph(doc,a.id,b.id,.5).nodes[two.id];assert.equal(half.x,60);assert.equal(half.width,150);assert.equal(half.paint.fill,'#800080ff');assert.equal(prototypeMorph(doc,a.id,b.id,1),doc);assert.deepEqual(doc,before);
});
