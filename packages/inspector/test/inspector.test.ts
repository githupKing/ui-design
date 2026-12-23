import test from 'node:test';
import assert from 'node:assert/strict';
import { createSampleDocument } from '@design/document';
import { toCSS, inspectNode, generateCode, textSegments } from '../src';
test('CSS uses resolved style, preserves logical dimensions and avoids inventing DOM coordinates', () => {
  const doc = createSampleDocument(); const css = toCSS(doc, 'rect_button');
  assert.match(css, /width: 312px/); assert.match(css, /background-color: #2463ebff/);
  assert.doesNotMatch(css, /left:|top:|position:/);
  assert.equal(inspectNode(doc, 'rect_button').geometry.x, 24);
});

test('CSS copies one explicit width, and fixed coordinates do not leak into adaptive text',()=>{
 const doc=createSampleDocument(),n=doc.nodes.title_main;
 n.textAutoWidth=true;n.width=315;n.x=0;n.y=50;
 const css=generateCode(doc,n.id,'CSS','positioned').code;
 assert.deepEqual(css.match(/^width: .*;$/gm),['width: 315px;']);
 assert.match(css,/position: absolute;\nleft: 0px;\ntop: 50px;/);
 const adaptive=generateCode(doc,n.id,'CSS','adaptive').code;
 assert.deepEqual(adaptive.match(/^width: .*;$/gm),['width: max-content;']);
 assert.doesNotMatch(adaptive,/^position:/m);
 const react=generateCode(doc,n.id,'React').code;
 assert.doesNotMatch(react,/max-content/);
 assert.equal(react.match(/position: /g)?.length,1);
});
test('text segments preserve UTF-16 ranges, inherited style and ordinary text on both sides',()=>{
 const text=createSampleDocument().nodes.title_main.text!;
 text.content='🌲 查看详情。';text.runs=[{start:3,end:7,style:{color:'#3560FFFF',fontWeight:700}}];
 const parts=textSegments(text);
 assert.deepEqual(parts.map(p=>p.content),['🌲 ','查看详情','。']);
 assert.equal(parts[1].style.fontFamily,text.fontFamily);
 assert.equal(parts[1].style.fontWeight,700);
 assert.equal(parts[1].style.color,'#3560FFFF');
 assert.equal(parts[2].style.color,text.color);
});
