import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {createSampleDocument,editTextContent,type Fill} from '@design/document';
import {generateCode,boardColors,paletteValue,formatColor,textSegments,textStyleCSS,validatedUnits,toCSS} from '../src';

function fixture(){
  const doc=createSampleDocument(),node=doc.nodes.title_main;
  delete node.colorStyleId;delete node.textStyleId;
  const text=node.text!;
  text.content='A\u{1F332} */ 查看详情 <x>';
  const start=text.content.indexOf('查看');
  text.runs=[{start,end:start+4,style:{color:'#3560FFFF',fontWeight:700,fontSize:16,italic:true,decoration:'underline'}}];
  return {doc,id:node.id,text,start,node};
}
test('rich CSS delivers every range with inherited typography, safe comments, web units and direct run copy',()=>{
  const {doc,id,text,start}=fixture(),units=validatedUnits({web:'rem',remRoot:16});
  const css=generateCode(doc,id,'CSS','adaptive',units).code;
  assert.doesNotMatch(css,/ \*\/ "|<x>/);
  const parts=textSegments(text);
  assert.equal(parts.length,3);
  for(const part of parts){
    assert.ok(css.includes('data-range="'+part.start+':'+part.end+'"'));
    assert.ok(css.includes(textStyleCSS(part.style,units).replaceAll('\n','\n  ')));
  }
  assert.match(css,/font-size: 1rem;/);
  const sass=generateCode(doc,id,'Sass').code;
  assert.match(sass,/data-range="[\d:]+"]\n    font-family:/);
  assert.doesNotMatch(sass,/^\s*}/m);
  doc.nodes[id].text=editTextContent(text,'新增'+text.content);
  assert.ok(toCSS(doc,id).includes('data-range="'+(start+2)+':'+(start+6)+'"'));
});
test('rich React parses, Flutter uses text spans, UIKit and Android use UTF-16 ranges',()=>{
  const {doc,id,start}=fixture();
  const react=generateCode(doc,id,'React').code;
  assert.match(react,/span data-range=/);assert.match(react,/#3560FFFF/);
  assert.equal(ts.transpileModule(react,{reportDiagnostics:true,compilerOptions:{jsx:ts.JsxEmit.ReactJSX},fileName:'rich.tsx'}).diagnostics?.length,0);
  const dart=generateCode(doc,id,'Flutter');
  assert.match(dart.code,/Text.rich/);assert.match(dart.code,/FontWeight.w700/);assert.match(dart.code,/0xFF3560FF/);
  assert.deepEqual(dart.assets,[]);
  assert.ok(generateCode(doc,id,'iOS').code.includes('NSRange(location: '+start+', length: 4)'));
  const android=generateCode(doc,id,'Android').code;
  assert.match(android,/ForegroundColorSpan.*#FF3560FF/);assert.ok(android.includes(', '+start+', '+(start+4)+', android.text.Spanned.'));
});
test('board colors exclude hidden nodes and retain provenance, opacity, gradient stops and rich text',()=>{
  const {doc,node}=fixture();
  const root=doc.nodes[node.parentId],rect=doc.nodes.rect_button;
  root.opacity=.5;node.opacity=.6;
  node.variableBindings={textColor:'action'};
  doc.variables={modes:['light'],mode:'light',items:{action:{type:'color',name:'语义/正文',values:{light:node.text!.color}}}};
  const gradient:Fill={type:'linear',angle:45,center:[.5,.5],radius:.5,visible:true,stops:[{offset:0,color:'#FF000080'},{offset:1,color:'#0000FFFF'}]};
  node.paint.strokes=[{color:'#22FF22FF',visible:false,width:1}];
  rect.paint.fills=[{type:'solid',color:'#0055AAFF',visible:true},gradient];
  const palette=boardColors(doc,root.id);
  assert.ok(palette.some(e=>e.label==='语义/正文'&&e.uses[0].opacity===.3));
  assert.ok(palette.some(e=>e.label===doc.styles[rect.colorStyleId!].name));
  assert.ok(palette.some(e=>paletteValue(e,'HEX',0)==='#3560FF'));
  assert.ok(!palette.some(e=>paletteValue(e,'HEX',0)==='#22FF22'));
  const ramp=palette.find(e=>e.fill.type==='linear')!;
  assert.equal(paletteValue(ramp,'HEX',0),'linear-gradient(135deg, #FF000080 0%, #0000FF 100%)');
  assert.ok(paletteValue(ramp,'SCSS',0).startsWith('$color-'));
  node.visible=false;
  assert.ok(!boardColors(doc,root.id).some(e=>e.uses.some(u=>u.id===node.id)));
});
test('palette color spaces retain alpha and handle grey and black without NaN',()=>{
  assert.equal(formatColor('#FF000080','RGB'),'rgba(255, 0, 0, 0.502)');
  assert.equal(formatColor('#FF000080','AHEX'),'#80FF0000');
  assert.equal(formatColor('#00FF0080','HSLA'),'hsla(120, 100%, 50%, 0.502)');
  assert.equal(formatColor('#000000FF','HSBA'),'hsba(0, 0%, 0%, 1)');
  assert.equal(formatColor('#FFFFFFFF','HSLA'),'hsla(0, 0%, 100%, 1)');
});
