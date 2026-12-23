import test from 'node:test';
import assert from 'node:assert/strict';
import type {DesignDocument} from '@design/document';
import {makeNode} from '@design/editor-core';
import {configuredExportJobs,resourceBatches,resourceBatchJobs} from '../src/export-presets';

test('batch by file count without splitting a resource or overwriting matching aliases',()=>{
 const n=makeNode('rect','p',{width:20,height:20});
 const doc:DesignDocument={schemaVersion:3,pages:[{id:'p',name:'A',children:[n.id]}],nodes:{[n.id]:n},styles:{}};
 const png={scale:2,suffix:'@2x',format:'PNG' as const},svg={scale:1,suffix:'',format:'SVG' as const};
 const groups=Array.from({length:138},(_,i)=>({target:{ids:[n.id]},rules:i===0?[png]:[png,svg]}));
 const batches=resourceBatches(groups);
 assert.deepEqual(batches.map(b=>b.count),[255,20]);
 assert.deepEqual(batches.flatMap(b=>b.groups),groups);
 const paths=batches.flatMap(b=>resourceBatchJobs(doc,b).map(j=>j.name));
 assert.equal(new Set(paths).size,275);
 assert.notEqual(batches[0].archive,batches[1].archive);
 assert.ok(paths[0].startsWith('part-01/')&&paths[255].startsWith('part-02/'));
 const exact=groups.slice(1,129),single=resourceBatches(exact);
 assert.equal(single.length,1);
 assert.equal(single[0].directory,'');
 assert.deepEqual(resourceBatchJobs(doc,single[0]),configuredExportJobs(doc,exact));
 assert.equal(resourceBatches([])[0].count,0);
});
test('resource export applies each saved preset, retains page targets and prevents global filename collisions',()=>{
 const a=makeNode('rect','page_a',{width:16,height:16}),b=makeNode('rect','page_b',{width:24,height:24});a.name='icon/home';b.name='icon:home';
 const doc:DesignDocument={schemaVersion:3,pages:[{id:'page_a',name:'A',children:[a.id]},{id:'page_b',name:'B',children:[b.id]}],nodes:{[a.id]:a,[b.id]:b},styles:{}};
 const groups=[{target:{ids:[a.id]},rules:[{scale:2,suffix:'@2x',format:'PNG' as const},{scale:1,suffix:'',format:'SVG' as const}]},{target:{ids:[b.id]},rules:[{scale:3,suffix:'@3x',format:'PNG' as const}]}];
 const jobs=configuredExportJobs(doc,groups);assert.deepEqual(jobs.map(j=>j.name),['icon_home@2x.png','icon_home.svg','icon_home-2@3x.png']);assert.equal(jobs[2].rule.scale,3);assert.deepEqual(jobs[2].target,{ids:[b.id]});
 assert.throws(()=>configuredExportJobs(doc,[{...groups[0],rules:[groups[0].rules[0],groups[0].rules[0]]}]),/文件名重复/);assert.throws(()=>configuredExportJobs(doc,Array.from({length:257},()=>groups[1])),/256/);
 b.name='ICON_HOME@2x';const colliding=configuredExportJobs(doc,[groups[0],{target:{ids:[b.id]},rules:[{scale:1,suffix:'',format:'PNG'}]}]);assert.equal(colliding.at(-1)!.name,'ICON_HOME@2x-2.png');
 b.visible=false;assert.throws(()=>configuredExportJobs(doc,groups),/可见图层/);
});

test('JPG and WebP resource jobs use their own extensions and scales',()=>{
 const a=makeNode('rect','p',{width:16,height:16});a.name='cover';
 const doc:DesignDocument={schemaVersion:3,pages:[{id:'p',name:'P',children:[a.id]}],nodes:{[a.id]:a},styles:{}};
 const jobs=configuredExportJobs(doc,[{target:{ids:[a.id]},rules:[{scale:2,suffix:'@2x',format:'JPG'},{scale:1,suffix:'@1x',format:'WEBP'},{scale:1,suffix:'',format:'PDF'}]}]);
 assert.deepEqual(jobs.map(j=>j.name),['cover@2x.jpg','cover@1x.webp','cover.pdf']);
});
