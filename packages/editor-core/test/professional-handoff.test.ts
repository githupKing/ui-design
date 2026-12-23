import test from 'node:test';
import assert from 'node:assert/strict';
import {assertDocument,type DesignDocument} from '@design/document';
import {DocumentStore,DesignerCommands,makeNode} from '../src';
import {componentHandoff,documentationURL} from '../src/component-handoff';
import {layerSearchResult} from '../src/layer-rows';
import {prototypeBoard,prototypeScrollPositions,prototypeScrollExtent} from '../src/prototype-scroll';
import {ExportFolder} from '../src/export-folder';

function setup(){
 const doc:DesignDocument={schemaVersion:3,pages:[{id:'page',name:'首页',children:[]}],nodes:{},styles:{},
  variables:{mode:'浅',modes:['浅','深'],items:{
   base:{name:'底色',type:'color',values:{浅:'#FFFFFFFF',深:'#010203FF'}},
   tone:{name:'品牌色',codeName:'brand',type:'color',values:{浅:{alias:'base'},深:{alias:'base'}}}
  }}};
 const store=new DocumentStore(doc);
 return {store,c:new DesignerCommands(store)};
}
test('follow variants preserve linked token, inherited mode and text/visibility overrides across duplicate and switch',()=>{
 const {store,c}=setup();
 const main=makeNode('frame','page'),label=makeNode('text',main.id),icon=makeNode('rect',main.id);
 const board=makeNode('frame','page');label.name='标题';icon.name='图标';
 for(const n of [main,label,icon,board])c.add(n);
 c.createComponent([main.id]);c.bindVariable([main.id],'fill','tone');
 c.setComponentInfo(main.id,'默认','https://example.com/docs');
 c.setComponentProperties(main.id,[{name:'标题',id:'title',type:'text',targetId:label.id},{name:'图标',id:'show',type:'boolean',targetId:icon.id}]);
 const [alt]=c.duplicate([main.id]);
 c.setVariant(main.id,{setId:'Follow',values:{state:'default'}});c.setVariant(alt,{setId:'Follow',values:{state:'active'}});
 c.setComponentInfo(alt,' 关注列表 ','https://example.com/active');
 c.containerVariableMode([board.id],'default','深');
 const inst=c.insertInstance(main.id,board.id);
 c.setComponentValue(inst,'title','互关');c.setComponentValue(inst,'show',false);c.switchInstance(inst,alt);
 const doc=store.getSnapshot();assertDocument(doc);
 const data=componentHandoff(doc,doc.nodes[inst].children[0])!;
 assert.equal(data.instanceId,inst);assert.equal(data.componentId,alt);
 assert.equal(data.description,'关注列表');assert.equal(data.url,'https://example.com/active');
 assert.equal(data.variant?.values.state,'active');assert.equal(data.overrides.length,2);
 assert.deepEqual(data.parameters.map(p=>p.value),['互关',false]);
 assert.deepEqual(data.tokens.map(t=>[t.mode,t.codeName,t.value]),[['深','brand','#010203FF']]);
 assert.equal(doc.nodes[inst].componentInfo,undefined);
 store.undo();assert.equal(componentHandoff(store.getSnapshot(),inst)?.description,'默认');
 store.redo();c.setComponentInfo(alt,'','');assert.equal(componentHandoff(store.getSnapshot(),inst)?.description,undefined);
});
test('only valid documentation links are exposed and only the main component accepts metadata',()=>{
 const {store,c}=setup(),n=makeNode('frame','page');c.add(n);
 assert.throws(()=>c.setComponentInfo(n.id,'说明',''),/主组件/);
 c.createComponent([n.id]);const before=store.getSnapshot();
 for(const url of ['javascript:alert(1)','https://user:pwd@example.org','/docs','not-a-url']){
  assert.equal(documentationURL(url),undefined);assert.throws(()=>c.setComponentInfo(n.id,'说明',url),/文档链接/);
 }
 assert.equal(store.getSnapshot(),before);
 assert.throws(()=>assertDocument({...before,nodes:{[n.id]:{...before.nodes[n.id],componentInfo:{url:'data:text/html,test'}}}}));
});
test('scroll groups do not affect layer order, hit selection, search results or the design export',()=>{
 const {store,c}=setup(),board=makeNode('frame','page',{width:375,height:812});
 const fixed=makeNode('rect',board.id,{y:0,height:90}),sticky=makeNode('rect',board.id,{y:120,height:40}),article=makeNode('rect',board.id,{y:180,height:1200});
 fixed.prototypePosition={mode:'fixed'};sticky.prototypePosition={mode:'sticky',top:88};article.name='文章';
 board.prototypeScroll='vertical';
 for(const n of [board,fixed,sticky,article])c.add(n);
 const doc=store.getSnapshot(),original=structuredClone(doc);
 const result=layerSearchResult(doc,'page',new Set());
 assert.deepEqual(result.rows.filter(r=>r.heading).map(r=>r.heading),['fixed','sticky','scroll']);
 assert.deepEqual(result.selectable.map(r=>r.id),[board.id,fixed.id,sticky.id,article.id]);
 assert.equal(result.matchCount,4);
 assert.deepEqual(layerSearchResult(doc,'page',new Set([board.id]),'文章').rows.map(r=>r.id),[board.id,'section/'+board.id+'/scroll',article.id]);
 assert.equal(layerSearchResult(doc,'page',new Set([board.id])).rows.length,1);
 const preview=prototypeBoard(doc,board.id);
 assert.deepEqual(preview.nodes[board.id].children,[article.id,sticky.id,fixed.id]);
 assert.equal(prototypeScrollExtent(preview,board.id).y,568);
 const poses=prototypeScrollPositions(preview,board.id,{x:0,y:160});
 assert.deepEqual([fixed,sticky,article].map(n=>poses.get(n.id)?.y),[0,88,20]);assert.deepEqual(doc,original);
});
test('folder export serializes concurrent saves, avoids collisions and handles revoked access',async()=>{
 const files=new Map([['a.png','original']]);let denied=false;
 const dir={async getFileHandle(name:string,options?:{create?:boolean}){
  if(denied)throw new DOMException('permission','NotAllowedError');
  if(!files.has(name)&&!options?.create)throw new DOMException('missing','NotFoundError');
  return {getFile:async()=>new Blob([files.get(name)||'']),createWritable:async()=>({
   write:async(blob:Blob)=>{files.set(name,await blob.text());},close:async()=>{}
  })};
 }} as unknown as FileSystemDirectoryHandle;
 const folder=new ExportFolder(dir);
 const results=await Promise.all(['one','two'].map(value=>folder.save(new Blob([value]),'a.png')));
 assert.deepEqual(results,['a (2).png','a (3).png']);assert.deepEqual([...files.values()],['original','one','two']);
 denied=true;await assert.rejects(folder.save(new Blob(),'a.png'),{name:'NotAllowedError'});
 denied=false;assert.equal(await folder.save(new Blob(['ok']),'x/y.png'),'x_y.png');
});
