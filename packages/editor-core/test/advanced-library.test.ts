import test from 'node:test';
import assert from 'node:assert/strict';
import {assertDocument,exposedPropertyGroups,resolveNode,diffScene,applyChanges,sameSceneValue} from '@design/document';
import {DocumentStore,DesignerCommands,makeNode} from '../src';
import {captureTransferredLayers} from '../src/transfer-layers';
import {libraryReplacementPlan} from '../src/library-replacement';
function setup(){const store=new DocumentStore({schemaVersion:3,pages:[{id:'page',name:'Page',children:[]}],nodes:{},styles:{}});return {store,c:new DesignerCommands(store)};}
function fixture(){const {store,c}=setup(),leaf=makeNode('frame','page'),text=makeNode('text',leaf.id);leaf.name='Button';text.name='Label';c.add(leaf);c.add(text);c.createComponent([leaf.id]);c.setComponentProperties(leaf.id,[{id:'label',name:'文案',type:'text',targetId:text.id},{id:'show',name:'显示',type:'boolean',targetId:text.id}]);const middle=makeNode('frame','page');middle.name='Card';c.add(middle);c.createComponent([middle.id]);const nested=c.insertInstance(leaf.id,middle.id);c.exposeInstances(middle.id,[nested]);c.setComponentProperties(middle.id,[{id:'button',name:'按钮',type:'instance',targetId:nested}]);const outer=makeNode('frame','page');outer.name='Section';c.add(outer);c.createComponent([outer.id]);const slot=c.insertInstance(middle.id,outer.id);c.exposeInstances(outer.id,[slot]);const one=c.insertInstance(outer.id,'page'),two=c.insertInstance(outer.id,'page');return {store,c,leaf,text,middle,nested,outer,slot,one,two};}
test('nested exposed properties edit independently through two levels, reset, persist and undo',()=>{
 const f=fixture(),{c,store,slot,nested,one,two,text}=f,path=[slot,nested],before=store.getSnapshot();c.setComponentValue(one,'label','保存',path);c.setComponentValue(one,'show',false,path);let doc=store.getSnapshot();const group=exposedPropertyGroups(doc,doc.nodes[one].instance!).find(g=>g.path.length===2)!;assert.equal(doc.nodes[group.ref.mapping[text.id]].text?.content,'保存');assert.equal(doc.nodes[group.ref.mapping[text.id]].visible,false);const other=exposedPropertyGroups(doc,doc.nodes[two].instance!).find(g=>g.path.length===2)!;assert.equal(doc.nodes[other.ref.mapping[text.id]].text?.content,'输入文本');assertDocument(doc);assert.ok(sameSceneValue(applyChanges(before,JSON.parse(JSON.stringify(diffScene(before,doc)))),doc));
 c.patch([text.id],{text:{...text.text!,content:'新的默认'}});c.resetComponentValue(one,'label',path);doc=store.getSnapshot();assert.equal(doc.nodes[group.ref.mapping[text.id]].text?.content,'新的默认');store.undo();assert.equal(store.getSnapshot().nodes[group.ref.mapping[text.id]].text?.content,'保存');
 const destination=setup();destination.c.pasteTransferred(captureTransferredLayers(store.getSnapshot(),[one]),{parentId:'page'});assertDocument(destination.store.getSnapshot());
});
test('exposed nested instance replacement has its own mapping and supports reset',()=>{
 const f=fixture(),{c,store,leaf,text,slot,one,two,nested}=f,alt=makeNode('frame','page'),t=makeNode('text',alt.id);alt.name='Alternative';t.name='Label';t.text!.content='备用';c.add(alt);c.add(t);c.createComponent([alt.id]);c.setComponentValue(one,'button',alt.id,[slot]);let d=store.getSnapshot(),ref=d.nodes[one].instance!.swaps![slot].swaps![nested];assert.equal(d.nodes[ref.mapping[t.id]].text?.content,'备用');assert.equal(d.nodes[two].instance!.swaps,undefined);assertDocument(d);c.resetComponentValue(one,'button',[slot]);d=store.getSnapshot();assert.equal(d.nodes[one].instance!.swaps![slot].swaps?.[nested],undefined);assertDocument(d);
});
test('unexposing a nested instance removes its consumer overrides without orphan nodes',()=>{const f=fixture();f.c.setComponentValue(f.one,'label','X',[f.slot,f.nested]);f.c.exposeInstances(f.outer.id,[]);const d=f.store.getSnapshot();assert.equal(d.nodes[f.one].instance!.swaps?.[f.slot],undefined);assertDocument(d);});
test('nested text properties retain typography links and restore only the content variable on reset',()=>{
 const {c,store,one,slot,nested,text}=fixture(),path=[slot,nested];
 c.commit(doc=>{doc.styles.label={name:'Label',kind:'text',value:{fontFamily:'Arial',fontSize:20,fontWeight:400,lineHeight:28,letterSpacing:0,align:'left',color:'#112233FF'}};doc.variables={modes:['Default'],mode:'Default',items:{label:{name:'Label',type:'string',values:{Default:'变量文案'}},alpha:{name:'Alpha',type:'number',values:{Default:.8}},localAlpha:{name:'Local alpha',type:'number',values:{Default:.5}}}};doc.nodes[text.id].textStyleId='label';doc.nodes[text.id].variableBindings={textContent:'label',opacity:'alpha'};});
 c.setComponentValue(one,'label','局部文案',path);let d=store.getSnapshot(),g=exposedPropertyGroups(d,d.nodes[one].instance!).find(g=>g.path.length===2)!,id=g.ref.mapping[text.id];
 assert.equal(d.nodes[id].textStyleId,'label');assert.equal(d.nodes[id].variableBindings?.textContent,undefined);assert.equal(d.nodes[id].text?.content,'局部文案');
 c.bindVariable([id],'opacity','localAlpha');const typography=d.styles.label;assert.equal(typography.kind,'text');if(typography.kind==='text')c.editDesignStyle('label',{value:{...typography.value,fontSize:30}});d=store.getSnapshot();assert.equal(resolveNode(d,id).text?.fontSize,30);assert.equal(d.nodes[id].text?.content,'局部文案');
 const before=d;c.resetComponentValue(one,'label',path);d=store.getSnapshot();assert.equal(d.nodes[id].textStyleId,'label');assert.equal(d.nodes[id].variableBindings?.textContent,'label');assert.equal(d.nodes[id].variableBindings?.opacity,'localAlpha');assert.equal(d.nodes[id].text?.content,'变量文案');assert.equal(d.nodes[id].opacity,.5);assertDocument(d);store.undo();assert.deepEqual(store.getSnapshot(),before);store.redo();assertDocument(store.getSnapshot());
});
test('reset removes legacy text-property style detachment and no-op nested overrides',()=>{
 const {c,store,one,slot,nested,text}=fixture(),path=[slot,nested];c.commit(doc=>{const {content,runs,...value}=text.text!;doc.styles.label={name:'Label',kind:'text',value};doc.nodes[text.id].textStyleId='label';});c.setComponentValue(one,'label','旧版覆盖',path);
 c.commit(doc=>{const ref=doc.nodes[one].instance!.swaps![slot].swaps![nested],target=doc.nodes[ref.mapping[text.id]];delete target.textStyleId;ref.overrides[text.id]=['text','textStyleId','variableBindings'];},false);
 c.resetComponentValue(one,'label',path);const doc=store.getSnapshot(),ref=doc.nodes[one].instance!.swaps![slot].swaps![nested];assert.equal(doc.nodes[ref.mapping[text.id]].textStyleId,'label');assert.equal(ref.overrides[text.id],undefined);assertDocument(doc);
});
test('library replacement preserves consumer text, redirects styles and leaves unmatched resources',()=>{
 const a=fixture(),b=fixture(),d=setup(),from='11111111-1111-4111-8111-111111111111',to='22222222-2222-4222-8222-222222222222';
 a.c.commit(doc=>doc.styles.accent={name:'Accent',kind:'color',value:'#FF0000FF',published:true});b.c.commit(doc=>doc.styles.accent={name:'Accent',kind:'color',value:'#0000FFFF',published:true});
 d.c.importLibrary(a.store.getSnapshot(),from,1,'page',[a.leaf.id]);const original=Object.values(d.store.getSnapshot().nodes).find(n=>n.library?.sourceId===a.leaf.id)!,instance=d.c.insertInstance(original.id,'page');d.c.setComponentValue(instance,'label','用户文案');const {ids:[color]}=d.c.importDesignResources(a.store.getSnapshot(),from,1,'styles');const rect=makeNode('rect','page');d.c.add(rect);d.c.applyDesignStyle([rect.id],'color',color);
 const before=d.store.getSnapshot(),plan=libraryReplacementPlan(before,b.store.getSnapshot(),from);assert.equal(plan.length,2);const result=d.c.replaceLibrary(b.store.getSnapshot(),from,to,1,'page',Object.fromEntries(plan.map(r=>[r.id,r.targetId!])));assert.equal(result.replaced,2);let doc=d.store.getSnapshot(),ref=doc.nodes[instance].instance!,main=doc.nodes[ref.componentId],label=main.children.find(id=>doc.nodes[id].name==='Label')!;assert.equal(doc.nodes[ref.mapping[label]].text?.content,'用户文案');assert.equal(main.library?.fileId,to);assert.equal(resolveNode(doc,rect.id).paint.fill,'#0000FFFF');assert.equal(doc.nodes[original.id],undefined);assertDocument(doc);d.store.undo();assert.deepEqual(d.store.getSnapshot(),before);d.store.redo();assertDocument(d.store.getSnapshot());
});
test('duplicate candidate names never silently replace and an invalid choice is atomic',()=>{const a=fixture(),b=fixture(),d=setup(),from='11111111-1111-4111-8111-111111111111',to='22222222-2222-4222-8222-222222222222';d.c.importLibrary(a.store.getSnapshot(),from,1,'page',[a.leaf.id]);const extra=makeNode('frame','page');extra.name='Button';b.c.add(extra);b.c.createComponent([extra.id]);const before=d.store.getSnapshot(),plan=libraryReplacementPlan(before,b.store.getSnapshot(),from);assert.equal(plan[0].candidates.length,2);assert.equal(plan[0].targetId,undefined);assert.throws(()=>d.c.replaceLibrary(b.store.getSnapshot(),from,to,1,'page',{[plan[0].id]:'missing'}));assert.equal(d.store.getSnapshot(),before);});
test('whole-library replacement preserves deep exposed overrides and points every nested reference to the new library',()=>{
 const a=fixture(),b=fixture(),d=setup(),from='11111111-1111-4111-8111-111111111111',to='22222222-2222-4222-8222-222222222222';d.c.importLibrary(a.store.getSnapshot(),from,1,'page',[a.outer.id]);let doc=d.store.getSnapshot();const outer=Object.values(doc.nodes).find(n=>n.library?.sourceId===a.outer.id)!;const one=d.c.insertInstance(outer.id,'page'),two=d.c.insertInstance(outer.id,'page');doc=d.store.getSnapshot();const path=exposedPropertyGroups(doc,doc.nodes[one].instance!).find(g=>g.path.length===2)!.path;d.c.setComponentValue(one,'label','独立深层文案',path);const plan=libraryReplacementPlan(d.store.getSnapshot(),b.store.getSnapshot(),from);d.c.replaceLibrary(b.store.getSnapshot(),from,to,1,'page',Object.fromEntries(plan.map(r=>[r.id,r.targetId!])));doc=d.store.getSnapshot();assertDocument(doc);const groups=exposedPropertyGroups(doc,doc.nodes[one].instance!);const deep=groups.find(g=>g.path.length===2)!;const property=doc.nodes[deep.ref.componentId].componentProperties!.find(p=>p.id==='label')!;assert.equal(doc.nodes[deep.ref.mapping[property.targetId]].text?.content,'独立深层文案');for(const g of groups)assert.equal(doc.nodes[g.ref.componentId].library?.fileId,to);const other=exposedPropertyGroups(doc,doc.nodes[two].instance!).find(g=>g.path.length===2)!;assert.equal(doc.nodes[other.ref.mapping[property.targetId]].text?.content,'输入文本');
});
test('library replacement redirects local aliases, mode overrides and variable bindings without discarding unmatched resources',()=>{
 const a=setup(),b=setup(),d=setup(),from='11111111-1111-4111-8111-111111111111',to='22222222-2222-4222-8222-222222222222';for(const [i,s] of [a,b].entries())s.c.commit(doc=>{doc.variables={modes:['Light','Dark'],mode:'Light',collections:{theme:{name:'Theme',modes:['Light','Dark'],mode:'Light'}},items:{color:{name:'Primary',type:'color',collectionId:'theme',published:true,values:{Light:i?'#0000FFFF':'#FF0000FF',Dark:i?'#00FFFFFF':'#FFFF00FF'}}}};});d.c.importDesignResources(a.store.getSnapshot(),from,1,'variables');let doc=d.store.getSnapshot(),old=Object.entries(doc.variables!.items).find(([,v])=>v.library?.sourceId==='color')!;const n=makeNode('rect','page');d.c.add(n);d.c.commit(doc=>{doc.variables!.items.alias={name:'Local alias',type:'color',collectionId:old[1].collectionId,values:{Light:{alias:old[0]},Dark:{alias:old[0]}}};doc.nodes[n.id].variableBindings={fill:'alias'};doc.nodes[n.id].variableModes={[old[1].collectionId!]:'Dark'};});const plan=libraryReplacementPlan(d.store.getSnapshot(),b.store.getSnapshot(),from);d.c.replaceLibrary(b.store.getSnapshot(),from,to,1,'page',Object.fromEntries(plan.map(r=>[r.id,r.targetId!])));doc=d.store.getSnapshot();assertDocument(doc);const replacement=Object.entries(doc.variables!.items).find(([,v])=>v.library?.fileId===to)!;assert.deepEqual(doc.variables!.items.alias.values.Light,{alias:replacement[0]});assert.equal(doc.nodes[n.id].variableModes?.[replacement[1].collectionId!],'Dark');assert.equal(resolveNode(doc,n.id).paint.fill,'#00FFFFFF');assert.equal(doc.variables!.items[old[0]],undefined);
});

