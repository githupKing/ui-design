import test from 'node:test';
import assert from 'node:assert/strict';
import {DesignerCommands,DocumentStore} from '../src';
import {designerSample} from '../src/sample';
import {appearanceSummary,editSelectionAppearance,replaceSelectionColor,selectedColors} from '../src/selection-appearance';

function sample(){
 const doc=designerSample(),named=(name:string)=>Object.values(doc.nodes).find(n=>n.name===name)!;
 doc.schemaVersion=3;
 const a=named('主圆'),b=named('辅圆'),card=doc.nodes[a.parentId],title=named('项目名称'),ids=[a.id,b.id];
 return {doc,a,b,card,title,ids};
}
test('two layers show their real opacity, including 50 → 100 and undo of mixed values',()=>{
 const {doc,a,b,ids}=sample();
 a.opacity=.3;b.opacity=.7;
 const store=new DocumentStore(doc),commands=new DesignerCommands(store);
 const value=()=>appearanceSummary(store.getSnapshot(),ids).opacity;
 const set=(v:number)=>commands.commit(d=>editSelectionAppearance(d,ids,{kind:'opacity',value:v}));
 assert.equal(value(),undefined);set(50);assert.equal(value(),50);set(100);assert.equal(value(),100);
 store.undo();assert.equal(value(),50);store.undo();
 assert.deepEqual(ids.map(id=>store.getSnapshot().nodes[id].opacity),[.3,.7]);store.redo();assert.equal(value(),50);
});
test('first paint editing preserves other fills, strokes and bindings',()=>{
 const {doc,a,b,ids}=sample();a.variableBindings={radius:'corner'};b.variableBindings={fill:'token'};
 const other={type:'solid' as const,color:'#ABCDEF99',visible:false};
 a.paint.fills=[{...other,visible:true},other];const original=b.paint.fill;
 editSelectionAppearance(doc,ids,{kind:'fill',color:'#224466FF'});
 assert.equal(a.paint.fills[1],other);assert.equal(a.paint.fills[0].type,'solid');assert.equal(a.paint.fills[0].color,'#224466FF');
 assert.equal(a.variableBindings.radius,'corner');assert.equal(b.paint.fill,original);
 editSelectionAppearance(doc,ids,{kind:'stroke',color:'#001122FF'});
 editSelectionAppearance(doc,ids,{kind:'strokeWidth',value:4});
 editSelectionAppearance(doc,ids,{kind:'blendMode',value:'multiply'});
 const result=appearanceSummary(doc,ids);
 assert.equal(result.stroke,'#001122FF');assert.equal(result.strokeWidth,4);assert.equal(result.blend,'multiply');
});
test('a card palette merges equal RGBA across nested fill, stroke and runs, protects locks and styles, one undo',()=>{
 const {doc,card,a,b,title}=sample(),color='#9586CAFF',next='#11223380';
 const locked=doc.nodes[card.children[0]],bound=doc.nodes[card.children.at(-1)!];
 locked.locked=true;locked.paint.fill=color;
 b.paint.stroke=color;b.paint.strokeWidth=2;b.opacity=.7;
 title.text!.runs=[{start:0,end:2,style:{color}}];
 doc.styles.brand_color={kind:'color',name:'品牌',value:color};bound.colorStyleId='brand_color';
 const outside=doc.nodes[doc.pages[0].children[0]];outside.paint.fill=color;
 const store=new DocumentStore(doc),commands=new DesignerCommands(store),ids=[card.id,a.id];
 const entry=selectedColors(doc,ids).find(c=>c.color===color)!;
 assert.equal(entry.bound,1);assert.equal(entry.editable,3);assert.equal(entry.layers.size,4);
 commands.commit(d=>replaceSelectionColor(d,ids,color,next));
 const nodes=store.getSnapshot().nodes;
 assert.equal(nodes[a.id].paint.fill,next);assert.equal(nodes[b.id].paint.stroke,next);
 assert.equal(nodes[b.id].opacity,.7);assert.equal(nodes[title.id].text!.runs![0].style.color,next);
 assert.equal(nodes[locked.id].paint.fill,color);assert.equal(nodes[bound.id].colorStyleId,'brand_color');
 assert.equal(nodes[outside.id].paint.fill,color);store.undo();assert.deepEqual(store.getSnapshot().nodes,doc.nodes);
});
test('palette handles gradients and bound colors separately',()=>{
 const {doc,a,b,ids}=sample(),color='#112233FF';a.paint.fills=[{type:'linear',visible:true,center:[.5,.5],angle:0,radius:.5,stops:[{offset:0,color},{offset:1,color:'#ABCDEF88'}]}];
 b.variableBindings={fill:'keep'};b.paint.fill=color;
 replaceSelectionColor(doc,ids,color,'#ABABABFF');
 assert.equal(b.paint.fill,color);assert.equal(b.variableBindings.fill,'keep');
 assert.equal(a.paint.fills[0].type,'linear');assert.deepEqual(a.paint.fills[0].stops.map(s=>s.color),['#ABABABFF','#ABCDEF88']);
});

test('batch appearance reads and writes the same editable roots in a partly locked selection',()=>{
 const {doc,a,b,ids}=sample();a.locked=true;a.opacity=.3;b.opacity=.7;
 const original=structuredClone(a);
 const summary=appearanceSummary(doc,ids);
 assert.equal(summary.opacity,70);assert.equal(summary.fillCount,1);
 editSelectionAppearance(doc,ids,{kind:'opacity',value:50});
 editSelectionAppearance(doc,ids,{kind:'fill',color:'#FF3300FF'});
 assert.deepEqual(a,original);
 assert.equal(b.opacity,.5);assert.equal(b.paint.fill,'#FF3300FF');
});
