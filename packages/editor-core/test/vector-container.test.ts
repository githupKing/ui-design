import test from 'node:test';
import assert from 'node:assert/strict';
import {assertDocument} from '@design/document';
import {DesignerCommands,DocumentStore,makeNode,worldMatrix} from '../src';
import {svgClipboardLayers} from '../src/clipboard-svg';
import {commandEnabled,editorMenu} from '../src/context-menu';
import {importSVG} from '../src/import/svg';
import {editSelectionAppearance} from '../src/selection-appearance';
import {vectorContainer} from '../src/vector-container';
import {selectionSVG} from '../../renderer-konva/src/svg';

// Synthetic paths with the proportions of a small two-part glyph in a 200 px viewport.
const glyph=`<g id="自定义图标"><g><path id="上部" d="M169 17h14.36v6.63H169Z"/>
  <path id="下部" d="M174 24h3.93v2.54H174Z"/></g></g>`;
function example(body=glyph,paste=true){
  const {scene}=importSVG(`<svg width="200" height="200" xmlns="http://www.w3.org/2000/svg">${body}</svg>`,'自定义名称');
  const doc=paste?svgClipboardLayers(scene).document:scene;
  const store=new DocumentStore(doc),c=new DesignerCommands(store),get=()=>store.getSnapshot();
  const id=doc.pages[0].children[0],frame=scene.pages[0].children[0];
  return {store,c,get,id,frame,info:()=>vectorContainer(get(),id)};
}
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-5,`${a} != ${b}`);
const menu=(s:ReturnType<typeof example>,canEdit=true)=>editorMenu(s.get(),[s.id],{canEdit,clipboard:false,properties:false});

test('SVG paste keeps viewport by default. Trim removes transparent margins in place and is undoable',()=>{
  const s=example(),{get,c,id,info,store}=s;
  const before=get(),paths=info()!.paths;
  assert.equal(before.nodes[id].width,200);
  assert.equal(paths.length,2);
  assert.ok(commandEnabled(menu(s),'trimVector'));
  assert.ok(!commandEnabled(menu(s,false),'trimVector'));
  c.fitVectorContent(id);
  const after=get();assertDocument(after);
  assert.equal(after.nodes[id].name,'自定义名称');
  near(after.nodes[id].width,14.36);near(after.nodes[id].height,9.54);
  for(const path of paths)worldMatrix(after,path).forEach((v,i)=>near(v,worldMatrix(before,path)[i]));
  assert.equal(info()!.viewport?.padding,false);
  assert.equal(commandEnabled(menu(s),'trimVector'),false);
  store.undo();assert.deepEqual(get(),before);store.redo();assert.deepEqual(get(),after);
});

test('reflected, rotated paste wrapper stays in place across crop and subsequent layout',()=>{
  const {c,get,id,info}=example();
  c.patch([id],{rotation:-19});c.flip([id],'x');c.flip([id],'y');
  const before=get(),paths=info()!.paths;
  c.fitVectorContent(id);c.patch([id],{name:'保留图标名'});
  for(const key of paths)worldMatrix(get(),key).forEach((v,i)=>near(v,worldMatrix(before,key)[i]));
});

test('content sizing fits visible long edge in one operation and preserves paths, colour and relative sizes',()=>{
  const {store,c,get,id,info}=example();
  const before=get(),[a,b]=info()!.paths;
  c.fitVectorContent(id,24);
  const after=get();assertDocument(after);
  near(after.nodes[id].width,24);near(after.nodes[id].height,9.54*24/14.36);
  near(after.nodes[a].width,24);near(after.nodes[b].width,3.93*24/14.36);
  near(after.nodes[id].x+12,169+14.36/2);
  assert.ok(after.nodes[b].height>4);
  const svg=selectionSVG(after,{ids:[id]},{imageData:{},textLayout:()=>[]});
  assert.match(svg,/<path /);assert.doesNotMatch(svg,/<image /);
  store.undo();assert.deepEqual(get(),before);
  for(const value of [NaN,Infinity,0,-2,100001])assert.throws(()=>c.fitVectorContent(id,value));
  assert.deepEqual(get(),before);
});

