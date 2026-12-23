import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from '../../../contracts/fixtures/crop-mask.document.json';
import {assertDocument,gradientGeometry,type DesignDocument} from '@design/document';
import {DesignerCommands,DocumentStore} from '@design/editor-core';
import {moveGradient,gradientAxis,type Gradient} from '../../editor-core/src/gradient-controls';
import {toCSS} from '../../inspector/src';
import {frameSVG,prototypeSVG,selectionSVG} from '../src/svg';

const size={width:200,height:100};
const gradient=(type:Gradient['type']):Gradient=>({type,visible:true,center:[.5,.5],radius:.5,angle:0,stops:[
 {offset:0,color:'#7C3AEDFF'},{offset:.5,color:'#11CCAA88'},{offset:1,color:'#05041300'}]});
test('linear handles pin the opposite endpoint, translate and constrain the axis and stop order',()=>{
 const base=gradient('linear'),g=moveGradient(size,base,'start',{x:100,y:50});
 const axis=gradientAxis(size,g);
 assert.deepEqual(axis.start,{x:100,y:50});assert.deepEqual(axis.end,{x:200,y:50});
 assert.deepEqual(axis.stops[1],axis.center);
 assert.equal(moveGradient(size,g,0,{x:199,y:50}).stops[0].offset,.5);
 assert.equal(moveGradient(size,g,1,{x:126,y:100},true).stops[1].offset,.25);
 const translated=moveGradient(size,g,'center',{x:50,y:20});
 assert.deepEqual(gradientAxis(size,translated).end,{x:100,y:20});
 const snapped=moveGradient(size,g,'end',{x:180,y:128},true);
 assert.equal(snapped.angle,45);
 const pin=gradientGeometry(snapped,200,100).start;assert.ok(Math.hypot(pin.x-axis.start.x,pin.y-axis.start.y)<1e-8);
 assert.equal(moveGradient(size,g,'end',axis.start),g);
 assert.deepEqual(base,gradient('linear'));
});
test('angular seam stays on the dragged side, radial radius and center respect document bounds',()=>{
 const g=gradient('angular');
 assert.equal(moveGradient(size,g,0,{x:190,y:48}).stops[0].offset,0);
 assert.equal(moveGradient(size,g,2,{x:190,y:52}).stops[2].offset,1);
 assert.equal(moveGradient(size,g,'end',{x:100,y:0}).angle,-90);
 assert.deepEqual(moveGradient(size,g,'center',{x:-1000,y:800}).center,[-2,3]);
 assert.equal(moveGradient(size,gradient('radial'),'end',{x:100,y:120}).radius,.35);
});
test('masked multi-fill artwork shares geometry in prototype, selection SVG and CSS, undo restores all paint',()=>{
 const data=structuredClone(fixture);assertDocument(data);const source=data as DesignDocument;
 const id='vector_content',n=source.nodes[id],linear=gradient('linear'),radial=gradient('radial');
 n.paint={...n.paint,fills:[linear,radial,gradient('angular')],strokes:[{width:2,color:'#E13255FF',visible:true}],
    effects:[{type:'shadow',visible:true,color:'#00000080',blur:4,x:2,y:3}]};
 const store=new DocumentStore(source),commands=new DesignerCommands(store);
 const changed=moveGradient(n,linear,'start',{x:50,y:100});
 commands.patch([id],{paint:{...n.paint,fills:[changed,radial,gradient('angular')]}});
 const doc=store.getSnapshot();assertDocument(doc);
 const opts={imageData:Object.fromEntries(['11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222'].map(k=>[k,'data:image/png;base64,AAAA'])),textLayout:()=>[]};
 for(const svg of [frameSVG(doc,'board_masks',opts),prototypeSVG(doc,'board_masks',opts),selectionSVG(doc,{ids:['vector_mask']},opts)]){
   assert.match(svg,/x1="50" y1="100" x2="200" y2="100"/);
   assert.match(svg,/cx="100" cy="100" r="100"/);assert.match(svg,/<pattern id="gradient_vector_content/);
   assert.match(svg,/clipPath id="mask_vector_mask"/);assert.match(svg,/stroke-width="2"/);assert.match(svg,/feGaussianBlur|feDropShadow/);
 }
 assert.match(toCSS(doc,id),/linear-gradient\(90deg, #7C3AEDFF 25%, #11CCAA88 62.5%, #05041300 100%\)/);
 store.undo();assert.deepEqual(store.getSnapshot(),source);store.redo();assert.deepEqual(store.getSnapshot(),doc);
});
