import test from 'node:test';
import assert from 'node:assert/strict';
import {makeNode} from '@design/editor-core';
import {layoutRichText,type MeasureRichText} from '../src/rich-text-layout';
const measure:MeasureRichText=(text,style)=>({width:[...new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(text)].length*style.fontSize,ascent:style.fontSize*.8,descent:style.fontSize*.2});
test('text positioning offsets all spans and markers once, ignoring auto-size and overflow',()=>{
 const node=makeNode('text','page',{width:180,height:120});
 node.textAutoWidth=false;node.textAutoHeight=false;node.textList='bullet';
 node.text={...node.text!,fontSize:10,lineHeight:14,paragraphSpacing:6,content:'Hi\nß',textCase:'upper'};
 const top=layoutRichText(node,measure);
 assert.equal(top.height,34);
 assert.deepEqual(top.segments.map(s=>s.text),['•','HI','•','SS']);
 for(const align of ['middle','bottom'] as const){
  node.text.verticalAlign=align;
  const moved=layoutRichText(node,measure);
  assert.equal(moved.height,34);
  assert.deepEqual(moved.segments.map(s=>s.y),top.segments.map(s=>s.y+(align==='middle'?43:86)));
  assert.deepEqual(layoutRichText(node,measure,true).segments.map(s=>s.y),top.segments.map(s=>s.y));
 }
 node.textAutoHeight=true;
 assert.equal(layoutRichText(node,measure).segments[0].y,top.segments[0].y);
 node.textAutoHeight=false;node.height=16;
 assert.equal(layoutRichText(node,measure).segments[0].y,top.segments[0].y);
});
test('automatic width keeps growing text on one line and only honors explicit line breaks',()=>{
 const n=makeNode('text','page',{width:20,height:300});n.textAutoWidth=true;
 n.text={...n.text!,fontSize:10,lineHeight:14,content:'Hello 中文 😀\n下一行',runs:[{start:6,end:8,style:{fontSize:20,lineHeight:28,color:'#FF0000FF'}}]};
 const auto=layoutRichText(n,measure,true);
 assert.equal(auto.height,42);assert.equal(new Set(auto.segments.map(s=>s.y)).size,2);
 assert.equal(auto.segments.map(s=>s.text).join(''),'Hello 中文 😀下一行');
 n.textAutoWidth=false;assert.ok(layoutRichText(n,measure,true).height>auto.height);
});
test('rich layout wraps mixed font sizes, keeps emoji intact and measures automatic height',()=>{
  const n=makeNode('text','page_test',{width:60,height:300});n.text={...n.text!,fontSize:10,lineHeight:14,content:'AB 😀CD\n最后',runs:[{start:3,end:7,style:{fontSize:20,lineHeight:28,color:'#FF0000FF'}}]};
  const result=layoutRichText(n,measure,true);assert.equal(result.height,14+28+14);assert.equal(result.segments.map(s=>s.text).join(''),'AB 😀CD最后');assert.ok(result.segments.every(s=>s.width<=60));assert.ok(result.segments.some(s=>s.style.color==='#FF0000FF'));assert.ok(result.segments.every(s=>!s.text.includes('\uFFFD')));
  n.height=14;assert.ok(layoutRichText(n,measure).segments.every(s=>s.y<=14));
});
test('paragraph spacing applies only at explicit breaks, including blank paragraphs and CRLF',()=>{
 const n=makeNode('text','page',{width:30,height:200});n.text={...n.text!,fontSize:10,lineHeight:14,content:'ABCD\r\n\nEF',paragraphSpacing:8};
 const result=layoutRichText(n,measure,true);assert.equal(result.height,14*4+8*2);assert.equal(result.segments.map(p=>p.text).join(''),'ABCDEF');
});
test('justification fills soft wrapped CJK rows but leaves final and explicit paragraph endings unchanged',()=>{
 const n=makeNode('text','page',{width:35,height:200});n.text={...n.text!,fontSize:10,lineHeight:14,content:'一二三四五\n六七',align:'justify'};
 const result=layoutRichText(n,measure,true),first=result.segments.filter(p=>p.y===result.segments[0].y);assert.equal(first.at(-1)!.x+first.at(-1)!.width,35);
 const last=result.segments.at(-1)!;assert.equal(last.x,0);assert.equal(last.width,20);assert.equal(result.segments.map(p=>p.text).join(''),'一二三四五六七');
});
test('justification expands word spaces without applying paragraph spacing at soft wraps',()=>{
 const n=makeNode('text','page',{width:65,height:200});n.text={...n.text!,fontSize:10,lineHeight:14,content:'a b c def',align:'justify',paragraphSpacing:20};
 const r=layoutRichText(n,measure,true);assert.equal(r.height,28);const first=r.segments.filter(p=>p.y===r.segments[0].y);assert.equal(first.map(p=>p.text).join(''),'a b c ');assert.equal(first.at(-1)!.x+first.at(-1)!.width,65);
});
test('fixed ellipsis preserves source, styled runs and graphemes, and skips exact fits',()=>{
 const node=makeNode('text','page',{width:30,height:28});
 node.textAutoWidth=node.textAutoHeight=false;node.textEllipsis=true;
 node.text={...node.text!,fontSize:10,lineHeight:14,content:'一二三\n四👩‍💻五六',runs:[{start:4,end:11,style:{color:'#FF0000FF'}}]};
 const before=structuredClone(node),lines=layoutRichText(node,measure).segments;
 assert.equal(lines.map(p=>p.text).join(''),'一二三四👩‍💻…');
 assert.equal(lines.at(-1)?.style.color,'#FF0000FF');
 assert.equal(lines.at(-1)!.x+lines.at(-1)!.width,30);
 assert.deepEqual(node,before);
 node.text.content='一二三四五六';delete node.text.runs;
 assert.equal(layoutRichText(node,measure).segments.map(v=>v.text).join(''),'一二三四五六');
 node.textAutoHeight=true;node.text.content+='七';
 assert.equal(layoutRichText(node,measure,true).height,42);
 assert.ok(!layoutRichText(node,measure,true).segments.some(p=>p.text==='…'));
});
test('numbered and bulleted lists indent soft wraps without changing source range offsets',()=>{
 const node=makeNode('text','page',{width:55,height:56});
 node.textAutoHeight=false;node.textList='ordered';
 node.text={...node.text!,fontSize:10,lineHeight:14,content:'一二三四\r\n五六七八九十',runs:[{start:6,end:9,style:{fontWeight:700}}]};
 const {segments}=layoutRichText(node,measure);
 assert.deepEqual(segments.map(p=>p.text),['1.','一二三','四','2.','五六七','八九十']);
 assert.equal(segments[2].x,segments[1].x);assert.equal(segments[4].style.fontWeight,700);
 node.textEllipsis=true;node.height=42;
 assert.equal(layoutRichText(node,measure).segments.map(v=>v.text).join(''),'1.一二三四2.五六…');
 node.textList='bullet';
 assert.equal(layoutRichText(node,measure).segments.filter(p=>p.text==='•').length,2);
});
