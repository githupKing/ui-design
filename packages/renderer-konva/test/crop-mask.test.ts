import test from 'node:test';import assert from 'node:assert/strict';
import fixture from '../../../contracts/fixtures/crop-mask.document.json';
import {assertDocument,type DesignDocument} from '@design/document';
import {frameSVG} from '../src/svg';
import {viewportNodes,sceneBounds} from '../src/viewport-plan';
import {translationChanges} from '../src/translation-changes';
import {generateCode,inspectNode,toCSS} from '../../inspector/src';
const scene=()=>{const d=structuredClone(fixture);assertDocument(d);return d as DesignDocument;};
test('SVG preserves source crop, rounded image clipping, alpha masks and vector opacity independence',()=>{
 const d=scene(),svg=frameSVG(d,'board_masks',{imageData:Object.fromEntries(['11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222'].map(id=>[id,'data:image/png;base64,AAAA'])),textLayout:()=>[]});
 assert.match(svg,/viewBox="0.5 0 0.5 1"/);assert.match(svg,/style="mask-type:alpha"/);assert.match(svg,/<clipPath id="mask_vector_mask"/);assert.match(svg,/clip-rule="nonzero"/);assert.match(svg,/id="image_clip_cropped_image"[^]*?rx="20"/);
 assert.doesNotMatch(svg,/data-node-id="circle_source"/);assert.equal((svg.match(/data-node-id="alpha_source"/g)||[]).length,1);
});
test('viewport keeps offscreen mask input and translation cannot reuse a stale mask cache',()=>{
 const d=scene();d.nodes.circle_source.x=5000;
 const nodes=viewportNodes(d,sceneBounds(d,'page_masks'),{x:20,y:50,width:60,height:60});assert.equal(nodes.has('circle_source'),true);assert.equal(nodes.has('vector_content'),true);
 const next=structuredClone(d);next.nodes.vector_content.x+=1;assert.equal(translationChanges(d,next),undefined);
});
test('developer parameters preserve crop and mask, generated code uses exported composed assets',()=>{
 const d=scene();assert.deepEqual(inspectNode(d,'cropped_image').imageCrop,d.nodes.cropped_image.imageCrop);
 for(const platform of ['React','Flutter'] as const){const r=generateCode(d,'board_masks',platform);assert.ok(r.assets.some(a=>a.id==='vector_mask'));assert.ok(r.assets.some(a=>a.id==='alpha_mask'));assert.ok(r.assets.some(a=>a.id==='cropped_image'));assert.equal(r.assets.some(a=>a.id==='11111111-1111-4111-8111-111111111111'),false);}
});

import {DocumentStore,DesignerCommands,makeNode} from '../../editor-core/src';
import {imageTileSize,canFillImage} from '@design/document';
test('image fill preserves editable shape geometry, supports crop/fit/adjustment and round trips',()=>{
 const doc=scene(),store=new DocumentStore(doc),commands=new DesignerCommands(store);
 const a=doc.nodes.cropped_image.assetId!,b=doc.nodes.alpha_source.assetId!;
 const imageData=Object.fromEntries(Object.values(doc.nodes).filter(n=>n.assetId).map(n=>[n.assetId!,'data:image/png;base64,AAAA']));
 const n=makeNode('ellipse','board_masks',{x:10,y:20,width:54,height:54});
 commands.add(n);
 const get=()=>store.getSnapshot().nodes[n.id];
 const svg=()=>frameSVG(store.getSnapshot(),'board_masks',{imageData,textLayout:()=>[]});
 commands.replaceImage(n.id,a);assert.equal(get().type,'ellipse');assert.match(svg(),new RegExp('image_clip_'+n.id+'"><ellipse'));
 commands.cropImage(n.id,undefined,'stretch');assert.ok(svg().includes('preserveAspectRatio="none"'));
 commands.cropImage(n.id,undefined,'tile',imageTileSize(512,256));assert.match(svg(),/patternUnits="userSpaceOnUse" width="128" height="64"/);
 commands.adjustImage(n.id,{brightness:10,contrast:-20,saturation:0});
 const params=inspectNode(store.getSnapshot(),n.id);
 assert.deepEqual(params.imageTile,[128,64]);assert.equal(params.imageAdjustments?.contrast,-20);
 assert.match(toCSS(store.getSnapshot(),n.id),/background-size: 128px 64px;/);
 assert.match(svg(),/brightness\(110%\) contrast\(80%\) saturate\(100%\)/);
 commands.cropImage(n.id,{x:.25,y:.25,width:.5,height:.5});
 assert.match(svg(),/viewBox="0.25 0.25 0.5 0.5"/);
 commands.replaceImage(n.id,b||a);assert.equal(get().imageCrop,undefined);assert.equal(get().x,10);
 assertDocument(JSON.parse(JSON.stringify(store.getSnapshot())));
 commands.removeImageFill(n.id);assert.equal(get().assetId,undefined);assert.deepEqual(get().paint,n.paint);
 store.undo();assert.ok(get().assetId);store.redo();assert.equal(get().assetId,undefined);
 assert.throws(()=>commands.replaceImage('board_masks',a));
 assert.equal(canFillImage(makeNode('path','board_masks')),false);
});
