import test from 'node:test';
import assert from 'node:assert/strict';
import type {DesignDocument,Layout} from '@design/document';
import {makeNode} from '../src/designer-commands';
import {generateReactProject} from '../src/d2c';

function scene() {
 const page = {id: 'page_main', name: '页面', children: [] as string[]};
 const doc: DesignDocument = {schemaVersion: 3, pages: [page], nodes: {}, styles: {}};
 const add = (parent: string, node: DesignDocument['nodes'][string]) => { doc.nodes[node.id] = node; if (doc.nodes[parent]) doc.nodes[parent].children.push(node.id); else page.children.push(node.id); return node; };
 for (let i = 0; i < 3; i++) {
  const frame = add('page_main', makeNode('frame', 'page_main', {x: i * 400, y: 0, width: 360, height: 640}));
  frame.name = ['登录', '列表', '设置'][i];
  frame.layout = {mode: i === 0 ? 'vertical' : 'none', gap: 12, padding: [20, 20, 20, 20], align: 'start', widthMode: 'fixed', heightMode: 'fixed'} as Layout;
  const title = add(frame.id, makeNode('text', frame.id, {x: 20, y: 20, width: 320, height: 40}));
  title.name = '标题'; title.text = {content: '页面 ' + (i + 1), fontFamily: 'PingFang SC', fontSize: 24, fontWeight: 600, lineHeight: 32, letterSpacing: 0, align: 'left', color: '#242733FF'};
  const button = add(frame.id, makeNode('rect', frame.id, {x: 20, y: 100, width: 160, height: 44}));
  button.name = '主按钮'; button.paint = {fill: '#7565EBFF', stroke: '#5144BFFF', strokeWidth: 0, radius: 8};
 }
 const image = add(doc.pages[0].children[1], makeNode('image', doc.pages[0].children[1], {x: 20, y: 180, width: 120, height: 80}));
 image.name = '封面'; image.assetId = 'asset_demo'; image.imageFit = 'cover';
 return {doc, frames: doc.pages[0].children.slice(0, 3), nested: doc.pages[0].children[1]};
}

test('D2C generates a complete React/Vite project with routing, theme and assets', () => {
 const png = 'data:image/png;base64,' + Buffer.from([0x89,0x50,0x4e,0x47]).toString('base64');
 const {doc, frames} = scene();
 const result = generateReactProject(doc, frames, {name: 'Demo App', title: '演示', images: id => id === 'asset_demo' ? png : undefined});
 const files = result.files;
 assert.equal(result.report.pages, 3);
 assert.ok(result.report.nodes >= 9);
 assert.equal(result.report.assets, 1);
 assert.ok(files['package.json']);
 assert.match(String(files['package.json']), /"name": "demo-app"/);
 assert.ok(files['src/App.tsx']);
 assert.ok(files['package-lock.json']);
 assert.match(String(files['package-lock.json']), /"name": "demo-app"/);
 assert.match(String(files['src/App.tsx']), /<div className="stage">/);
 assert.ok(files['src/pages/Page1.tsx']);
 assert.ok(files['src/pages/Page2.tsx']);
 assert.ok(files['src/pages/Page3.tsx']);
 assert.ok(files['public/assets/asset_demo.png']);
 assert.match(String(files['src/theme.css']), /--color-1/);
 assert.match(String(files['src/theme.css']), /--font-1/);
 assert.match(String(files['src/pages/Page1.tsx']), /display":"flex/);
 assert.match(String(files['src/pages/Page1.tsx']), /页面 1/);
 assert.match(String(files['src/pages/Page2.tsx']), /position":"absolute/);
 assert.ok(result.report.warnings.some(w => w.includes('字体文件')));
 assert.ok(result.report.warnings.some(w => w.includes('响应式约束')));
 const againDoc = scene();
 const again = generateReactProject(againDoc.doc, againDoc.frames, {name: 'Demo App', title: '演示', images: id => id === 'asset_demo' ? png : undefined});
 assert.deepEqual(Object.keys(again.files), Object.keys(files));
 assert.equal(String(again.files['src/pages/Page1.tsx']), String(files['src/pages/Page1.tsx']));
});

test('D2C warns about components, missing images and unsupported effects', () => {
 const {doc} = scene();
 const id = doc.pages[0].children[0], frame = doc.nodes[id];
 const instance = makeNode('frame', id, {x: 20, y: 260, width: 100, height: 100});
 instance.name = '实例'; instance.component = true;
 doc.nodes[instance.id] = instance; frame.children.push(instance.id);
 const image = makeNode('image', id, {x: 20, y: 380, width: 50, height: 50});
 image.name = '缺图'; image.assetId = 'missing_asset'; image.imageFit = 'cover';
 doc.nodes[image.id] = image; frame.children.push(image.id);
 const result = generateReactProject(doc, [id], {images: () => undefined});
 assert.ok(result.report.warnings.some(w => w.includes('组件/实例')));
 assert.ok(result.report.warnings.some(w => w.includes('缺少图片资源')));
 assert.equal(result.report.assets, 0);
});
