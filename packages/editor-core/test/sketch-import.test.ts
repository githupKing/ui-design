import test from 'node:test';
import assert from 'node:assert/strict';
import {deflateRawSync} from 'node:zlib';
import {importSketch} from '../src/import/sketch';

function zip(files: Record<string, string | Uint8Array>, deflated = false) {
 const encoder = new TextEncoder(), entries: { name: Uint8Array; body: Uint8Array; compressed: Uint8Array; method: number }[] = [];
 for (const [name, value] of Object.entries(files)) {
  const body = typeof value === 'string' ? encoder.encode(value) : value;
  const compressed = deflated ? new Uint8Array(deflateRawSync(body)) : body;
  entries.push({name: encoder.encode(name), body, compressed, method: deflated ? 8 : 0});
 }
 const parts: Uint8Array[] = [], central: Uint8Array[] = [];
 let offset = 0;
 for (const entry of entries) {
  const local = new Uint8Array(30), view = new DataView(local.buffer);
  view.setUint32(0, 0x04034b50, true); view.setUint16(4, 20, true); view.setUint16(6, 0x800, true); view.setUint16(8, entry.method, true);
  view.setUint32(14, entry.body.length, true); view.setUint32(18, entry.compressed.length, true); view.setUint32(22, entry.body.length, true); view.setUint16(26, entry.name.length, true);
  parts.push(local, entry.name, entry.compressed);
  const header = new Uint8Array(46), hview = new DataView(header.buffer);
  hview.setUint32(0, 0x02014b50, true); hview.setUint16(4, 20, true); hview.setUint16(6, 20, true); hview.setUint16(8, 0x800, true); hview.setUint16(10, entry.method, true);
  hview.setUint32(16, entry.body.length, true); hview.setUint32(20, entry.compressed.length, true); hview.setUint32(24, entry.body.length, true); hview.setUint16(28, entry.name.length, true); hview.setUint32(42, offset, true);
  central.push(header, entry.name);
  offset += local.length + entry.name.length + entry.compressed.length;
 }
 const centralSize = central.reduce((sum, part) => sum + part.length, 0);
 const end = new Uint8Array(22), view = new DataView(end.buffer);
 view.setUint32(0, 0x06054b50, true); view.setUint16(8, entries.length, true); view.setUint16(10, entries.length, true); view.setUint32(12, centralSize, true); view.setUint32(16, offset, true);
 const all = [...parts, ...central, end], output = new Uint8Array(all.reduce((sum, part) => sum + part.length, 0));
 let at = 0; for (const part of all) { output.set(part, at); at += part.length; }
 return output;
}

function fixture(symbol = false) {
 const artboard = {
  _class: 'artboard', name: '登录', frame: {x: 0, y: 0, width: 360, height: 640}, hasBackgroundColor: true,
  backgroundColor: {red: 1, green: 1, blue: 1, alpha: 1}, layers: [
   {_class: 'rectangle', name: '按钮', frame: {x: 10, y: 20, width: 120, height: 48}, fixedRadius: 8, style: {fills: [{isEnabled: true, color: {red: 1, green: 0, blue: 0, alpha: 1}}]}},
   {_class: 'text', name: '标题', frame: {x: 10, y: 90, width: 240, height: 40}, attributedString: {string: '你好 Sketch', attributes: [{location: 0, length: 9, attributes: {MSAttributedStringFontAttribute: {attributes: {name: 'PingFangSC-Regular', size: 20}}, MSAttributedStringColorAttribute: {red: 0, green: 0, blue: 0, alpha: 1}, paragraphStyle: {alignment: 0}}}]}},
   {_class: 'bitmap', name: '配图', frame: {x: 10, y: 240, width: 80, height: 60}, image: {_ref: 'images/pic.png'}},
   {_class: 'group', name: '图形组', frame: {x: 20, y: 160, width: 100, height: 60}, layers: [{_class: 'oval', name: '圆', frame: {x: 0, y: 0, width: 60, height: 60}, style: {fills: [{isEnabled: true, color: {red: 0, green: 0, blue: 1, alpha: 1}}]}}]},
   ...(symbol ? [{_class: 'symbolInstance', name: '实例', frame: {x: 0, y: 0, width: 10, height: 10}}] : []),
  ],
 };
 return {
  'document.json': JSON.stringify({_class: 'document', pages: [{_class: 'MSJSONFileReference', _ref: 'pages/A'}]}),
  'pages/A.json': JSON.stringify({_class: 'page', name: '首页', layers: [artboard]}),
  'images/pic.png': new Uint8Array([0x89,0x50,0x4e,0x47]),
 };
}

