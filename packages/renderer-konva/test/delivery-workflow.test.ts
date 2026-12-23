import test from 'node:test';
import assert from 'node:assert/strict';
import {assertDocument} from '@design/document';
import {replaceSelectionColor} from '../../editor-core/src/selection-appearance';
import {handoffIndex} from '../../editor-core/src/handoff';
import {packNativeFile,unpackNativeFile} from '../../editor-core/src/native-file';
import {inspectNode} from '../../inspector/src';
import {configuredExportJobs} from '../src/export-presets';
import {exportPlan,pixelSize} from '../src/export-plan';
import {selectionSVG} from '../src/svg';
import {deliveryScene} from './delivery-scene';

test('blank feed card through image replacement, undo, handoff and native reopen preserves layer and asset bytes',async()=>{
 const {store,c,card,group,title,avatar,icon,inserted,combo}=deliveryScene(),read=()=>store.getSnapshot();
 assert.equal(read().nodes[inserted].parentId,card.id);
 assert.deepEqual([read().nodes[inserted].x,read().nodes[inserted].y],[348,386]);
 c.patch([title.id],{text:{...title.text!,content:'从灯塔走向日落'}});
 const [copy]=c.duplicate([icon.id]);const before=read();
 c.commit(doc=>replaceSelectionColor(doc,[copy,icon.id],'#654BD4FF','#1355EEFF'));
 const after=read();
 for(const id of [copy,icon.id])assert.equal(after.nodes[id].paint.fill,'#1355EEFF');
 assert.equal(after.nodes[avatar.id].paint.fill,'#654BD4FF');
 store.undo();assert.deepEqual(read(),before);store.redo();assert.deepEqual(read(),after);
 const asset='11111111-1111-4111-8111-111111111111';
 c.replaceImage(avatar.id,'22222222-2222-4222-8222-222222222222');c.replaceImage(avatar.id,asset);
 const png=new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGMoTX39HwAF3QLF2n8UOQAAAABJRU5ErkJggg==','base64'));
 const saved=packNativeFile(read(),'游记',[{id:asset,type:'image/png',bytes:png}]);
 const {scene,assets}=unpackNativeFile(new Uint8Array(await saved.arrayBuffer()));
 assertDocument(scene);assert.deepEqual(scene,read());assert.deepEqual(assets[0].bytes,png);
 assert.ok(scene.nodes[combo].boolean?.operands[0].path?.regions?.length);
 const snapshot=structuredClone(scene),resources=handoffIndex(scene).resources;
 assert.equal(resources.find(x=>x.nodeId===group)?.source,'configured');
 assert.equal(resources.find(x=>x.nodeId===avatar.id)?.source,'image');
 const inferred=resources.filter(x=>[icon.id,copy].includes(x.nodeId!));
 assert.equal(inferred.length,2);
 assert.ok(inferred.every(x=>x.source==='icon'&&x.path.includes(card.name)));
 assert.equal(JSON.parse(JSON.stringify(inspectNode(scene,icon.id))).paint.fill,'#1355EEFF');
 const jobs=configuredExportJobs(scene,resources);
 assert.equal(jobs.length,6);assert.equal(new Set(jobs.map(j=>j.name)).size,6);
 for(const job of configuredExportJobs(scene,inferred)){
   const plan=exportPlan(scene,job.target),px=pixelSize(plan.bounds,job.rule.scale);
   if(job.rule.format==='PNG')assert.deepEqual(px,{width:44,height:44});
   else assert.match(selectionSVG(scene,job.target,{imageData:{},textLayout:()=>[]}),/<path /);
 }
 assert.deepEqual(scene,snapshot);
});
