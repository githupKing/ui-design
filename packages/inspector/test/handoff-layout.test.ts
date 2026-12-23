import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {makeNode} from '@design/editor-core';
import type {DesignDocument,DesignNode} from '@design/document';
import {generateCode,inspectNode,measureBetween,toCSS} from '../src';
import {handoffText,visibleLineLimit} from '../src/handoff-text';

function scene(...nodes:DesignNode[]):DesignDocument{
 return {schemaVersion:3,pages:[{id:'page',name:'Page',children:nodes.filter(n=>n.parentId==='page').map(n=>n.id)}],
  nodes:Object.fromEntries(nodes.map(n=>[n.id,n])),styles:{}};
}
function parses(code:string){
 const diagnostics=ts.transpileModule(code,{reportDiagnostics:true,compilerOptions:{jsx:ts.JsxEmit.ReactJSX},fileName:'view.tsx'}).diagnostics;
 assert.equal(diagnostics?.length,0);
}
test('React and Flutter preserve image fit, repeat dimensions, and bound the cost of dense tiles',()=>{
 const pic=makeNode('image','page'),doc=scene(pic);
 Object.assign(pic,{assetId:'test',width:105,height:69,imageTile:[38,26]});
 for(const mode of ['contain','cover','stretch','tile'] as const){
  pic.imageFit=mode;
  const react=generateCode(doc,pic.id,'React'),dart=generateCode(doc,pic.id,'Flutter');
  parses(react.code);
  assert.deepEqual(react.assets.map(a=>a.source),['image']);
  assert.deepEqual(dart.assets.map(a=>a.source),['image']);
  if(mode==='tile'){
   assert.match(react.code,/background-repeat: repeat;/);
   assert.match(react.code,/background-size: 38px 26px;/);
   assert.ok(react.code.includes('url('+react.assets[0].path+')'));
   assert.match(dart.code,/Clip\.hardEdge/);
   assert.match(dart.code,/y < 69; y \+= 26/);
   assert.match(dart.code,/x < 105; x \+= 38/);
   assert.doesNotMatch(react.code+dart.code,/cover/);
  }else{
   const fit=mode==='stretch'?'fill':mode;
   assert.ok(react.code.includes('objectFit: "'+fit+'"'));
   assert.ok(dart.code.includes('fit: BoxFit.'+fit));
  }
 }
 pic.imageTile=[1,1];
 const dense=generateCode(doc,pic.id,'Flutter');
 assert.equal(dense.assets[0].source,'layer');
 assert.doesNotMatch(dense.code,/for \(double/);
 assert.ok(dense.warnings.some(msg=>msg.includes('256')));
});
test('inspector keeps original editable runs and delivers exactly the CSS string and offsets',()=>{
 const t=makeNode('text','page'),doc=scene(t);
 t.textList='ordered';
 Object.assign(t.text!,{content:'第一段\n第二段',runs:[{start:4,end:7,style:{fontWeight:700}}]});
 const params=inspectNode(doc,t.id);
 assert.equal(params.text!.content,'第一段\n第二段');
 assert.equal(params.text!.runs![0].start,4);
 assert.equal(params.displayText!.content,'1. 第一段\n2. 第二段');
 const run=params.displayText!.runs![0];
 assert.equal(params.displayText!.content.slice(run.start,run.end),'第二段');
 assert.match(toCSS(doc,t.id),/data-range="10:13"/);
 t.textList='bullet';
 Object.assign(t.text!,{content:'ß\r\n🌲好',textCase:'upper',runs:[{start:3,end:6,style:{italic:true}}]});
 const d=inspectNode(doc,t.id).displayText!;
 assert.equal(d.content,'• SS\n• 🌲好');
 assert.equal(d.content.slice(d.runs![0].start,d.runs![0].end),'🌲好');
});
test('rich numbered paragraphs remap UTF-16 after CRLF, preserve gaps and truncate per platform',()=>{
 const t=makeNode('text','page'),doc=scene(t);
 Object.assign(t,{width:105,height:46,textAutoWidth:false,textAutoHeight:false,textList:'ordered',textEllipsis:true});
 Object.assign(t.text!,{content:'A\r\nB\u{1f332}C\nD',runs:[{start:3,end:6,style:{fontWeight:700,color:'#3366FFFF'}}],lineHeight:20,fontSize:14,paragraphSpacing:6});
 const original=structuredClone(t);
 const rendered=handoffText(t)!;
 assert.equal(rendered.content,'1. A\n2. B\u{1f332}C\n3. D');
 assert.deepEqual(rendered.runs!.map(r=>[r.start,r.end]),[[8,11]]);
 assert.equal(visibleLineLimit(t),2);
 const code=(p:Parameters<typeof generateCode>[2])=>generateCode(doc,t.id,p).code;
 const react=code('React'),css=code('CSS'),ios=code('iOS'),android=code('Android'),dart=code('Flutter');
 parses(react);
 assert.match(react,/marginBottom: 6/);assert.match(react,/display: -webkit-box;/);
 assert.match(react,/data-range="8:11"/);
 assert.match(css,/-webkit-line-clamp: 2;/);assert.match(css,/data-range="8:11"/);
 assert.match(ios,/numberOfLines = 2/);assert.match(ios,/byTruncatingTail/);
 assert.match(ios,/paragraphSpacing = 6/);assert.ok(ios.includes('NSRange(location: 8, length: 3)'));
 assert.match(android,/maxLines="2"/);assert.match(android,/ellipsize="end"/);
 assert.match(android,/LineHeightSpan/);assert.match(android,/#FF3366FF.* 8, 11,/);
 assert.match(dart,/maxLines: 3, overflow: TextOverflow.ellipsis/);
 assert.match(dart,/fontSize: 6, height: 1/);assert.match(dart,/2\. /);
 assert.deepEqual(t,original);
 t.text!.paragraphSpacing=55;t.height=94;
 assert.equal(visibleLineLimit(t),1);
 t.height=95;assert.equal(visibleLineLimit(t),2);
 t.textAutoHeight=true;
 assert.equal(visibleLineLimit(t),undefined);
 assert.doesNotMatch(code('Flutter')+code('React')+code('Android'),/maxLines|line-clamp|ellipsize/);
 t.textList='bullet';t.text!.content='ß\r\nz';t.text!.textCase='upper';
 t.text!.runs=[{start:0,end:4,style:{fontWeight:700}}];
 const bullet=handoffText(t)!;
 assert.equal(bullet.content,'• SS\n• Z');
 assert.deepEqual(bullet.runs!.map(r=>[r.start,r.end]),[[2,4],[7,8]]);
});
test('nested edge measurements use the container axes, including flips, overflow and reversed selection',()=>{
 const frame=makeNode('frame','page'),group=makeNode('group',frame.id),child=makeNode('rect',group.id);
 Object.assign(frame,{width:200,height:120,rotation:30,x:750,y:-320,flipX:true,children:[group.id]});
 Object.assign(group,{width:120,height:90,x:12,y:5,children:[child.id]});
 Object.assign(child,{x:8,y:5,width:80,height:40});
 const doc=scene(frame,group,child);
 for(const [a,b] of [[frame,child],[child,frame]]){
  const measurement=measureBetween(doc,a.id,b.id)!;
  assert.equal(measurement.approximate,true);
  assert.deepEqual(measurement.insets,{left:20,right:100,top:10,bottom:70});
 }
 // Rotation uses the node origin (top-left).
 child.rotation=90;
 assert.deepEqual(measureBetween(doc,frame.id,child.id)!.insets,{left:-20,right:180,top:10,bottom:30});
 child.rotation=0;
 const sibling=makeNode('rect',group.id);
 Object.assign(sibling,{x:108,y:10,width:12,height:10});
 doc.nodes[sibling.id]=sibling;group.children.push(sibling.id);
 const pair=measureBetween(doc,child.id,sibling.id)!;
 assert.equal(pair.horizontalGap,20);assert.equal(pair.leftOffset,100);
 assert.equal(pair.verticalGap,0);assert.equal(pair.topOffset,5);
 assert.equal(pair.insets,undefined);
 assert.equal(measureBetween(doc,frame.id,child.id)!.leftOffset,20);
 child.parentId='page';
 assert.equal(measureBetween(doc,frame.id,child.id)!.insets,undefined);
});

test('path CSS emits one declaration for each visible stroke, including legacy and genuine stacked strokes',()=>{
 const n=makeNode('path','page'),doc=scene(n);
 n.paint.stroke='#234567FF';n.paint.strokeWidth=1.6;
 const css=()=>toCSS(doc,n.id);
 const widths=()=>css().match(/stroke-width: [^;]*;/g);
 assert.deepEqual(widths(),['stroke-width: 1.6px;']);
 assert.equal(css().match(/stroke: /g)?.length,1);
 n.paint.strokes=[{width:1.6,color:'#234567FF',visible:true},{width:3,color:'#ABCDEF80',visible:false}];
 assert.deepEqual(widths(),['stroke-width: 1.6px;']);
 n.paint.strokes[1].visible=true;
 assert.deepEqual(widths(),['stroke-width: 1.6px;','stroke-width: 3px;']);
 assert.ok(css().includes('#ABCDEF80'));
 n.paint.strokes=[];assert.match(css(),/stroke: none;/);assert.equal(widths(),null);
});
