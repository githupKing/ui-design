import test from 'node:test';
import assert from 'node:assert/strict';
import {assertDocument,type DesignNode} from '@design/document';
import {DesignerCommands,DocumentStore,makeNode} from '../src';
type Text=NonNullable<DesignNode['text']>;
function fixture(){
 const store=new DocumentStore({schemaVersion:3,pages:[{id:'p',name:'首页',children:[]}],nodes:{},styles:{}});
 const c=new DesignerCommands(store,n=>n.text!.lineHeight,n=>n.text!.fontSize*n.text!.content.length);
 const t=makeNode('text','p');t.textAutoLineHeight=t.textAutoHeight=t.textAutoWidth=true;
 Object.assign(t.text!,{content:'关注',fontSize:12,lineHeight:17});c.add(t);
 const main=c.createComponent([c.autoLayout([t.id])]),instance=c.insertInstance(main,'p');
 const get=(id:string)=>store.getSnapshot().nodes[id],local=get(instance).children[0];
 const edit=(id:string,patch:Partial<Text>)=>c.patch([id],{text:{...get(id).text!,...patch}});
 return {store,c,main,instance,source:t.id,get,edit,local};
}
test('instance label changes keep size, weight, auto line height and colour live across save, undo and reset',()=>{
 const {store,c,source,get,edit,local,main,instance}=fixture();
 const text='已关注，不错过更新';
 edit(local,{content:text,runs:[{start:0,end:3,style:{italic:true}}]});
 edit(source,{fontSize:18,fontWeight:700,color:'#521934FF'});
 const control=get(c.insertInstance(main,'p')).children[0];
 edit(source,{fontSize:16});
 assert.equal(get(local).text!.content,text);
 assert.equal(get(local).text!.runs?.[0].style.italic,true);
 assert.deepEqual([get(local).text!.fontSize,get(local).text!.lineHeight,get(local).text!.fontWeight,get(local).text!.color],[16,23,700,'#521934FF']);
 assert.equal(get(control).text!.fontSize,16);
 assert.equal(get(local).width,16*text.length);
 const reopened=new DocumentStore(JSON.parse(JSON.stringify(store.getSnapshot()))),cmd=new DesignerCommands(reopened);
 cmd.patch([source],{text:{...get(source).text!,fontSize:20}});
 assert.equal(reopened.getSnapshot().nodes[local].text!.fontSize,20);
 c.resetInstance(instance);assert.equal(get(local).text!.content,'关注');assert.equal(get(instance).instance?.textFields,undefined);
 store.undo();assert.equal(get(local).text!.content,text);assertDocument(store.getSnapshot());
});
test('explicit size stays local even after coinciding with master, other attributes stay linked',()=>{
 const {c,source,get,edit,local,instance}=fixture();
 edit(local,{fontSize:22});edit(local,{content:'自定义'});
 edit(source,{fontSize:22});edit(source,{fontSize:14,letterSpacing:2});
 assert.deepEqual([get(local).text!.fontSize,get(local).text!.lineHeight,get(local).text!.letterSpacing],[22,32,2]);
 const alt=makeNode('frame','p'),child=makeNode('text',alt.id);
 child.name=get(source).name;child.text!.fontWeight=800;
 c.add(alt);c.add(child);c.createComponent([alt.id]);c.switchInstance(instance,alt.id);
 assert.equal(get(local).text!.content,'自定义');assert.equal(get(local).text!.fontWeight,800);assert.equal(get(local).text!.fontSize,22);
});
test('legacy simple labels with stale automatic font size recover without losing content',()=>{
 const {store,get,source,local,instance}=fixture();
 const doc=structuredClone(store.getSnapshot());
 doc.nodes[instance].instance!.overrides[source]=['text'];
 doc.nodes[local].text!.content='已关注';Object.assign(doc.nodes[source].text!,{fontSize:16,lineHeight:23});
 const next=new DocumentStore(doc);
 new DesignerCommands(next).patch([source],{text:{...get(source).text!,fontSize:20,lineHeight:23}});
 const t=next.getSnapshot().nodes[local].text!;
 assert.deepEqual([t.content,t.fontSize,t.lineHeight],['已关注',20,29]);
});
