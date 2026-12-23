import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from '../../../contracts/fixtures/ellipse-arc.document.json';
import {assertDocument,shapePathData,type DesignDocument} from '@design/document';
import {frameSVG,prototypeSVG} from '../src/svg';
const doc=fixture as unknown as DesignDocument;
test('canvas stroke plan, SVG and prototype share arc paths; sectors never fall back to full ellipses',()=>{
 assertDocument(doc);const options={imageData:{},textLayout:()=>[]},svg=frameSVG(doc,'arc_board',options),prototype=prototypeSVG(doc,'arc_board',options);
 assert.equal(svg,prototype);assert.doesNotMatch(svg,/<ellipse /);
 for(const id of ['pie','ring','negative','open_arc','gradient','mask'])assert.ok(svg.includes(shapePathData(doc.nodes[id])));
 const open=svg.match(/<g data-node-id="open_arc"[^>]*>(.*?)<\/g>/)![1];assert.match(open,/fill="none"/);assert.doesNotMatch(open,/fill="#3B6BFF"/);assert.match(open,/stroke-linecap="round"/);
 assert.match(svg,/clip-rule="evenodd"/);assert.match(svg,/fill-rule="evenodd"/);
});
