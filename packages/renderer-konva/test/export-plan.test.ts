import test from 'node:test';
import assert from 'node:assert/strict';
import type {DesignDocument} from '@design/document';
import {makeNode,worldMatrix} from '@design/editor-core';
import {exportPlan,exportTransform,pixelSize,localBounds,exportPlacement,suggestedAssetName} from '../src/export-plan';
import {selectionSVG} from '../src/svg';
import {exportArchive} from '../src/export-archive';
import {exportJobs} from '../src/export-presets';
function scene(){
  const frame=makeNode('frame','page_export',{x:100,y:200,width:400,height:300});
  const doc:DesignDocument={schemaVersion:3,pages:[{id:'page_export',name:'test',children:[frame.id]}],nodes:{[frame.id]:frame},styles:{}};
  const add=(type:Parameters<typeof makeNode>[0],parent=frame.id)=>{const n=makeNode(type,parent,{width:20,height:20});n.paint.strokeWidth=0;doc.nodes[n.id]=n;doc.nodes[parent].children.push(n.id);return n;};return {doc,frame,add};
}
test('export crops rotated nested layers in world coordinates and preserves ancestor opacity',()=>{
  const {doc,frame,add}=scene(),group=add('group'),rect=add('rect',group.id);frame.rotation=25;group.rotation=65;group.opacity=.5;rect.opacity=.8;rect.x=12;rect.width=30;rect.height=10;
  const plan=exportPlan(doc,{ids:[rect.id]}),m=worldMatrix(doc,rect.id),transform=exportTransform(doc,rect.id,plan);
  assert.ok(Math.abs(plan.bounds.width-10)<1e-8);assert.ok(Math.abs(plan.bounds.height-30)<1e-8);assert.ok(Math.abs(plan.bounds.x-(m[4]-10))<1e-8);assert.equal(transform.opacity,.4);assert.ok(Math.abs(transform.rotation-90)<1e-8);
});
test('export deduplicates descendants and paints selection in document order, not click order',()=>{
  const {doc,add}=scene(),a=add('group'),child=add('rect',a.id),b=add('rect');
  assert.deepEqual(exportPlan(doc,{ids:[b.id,child.id,a.id]}).roots,[a.id,b.id]);
  a.visible=false;assert.deepEqual(exportPlan(doc,{ids:[child.id,b.id]}).roots,[b.id]);
  assert.throws(()=>exportPlan(doc,{ids:[child.id]}),/可见图层/);
});
test('frame exports retain exact unrotated dimensions; arbitrary regions retain page paint order',()=>{
  const {doc,frame,add}=scene();frame.rotation=40;add('rect').x=800;
  assert.deepEqual(exportPlan(doc,{ids:[frame.id]}).bounds,{x:0,y:0,width:400,height:300});
  assert.equal(exportTransform(doc,frame.id,exportPlan(doc,{ids:[frame.id]})).rotation,0);
  const region={x:-20,y:40,width:120,height:80},plan=exportPlan(doc,{region,pageId:doc.pages[0].id});assert.deepEqual(plan.bounds,region);assert.deepEqual(plan.roots,[frame.id]);
});
test('line strokes, unclipped children and shadow margins are included in asset bounds',()=>{
  const {doc,add}=scene(),group=add('group'),line=add('line',group.id);line.x=-10;line.height=0;line.paint.strokeWidth=4;
  let plan=exportPlan(doc,{ids:[group.id]});assert.equal(plan.bounds.x,88);assert.equal(plan.bounds.width,32);
  group.paint.effects=[{type:'shadow',blur:2,x:3,y:4,color:'#00000080',visible:true}];
  plan=exportPlan(doc,{ids:[group.id]});assert.equal(plan.bounds.x,76);assert.equal(plan.bounds.width,56);
});
test('pixel budget uses rounded dimensions and rejects nonfinite, zero and excessive canvas sizes',()=>{
  assert.deepEqual(pixelSize({x:0,y:0,width:16,height:16},3),{width:48,height:48});
  assert.throws(()=>pixelSize({x:0,y:0,width:5000.001,height:3999.999},1));
  for(const width of [0,NaN,Infinity,40000])assert.throws(()=>pixelSize({x:0,y:0,width,height:1},1));
});
test('selection SVG exports standalone vector groups and clipped regions without mutating the source',()=>{
  const {doc,frame,add}=scene(),group=add('group'),rect=add('rect',group.id);group.name='icon_home_likes';rect.paint.fill='#2F2F2EFF';const original=JSON.stringify(doc);
  const svg=selectionSVG(doc,{ids:[group.id]},{imageData:{},textLayout:()=>[]});assert.match(svg,/viewBox="0 0 20 20"/);assert.ok(svg.includes(rect.id));assert.ok(!svg.includes(`data-node-id="${frame.id}"`));assert.match(svg,/fill="#2F2F2E"/);
  const crop=selectionSVG(doc,{region:{x:110,y:210,width:12,height:14},pageId:doc.pages[0].id},{imageData:{},textLayout:()=>[]});assert.match(crop,/viewBox="0 0 12 14"/);assert.match(crop,/translate\(-10 -10\)/);assert.equal(JSON.stringify(doc),original);
});
test('multi-preset ZIP has valid offsets, UTF-8 names, entry counts and original payloads',async()=>{
  const files=[{name:'点赞@2x.png',body:new Uint8Array([1,2,3])},{name:'点赞.svg',body:new TextEncoder().encode('<svg/>')}],blob=exportArchive(files),bytes=new Uint8Array(await blob.arrayBuffer()),view=new DataView(bytes.buffer),end=bytes.length-22;
  assert.equal(view.getUint16(end+10,true),2);let central=view.getUint32(end+16,true),local=0;
  for(const file of files){assert.equal(view.getUint32(central,true),0x02014b50);assert.equal(view.getUint32(central+42,true),local);const length=view.getUint16(local+26,true);assert.equal(new TextDecoder().decode(bytes.slice(local+30,local+30+length)),file.name);assert.deepEqual(bytes.slice(local+30+length,local+30+length+file.body.length),file.body);local+=30+length+file.body.length;central+=46+length;}
  assert.equal(central,end);
  assert.throws(()=>exportArchive([files[0],files[0]]),/重复/);assert.throws(()=>exportArchive([{name:'../x',body:new Uint8Array()}]));assert.throws(()=>exportArchive([{name:'/abs/x',body:new Uint8Array()}]));assert.throws(()=>exportArchive([]));
 const nested=new Uint8Array(await exportArchive([{name:'src/App.tsx',body:new TextEncoder().encode('x')}]).arrayBuffer());assert.match(new TextDecoder().decode(nested),/src\/App\.tsx/);
});
test('same-name assets get separate names and duplicate presets fail before any rendering',()=>{
  const {doc,add}=scene(),a=add('rect'),b=add('rect');a.name=b.name='图标 / heart';
  const rule={format:'PNG' as const,scale:2,suffix:'@2x'},targets=[{ids:[a.id]},{ids:[b.id]}];
  assert.deepEqual(exportJobs(doc,targets,[rule]).map(j=>j.name),['图标 _ heart@2x.png','图标 _ heart-2@2x.png']);
  assert.throws(()=>exportJobs(doc,targets,[rule,rule]),/重复/);
  assert.throws(()=>exportJobs(doc,targets,[{...rule,suffix:'/bad'}]));
  assert.throws(()=>exportJobs(doc,targets,[{...rule,scale:NaN}]));
  a.name=b.name='a'.repeat(80);assert.equal(new Set(exportJobs(doc,targets,[rule]).map(j=>j.name)).size,2);
});

