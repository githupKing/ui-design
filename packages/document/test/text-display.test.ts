import test from 'node:test';
import assert from 'node:assert/strict';
import {assertDocument,createSampleDocument,migrateDocument,displayText} from '../src';

test('presentation transforms retain source UTF-16 ranges and avoid changing unrelated characters',()=>{
 const n=createSampleDocument().nodes.title_main;
 const t={...n.text!,content:'aß\u{1F332} b2! 亚',runs:[{start:5,end:7,style:{fontWeight:700}}]};
 assert.equal(displayText(t),t);
 const caps=displayText({...t,textCase:'upper',textWidth:'full'});
 assert.equal(caps.content,'ＡＳＳ\u{1F332}　Ｂ２！　亚');
 assert.equal(caps.content.slice(caps.runs![0].start,caps.runs![0].end),'Ｂ２');
 assert.equal(displayText({...caps,textWidth:'half',textCase:'lower'}).content,'ass\u{1F332} b2! 亚');
 assert.equal(displayText({...t,textCase:'title'}).content,'Aß\u{1F332} B2! 亚');
 assert.equal(t.runs[0].start,5);assert.equal(t.content,'aß\u{1F332} b2! 亚');
});

test('layout metadata round trips through the document contract and rejects incorrect enum values',()=>{
 const legacy=createSampleDocument(),doc=migrateDocument(legacy),t=doc.nodes.title_main.text!;
 Object.assign(t,{verticalAlign:'middle',textCase:'upper',kerning:'none',ligatures:'none',textWidth:'full'});
 assert.equal(doc.schemaVersion,3);
 assert.equal(legacy.nodes.title_main.text!.verticalAlign,undefined);
 assertDocument(JSON.parse(JSON.stringify(doc)));
 for(const key of ['verticalAlign','textCase','kerning','ligatures','textWidth']){
  const invalid=structuredClone(doc);
  Object.assign(invalid.nodes.title_main.text!,{[key]:'unknown'});
  assert.throws(()=>assertDocument(invalid));
 }
});
