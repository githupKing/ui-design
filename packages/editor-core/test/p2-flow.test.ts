import test from 'node:test';
import assert from 'node:assert/strict';
import {assertDocument,layoutColumns,type DesignDocument} from '@design/document';
import {makeNode,DocumentStore,DesignerCommands,defaultLayout} from '../src';
import {defaultLayoutItem,resolveLayout} from '../src/layout';
import {batchInstances} from '../src/batch-instances';
import {toCSS} from '../../inspector/src';

function empty():DesignDocument{return {schemaVersion:3,pages:[{id:'pg',name:'页面',children:[]}],nodes:{},styles:{}};}
test('responsive tracks preserve an incomplete row, column spans, explicit alignment and absolute layers',()=>{
 const doc=empty();
 const frame=makeNode('frame','pg',{width:340,height:170});
 frame.layout={...defaultLayout(),mode:'horizontal',gap:10,padding:[10,10,10,10],columns:3,minColumnWidth:90,wrap:true,alignContent:'space-between'};
 const nodes=[40,20,30,20,10,10].map(height=>makeNode('rect',frame.id,{x:55,y:64,width:60,height}));
 const [a,b,c,d,abs,hidden]=nodes;
 for(const n of nodes){n.layoutItem={...defaultLayoutItem(),widthMode:'fill'};frame.children.push(n.id);doc.nodes[n.id]=n;}
 a.layoutItem!.columnSpan=2;b.layoutItem!.alignSelf='end';
 d.layoutItem!.maxWidth=72;abs.layoutItem!.position='absolute';hidden.visible=false;
 doc.pages[0].children=[frame.id];doc.nodes[frame.id]=frame;
 resolveLayout(doc);assertDocument(doc);
 assert.deepEqual([a.width,b.width,b.x,b.y,c.width,c.y,d.x,d.width,abs.x,abs.y,hidden.y],[210,100,230,30,100,130,120,72,55,64,64]);
 assert.match(toCSS(doc,frame.id),/grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/);
 assert.match(toCSS(doc,a.id),/grid-column: span 2/);assert.doesNotMatch(toCSS(doc,a.id),/flex:/);
 assert.doesNotMatch(toCSS(doc,abs.id),/grid-column:/);
 frame.width=210;frame.layout.heightMode='hug';resolveLayout(doc);
 assert.deepEqual([a.width,b.width,b.x,c.x,d.x,frame.height],[190,90,10,110,10,130]);
 frame.width=95;resolveLayout(doc);assert.equal(a.width,75);assert.equal(a.layoutItem!.columnSpan,2);
 assert.equal(layoutColumns(frame.layout,340)?.count,3);
 frame.width=340;resolveLayout(doc);assert.equal(a.width,210);
 for(const [obj,field,bad] of [[frame.layout,'columns',0],[a.layoutItem,'columnSpan',1.2],[frame.layout,'minColumnWidth',-1]] as const){
   const copy=structuredClone(doc);
   Object.assign(obj===frame.layout?copy.nodes[frame.id].layout!:copy.nodes[a.id].layoutItem!,{[field]:bad});
   assert.throws(()=>assertDocument(copy));
 }
});
function instances(){
 const store=new DocumentStore(empty()),c=new DesignerCommands(store),ids:string[]=[],variants:string[]=[];
 for(const size of ['small','large'])for(const state of ['default','active']){
   const main=makeNode('frame','pg',{width:size==='small'?100:190,height:50}),label=makeNode('text',main.id),icon=makeNode('rect',main.id);
   label.name='标题';icon.name='图标';label.text!.content=size;
   for(const n of [main,label,icon])c.add(n);
   c.createComponent([main.id]);
   c.setVariant(main.id,{setId:'Button',values:{size,state}});
   c.setComponentProperties(main.id,[{id:'label'+variants.length,name:'文案',type:'text',targetId:label.id},{id:'show'+variants.length,name:'图标',type:'boolean',targetId:icon.id}]);
   variants.push(main.id);
 }
 ids.push(c.insertInstance(variants[0],'pg'),c.insertInstance(variants[2],'pg'));
 return {store,c,ids,variants};
}
test('batch edits remap local property ids, retain per-instance axes, names and independent overrides; one undo',()=>{
 const {store,c,ids,variants}=instances(),doc=()=>store.getSnapshot();
 c.patch([ids[0]],{name:'自定义按钮'});
 c.setComponentValue(ids[0],'label0','收藏');
 const before=doc();
 const options=()=>batchInstances(doc(),ids)!;
 assert.equal(options().axes.find(a=>a.key==='size')!.value,undefined);
 c.switchBatchVariant(ids,'state','active');
 assert.deepEqual(ids.map(id=>doc().nodes[id].instance!.componentId),[variants[1],variants[3]]);
 assert.equal(doc().nodes[ids[0]].name,'自定义按钮');
 assert.equal(doc().nodes[doc().nodes[ids[0]].children[0]].text!.content,'收藏');
 store.undo();assert.deepEqual(doc(),before);store.redo();
 c.setBatchProperty(ids,'文案','text','已关注');c.setBatchProperty(ids,'图标','boolean',false);
 assert.deepEqual(options().properties.map(p=>p.value),['已关注',false]);
 c.setBatchProperty(ids,'文案','text');
 assert.deepEqual(options().properties.map(p=>p.value),[undefined,false]);assertDocument(doc());
 store.undo();assert.deepEqual(options().properties.map(p=>p.value),['已关注',false]);
});
test('no partial changes for unavailable variant combinations or locked instances',()=>{
 const {store,c,ids,variants}=instances();
 c.setVariant(variants[3],undefined);
 assert.deepEqual(batchInstances(store.getSnapshot(),ids)?.axes.find(a=>a.key==='state')?.choices.map(v=>v.name),['default']);
 assert.throws(()=>c.switchBatchVariant(ids,'state','active'),/变体/);
 c.lock([ids[1]]);
 const before=store.getSnapshot();
 assert.throws(()=>c.setBatchProperty(ids,'文案','text','未生效'),/解锁/);
 assert.deepEqual(store.getSnapshot(),before);
});
