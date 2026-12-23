import test from 'node:test';
import assert from 'node:assert/strict';
import {importSVG} from '../src/import/svg';
import type {DesignNode} from '@design/document';

const pathOf=(r:ReturnType<typeof importSVG>)=>Object.values(r.scene.nodes).find((n:DesignNode)=>n.type==='path')!;

test('pattern fills fall back to a visible solid instead of transparent',()=>{
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><defs><pattern id="p" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="4" fill="#00FF00"/></pattern></defs><rect x="10" y="10" width="80" height="60" fill="url(#p)"/></svg>`;
 const r=importSVG(svg),p=pathOf(r);
 assert.equal(p.paint.fill,'#000000FF');
 assert.ok(r.warnings.some(w=>w.includes('图案或引用填充')));
});

test('single-stop gradients and gradient strokes stay visible with an approximation',()=>{
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><defs><linearGradient id="g"><stop offset="0" stop-color="#ff0000"/></linearGradient></defs><rect x="10" y="10" width="80" height="60" fill="url(#g)" stroke="url(#g)" stroke-width="2"/></svg>`;
 const r=importSVG(svg),p=pathOf(r);
 assert.equal(p.paint.fill,'#FF0000FF');
 assert.equal(p.paint.stroke,'#000000FF');
 assert.equal(p.paint.strokeWidth,2);
 assert.ok(r.warnings.some(w=>w.includes('超出 2–16 个色标')));
});
