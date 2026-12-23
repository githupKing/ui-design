import test from 'node:test';
import assert from 'node:assert/strict';
import {DocumentStore,DesignerCommands,makeNode,sceneFeatures} from '../src';

test('a plain geometry scene skips every optional normalization pass',()=>{
 const store=new DocumentStore({schemaVersion:3,pages:[{id:'p',name:'Page',children:[]}],nodes:{},styles:{}}),c=new DesignerCommands(store),frame=makeNode('frame','p',{width:200,height:100}),rect=makeNode('rect',frame.id,{x:10,y:10,width:40,height:20});
 c.add(frame);c.add(rect);
 const features=sceneFeatures(store.getSnapshot());
 assert.deepEqual(features,{variables:false,shapes:false,masks:false,images:false,components:false,constraints:false,layout:false,grids:false,connectors:false,paintStyles:false,prototype:false});
});

test('a scene with a shared paint style enables materialization',()=>{
 const features=sceneFeatures({schemaVersion:3,pages:[{id:'p',name:'Page',children:[]}],nodes:{},styles:{a:{kind:'effect',name:'柔光',value:[{type:'blur',visible:true,blur:8}]}}});
 assert.equal(features.paintStyles,true);
});

test('a scene with variables, components, layout and prototype work reports every pass',()=>{
 const store=new DocumentStore({schemaVersion:3,pages:[{id:'p',name:'Page',children:[]}],nodes:{},styles:{},variables:{modes:['light'],mode:'light',items:{v:{name:'V',type:'color',values:{light:'#FF0000FF'}}}}}) as DocumentStore;
 const frame=makeNode('frame','p',{width:200,height:100});
 frame.layout={mode:'horizontal',gap:8,padding:[8,8,8,8],align:'start',widthMode:'fixed',heightMode:'fixed'};
 frame.component=true;frame.variableBindings={fill:'v'};frame.interactions=[{trigger:'click',delay:100,action:'back',transition:'instant',duration:0}];
 store.execute(doc=>{doc.nodes[frame.id]=frame;doc.pages[0].children.push(frame.id);}); // validation is on for this test store
 const features=sceneFeatures(store.getSnapshot());
 assert.equal(features.variables,true);assert.equal(features.components,true);assert.equal(features.layout,true);assert.equal(features.prototype,true);
});
