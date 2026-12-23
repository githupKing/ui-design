import fs from 'node:fs';
import path from 'node:path';
import type {DesignDocument,Layout} from '@design/document';
import {generateReactProject} from '../packages/editor-core/src/d2c';
import {makeNode} from '../packages/editor-core/src/designer-commands';

const output = path.resolve(process.argv[2] || '.tools/d2c-smoke');
const page = {id: 'page_d2c', name: 'D2C 样例', children: [] as string[]};
const doc: DesignDocument = {schemaVersion: 3, pages: [page], nodes: {}, styles: {}};
const add = (parent: string, node: DesignDocument['nodes'][string]) => {
  doc.nodes[node.id] = node;
  if (parent === page.id) page.children.push(node.id);
  else doc.nodes[parent].children.push(node.id);
  return node;
};
const frameIds: string[] = [];
for (let index = 0; index < 3; index++) {
  const frame = add(page.id, makeNode('frame', page.id, {x: index * 400, y: 0, width: 360, height: 640}));
  frame.name = ['登录', '内容列表', '设置'][index];
  frame.layout = {mode: index === 0 ? 'vertical' : 'none', gap: 12, padding: [20, 20, 20, 20], align: 'start', widthMode: 'fixed', heightMode: 'fixed'} as Layout;
  const title = add(frame.id, makeNode('text', frame.id, {x: 20, y: 20, width: 320, height: 40}));
  title.name = '标题';
  title.text = {content: 'D2C 页面 ' + (index + 1), fontFamily: 'PingFang SC', fontSize: 24, fontWeight: 600, lineHeight: 32, letterSpacing: 0, align: 'left', color: '#242733FF'};
  const button = add(frame.id, makeNode('rect', frame.id, {x: 20, y: 100, width: 160, height: 44}));
  button.name = '主按钮';
  button.paint = {fill: '#7565EBFF', stroke: '#5144BFFF', strokeWidth: 0, radius: 8};
  frameIds.push(frame.id);
}
const image = add(frameIds[1], makeNode('image', frameIds[1], {x: 20, y: 180, width: 120, height: 80}));
image.name = '样例图片';
image.assetId = 'asset_d2c_smoke';
image.imageFit = 'cover';
const result = generateReactProject(doc, frameIds, {
  name: 'd2c-smoke',
  title: 'D2C 验收样例',
  images: id => id === 'asset_d2c_smoke' ? 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=' : undefined,
});
fs.rmSync(output, {recursive: true, force: true});
for (const [name, body] of Object.entries(result.files)) {
  const file = path.join(output, name);
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, typeof body === 'string' ? body : Buffer.from(body));
}
console.log(JSON.stringify({output, ...result.report, files: Object.keys(result.files).length}, null, 2));