test('old SVG frame with rotation, reflection, transparent artboard, hidden paths and stroked artwork',()=>{
  const {get,c,info,id}=example(`<rect width="200" height="200" fill="none"/>
    <path opacity="0" d="M20 30h150v100H20Z"/>
    <rect visibility="hidden" width="180" height="180"/>
    <path d="M35 60h30v40H35Z" fill="none" stroke="#000" stroke-width="4"/>`,false);
  c.patch([id],{rotation:37});c.flip([id],'x');
  const before=get(),paths=info()!.paths;assert.equal(paths.length,1);
  c.fitVectorContent(id);
  near(get().nodes[id].width,34);near(get().nodes[id].height,44);
  for(const key of before.nodes[id].children)worldMatrix(get(),key).forEach((v,i)=>near(v,worldMatrix(before,key)[i]));
  c.fitVectorContent(id,22);near(get().nodes[id].width,17);near(get().nodes[paths[0]].paint.strokeWidth,2);
  assert.equal(get().nodes[id].children.length,4);
});

test('deep ungroup is one reversible step, retaining paint order, custom names, transforms and editable colours',()=>{
  const s=example(),{get,c,id,frame,store,info}=s;
  c.patch([id],{rotation:31});
  const neighbour=makeNode('rect',get().pages[0].id);c.add(neighbour);
  const before=get(),paths=info()!.paths;
  assert.equal(commandEnabled(menu(s),'ungroupVector'),true);
  assert.equal(commandEnabled(menu(s,false),'ungroupVector'),false);
  assert.deepEqual(c.ungroup([id]),[frame]);store.undo();
  assert.deepEqual(c.ungroupVector(id),paths);
  const after=get();assertDocument(after);
  assert.deepEqual(after.pages[0].children,[...paths,neighbour.id]);
  assert.deepEqual(paths.map(key=>after.nodes[key].name),['上部','下部']);
  for(const key of paths)worldMatrix(after,key).forEach((v,i)=>near(v,worldMatrix(before,key)[i]));
  c.commit(doc=>editSelectionAppearance(doc,paths,{kind:'fill',color:'#FF3300FF'}));
  const svg=selectionSVG(get(),{ids:paths},{imageData:{},textLayout:()=>[]});
  assert.equal(svg.match(/fill="#FF3300"/g)?.length,2);
  store.undo();store.undo();assert.deepEqual(get(),before);
  store.redo();assert.deepEqual(get(),after);
});

test('real clips remain intact and editable without ungrouping',()=>{
  const s=example('<path d="M-20 30H50V80H-20Z"/>'),{get,id,c,info}=s;
  assert.equal(commandEnabled(menu(s),'ungroupVector'),false);
  assert.equal(commandEnabled(menu(s),'selectVectorPaths'),true);
  const before=get();
  assert.throws(()=>c.ungroupVector(id),/裁剪/);assert.deepEqual(get(),before);
  c.fitVectorContent(id,24);
  near(get().nodes[id].width,24);near(get().nodes[info()!.paths[0]].width,33.6);
  assert.equal(get().nodes[s.frame].clipContent,true);
});

test('locked, mixed and empty containers cannot be destructively flattened or fitted',()=>{
  const locked=example();
  locked.c.lock([locked.info()!.paths[0]]);
  for(const s of [locked,example('<rect width="10" height="12" fill="transparent"/>'),example(glyph+'<text>标题</text>')]){
    const before=s.get();
    assert.equal(s.info(),undefined);
    assert.throws(()=>s.c.ungroupVector(s.id));
    assert.throws(()=>s.c.fitVectorContent(s.id));
    assert.equal(s.get(),before);
  }
});
