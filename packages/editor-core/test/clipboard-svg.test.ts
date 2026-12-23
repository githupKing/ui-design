import test from 'node:test';
import assert from 'node:assert/strict';
import {assertDocument} from '@design/document';
import {DocumentStore,DesignerCommands,makeNode} from '../src';
import {clipboardSVG,svgClipboardLayers} from '../src/clipboard-svg';
import {importSVG} from '../src/import/svg';
import {assertTransferredLayers} from '../src/transfer-layers';

const svg='<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><path d="M0 0H80V40H0Z" fill="#3366ff"/></svg>';
test('SVG clipboard accepts source, XML, MIME, inline HTML and UTF-8 data URLs',()=>{
 assert.equal(clipboardSVG('\uFEFF  '+svg+'\n'),svg);
 assert.equal(clipboardSVG('<?xml version="1.0"?>'+svg),'<?xml version="1.0"?>'+svg);
 assert.equal(clipboardSVG('unrelated','',svg),svg);
 assert.equal(clipboardSVG('','<html><body><!--StartFragment-->'+svg+'<!--EndFragment--></body></html>'),svg);
 const chinese=svg.replace('<path','<title>图标</title><path');
 assert.equal(clipboardSVG('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(chinese)),chinese);
 assert.equal(clipboardSVG('data:image/svg+xml;base64,'+Buffer.from(chinese).toString('base64')),chinese);
 assert.equal(clipboardSVG('','<img src="data:image/svg+xml,'+encodeURIComponent(svg)+'">'),svg);
 assert.equal(clipboardSVG('ordinary text mentioning <svg> without a document'),undefined);
 assert.equal(clipboardSVG('https://example.test/icon.svg'),undefined);
 assert.equal(clipboardSVG('','<img src="https://example.test/icon.svg">'),undefined);
 assert.throws(()=>clipboardSVG('data:image/svg+xml,%ZZ'),/格式错误/);
 assert.throws(()=>clipboardSVG('<svg>'+(' '.repeat(10*1024*1024))+'</svg>'),/10 MB/);
});
test('clipboard SVG validation keeps rejecting scripts, external assets and DTDs',()=>{
 for(const value of [svg.replace('<path','<script>alert(1)</script><path'),svg.replace('<path','<image href="https://example.test/a.png"/><path'),'<!DOCTYPE svg [<!ENTITY example "test">]>'+svg]){
  assert.throws(()=>importSVG(clipboardSVG(value)!));
 }
});
test('SVG paste merges editable vectors inside a selected frame, preserving viewport and undo',()=>{
 const imported=importSVG(svg,'测试 SVG'),original=structuredClone(imported.scene),value=svgClipboardLayers(imported.scene);
 assert.deepEqual(imported.scene,original);assertTransferredLayers(value);
 const group=value.document.nodes[value.roots[0]],viewport=value.document.nodes[group.children[0]];
 assert.equal(group.type,'group');assert.equal(viewport.type,'frame');assert.equal(viewport.clipContent,true);
 assert.equal(viewport.width,80);assert.equal(viewport.height,40);assert.ok(value.document.nodes[viewport.children[0]].path);
 const store=new DocumentStore({schemaVersion:3,pages:[{id:'page',name:'Existing page',children:[]},{id:'other',name:'Other page',children:[]}],nodes:{},styles:{}}),commands=new DesignerCommands(store);
 const frame=makeNode('frame','page',{x:100,y:50,width:300,height:200}),label=makeNode('text',frame.id);commands.add(frame);commands.add(label);
 const before=store.getSnapshot(),[id]=commands.pasteTransferred(value,{parentId:frame.id,center:{x:200,y:150}}),after=store.getSnapshot();
 assertDocument(after);assert.equal(after.pages.length,2);assert.deepEqual(after.nodes[label.id],before.nodes[label.id]);
 assert.equal(after.nodes[id].parentId,frame.id);assert.equal(after.nodes[id].type,'group');
 const vector=after.nodes[after.nodes[after.nodes[id].children[0]].children[0]];
 assert.equal(vector.type,'path');assert.ok(vector.path);assert.equal(vector.paint.fill,'#3366FFFF');
 store.undo();assert.deepEqual(store.getSnapshot(),before);store.redo();assert.deepEqual(store.getSnapshot(),after);
});
