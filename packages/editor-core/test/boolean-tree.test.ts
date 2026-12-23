import test from 'node:test';
import assert from 'node:assert/strict';
import {assertDocument,booleanScene,booleanOperand,sameSceneValue,type DesignDocument} from '@design/document';
import {DocumentStore,DesignerCommands,makeNode} from '../src';
import {booleanPath} from '../src/boolean';
test('boolean draft guard accepts rebased clones and key order but detects nested edits',()=>{
 const doc:DesignDocument={schemaVersion:3,pages:[{id:'page_main',name:'Page',children:[]}],nodes:{},styles:{}},store=new DocumentStore(doc),c=new DesignerCommands(store);
 const a=makeNode('rect','page_main',{width:100,height:100}),b=makeNode('ellipse','page_main',{x:60,width:100,height:100});c.add(a);c.add(b);
 const id=c.replaceWithPath([a.id,b.id],booleanPath(store.getSnapshot(),[a.id,b.id],'unite'),'unite'),before=store.getSnapshot().nodes[id].boolean!;
 const incoming=Object.fromEntries(Object.entries(structuredClone(before)).reverse());
 assert.equal(sameSceneValue(before,incoming),true);store.rebaseSnapshot(structuredClone(store.getSnapshot()));assert.equal(sameSceneValue(before,store.getSnapshot().nodes[id].boolean),true);
 const edited=structuredClone(before);edited.operands[1].x+=1;assert.equal(sameSceneValue(before,edited),false);edited.operands.reverse();assert.equal(sameSceneValue(before,edited),false);
});
test('nested boolean sources survive creation, isolated path editing, resize, release, and undo',()=>{
 const doc:DesignDocument={schemaVersion:3,pages:[{id:'page_main',name:'Page',children:[]}],nodes:{},styles:{}},store=new DocumentStore(doc),c=new DesignerCommands(store);
 const a=makeNode('rect','page_main',{width:100,height:100}),b=makeNode('rect','page_main',{x:60,width:100,height:100});c.add(a);c.add(b);
 const inner=c.replaceWithPath([a.id,b.id],booleanPath(store.getSnapshot(),[a.id,b.id],'unite'),'unite');
 const cut=makeNode('rect','page_main',{x:20,y:20,width:30,height:30});c.add(cut);
 const outer=c.replaceWithPath([inner,cut.id],booleanPath(store.getSnapshot(),[inner,cut.id],'subtract'),'subtract');
 let n=store.getSnapshot().nodes[outer];assert.equal(n.boolean!.operands[0].boolean!.operands.length,2);assertDocument(store.getSnapshot());
 const isolated=new DocumentStore(booleanScene(n.boolean!)),edit=new DesignerCommands(isolated),innerValue=structuredClone(isolated.getSnapshot().nodes[inner].boolean!);
 innerValue.operands[1].x=80;const childScene=booleanScene(innerValue);edit.updateBoolean(inner,innerValue,booleanPath(childScene,childScene.pages[0].children,'unite'));
 const value=structuredClone(n.boolean!);value.operands[0]=booleanOperand(isolated.getSnapshot().nodes[inner]);
 const before=store.getSnapshot(),scene=booleanScene(value);c.updateBoolean(outer,value,booleanPath(scene,scene.pages[0].children,'subtract'));
 assert.equal(store.getSnapshot().nodes[outer].width,180);store.undo();assert.deepEqual(store.getSnapshot(),before);store.redo();
 c.patch([outer],{width:360,height:200});n=store.getSnapshot().nodes[outer];assert.equal(n.boolean!.operands[0].boolean!.operands[1].x,160);
 const ids=c.releaseBoolean(outer);assert.equal(store.getSnapshot().nodes[ids[0]].boolean!.operands.length,2);assertDocument(store.getSnapshot());
});
test('nested boolean validation rejects open descendants and depth beyond eight',()=>{
 const store=new DocumentStore({schemaVersion:3,pages:[{id:'page_main',name:'Page',children:[]}],nodes:{},styles:{}}),c=new DesignerCommands(store),a=makeNode('rect','page_main',{width:50,height:50}),b=makeNode('rect','page_main',{x:30,width:50,height:50});c.add(a);c.add(b);const id=c.replaceWithPath([a.id,b.id],booleanPath(store.getSnapshot(),[a.id,b.id],'unite'),'unite');
 const doc=structuredClone(store.getSnapshot()),base=structuredClone(doc.nodes[id]);let current=doc.nodes[id].boolean!;
 for(let i=0;i<8;i++){const child=structuredClone(base);current.operands[0]={id:child.id,name:child.name,type:'path',x:0,y:0,width:child.width,height:child.height,rotation:0,paint:child.paint,path:child.path,boolean:child.boolean};current=child.boolean!;}
 assert.throws(()=>assertDocument(doc));
 const invalid=structuredClone(store.getSnapshot());invalid.nodes[id].boolean!.operands[0]={...booleanOperand(base),id:'path_open',path:{...base.path!,contours:base.path!.contours.map(c=>({...c,closed:false}))}};assert.throws(()=>assertDocument(invalid));
});
