import test from 'node:test';
import assert from 'node:assert/strict';
import {assertDocument,exposedPropertyGroups,type DesignDocument} from '@design/document';
import {DocumentStore,DesignerCommands,makeNode,newId} from '../src';
import {instantiateComponent} from '../src/components';
import {batchInstances} from '../src/batch-instances';

function workspace(){
 const store=new DocumentStore({schemaVersion:3,pages:[{id:'page',name:'页面',children:[]}],nodes:{},styles:{}});
 return {store,c:new DesignerCommands(store)};
}
const file='11111111-1111-4111-8111-111111111111';
function source(){
 const {store,c}=workspace();
 function badge(name:string){
  const frame=makeNode('frame','page'),caption=makeNode('text',frame.id);
  frame.name=name;caption.name='角标文案';caption.text!.content=name;
  c.add(frame);c.add(caption);c.createComponent([frame.id]);
  c.setComponentProperties(frame.id,[{id:'badgeText',name:'内容',type:'text',targetId:caption.id}]);
  return frame.id;
 }
 const a=badge('热门'),b=badge('收藏');
 const mains=['普通','高亮'].map((state,i)=>{
  const main=makeNode('frame','page'),text=makeNode('text',main.id);
  main.name='卡片';text.name='卡片标题';text.text!.content='标题';
  c.add(main);c.add(text);c.createComponent([main.id]);
  const slot=c.insertInstance(a,main.id);c.patch([slot],{name:'角标'});
  c.setVariant(main.id,{setId:'卡片',values:{状态:state}});
  c.setComponentProperties(main.id,[
    {id:'title'+i,name:'标题',type:'text',targetId:text.id},
    {id:'icon'+i,name:'徽标',type:'instance',targetId:slot,preferredValues:[b]}
  ]);
  c.exposeInstances(main.id,[slot]);return {id:main.id,text:text.id,slot};
 });
 return {a,b,mains,c,store};
}
const local=(doc:DesignDocument,sourceId:string)=>Object.values(doc.nodes).find(n=>n.library?.sourceId===sourceId)!;

test('500 linked instances retain individual overrides through nested swaps, variant changes, publication and rollback',()=>{
 const src=source(),v1=src.store.getSnapshot(),{c,store}=workspace(),ids:string[]=[];
 c.importLibrary(v1,file,1,'page');
 const doc=store.getSnapshot,other=local(doc(),src.b).id;
 const variants=src.mains.map(main=>local(doc(),main.id).id);
 c.commit(d=>{
  for(let i=0;i<500;i++){
   const id=instantiateComponent(d,variants[i%2],'page',newId);
   ids.push(id);d.pages[0].children.push(id);d.nodes[id].name='订单'+i;
  }
 });
 c.commit(d=>ids.forEach((id,i)=>{
   const ref=d.nodes[id].instance!,main=d.nodes[ref.componentId];
   d.nodes[ref.mapping[main.componentProperties![0].targetId]].text!.content='本地'+i;
 }));
 const before=doc();
 const options=()=>batchInstances(doc(),ids)!.properties;
 assert.equal(options().find(p=>p.name==='徽标')!.choices![0].id,other);
 c.setBatchProperty(ids,'徽标','instance',other);
 const nested=options().find(p=>p.label==='角标 / 内容')!;
 assert.equal(nested.value,'收藏');
 c.setBatchProperty(ids,'内容','text','特惠',nested.group);
 const verify=()=>{
   assertDocument(doc());
   for(const [i,id] of ids.entries()){
    const root=doc().nodes[id],ref=root.instance!,main=doc().nodes[ref.componentId];
    assert.equal(root.name,'订单'+i);
    assert.equal(doc().nodes[ref.mapping[main.componentProperties![0].targetId]].text?.content,'本地'+i);
    const projected=exposedPropertyGroups(doc(),ref)[1].ref;
    assert.equal(projected.componentId,other);
    assert.equal(doc().nodes[projected.mapping[doc().nodes[other].componentProperties![0].targetId]].text?.content,'特惠');
   }
 };
 verify();store.undo();store.undo();assert.deepEqual(doc(),before);store.redo();store.redo();verify();
 c.switchBatchVariant(ids,'状态','高亮');verify();
 const next=structuredClone(v1),m=src.mains[1],previous=next.nodes[m.text],fresh=makeNode('text',m.id);
 // Source designer replaces the target but retains the public property.
 fresh.name='新版主标题';fresh.text!.fontSize=30;
 delete next.nodes[previous.id];next.nodes[fresh.id]=fresh;
 next.nodes[m.id].children[0]=fresh.id;next.nodes[m.id].componentProperties![0].targetId=fresh.id;
 for(const [snapshot,version] of [[next,2],[v1,1]] as const){
   c.importLibrary(snapshot,file,version,'page',[m.id]);verify();
   const main=doc().nodes[variants[1]];
   assert.equal(main.library!.version,version);
   const first=doc().nodes[ids[0]].instance!;
   assert.equal(doc().nodes[first.mapping[main.componentProperties![0].targetId]].text!.fontSize,version===2?30:24);
 }
 c.setBatchProperty(ids,'徽标','instance');assertDocument(doc());
 assert.equal(options().find(p=>p.name==='徽标')?.value,local(doc(),src.a).id);
 store.undo();verify();
});

test('locked siblings and stale nested choices reject the entire selection',()=>{
 const {a,mains,c,store}=source(),ids=mains.map(m=>c.insertInstance(m.id,'page'));
 const before=store.getSnapshot();
 assert.throws(()=>c.setBatchProperty(ids,'徽标','instance','stale'),/同类型/);
 assert.equal(store.getSnapshot(),before);
 c.lock([ids[0]]);const locked=store.getSnapshot();
 assert.throws(()=>c.setBatchProperty(ids,'徽标','instance',a),/解锁/);
 assert.equal(store.getSnapshot(),locked);
});
