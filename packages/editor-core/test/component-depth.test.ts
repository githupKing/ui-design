import {componentPlacement} from '../src/component-placement';
import test from 'node:test';
import assert from 'node:assert/strict';
import {assertDocument,type DesignDocument} from '@design/document';
import {DocumentStore,DesignerCommands,makeNode} from '../src';
const setup=()=>{const doc:DesignDocument={schemaVersion:3,pages:[{id:'page_main',name:'Page',children:[]}],nodes:{},styles:{}};const store=new DocumentStore(doc),commands=new DesignerCommands(store);return {store,commands};};
test('nested component dependencies update transitively and reject indirect cycles atomically',()=>{
 const {store,commands}=setup(),icon=makeNode('frame','page_main'),shape=makeNode('rect',icon.id);commands.add(icon);commands.add(shape);commands.createComponent([icon.id]);
 const button=makeNode('frame','page_main');commands.add(button);commands.createComponent([button.id]);const nested=commands.insertInstance(icon.id,button.id),outer=commands.insertInstance(button.id,'page_main');
 const nestedShape=store.getSnapshot().nodes[nested].instance!.mapping[shape.id],outerShape=store.getSnapshot().nodes[outer].instance!.mapping[nestedShape];
 commands.patch([shape.id],{paint:{...shape.paint,fill:'#FF0000FF'}});assert.equal(store.getSnapshot().nodes[outerShape].paint.fill,'#FF0000FF');assertDocument(store.getSnapshot());
 const before=store.getSnapshot();assert.throws(()=>commands.insertInstance(button.id,icon.id),/循环/);assert.equal(store.getSnapshot(),before);
 commands.patch([outerShape],{x:90,width:20});commands.patch([shape.id],{width:220});assert.equal(store.getSnapshot().nodes[outerShape].width,20);
 commands.resetInstance(outer);assert.equal(store.getSnapshot().nodes[outerShape].width,220);
});
test('switching variants preserves matching text and geometry overrides and removes stale nodes',()=>{
 const {store,commands}=setup();const first=makeNode('frame','page_main'),label=makeNode('text',first.id);label.name='Label';commands.add(first);commands.add(label);commands.createComponent([first.id]);commands.setVariant(first.id,{setId:'Button',values:{State:'Default'}});
 const [second]=commands.duplicate([first.id]);commands.setVariant(second,{setId:'Button',values:{State:'Hover'}});commands.patch([second],{paint:{...first.paint,fill:'#FF0000FF'}});
 const instance=commands.insertInstance(first.id,'page_main'),copy=store.getSnapshot().nodes[instance].instance!.mapping[label.id];commands.patch([copy],{text:{...label.text!,content:'Keep this label'},x:42});
 commands.switchInstance(instance,second);const doc=store.getSnapshot(),mapped=doc.nodes[instance].instance!.mapping[doc.nodes[second].children[0]];
 assert.equal(mapped,copy);assert.equal(doc.nodes[mapped].text!.content,'Keep this label');assert.equal(doc.nodes[mapped].x,42);assert.equal(doc.nodes[instance].paint.fill,'#FF0000FF');assertDocument(doc);
 assert.throws(()=>commands.setVariant(second,{setId:'Button',values:{State:'Default'}}),/Duplicate/);
});
test('nested variant switches with different structures retain matching overrides across dependency updates',()=>{
 const {store,commands:c}=setup(),main=makeNode('frame','page_main'),label=makeNode('text',main.id);label.name='Label';c.add(main);c.add(label);c.createComponent([main.id]);
 const [variant]=c.duplicate([main.id]),extra=makeNode('rect',variant);extra.name='Icon';c.add(extra);
 const outer=makeNode('frame','page_main');c.add(outer);c.createComponent([outer.id]);const nested=c.insertInstance(main.id,outer.id),instance=c.insertInstance(outer.id,'page_main');
 const nestedText=store.getSnapshot().nodes[nested].instance!.mapping[label.id],text=store.getSnapshot().nodes[instance].instance!.mapping[nestedText];c.patch([text],{text:{...label.text!,content:'保留实例文案'}});
 c.switchInstance(nested,variant);let doc=store.getSnapshot();assert.equal(doc.nodes[text].text!.content,'保留实例文案');assert.ok(Object.values(doc.nodes).filter(n=>n.name==='Icon').length>=3);assertDocument(doc);
 const before=doc;c.switchInstance(nested,main.id);doc=store.getSnapshot();assert.equal(doc.nodes[text].text!.content,'保留实例文案');assert.equal(Object.values(doc.nodes).filter(n=>n.name==='Icon').length,1);assertDocument(doc);store.undo();assert.deepEqual(store.getSnapshot(),before);
});
test('variables switch all bound nodes atomically, enforce property ranges and keep manual overrides',()=>{
 const {store,commands}=setup(),n=makeNode('rect','page_main');commands.add(n);
 commands.setVariable('variable_brand',{name:'Brand',type:'color',values:{默认:'#FF0000FF'}});commands.bindVariable([n.id],'fill','variable_brand');commands.variableMode('深色',true);commands.setVariable('variable_brand',{name:'Brand',type:'color',values:{默认:'#FF0000FF',深色:'#000000FF'}});assert.equal(store.getSnapshot().nodes[n.id].paint.fill,'#000000FF');commands.variableMode('默认');assert.equal(store.getSnapshot().nodes[n.id].paint.fill,'#FF0000FF');store.undo();assert.equal(store.getSnapshot().nodes[n.id].paint.fill,'#000000FF');
 commands.patch([n.id],{paint:{...n.paint,fill:'#FFFFFFFF'}});commands.variableMode('默认');assert.equal(store.getSnapshot().nodes[n.id].paint.fill,'#FFFFFFFF');assert.equal(store.getSnapshot().nodes[n.id].variableBindings,undefined);
 commands.setVariable('variable_alpha',{name:'Opacity',type:'number',values:{默认:.5,深色:.8}});commands.bindVariable([n.id],'opacity','variable_alpha');const before=store.getSnapshot();assert.throws(()=>commands.setVariable('variable_alpha',{name:'Opacity',type:'number',values:{默认:2,深色:.8}}),/limits/);assert.equal(store.getSnapshot(),before);commands.removeVariable('variable_alpha');assert.equal(store.getSnapshot().nodes[n.id].opacity,.5);assertDocument(store.getSnapshot());
});
test('shared component library updates reuse node IDs and preserve consumer overrides',()=>{
 const source=setup(),dest=setup(),main=makeNode('frame','page_main'),text=makeNode('text',main.id);source.commands.add(main);source.commands.add(text);source.commands.createComponent([main.id]);
 const fileId='e62c0101-1111-4111-8111-111111111111',[copy]=dest.commands.importLibrary(source.store.getSnapshot(),fileId,1,'page_main'),instance=dest.commands.insertInstance(copy,'page_main');
 const localText=dest.store.getSnapshot().nodes[copy].children[0],instanceText=dest.store.getSnapshot().nodes[instance].instance!.mapping[localText];dest.commands.patch([instanceText],{text:{...text.text!,content:'My label'}});
 source.commands.patch([text.id],{text:{...text.text!,content:'Updated library'}});const shape=makeNode('ellipse',main.id);source.commands.add(shape);
 const [updated]=dest.commands.importLibrary(source.store.getSnapshot(),fileId,2,'page_main');const doc=dest.store.getSnapshot();assert.equal(updated,copy);assert.equal(doc.nodes[localText].text!.content,'Updated library');assert.equal(doc.nodes[instanceText].text!.content,'My label');assert.equal(doc.nodes[instance].children.length,2);assert.equal(doc.nodes[copy].library?.version,2);assertDocument(doc);
});

