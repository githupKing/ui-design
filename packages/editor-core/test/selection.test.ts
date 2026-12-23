import test from 'node:test';
import assert from 'node:assert/strict';
import type {DesignDocument} from '@design/document';
import {makeNode} from '../src/designer-commands';
import {drillSelectionTarget,layersAtPoint,selectionTarget,canvasSelectionTarget,isPageFrame,selectLayerRows,childSelection,parentSelection} from '../src/selection';
import {layerRows} from '../src/layer-rows';
import {transformPoint,worldMatrix} from '../src/geometry';
function scene(){
  const doc:DesignDocument={schemaVersion:3,pages:[{id:'page_selection',name:'test',children:[]}],nodes:{},styles:{}};
  const add=(type:Parameters<typeof makeNode>[0],parent='page_selection')=>{const n=makeNode(type,parent,{width:100,height:100});doc.nodes[n.id]=n;(doc.nodes[parent]?.children||doc.pages[0].children).push(n.id);return n;};
  const frame=add('frame'),outer=add('group',frame.id),inner=add('group',outer.id),text=add('text',inner.id),sibling=add('rect',inner.id);return {doc,add,frame,outer,inner,text,sibling};
}
test('editable canvas ignores artboard bodies while preserving child and nested component selection',()=>{
 const {doc,frame,outer,text,add}=scene();
 assert.ok(isPageFrame(doc,frame.id));assert.equal(isPageFrame(doc,outer.id),false);
 assert.equal(canvasSelectionTarget(doc,frame.id,[]),undefined);
 assert.equal(canvasSelectionTarget(doc,frame.id,[frame.id],true),undefined);
 assert.equal(canvasSelectionTarget(doc,text.id,[frame.id]),outer.id);
 assert.equal(canvasSelectionTarget(doc,text.id,[],true),text.id);
 frame.component=true;
 assert.equal(canvasSelectionTarget(doc,text.id,[frame.id]),outer.id);
 const nested=add('frame',frame.id);nested.component=true;const leaf=add('text',nested.id);
 assert.equal(canvasSelectionTarget(doc,leaf.id,[]),nested.id);
 assert.equal(canvasSelectionTarget(doc,leaf.id,[nested.id]),nested.id);
 assert.equal(canvasSelectionTarget(doc,nested.id,[],true),nested.id);
 // Read-only inspection retains the existing artboard hit behavior.
 assert.equal(selectionTarget(doc,frame.id,[]),frame.id);
});
test('nested selection drills one boundary at a time and preserves containers for dragging',()=>{
  const {doc,outer,inner,text}=scene();
  assert.equal(selectionTarget(doc,text.id,[]),outer.id);
  assert.equal(drillSelectionTarget(doc,text.id,[outer.id]),inner.id);
  assert.equal(selectionTarget(doc,text.id,[inner.id]),inner.id);
  assert.equal(drillSelectionTarget(doc,text.id,[inner.id]),text.id);
  assert.equal(selectionTarget(doc,text.id,[outer.id],true),text.id);
});
test('choosing a nested leaf keeps subsequent sibling clicks inside the same group',()=>{
  const {doc,text,sibling,outer,add,frame}=scene();
  assert.equal(selectionTarget(doc,sibling.id,[text.id]),sibling.id);
  const other=add('group',frame.id),child=add('rect',other.id);
  assert.equal(selectionTarget(doc,child.id,[text.id]),other.id);
  assert.equal(selectionTarget(doc,sibling.id,[outer.id]),outer.id);
});
test('component frames act as selection boundaries but ordinary frames do not trap their children',()=>{
  const {doc,add,frame}=scene(),component=add('frame',frame.id);component.component=true;const leaf=add('rect',component.id);
  assert.equal(selectionTarget(doc,leaf.id,[]),component.id);
  assert.equal(drillSelectionTarget(doc,leaf.id,[component.id]),leaf.id);
  const direct=add('rect',frame.id);assert.equal(selectionTarget(doc,direct.id,[frame.id]),direct.id);
});
test('overlap picker traverses paint order, includes locked nodes and excludes hidden/clipped descendants',()=>{
  const {doc,frame,outer,inner,text,sibling}=scene();sibling.locked=true;text.visible=false;
  assert.deepEqual(layersAtPoint(doc,doc.pages[0].id,{x:20,y:20}),[sibling.id,inner.id,outer.id,frame.id]);
  sibling.x=120;assert.deepEqual(layersAtPoint(doc,doc.pages[0].id,{x:130,y:20}),[]);
  frame.clipContent=false;assert.deepEqual(layersAtPoint(doc,doc.pages[0].id,{x:130,y:20}),[sibling.id]);
  outer.visible=false;assert.deepEqual(layersAtPoint(doc,doc.pages[0].id,{x:130,y:20}),[]);
});
test('overlap picker works inside rotated containers and includes thin line hit targets',()=>{
  const {doc,frame,outer,add}=scene();frame.rotation=30;outer.x=15;outer.width=30;outer.height=30;
  const line=add('line',outer.id);line.width=20;line.height=0;line.y=10;
  const point=transformPoint(worldMatrix(doc,line.id),{x:10,y:2});
  assert.ok(layersAtPoint(doc,doc.pages[0].id,point,3).includes(line.id));
});
test('layer range uses displayed order and keeps its anchor when extending or shrinking',()=>{
 const rows=['e','d','c','b','a'].map(id=>({id})),plain={shiftKey:false,ctrlKey:false,metaKey:false};
 const first=selectLayerRows(rows,'d',[],undefined,plain);
 const range=selectLayerRows(rows,'a',first.selection,first.anchor,{...plain,shiftKey:true});
 assert.deepEqual(range,{selection:['d','c','b','a'],anchor:'d'});
 assert.deepEqual(selectLayerRows(rows,'c',range.selection,range.anchor,{...plain,shiftKey:true}).selection,['d','c']);
 assert.deepEqual(selectLayerRows(rows,'e',range.selection,range.anchor,{...plain,metaKey:true}).selection,['d','c','b','a','e']);
 assert.deepEqual(selectLayerRows(rows,'c',range.selection,range.anchor,{...plain,ctrlKey:true}).selection,['d','b','a']);
 assert.deepEqual(selectLayerRows(rows,'b',['e'],undefined,{...plain,ctrlKey:true,shiftKey:true}).selection,['e','d','c','b']);
 // A canvas selection replaces an old layer-list anchor.
 assert.deepEqual(selectLayerRows(rows,'a',['b'],'d',{...plain,shiftKey:true}).selection,['b','a']);
});
test('range selection excludes collapsed and filtered rows; keyboard drilling respects visibility and locks',()=>{
 const {doc,frame,outer,inner,text,sibling}=scene(),modifiers={shiftKey:true,ctrlKey:false,metaKey:false};
 const rows=layerRows(doc,doc.pages[0].id,new Set([inner.id]));
 const result=selectLayerRows(rows,inner.id,[frame.id],frame.id,modifiers);
 assert.deepEqual(result.selection,[frame.id,outer.id,inner.id]);
 text.name='Only matching text';
 const filtered=layerRows(doc,doc.pages[0].id,new Set(),'matching');
 assert.ok(!selectLayerRows(filtered,text.id,[frame.id],frame.id,modifiers).selection.includes(sibling.id));
 assert.deepEqual(childSelection(doc,[inner.id]),[sibling.id,text.id]);
 sibling.locked=true;assert.deepEqual(childSelection(doc,[inner.id]),[text.id]);
 text.visible=false;assert.deepEqual(childSelection(doc,[inner.id]),[]);
 assert.deepEqual(parentSelection(doc,[sibling.id,text.id]),[inner.id]);
 assert.deepEqual(parentSelection(doc,[frame.id]),[]);
 assert.deepEqual(childSelection(doc,['deleted']),[]);
});

test('nested cards drill one level at a time, deep select and return to parent without picking the artboard body',()=>{
 const {doc,frame,add}=scene(),card=add('frame',frame.id),body=add('frame',card.id),label=add('text',body.id),icon=add('rect',body.id);
 assert.equal(canvasSelectionTarget(doc,label.id,[]),card.id);
 assert.equal(drillSelectionTarget(doc,label.id,[card.id]),body.id);
 assert.equal(drillSelectionTarget(doc,label.id,[body.id]),label.id);
 assert.equal(canvasSelectionTarget(doc,label.id,[],true),label.id);
 assert.equal(canvasSelectionTarget(doc,icon.id,[label.id]),icon.id);
 const third=add('ellipse',body.id);
 assert.equal(canvasSelectionTarget(doc,third.id,[label.id,icon.id]),third.id);
 assert.deepEqual(parentSelection(doc,[label.id]),[body.id]);
 assert.equal(canvasSelectionTarget(doc,frame.id,[]),undefined);
});
