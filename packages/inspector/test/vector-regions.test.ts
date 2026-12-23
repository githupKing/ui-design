import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from '../../../contracts/sample.vector-depth.document.json';
import {assertDocument} from '@design/document';
import {toCSS,inspectNode,generateCode} from '../src';
test('region handoff preserves all fills and never reports the obsolete whole-path fill',()=>{
 const doc=structuredClone(fixture);assertDocument(doc);const id='vector_regions',css=toCSS(doc,id);
 assert.ok(!css.split('\n').some(line=>line.startsWith('fill:')));
 assert.match(css,/各区域独立填色/);
 assert.deepEqual(inspectNode(doc,id).path?.regions,doc.nodes[id].path!.regions);
 const react=generateCode(doc,id,'React');assert.equal(react.assets[0].id,id);assert.match(react.code,/<img /);assert.ok(react.warnings.some(w=>w.includes('独立区域填色')));
});
