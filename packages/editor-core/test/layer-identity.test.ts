import test from 'node:test';
import assert from 'node:assert/strict';
import {assertDocument,displayLayerName} from '@design/document';
import {DesignerCommands,DocumentStore,makeNode,textLayerName} from '../src';
import {layerIdentity,layerSearchResult} from '../src/layer-rows';
import {defaultRenameOptions} from '../src/batch-editing';

function fixture(auto?:boolean){
 const store=new DocumentStore({schemaVersion:3,nodes:{},pages:[{id:'p',name:'广场',children:[]}],styles:{}});
 const c=new DesignerCommands(store);
 const n=makeNode('text','p');n.name='橘子色';n.text!.content=n.name;
 if(auto!==undefined)n.textAutoName=auto;
 c.add(n);
 const get=(id=n.id)=>store.getSnapshot().nodes[id];
 const change=(content:string,id=n.id)=>c.patch([id],{text:{...get(id).text!,content}});
 const find=(q:string)=>layerSearchResult(store.getSnapshot(),'p',new Set(),q);
 return {c,store,id:n.id,get,change,find};
}

test('a previous name matching its string does not prove automatic naming',()=>{
 for(const auto of [false,undefined]){
  const {c,store,id,get,change,find}=fixture(auto);
  change('  第一场雪\n🌨️   到了');
  assert.deepEqual(layerIdentity(get()),{name:'橘子色',summary:'第一场雪 🌨️ 到了'});
  assert.equal(find('橘子色').sources.get(id),'name');
  assert.equal(find('第一场雪').sources.get(id),'content');
  c.patch([id],{name:'第一场雪 / 标题'});
  const result=find('第一场雪');
  assert.equal(result.sources.get(id),'both');assert.deepEqual(result.results,[id]);
  change('');assert.equal(layerIdentity(get()).summary,'空文本');
  store.undo();assert.equal(get().name,'第一场雪 / 标题');
  assertDocument(store.getSnapshot());
 }
});

test('automatic text follows edits, undo, explicit rename, batch rename and reopening',()=>{
 const {c,id,store,change,find,get}=fixture(true);change('周末在湖边');
 assert.equal(get().name,'周末在湖边');assert.equal(find('橘子色').matchCount,0);
 assert.equal(find('周末').sources.get(id),'both');assert.equal(layerIdentity(get()).summary,undefined);
 c.patch([id],{name:'帖子标题'});change('帖子标题');change('新文案');
 assert.equal(get().name,'帖子标题');assert.equal(get().textAutoName,false);
 store.undo();store.undo();store.undo();assert.equal(get().textAutoName,true);
 c.renameMany([id],{...defaultRenameOptions,pattern:'卡片 / {name}'});
 const reopened=new DocumentStore(JSON.parse(JSON.stringify(store.getSnapshot())));
 new DesignerCommands(reopened).patch([id],{text:{...get().text!,content:'下雪了'}});
 assert.equal(reopened.getSnapshot().nodes[id].name,'卡片 / 周末在湖边');
});

test('auto labels on an overridden instance track its own text, but authored master names remain stable',()=>{
 const {c,id,get,change,store}=fixture(true);
 const main=c.createComponent([id]),copy=c.insertInstance(main,'p'),child=get(copy).children[0];
 change('只看已关注',child);assert.equal(get(child).name,'只看已关注');
 change('全部关注');assert.equal(get(child).name,'只看已关注');
 c.resetLayerOverrides(child,'text');assert.equal(get(child).name,'全部关注');
 c.patch([id],{name:'关注按钮 / 文字'});change('取消关注',child);
 assert.deepEqual(layerIdentity(get(child)),{name:'关注按钮 / 文字',summary:'取消关注'});
 assertDocument(store.getSnapshot());
});

test('renaming instance text preserves its label without disconnecting content or changing siblings',()=>{
 for(const auto of [true,false,undefined]){
  const {c,id,get,change,store}=fixture(auto);
  const main=c.createComponent([id]);
  const one=c.insertInstance(main,'p'),first=get(one).children[0],second=get(c.insertInstance(main,'p')).children[0];
  c.patch([first],{name:'详情页 / 正文'});
  assert.deepEqual(get(one).instance!.overrides[id],['textAutoName']);
  change('主组件新内容');
  assert.equal(get(first).text!.content,'主组件新内容');assert.equal(get(first).name,'详情页 / 正文');
  assert.equal(get(second).name,get(id).name);
  change('实例文案',first);assert.equal(get(first).name,'详情页 / 正文');
  c.resetLayerOverrides(first,'textAutoName');
  assert.equal(get(first).name,auto?'实例文案':get(id).name);
  assert.equal(get(first).text!.content,'实例文案');
  store.undo();assert.equal(get(first).name,'详情页 / 正文');
  assertDocument(store.getSnapshot());
 }
});
test('bound strings and long text update labels only when automatic, tail remains searchable',()=>{
 for(const auto of [true,false]){
  const {c,id,get,find}=fixture(auto);
  const long='😀'.repeat(125)+'最后一行';
  c.setVariable('body',{name:'标题',type:'string',values:{默认:'第一场雪'}});
  c.bindVariable([id],'textContent','body');
  assert.equal(get().name,auto?'第一场雪':'橘子色');
  c.setVariable('body',{name:'标题',type:'string',values:{默认:long}});
  assert.equal(get().name,auto?textLayerName(long):'橘子色');
  assert.equal(find('最后一行').sources.get(id),'content');
  assert.equal(displayLayerName(get()),get().name);
 }
});
test('a stale automatic instance is displayed and searched by current content without mutating the file',()=>{
 const {get,store,id}=fixture(true),doc=structuredClone(store.getSnapshot());
 doc.nodes[id].text!.content='最新标题';
 const find=(q:string)=>layerSearchResult(doc,'p',new Set(),q);
 assert.equal(find(get().name).matchCount,0);assert.equal(find('最新').matchCount,1);
 assert.equal(layerIdentity(doc.nodes[id]).name,'最新标题');assert.equal(doc.nodes[id].name,get().name);
});
