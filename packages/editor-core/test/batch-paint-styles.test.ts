import test from 'node:test';
import assert from 'node:assert/strict';
import {assertDocument,resolveNode,type Effect,type Stroke} from '@design/document';
import {DesignerCommands,DocumentStore} from '../src';
import {designerSample} from '../src/sample';
import {editBatchPaint,effectGroups,type BatchPaintEdit} from '../src/batch-appearance';
import {editSelectionAppearance,replaceSelectionColor} from '../src/selection-appearance';
import {captureTransferredLayers,transferLayers} from '../src/transfer-layers';
import {newId} from '../src/designer-commands';
import {resourceUsage} from '../src/design-system';

const shadow:Effect={type:'shadow',visible:true,x:0,y:6,blur:14,color:'#12121233'};
const stroke:Stroke={color:'#2355FFFF',visible:true,width:2,sides:[1,2,3,4],align:'inside',dash:[2,4]};
const sourceId='d4b7726a-bde2-450e-b614-255f8654bd61';
function cards(){
 const doc=designerSample();doc.schemaVersion=3;
 const ids=Object.values(doc.nodes).filter(n=>n.name.endsWith(' · 卡片')).map(n=>n.id);
 assert.equal(ids.length,3);
 const store=new DocumentStore(doc),cmd=new DesignerCommands(store);
 const apply=(edit:BatchPaintEdit)=>cmd.commit(d=>editBatchPaint(d,ids,edit));
 return {doc,store,cmd,ids,apply,get:()=>store.getSnapshot()};
}

test('batch corners and gradients preserve other fills, stop colors and locked layers',()=>{
 const {cmd,get,apply,ids,store}=cards(),[a,b,c]=ids;
 cmd.commit(d=>{
  d.nodes[c].locked=true;
  d.nodes[a].paint.fills=[{type:'solid',color:'#0044AAFF',visible:true},{type:'solid',color:'#F0F0F040',visible:true}];
  d.nodes[b].paint.cornerRadii=[2,3,4,5];
 });
 const before=get();
 apply({kind:'radius',value:18,corner:2});
 assert.deepEqual(get().nodes[b].paint.cornerRadii,[2,3,18,5]);
 apply({kind:'radius',value:25});
 assert.equal(get().nodes[b].paint.cornerRadii,undefined);
 apply({kind:'fillType',value:'linear'});
 apply({kind:'gradient',change:g=>{g.angle=82;g.stops[1].color='#22334455';}});
 apply({kind:'fillType',value:'radial'});
 const f=get().nodes[a].paint.fills!;
 assert.equal(f[0].type,'radial');assert.equal(f[0].angle,82);
 assert.deepEqual(f[0].stops.map(s=>s.color),['#0044AAFF','#22334455']);
 assert.deepEqual(f[1],before.nodes[a].paint.fills![1]);
 assert.deepEqual(get().nodes[c],before.nodes[c]);
 for(let i=0;i<5;i++)store.undo();
 assert.deepEqual(get(),before);
});

test('matched shadows do not overwrite other effects, hidden layers or variable bindings',()=>{
 const {doc,ids}=cards(),[a,b,c]=ids;
 doc.nodes[a].paint.effects=[{type:'blur',blur:4,visible:true}];
 doc.nodes[b].variableBindings={fill:'brand',radius:'size'};
 doc.nodes[c].visible=false;
 assert.equal(editBatchPaint(doc,ids,{kind:'radius',value:44}),1);
 assert.equal(editBatchPaint(doc,ids,{kind:'fillType',value:'angular'}),1);
 assert.equal(editBatchPaint(doc,ids,{kind:'addEffect',effect:shadow}),2);
 editBatchPaint(doc,ids,{kind:'effect',type:'shadow',ordinal:0,change:e=>{e.blur=24;}});
 assert.equal(doc.nodes[a].paint.effects[0].blur,4);
 assert.equal(doc.nodes[a].paint.effects[1].blur,24);
 assert.equal(doc.nodes[b].paint.effects![0].blur,24);
 assert.equal(doc.nodes[c].paint.effects,undefined);
 assert.equal(shadow.blur,14);
 assert.equal(effectGroups(ids.map(id=>doc.nodes[id])).find(g=>g.type==='shadow')?.items.length,2);
 editBatchPaint(doc,ids,{kind:'effect',ordinal:0,type:'shadow'});
 assert.equal(doc.nodes[a].paint.effects.length,1);
});

