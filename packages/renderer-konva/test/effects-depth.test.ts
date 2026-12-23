import test from 'node:test';
import assert from 'node:assert/strict';
import {inflateSync} from 'node:zlib';
import {assertDocument,glassMap,effectMargin,motionSamples,type DesignDocument,type GlassEffect} from '@design/document';
import {makeNode} from '@design/editor-core';
import {frameSVG} from '../src/svg';
import {spreadAlpha,rgbaPNG} from '../src/effect-pixels';
import {exportPlan} from '../src/export-plan';
const glass:GlassEffect={type:'glass',blur:2,saturation:1.2,refraction:16,depth:24,dispersion:.2,lightAngle:0,lightIntensity:.6,visible:true};
test('shadow spread expands and erodes alpha with transparent edges and bounded complexity',()=>{
 const w=7,h=7,p=new Uint8ClampedArray(w*h*4);p[(3*w+3)*4+3]=255;const grown=spreadAlpha(p,w,h,1);assert.equal([...grown].filter((v,i)=>i%4===3&&v===255).length,9);assert.equal(grown[(2*w+2)*4+3],255);const shrunk=spreadAlpha(grown,w,h,-1);assert.equal([...shrunk].filter((v,i)=>i%4===3&&v===255).length,1);assert.equal(shrunk[(3*w+3)*4+3],255);assert.deepEqual(spreadAlpha(p,w,h,0),p);assert.ok(spreadAlpha(p,w,h,-20).every((v,i)=>i%4!==3||v===0));
});
test('motion blur samples are bounded, symmetric and oriented; export margins include its full extent',()=>{
 const e={type:'motionBlur' as const,blur:200,angle:90,visible:true},points=motionSamples(e);assert.equal(points.length,65);assert.ok(Math.abs(points[0].x)<1e-10);assert.equal(points[0].y,-200);assert.equal(points.at(-1)!.y,200);assert.equal(effectMargin(e),200);assert.equal(effectMargin({type:'shadow',x:10,y:20,blur:4,spread:8,color:'#000000FF',visible:true}),40);
});
test('glass normals point in opposite edge directions, lighting rotates, and interior stays neutral',()=>{
 const n=makeNode('rect','page',{width:100,height:80});n.paint.radius=16;const m=glassMap(n,glass),at=(x:number,y:number,c:number)=>m.data[(y*m.width+x)*4+c];assert.ok(at(8,40,0)<128);assert.ok(at(91,40,0)>128);assert.ok(Math.abs(at(50,40,0)-128)<2);assert.ok(m.light[(40*m.width+99)*4+3]>m.light[(40*m.width)*4+3]);const other=glassMap(n,{...glass,lightAngle:180});assert.ok(other.light[(40*m.width)*4+3]>other.light[(40*m.width+99)*4+3]);
});
test('embedded PNG optical maps decode losslessly without external files',()=>{
 const pixels=new Uint8ClampedArray([255,0,0,255,0,0,255,80]),url=rgbaPNG(2,1,pixels),bytes=Buffer.from(url.split(',')[1],'base64');assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');let p=8;const idat:Buffer[]=[];while(p<bytes.length){const length=bytes.readUInt32BE(p),name=bytes.subarray(p+4,p+8).toString();if(name==='IDAT')idat.push(bytes.subarray(p+8,p+8+length));p+=length+12;}assert.deepEqual(inflateSync(Buffer.concat(idat)),Buffer.from([0,...pixels]));
});
test('glass and ordered spread/motion effects export standalone SVG with actual backdrop sampling',()=>{
 const f=makeNode('frame','page',{width:400,height:300}),bg=makeNode('rect',f.id),g=makeNode('rect',f.id,{x:50,y:50,width:150,height:100});g.paint.fill='#FFFFFF20';g.paint.radius=24;g.paint.effects=[glass,{type:'shadow',x:5,y:5,blur:8,spread:6,color:'#00000040',visible:true},{type:'motionBlur',blur:8,angle:30,visible:true}];f.children=[bg.id,g.id];const doc:DesignDocument={schemaVersion:3,pages:[{id:'page',name:'Effects',children:[f.id]}],nodes:{[f.id]:f,[bg.id]:bg,[g.id]:g},styles:{}};assertDocument(doc);const svg=frameSVG(doc,f.id,{imageData:{},textLayout:()=>[]});assert.match(svg,/<feDisplacementMap/);assert.match(svg,/data:image\/png;base64,/);assert.match(svg,/<feMorphology[^>]*radius="6"/);assert.match(svg,/operator="arithmetic"/);assert.match(svg,/<feColorMatrix type="saturate" values="1.2"/);assert.ok(!svg.includes('<script'));const p=exportPlan(doc,{ids:[g.id]});assert.ok(p.bounds.width>g.width+2*30);
 g.type='text';g.text=makeNode('text','page').text;assert.throws(()=>assertDocument(doc));
});
