import test from 'node:test';
import assert from 'node:assert/strict';
import {importFigmaJson} from '../src/import/figma';

const solid = (r: number, g: number, b: number) => ({type: 'SOLID', visible: true, color: {r, g, b, a: 1}});
const box = (x: number, y: number, width: number, height: number) => ({x, y, width, height});
const fixture = () => ({
 name: '产品设计',
 document: {
  id: '0:0', name: 'Document', type: 'DOCUMENT', children: [{
   id: '0:1', name: '首页', type: 'CANVAS', children: [{
    id: '1:1', name: '登录', type: 'FRAME', absoluteBoundingBox: box(0, 0, 360, 640), clipsContent: true, fills: [solid(1, 1, 1)], children: [
     {id: '1:2', name: '标题', type: 'TEXT', absoluteBoundingBox: box(20, 20, 240, 40), characters: '你好 Figma', style: {fontFamily: 'Inter', fontSize: 24, fontWeight: 600, lineHeightPx: 32, letterSpacing: 0, textAlignHorizontal: 'LEFT'}, fills: [solid(0.1, 0.1, 0.1)]},
     {id: '1:3', name: '按钮', type: 'RECTANGLE', absoluteBoundingBox: box(20, 100, 160, 44), cornerRadius: 8, fills: [solid(0.46, 0.4, 0.92)]},
     {id: '1:4', name: '列表', type: 'FRAME', absoluteBoundingBox: box(20, 180, 320, 120), layoutMode: 'VERTICAL', itemSpacing: 8, paddingTop: 12, paddingRight: 12, paddingBottom: 12, paddingLeft: 12, counterAxisAlignItems: 'MIN', primaryAxisAlignItems: 'MIN', children: [
      {id: '1:5', name: '行一', type: 'RECTANGLE', absoluteBoundingBox: box(32, 192, 296, 40), layoutSizingHorizontal: 'FILL', fills: [solid(0.9, 0.9, 0.9)]},
      {id: '1:6', name: '行二', type: 'RECTANGLE', absoluteBoundingBox: box(32, 240, 296, 40), layoutSizingHorizontal: 'FILL', fills: [solid(0.8, 0.8, 0.8)]}
     ]},
     {id: '1:7', name: '配图', type: 'RECTANGLE', absoluteBoundingBox: box(20, 320, 120, 80), fills: [{type: 'IMAGE', visible: true, imageRef: 'abc'}]}
    ]
   }]
  }]
 }
});

test('Figma REST JSON maps artboards, text, fills and auto layout', () => {
 const result = importFigmaJson(fixture(), 'demo.json');
 const doc = result.scene, page = doc.pages[0], frame = doc.nodes[page.children[0]];
 assert.equal(page.name, '首页');
 assert.equal(frame.name, '登录');
 assert.equal(frame.width, 360);
 assert.equal(frame.height, 640);
 assert.equal(frame.paint.fill, '#FFFFFFFF');
 const text = doc.nodes[frame.children[0]];
 assert.equal(text.type, 'text');
 assert.equal(text.text?.content, '你好 Figma');
 assert.equal(text.text?.fontSize, 24);
 assert.equal(text.text?.fontWeight, 600);
 const button = doc.nodes[frame.children[1]];
 assert.equal(button.paint.fill, '#7566EBFF');
 assert.equal(button.paint.radius, 8);
 assert.equal(button.x, 20);
 assert.equal(button.y, 100);
 const list = doc.nodes[frame.children[2]];
 assert.equal(list.layout?.mode, 'vertical');
 assert.equal(list.layout?.gap, 8);
 assert.deepEqual(list.layout?.padding, [12, 12, 12, 12]);
 assert.equal(list.children.length, 2);
 assert.equal(doc.nodes[list.children[0]].layoutItem?.widthMode, 'fill');
 assert.ok(result.warnings.some(w => w.includes('图片填充')));
});

test('Figma single-frame JSON imports the frame itself', () => {
 const frame = {id: '2:1', name: '画板', type: 'FRAME', absoluteBoundingBox: box(0, 0, 100, 80), children: []};
 const result = importFigmaJson(frame, 'frame.json');
 assert.equal(result.scene.pages[0].children.length, 1);
 assert.equal(Object.values(result.scene.nodes)[0].name, '画板');
});

test('Figma component instances are reported as static', () => {
 const data: any = fixture();
 data.document.children[0].children[0].children.push({id: '1:8', name: '实例', type: 'INSTANCE', absoluteBoundingBox: box(20, 420, 80, 40), children: []});
 const result = importFigmaJson(data);
 assert.ok(result.warnings.some(w => w.includes('组件实例按静态容器')));
});
