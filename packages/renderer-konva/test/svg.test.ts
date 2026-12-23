import test from 'node:test';
import assert from 'node:assert/strict';
import { type DesignDocument } from '@design/document';
import { makeNode } from '@design/editor-core';
import { frameSVG } from '../src/svg';
import {readFileSync} from 'node:fs';
import {assertDocument,pathData} from '@design/document';

function scene(){
  const frame=makeNode('frame','page_svg',{x:200,y:100,width:640,height:480});frame.name='测试 <画板> & "SVG"';frame.rotation=25;
  const doc:DesignDocument={schemaVersion:1,pages:[{id:'page_svg',name:'SVG',children:[frame.id]}],nodes:{[frame.id]:frame},styles:{}};
  return {doc,frame,add(n:ReturnType<typeof makeNode>){doc.nodes[n.id]=n;doc.nodes[n.parentId].children.push(n.id);}};
}
test('SVG keeps vectors, nested clips, wrapped text and escaping without scripts or external resources',()=>{
  const {doc,frame,add}=scene(),nested=makeNode('frame',frame.id,{x:40,y:30,width:220,height:150});nested.rotation=15;add(nested);
  const text=makeNode('text',nested.id,{width:180,height:68});text.text!.content='<script>&"\n中文';text.text!.fontFamily='Arial" onload="alert(1)';add(text);
  const hidden=makeNode('rect',frame.id);hidden.visible=false;add(hidden);
  const svg=frameSVG(doc,frame.id,{imageData:{},textLayout:()=>[{text:'<script>&"',x:0,y:27,width:110},{text:'中文',x:0,y:61,width:48}]});
  assert.match(svg,/viewBox="0 0 640 480"/);assert.match(svg,/translate\(0 0\) rotate\(0\)/);assert.match(svg,/translate\(40 30\) rotate\(15\)/);
  assert.match(svg,/<clipPath /);assert.match(svg,/<text /);assert.match(svg,/<tspan x="0" y="61">中文<\/tspan>/);assert.match(svg,/&lt;script&gt;&amp;&quot;/);
  assert.ok(!svg.includes('<script>'));assert.ok(!svg.includes('font-family="Arial" onload='));assert.ok(!svg.includes(hidden.id));assert.ok(!svg.includes('<foreignObject'));
});
test('SVG embeds raster images, preserves contain mode and rejects missing or active image URLs',()=>{
  const {doc,frame,add}=scene(),image=makeNode('image',frame.id,{width:100,height:80});image.assetId='12345678-1234-4123-8123-123456789012';image.imageFit='contain';add(image);
  const options={imageData:{[image.assetId]:'data:image/png;base64,iVBORw0KGgo='},textLayout:()=>[]};
  const svg=frameSVG(doc,frame.id,options);assert.match(svg,/<image .*href="data:image\/png;base64,/);assert.match(svg,/preserveAspectRatio="xMidYMid meet"/);
  assert.throws(()=>frameSVG(doc,frame.id,{...options,imageData:{}}));assert.throws(()=>frameSVG(doc,frame.id,{...options,imageData:{[image.assetId!]:'javascript:alert(1)'}}));
});
test('v2 SVG preserves component text overrides, cubic paths and both contours of a boolean hole',()=>{
  const doc:unknown=JSON.parse(readFileSync(new URL('../../../contracts/sample.v2.document.json',import.meta.url),'utf8'));assertDocument(doc);
  const svg=frameSVG(doc,'frame_demo',{imageData:{},textLayout:node=>[{text:node.text!.content,x:0,y:20,width:100}]});
  const paths=Object.values(doc.nodes).filter(node=>node.path);assert.equal(paths.length,2);
  for(const node of paths){assert.ok(svg.includes('d="'+pathData(node.path!)+'"'));assert.ok(svg.includes('fill-rule="'+node.path!.fillRule+'"'));}
  assert.ok(paths.some(node=>node.path!.contours.length===2));assert.match(svg,/独立文本覆盖/);assert.match(svg,/可复用组件/);assert.ok(svg.includes('C'));
});
test('v3 SVG carries gradients, stacked strokes, ordered effects and scoped rich-text spans',()=>{
  const {doc,frame,add}=scene();doc.schemaVersion=3;const n=makeNode('rect',frame.id,{width:200,height:100});n.paint.fills=[{type:'linear',angle:0,center:[.5,.5],radius:.5,visible:true,stops:[{offset:0,color:'#FF000080'},{offset:1,color:'#0000FFFF'}]}];n.paint.strokes=[{color:'#000000FF',width:6,visible:true},{color:'#FFFFFFFF',width:2,visible:true}];n.paint.effects=[{type:'shadow',x:4,y:5,blur:6,color:'#00000040',visible:true},{type:'blur',blur:2,visible:true}];add(n);
  const text=makeNode('text',frame.id);text.text!.runs=[{start:0,end:2,style:{fontSize:40,italic:true}}];add(text);
  const svg=frameSVG(doc,frame.id,{imageData:{},textLayout:node=>[{text:node.text!.content,x:0,y:40,width:100,style:{...node.text!,fontSize:40,italic:true}}]});
  assert.match(svg,/<linearGradient [^>]*x1="0" y1="50" x2="200" y2="50"/);assert.match(svg,/stop-opacity="0.501961"/);assert.match(svg,/stroke-width="6"/);assert.match(svg,/stroke-width="2"/);assert.match(svg,/<feDropShadow [^>]*stdDeviation="6"/);assert.match(svg,/<feGaussianBlur stdDeviation="2"/);assert.match(svg,/<tspan [^>]*font-size="40"[^>]*font-style="italic"/);
});