test('dragging a reusable component converts canvas centres to local coordinates, sorts flow items and undoes once',()=>{
 const {store,commands:c}=setup(),main=makeNode('frame','page_main',{x:650,width:40,height:20}),outer=makeNode('frame','page_main',{x:50,y:30,width:480,height:400}),card=makeNode('frame',outer.id,{x:40,y:30,width:300,height:140});
 c.add(main);c.createComponent([main.id]);c.add(outer);c.add(card);
 const original=store.getSnapshot(),id=c.placeInstance(main.id,'page_main',{x:130.2,y:89.8}),n=store.getSnapshot().nodes[id];
 assert.deepEqual([n.parentId,n.x,n.y,n.instance?.componentId],[card.id,20,20,main.id]);
 store.undo();assert.deepEqual(store.getSnapshot(),original);store.redo();
 c.patch([card.id],{layout:{...card.layout!,mode:'horizontal'}});
 const snapshot=store.getSnapshot();Object.freeze(snapshot.nodes);
 const ghost=componentPlacement(snapshot,main.id,'page_main',{x:93,y:100});
 assert.equal(ghost.before,id);assert.ok(ghost.line);assert.deepEqual(snapshot.nodes[card.id].children,[id]);
 const second=c.placeInstance(main.id,'page_main',{x:93,y:100});assert.deepEqual(store.getSnapshot().nodes[card.id].children,[second,id]);
 c.toggle(card.id,'locked');const third=c.placeInstance(main.id,'page_main',{x:93,y:100});assert.equal(store.getSnapshot().nodes[third].parentId,outer.id);
 assertDocument(store.getSnapshot());
});
test('changing an exposed slot keeps uniquely named text, visibility and paint through a new wrapper',()=>{
 const {store,commands:c}=setup(),a=makeNode('frame','page_main'),b=makeNode('frame','page_main'),outer=makeNode('frame','page_main');
 for(const n of [a,b,outer]){c.add(n);c.createComponent([n.id]);}
 const box=makeNode('frame',b.id);c.add(box);
 const parts=[a,box].map(parent=>{const label=makeNode('text',parent.id),bg=makeNode('rect',parent.id);label.name='文案';bg.name='底色';c.add(label);c.add(bg);return {label,bg};});
 const slot=c.insertInstance(a.id,outer.id);c.setComponentProperties(outer.id,[{type:'instance',targetId:slot,id:'swap',name:'内层'}]);
 const root=c.insertInstance(outer.id,'page_main'),other=c.insertInstance(outer.id,'page_main');
 const read=(id:string)=>store.getSnapshot().nodes[id];
 const [label,bg]=read(read(root).instance!.mapping[slot]).children;
 c.patch([label],{text:{...read(label).text!,content:'保留'}});c.setFlag([label],'visible',false);
 c.patch([bg],{paint:{...read(bg).paint,fill:'#BB4400FF'}});
 const before=store.getSnapshot();c.setComponentValue(root,'swap',b.id);
 const map=read(root).instance!.swaps![slot].mapping;
 assert.equal(map[parts[1].label.id],label);assert.equal(read(label).text!.content,'保留');assert.equal(read(label).visible,false);
 assert.equal(read(map[parts[1].bg.id]).paint.fill,'#BB4400FF');assert.deepEqual(read(other),before.nodes[other]);
 store.undo();assert.deepEqual(store.getSnapshot(),before);store.redo();c.resetLayerOverrides(label);
 assert.equal(read(label).visible,true);assert.equal(read(bg).paint.fill,'#BB4400FF');assertDocument(store.getSnapshot());
});