test('Sketch import maps artboards, shapes, text and groups without losing geometry', async () => {
 const result = await importSketch(zip(fixture(), true), 'demo.sketch');
 const doc = result.scene, page = doc.pages[0], artboard = doc.nodes[page.children[0]];
 assert.equal(page.name, '首页');
 assert.equal(artboard.type, 'frame');
 assert.equal(artboard.name, '登录');
 assert.equal(artboard.width, 360);
 assert.equal(artboard.height, 640);
 const button = doc.nodes[artboard.children[0]];
 assert.equal(button.type, 'rect');
 assert.equal(button.width, 120);
 assert.equal(button.paint.fill, '#FF0000FF');
 assert.equal(button.paint.radius, 8);
 const title = doc.nodes[artboard.children[1]];
 assert.equal(title.type, 'text');
 assert.equal(title.text?.content, '你好 Sketch');
 assert.equal(title.text?.fontSize, 20);
 assert.equal(title.text?.fontFamily, 'PingFang SC');
 const bitmap = doc.nodes[artboard.children[2]];
 assert.equal(bitmap.type, 'image');
 assert.ok(bitmap.assetId);
 assert.equal(result.assets.length, 1);
 const group = doc.nodes[artboard.children[3]];
 assert.equal(group.type, 'group');
 assert.equal(doc.nodes[group.children[0]].type, 'ellipse');
 assert.deepEqual(result.warnings, []);
});

test('Sketch import reports unsupported symbol instances', async () => {
 const result = await importSketch(zip(fixture(true), false));
 assert.ok(result.warnings.some(w => w.includes('找不到符号主组件')));
});

test('Sketch import preserves multiple fills and linear gradients', async () => {
 const data = fixture();
 const page = JSON.parse(data['pages/A.json']);
 page.layers[0].layers[0].style.fills = [
  {isEnabled: true, color: {red: 1, green: 0, blue: 0, alpha: 1}},
  {isEnabled: true, fillType: 1, gradient: {gradientType: 0, from: '{0, 0}', to: '{1, 0}', stops: [
   {position: 0, color: {red: 1, green: 1, blue: 1, alpha: 1}},
   {position: 1, color: {red: 0, green: 0, blue: 0, alpha: 1}},
  ]}},
 ];
 data['pages/A.json'] = JSON.stringify(page);
 const result = await importSketch(zip(data), 'gradient');
 const button = Object.values(result.scene.nodes).find(node => node.name === '按钮')!;
 assert.equal(button.paint.fill, '#FF0000FF');
 assert.equal(button.paint.fills?.length, 2);
 assert.equal(button.paint.fills?.[1].type, 'linear');
 const gradient = button.paint.fills?.[1];
 assert.equal(gradient?.type, 'linear');
 if (gradient?.type === 'linear') {
  assert.equal(gradient.angle, 0);
  assert.equal(gradient.stops.length, 2);
  assert.equal(gradient.stops[0].color, '#FFFFFFFF');
 }
});

test('Sketch import maps groupLayout on artboards to design layout', async () => {
 const data = fixture();
 const page = JSON.parse(data['pages/A.json']);
 page.layers[0].groupLayout = {_class: 'MSImmutableInferredGroupLayout', axis: 1, layoutAnchor: 0};
 data['pages/A.json'] = JSON.stringify(page);
 const result = await importSketch(zip(data), 'smart');
 const artboard = Object.values(result.scene.nodes).find(node => node.name === '登录');
 assert.equal(artboard?.layout?.mode, 'vertical');
 assert.equal(artboard?.layout?.align, 'start');
});
