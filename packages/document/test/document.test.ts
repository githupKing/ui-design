import test from 'node:test';
import assert from 'node:assert/strict';
import { assertDocument, createSampleDocument, resolveNode } from '../src';
test('schema and graph reject unknown versions, dangling references, cycles and incompatible styles', () => {
  assert.doesNotThrow(() => assertDocument(createSampleDocument()));
  for (const mutate of [
    (doc: any) => { doc.schemaVersion = 999; },
    (doc: any) => { doc.nodes.frame_login.children.push('missing'); },
    (doc: any) => { doc.nodes.frame_login.children.push('frame_login'); },
    (doc: any) => { doc.nodes.title_main.parentId = 'page_main'; },
    (doc: any) => { doc.nodes.title_main.colorStyleId = 'missing'; },
  ]) { const doc = createSampleDocument(); mutate(doc); assert.throws(() => assertDocument(doc)); }
});
test('resolved styles take precedence without mutating the source', () => {
  const doc = createSampleDocument();
  doc.nodes.rect_button.paint.fill = '#ffffffff';
  assert.equal(resolveNode(doc, 'rect_button').paint.fill, '#2463ebff');
  assert.equal(doc.nodes.rect_button.paint.fill, '#ffffffff');
});
