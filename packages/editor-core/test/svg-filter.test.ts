import test from 'node:test';
import assert from 'node:assert/strict';
import {importSVG} from '../src/import/svg';
import type {DesignNode} from '@design/document';

const pathOf=(r:ReturnType<typeof importSVG>)=>Object.values(r.scene.nodes).find((n:DesignNode)=>n.type==='path')!;

test('a drop-shadow filter chain does not blur the shape itself',()=>{
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><defs><filter id="shadow" x="-20%" y="-20%" width="140%" height="140%"><feFlood flood-opacity="0" result="BackgroundImageFix"/><feColorMatrix in="SourceAlpha" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.2 0"/><feOffset dx="0" dy="4"/><feGaussianBlur stdDeviation="8"/><feBlend in="SourceGraphic" result="shape"/></filter></defs><rect x="10" y="10" width="80" height="60" fill="#00FF00" filter="url(#shadow)"/></svg>`;
 const r=importSVG(svg),p=pathOf(r);
 assert.equal(p.paint.effects,undefined);
 assert.ok(r.warnings.some(w=>w.includes('复杂 SVG 滤镜')),r.warnings.join('|'));
});

test('a standalone gaussian blur still imports as a blur effect',()=>{
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><defs><filter id="blur"><feGaussianBlur stdDeviation="3"/></filter></defs><rect x="10" y="10" width="80" height="60" fill="#00FF00" filter="url(#blur)"/></svg>`;
 const p=pathOf(importSVG(svg));
 assert.deepEqual(p.paint.effects,[{type:'blur',blur:3,visible:true}]);
});

test('feDropShadow imports as a shadow effect with its color and offset',()=>{
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><defs><filter id="shadow"><feDropShadow dx="2" dy="4" stdDeviation="3" flood-color="#112233" flood-opacity="0.5"/></filter></defs><rect x="10" y="10" width="80" height="60" fill="#00FF00" filter="url(#shadow)"/></svg>`;
 const p=pathOf(importSVG(svg));
 assert.deepEqual(p.paint.effects,[{type:'shadow',x:2,y:4,blur:3,color:'#11223380',visible:true}]);
});