import {releaseChanges} from '../src/library-review';
test('selective update and rollback preserve overrides, unrelated definitions and another consumer',()=>{
 const src=setup(),first=setup(),second=setup(),file='11111111-1111-4111-8111-111111111111';
 const main=makeNode('frame','page'),label=makeNode('text',main.id),extra=makeNode('frame','page');
 label.textAutoHeight=false;main.name='按钮';extra.name='图标';
 src.c.add(main);src.c.add(label);src.c.add(extra);src.c.createComponent([main.id]);src.c.createComponent([extra.id]);
 src.c.setComponentProperties(main.id,[{id:'label',name:'文案',targetId:label.id,type:'text'}]);
 const v1=src.store.getSnapshot();
 for(const c of [first.c,second.c])c.importLibrary(v1,file,1,'page');
 const other=second.store.getSnapshot();
 const local=(source:string)=>Object.values(first.store.getSnapshot().nodes).find(n=>n.library?.sourceId===source)!;
 const instance=first.c.insertInstance(local(main.id).id,'page');first.c.setComponentValue(instance,'label','本地文案');
 src.c.patch([main.id],{width:236});src.c.patch([extra.id],{name:'图标新版'});
 const v2=src.store.getSnapshot();
 assert.deepEqual(releaseChanges(v1,v2,'components').map(r=>r.id).sort(),[main.id,extra.id].sort());
 for(const [scene,version] of [[v2,2],[v1,1]] as const){
  first.c.importLibrary(scene,file,version,'page',[main.id]);
  const doc=first.store.getSnapshot();assertDocument(doc);
  assert.equal(local(main.id).library!.version,version);
  assert.equal(local(main.id).width,scene.nodes[main.id].width);
  assert.equal(local(extra.id).library!.version,1);
  assert.equal(doc.nodes[doc.nodes[instance].instance!.mapping[local(main.id).library!.mapping[label.id]]].text!.content,'本地文案');
  assert.equal(second.store.getSnapshot(),other);
 }
 first.store.undo();assert.equal(local(main.id).library!.version,2);
});