test('paint style matching ignores transport key order and preserves mixed stacks',()=>{
 const {cmd,get,ids,apply}=cards();
 apply({kind:'addEffect',effect:shadow});
 cmd.commit(d=>{d.nodes[ids[1]].paint.effects=[{visible:true,blur:14,color:'#12121233',x:0,y:6,type:'shadow'}];});
 const fx=cmd.savePaintStyle(ids,'卡片阴影','effect');
 const n=get().nodes[ids[1]];
 cmd.patch([n.id],{paint:{...n.paint,radius:28,effects:[{visible:true,blur:14,color:'#12121233',x:0,y:6,type:'shadow'}]}});
 assert.equal(get().nodes[n.id].effectStyleId,fx);
 cmd.applyPaintStyle(ids,'effect');
 cmd.patch([n.id],{paint:{...get().nodes[n.id].paint,effects:[{...shadow,blur:22}]}});
 const before=get();
 assert.throws(()=>cmd.savePaintStyle(ids,'混合阴影','effect'),/外观相同/);
 assert.deepEqual(get(),before);
});

test('selective cross-file updates, undo, detach, stroke protection and independent copies',()=>{
 const src=cards(),dst=cards();
 src.apply({kind:'addEffect',effect:shadow});
 src.cmd.commit(d=>src.ids.forEach(id=>{d.nodes[id].paint.strokes=[structuredClone(stroke)];}));
 const fx=src.cmd.savePaintStyle(src.ids,'卡片 / 投影','effect');
 const border=src.cmd.savePaintStyle(src.ids,'卡片 / 边框','stroke');
 for(const key of [fx,border])src.cmd.publishResource('styles',key,true);
 const imported=dst.cmd.importDesignResources(src.get(),sourceId,2,'styles');
 assert.equal(imported.ids.length,2);
 const key=(source:string)=>imported.ids.find(id=>dst.get().styles[id].library?.sourceId===source)!;
 const f=key(fx),b=key(border),[one,two]=dst.ids;
 dst.cmd.applyPaintStyle(dst.ids,'effect',f);dst.cmd.applyPaintStyle(dst.ids,'stroke',b);
 assert.equal(resourceUsage(dst.get(),'styles',f),3);
 assert.deepEqual(dst.get().nodes[one].paint.strokes,[stroke]);
 dst.cmd.commit(d=>{
  editSelectionAppearance(d,dst.ids,{kind:'strokeWidth',value:99});
  replaceSelectionColor(d,dst.ids,stroke.color,'#FF0000FF');
  editBatchPaint(d,dst.ids,{kind:'addEffect',effect:shadow});
 });
 assert.deepEqual(dst.get().nodes[one].paint.strokes,[stroke]);
 assert.equal(dst.get().nodes[one].paint.effects!.length,1);
 const initial=dst.get();
 src.cmd.editDesignStyle(fx,{value:[{...shadow,blur:33}]});
 src.cmd.editDesignStyle(border,{value:[{...stroke,width:12}]});
 dst.cmd.importDesignResources(src.get(),sourceId,3,'styles',[fx]);
 assert.equal(resolveNode(dst.get(),one).paint.effects![0].blur,33);
 assert.equal(dst.get().styles[b].library!.version,2);
 dst.store.undo();assert.deepEqual(dst.get(),initial);dst.store.redo();
 const copy=cards(),data=captureTransferredLayers(dst.get(),[one]);
 const [newKey]=transferLayers(copy.doc,data,{parentId:copy.doc.pages[0].id},newId);
 assertDocument(copy.doc);
 const clone=copy.doc.nodes[newKey];
 assert.notEqual(clone.effectStyleId,f);
 assert.equal(copy.doc.styles[clone.effectStyleId!].library,undefined);
 assert.deepEqual(resolveNode(copy.doc,newKey).paint.effects,[{...shadow,blur:33}]);
 dst.cmd.applyPaintStyle([one],'effect');
 assert.equal(dst.get().nodes[one].effectStyleId,undefined);
 assert.equal(dst.get().nodes[two].effectStyleId,f);
 dst.cmd.deleteDesignStyle(f);
 assert.equal(dst.get().nodes[two].effectStyleId,undefined);
 assert.equal(dst.get().nodes[two].paint.effects![0].blur,33);
 dst.store.undo();assert.equal(dst.get().nodes[two].effectStyleId,f);
});

test('a component instance keeps the radius override when the shared shadow changes',()=>{
 const {get,cmd,ids,apply}=cards();
 apply({kind:'addEffect',effect:shadow});
 const fx=cmd.savePaintStyle(ids,'轻投影','effect');
 const main=cmd.createComponent([ids[0]]);
 const instance=cmd.insertInstance(main,get().pages[0].id);
 cmd.commit(d=>editBatchPaint(d,[instance],{kind:'radius',value:33}));
 cmd.editDesignStyle(fx,{value:[{...shadow,blur:20}]});
 const node=get().nodes[instance];
 assert.equal(node.paint.radius,33);
 assert.equal(node.paint.effects![0].blur,20);
 assert.equal(node.effectStyleId,fx);
});