test('single-sided exterior strokes expand only their painted export edges',()=>{const n=makeNode('rect','page',{width:100,height:80});n.paint.strokes=[{width:0,sides:[10,0,0,0],align:'outside',visible:true,color:'#000000FF'}];const d:DesignDocument={schemaVersion:3,pages:[{id:'page',name:'Page',children:[n.id]}],nodes:{[n.id]:n},styles:{}};assert.deepEqual(localBounds(d,n.id),{x:0,y:-10,width:100,height:90});});

test('anonymous icon filenames use the nearest useful container, preserve explicit names and isolate aliases',()=>{
 const {doc,add}=scene(),outer=add('group'),group=add('group',outer.id),a=add('path',group.id),b=add('path',group.id);
 outer.name='收藏';group.name='Group 2';a.name='path';b.name='Path-2';
 const targets=[{ids:[a.id]},{ids:[b.id]}],rules=[{format:'SVG' as const,suffix:'',scale:1},{format:'PNG' as const,suffix:'@2x',scale:2}];
 assert.deepEqual(exportJobs(doc,targets,rules).map(j=>j.name),['icon_收藏.svg','icon_收藏@2x.png','icon_收藏-2.svg','icon_收藏-2@2x.png']);
 a.exportSettings=rules;
 assert.equal(exportPlan(doc,targets[0]).name,'path');
 assert.equal(suggestedAssetName(doc,a.id),'icon_收藏');
 assert.equal(exportJobs(doc,[{...targets[0],name:'保存/星标'}],rules)[1].name,'保存_星标@2x.png');
 assert.equal(a.name,'path');
 outer.name='icon_home_star';
 assert.equal(exportPlan(doc,targets[1]).name,'icon_home_star');
 b.name='favorite';assert.equal(exportPlan(doc,targets[1]).name,'favorite');
});
test('placement is measured from the world layer box and uses normalized coordinates for frames',()=>{
 const {doc,add,frame}=scene(),n=add('rect');
 n.paint.strokes=[{width:0,sides:[8,0,2,4],align:'outside',visible:true,color:'#FF0000FF'}];
 const read=()=>exportPlacement(doc,exportPlan(doc,{ids:[n.id]}))!;
 assert.deepEqual(read(),{layerSize:{width:20,height:20},exportSize:{width:24,height:30},placementOffset:{x:-4,y:-8}});
 frame.rotation=90;
 assert.ok(Math.abs(read().placementOffset.x+2)<1e-8&&Math.abs(read().placementOffset.y+4)<1e-8);
 assert.deepEqual(exportPlacement(doc,exportPlan(doc,{ids:[frame.id]}))!.placementOffset,{x:0,y:0});
});
