import test from 'node:test';
import assert from 'node:assert/strict';
import {DocumentStore,DesignerCommands,makeNode} from '../src';
import {pluginSession,validatePluginUpdates} from '../src/plugin-host';
const setup=()=>{const store=new DocumentStore({schemaVersion:3,pages:[{id:'page',name:'Page',children:[]}],nodes:{},styles:{}}),c=new DesignerCommands(store),a=makeNode('rect','page'),b=makeNode('rect','page');c.add(a);c.add(b);return {store,c,a,b};};
test('plugin writes are permission checked, buffered and committed as one undo',()=>{
 const {store,c,a,b}=setup(),before=store.getSnapshot(),session=pluginSession(before,[a.id],['selection.read','document.write'],true);
 assert.deepEqual(session.request('getSelection',null),[before.nodes[a.id]]);assert.throws(()=>session.request('getDocument',null));
 session.request('updateNodes',[{id:a.id,changes:{x:128}},{id:b.id,changes:{name:'Renamed'}}]);assert.equal(store.getSnapshot(),before);
 const r=session.finish(c);assert.equal(r.changed,2);assert.equal(store.getSnapshot().nodes[a.id].x,128);assert.equal(store.getSnapshot().nodes[b.id].name,'Renamed');store.undo();assert.deepEqual(store.getSnapshot(),before);
});
test('plugin cannot write in viewer mode, unlock nodes, or modify structure and permissions',()=>{
 const {store,c,a}=setup();c.lock([a.id]);for(const changes of [{x:20},{locked:false},{parentId:'new'},{__proto__:{x:5}}])assert.throws(()=>validatePluginUpdates([{id:a.id,changes}],store.getSnapshot()));
 const session=pluginSession(store.getSnapshot(),[],['document.write'],false);assert.throws(()=>session.request('updateNodes',[{id:a.id,changes:{name:'Bad'}}]));assert.throws(()=>session.request('fetch','https://example.com'));
});
test('malformed writes fail atomically and concurrent document changes cancel plugin commit',()=>{
 const {store,c,a,b}=setup(),before=store.getSnapshot(),s=pluginSession(before,[],['document.write'],true);
 s.request('updateNodes',[{id:a.id,changes:{x:128}},{id:b.id,changes:{width:-1}}]);assert.throws(()=>s.finish(c));assert.equal(store.getSnapshot(),before);
 const next=pluginSession(before,[],['document.write'],true);next.request('updateNodes',[{id:a.id,changes:{x:200}}]);c.patch([b.id],{x:33});assert.throws(()=>next.finish(c),/发生变化/);assert.equal(store.getSnapshot().nodes[b.id].x,33);assert.equal(store.getSnapshot().nodes[a.id].x,before.nodes[a.id].x);
});
test('plugin preserves ordinary edit semantics for variables and instance overrides',()=>{
 const {store,c,a}=setup();c.setVariable('size',{name:'Width',type:'number',values:{默认:100}});c.bindVariable([a.id],'width','size');const s=pluginSession(store.getSnapshot(),[],['document.write'],true);s.request('updateNodes',[{id:a.id,changes:{width:220}}]);s.finish(c);assert.equal(store.getSnapshot().nodes[a.id].width,220);assert.equal(store.getSnapshot().nodes[a.id].variableBindings?.width,undefined);
});

test('plugin v2 creates, updates and deletes nodes as one atomic undo',()=>{
 const {store,c,a,b}=setup(),before=store.getSnapshot(),s=pluginSession(before,[],['document.write','document.read'],true);
 const created=s.request('createNode',{type:'rect',parentId:'page',x:12,y:24,width:120,height:48,name:'插件按钮'}) as {id:string};
 assert.equal((s.request('getNode',created.id) as {name:string}).name,'插件按钮');
 s.request('updateNodes',[{id:created.id,changes:{x:99,opacity:0.5}}]);
 s.request('deleteNodes',[b.id]);
 const result=s.finish(c);assert.equal(result.changed,3);
 assert.equal(store.getSnapshot().nodes[created.id].x,99);assert.equal(store.getSnapshot().nodes[created.id].name,'插件按钮');assert.equal(store.getSnapshot().nodes[b.id],undefined);
 store.undo();assert.deepEqual(store.getSnapshot(),before);
});

test('plugin v2 can create a frame and its child in one run',()=>{
 const {store,c}=setup(),s=pluginSession(store.getSnapshot(),[],['document.write'],true);
 const frame=s.request('createNode',{type:'frame',parentId:'page',x:10,y:10,width:300,height:200,name:'容器'}) as {id:string};
 s.request('createNode',{type:'text',parentId:frame.id,x:8,y:8,width:120,height:32,name:'标题'});
 s.finish(c);const doc=store.getSnapshot();assert.equal(doc.nodes[frame.id].children.length,1);assert.equal(doc.nodes[doc.nodes[frame.id].children[0]].type,'text');
 store.undo();assert.equal(store.getSnapshot().nodes[frame.id],undefined);
});

test('plugin v2 enforces read/write permissions, viewer mode, locked parents and page deletion',()=>{
 const {store,c,a}=setup();
 assert.throws(()=>pluginSession(store.getSnapshot(),[],['document.write'],true).request('getNode',a.id),/未授权/);
 assert.throws(()=>pluginSession(store.getSnapshot(),[],['document.read'],true).request('createNode',{type:'rect',parentId:'page'}),/未授权/);
 assert.throws(()=>pluginSession(store.getSnapshot(),[],['document.write'],false).request('createNode',{type:'rect',parentId:'page'}),/编辑权限/);
 const frame=makeNode('frame','page');c.add(frame);c.lock([frame.id]);
 assert.throws(()=>pluginSession(store.getSnapshot(),[],['document.write'],true).request('createNode',{type:'rect',parentId:frame.id}),/锁定/);
 const s=pluginSession(store.getSnapshot(),[],['document.write'],true);assert.throws(()=>s.request('deleteNodes',['page']),/不能删除页面/);
 assert.throws(()=>s.request('createNode',{type:'image',parentId:'page'}),/只能创建/);
});

test('plugin UI is size limited, one per run and delivered through the host bridge',()=>{
 const {store}=setup(),shown:string[]=[];const s=pluginSession(store.getSnapshot(),[],['document.read'],true,{onUI:html=>shown.push(html)});
 s.request('showUI','<button>创建</button>');assert.deepEqual(shown,['<button>创建</button>']);
 assert.throws(()=>s.request('showUI','<b>again</b>'),/只能打开一个/);
 assert.throws(()=>pluginSession(store.getSnapshot(),[],['document.read'],true).request('showUI','<b>x</b>'),/不支持插件界面/);
 assert.throws(()=>pluginSession(store.getSnapshot(),[],['document.read'],true,{onUI:()=>{}}).request('showUI','x'.repeat(65537)),/64 KB/);
});

test('plugin v2 saves and applies color/text styles atomically',()=>{
 const {store,c,a,b}=setup();c.patch([a.id],{paint:{...store.getSnapshot().nodes[a.id].paint,fill:'#123456FF'}});
 const text=makeNode('text','page');c.add(text);
 const s=pluginSession(store.getSnapshot(),[],['document.write'],true);
 const color=s.request('saveStyle',{nodeId:a.id,name:'品牌色',kind:'color'}) as string;
 s.request('applyStyle',{ids:[b.id],kind:'color',styleId:color});
 const textStyle=s.request('saveStyle',{nodeId:text.id,name:'标题文字',kind:'text'}) as string;
 s.request('applyStyle',{ids:[text.id],kind:'text',styleId:textStyle});
 const result=s.finish(c),doc=store.getSnapshot();
 assert.equal(result.changed,4);
 assert.equal(doc.styles[color].name,'品牌色');assert.equal(doc.nodes[b.id].colorStyleId,color);assert.equal(doc.nodes[text.id].textStyleId,textStyle);
 store.undo();assert.equal(store.getSnapshot().styles[color],undefined);assert.equal(store.getSnapshot().nodes[b.id].colorStyleId,undefined);
});

test('plugin v2 rejects mismatched styles, missing nodes and viewer writes',()=>{
 const {store,c,a}=setup(),text=makeNode('text','page');c.add(text);
 const s=pluginSession(store.getSnapshot(),[],['document.write'],true);
 const style=s.request('saveStyle',{nodeId:a.id,name:'颜色',kind:'color'}) as string;
 assert.throws(()=>s.request('applyStyle',{ids:[text.id],kind:'text',styleId:style}),/类型不匹配/);
 assert.throws(()=>s.request('applyStyle',{ids:['missing'],kind:'color',styleId:style}),/不存在/);
 assert.throws(()=>s.request('saveStyle',{nodeId:a.id,name:'x',kind:'text'}),/文本图层/);
 assert.throws(()=>pluginSession(store.getSnapshot(),[],['document.read'],true).request('saveStyle',{nodeId:a.id,name:'x',kind:'color'}),/未授权/);
});

test('plugin v2 exports a node through an async host bridge with read permission',async()=>{
 const {store,a}=setup();
 const s=pluginSession(store.getSnapshot(),[],['document.read'],true,{exportNode:async(id,format)=>`data:image/png;base64,${id}:${format}`});
 assert.equal(await s.request('exportNode',{id:a.id,format:'PNG'}),`data:image/png;base64,${a.id}:PNG`);
 assert.throws(()=>pluginSession(store.getSnapshot(),[],['document.read'],true).request('exportNode',{id:a.id,format:'PNG'}),/不支持节点导出/);
 assert.throws(()=>s.request('exportNode',{id:a.id,format:'GIF'}),/格式无效/);
 assert.throws(()=>pluginSession(store.getSnapshot(),[],['document.write'],true,{exportNode:async()=> 'data:x'}).request('exportNode',{id:a.id,format:'PNG'}),/未授权/);
});

test('plugin v2 creates and updates variables atomically',()=>{
 const {store,c}=setup(),s=pluginSession(store.getSnapshot(),[],['document.read','document.write'],true);
 const id=s.request('createVariable',{name:'品牌色',type:'color',values:{'默认':'#123456FF'}}) as string;
 s.request('updateVariable',{id,values:{'默认':'#654321FF'}});
 const result=s.finish(c),doc=store.getSnapshot();
 assert.equal(result.changed,2);assert.equal(doc.variables?.items[id].name,'品牌色');assert.equal(doc.variables?.items[id].values['默认'],'#654321FF');
 store.undo();assert.equal(store.getSnapshot().variables?.items[id],undefined);
});

test('plugin v2 validates variable types, modes, permissions and collection ownership',()=>{
 const {store,c}=setup(),s=pluginSession(store.getSnapshot(),[],['document.read','document.write'],true);
 assert.throws(()=>s.request('createVariable',{name:'x',type:'color',values:{'不存在':'#000000FF'}}),/模式不存在/);
 assert.throws(()=>s.request('createVariable',{name:'',type:'color'}),/名称/);
 assert.throws(()=>s.request('createVariable',{name:'x',type:'bad'}),/类型/);
 assert.throws(()=>pluginSession(store.getSnapshot(),[],['document.read'],true).request('createVariable',{name:'x',type:'color'}),/未授权/);
 const id=s.request('createVariable',{name:'数值',type:'number',values:{'默认':12}}) as string;
 s.request('updateVariable',{id,values:{'默认':20}});s.finish(c);assert.equal(store.getSnapshot().variables?.items[id].values['默认'],20);
 assert.throws(()=>pluginSession(store.getSnapshot(),[],['document.write'],true).request('getVariables',null),/未授权/);
});

test('plugin v2 binds variables to supported layer fields atomically',()=>{
 const {store,c,a}=setup(),s=pluginSession(store.getSnapshot(),[],['document.write','document.read'],true);
 const color=s.request('createVariable',{name:'品牌色',type:'color',values:{'默认':'#112233FF'}}) as string;
 s.request('bindVariable',{ids:[a.id],field:'fill',variableId:color});
 const width=s.request('createVariable',{name:'宽度',type:'number',values:{'默认':120}}) as string;
 const created=s.request('createNode',{type:'rect',parentId:'page',x:0,y:0,width:80,height:40,name:'绑定矩形'}) as {id:string};
 s.request('bindVariable',{ids:[created.id],field:'width',variableId:width});
 const result=s.finish(c),doc=store.getSnapshot();
 assert.equal(result.changed,5);assert.equal(doc.nodes[a.id].variableBindings?.fill,color);assert.equal(doc.nodes[created.id].variableBindings?.width,width);
 store.undo();assert.equal(store.getSnapshot().nodes[a.id].variableBindings?.fill,undefined);assert.equal(store.getSnapshot().nodes[created.id],undefined);
});

test('plugin v2 rejects invalid variable bindings and supports unbinding',()=>{
 const {store,c,a}=setup(),text=makeNode('text','page');c.add(text);
 const s=pluginSession(store.getSnapshot(),[],['document.write'],true);
 const color=s.request('createVariable',{name:'颜色',type:'color',values:{'默认':'#112233FF'}}) as string;
 assert.throws(()=>s.request('bindVariable',{ids:[a.id],field:'fontFamily',variableId:color}),/类型/);
 assert.throws(()=>s.request('bindVariable',{ids:[a.id],field:'textColor',variableId:color}),/不支持/);
 assert.throws(()=>s.request('bindVariable',{ids:[a.id],field:'fill',variableId:'missing'}),/不存在/);
 s.request('bindVariable',{ids:[a.id],field:'fill',variableId:color});s.finish(c);
 const next=pluginSession(store.getSnapshot(),[],['document.write'],true);next.request('bindVariable',{ids:[a.id],field:'fill'});next.finish(c);assert.equal(store.getSnapshot().nodes[a.id].variableBindings?.fill,undefined);
 assert.throws(()=>pluginSession(store.getSnapshot(),[],['document.read'],true).request('bindVariable',{ids:[text.id],field:'textColor',variableId:color}),/未授权/);
});

test('plugin v2 creates variable collections and modes atomically',()=>{
 const {store,c}=setup(),s=pluginSession(store.getSnapshot(),[],['document.read','document.write'],true);
 const cid=s.request('createVariableCollection',{name:'主题',modes:['默认','暗色']}) as string;
 const id=s.request('createVariable',{name:'背景',type:'color',collectionId:cid,values:{'默认':'#FFFFFFFF','暗色':'#000000FF'}}) as string;
 s.request('setVariableMode',{collectionId:cid,mode:'暗色'});
 s.request('setVariableMode',{collectionId:cid,mode:'高对比',create:true});
 const vars=s.request('getVariables',null) as {items:Record<string,{values:Record<string,unknown>}>;collections:Record<string,{modes:string[];mode:string}>};
 assert.equal(vars.items[id].values['高对比'],'#000000FF');assert.deepEqual(vars.collections[cid].modes,['默认','暗色','高对比']);assert.equal(vars.collections[cid].mode,'高对比');
 const result=s.finish(c),doc=store.getSnapshot();
 assert.equal(result.changed,4);assert.ok(doc.variables?.collections?.[cid]);assert.deepEqual(doc.variables?.collections?.[cid].modes,['默认','暗色','高对比']);assert.equal(doc.variables?.collections?.[cid].mode,'高对比');
 store.undo();assert.equal(store.getSnapshot().variables?.collections?.[cid],undefined);
});

test('plugin v2 validates collection modes and permissions',()=>{
 const {store}=setup(),s=pluginSession(store.getSnapshot(),[],['document.write'],true);
 assert.throws(()=>s.request('createVariableCollection',{name:'x',modes:[]}),/模式/);
 assert.throws(()=>s.request('createVariableCollection',{name:'x',modes:['A','A']}),/模式/);
 assert.throws(()=>s.request('setVariableMode',{collectionId:'missing',mode:'A'}),/集合不存在/);
 assert.throws(()=>s.request('setVariableMode',{collectionId:'default',mode:'A'}),/模式不存在/);
 assert.throws(()=>pluginSession(store.getSnapshot(),[],['document.read'],true).request('createVariableCollection',{name:'x',modes:['A']}),/未授权/);
});

test('plugin navigation is limited to authorized layers on the current page and a valid zoom',()=>{
 const {store,c,a,b}=setup(),doc=store.getSnapshot();
 const session=(rights:string[],pageId='page')=>pluginSession(doc,[a.id],rights,false,{pageId});
 const limited=session(['selection.read']);
 for(const arg of [{selection:[b.id]},{focus:[b.id]},{selection:['page']},{selection:Array(1001).fill(a.id)},{zoom:NaN},{zoom:0}]){
   assert.throws(()=>limited.request('compatNavigation',arg));
 }
 assert.throws(()=>session(['document.read']).request('compatNavigation',{selection:[b.id]}),/未授权/);
 assert.throws(()=>session(['document.read'],'elsewhere').request('compatNavigation',{focus:[b.id]}),/当前页/);
 const allowed=session(['selection.read','document.read']);
 const nav={selection:[b.id],focus:[b.id],zoom:1.5};
 allowed.request('compatNavigation',nav);
 assert.equal(store.getSnapshot(),doc);
 const result=allowed.finish(c);
 assert.deepEqual(result.navigation,nav);
 assert.equal(result.changed,0);
 assert.equal(store.getSnapshot(),doc);
 c.patch([a.id],{name:'Later'});
 assert.throws(()=>allowed.finish(c),/发生变化/);
});

test('plugin component operations require read and write access and respect locks',()=>{
 const {store,c,a,b}=setup();
 c.lock([a.id]);
 const before=store.getSnapshot();
 const session=(rights:string[],writable=true)=>pluginSession(before,[],rights,writable,{pageId:'page'});
 const clone={kind:'clone',sourceId:b.id,parentId:'page'};
 for(const s of [session(['document.read']),session(['document.write']),session(['document.read','document.write'],false)]){
   assert.throws(()=>s.request('compatCreate',clone));
   assert.throws(()=>s.request('compatReorder',{id:b.id,index:0}));
 }
 const s=session(['document.read','document.write']);
 const group=s.request('createNode',{type:'group',parentId:'page'}) as {id:string};
 assert.throws(()=>s.request('compatMove',{id:a.id,parentId:group.id}),/未锁定/);
 assert.throws(()=>s.request('compatReorder',{id:a.id,index:2}),/未锁定/);
 assert.throws(()=>s.request('compatCreate',{kind:'instance',sourceId:b.id,parentId:'page'}));
 assert.throws(()=>s.request('compatDetach',b.id));
 assert.equal(store.getSnapshot(),before);
});
test('plugin grouping preserves the stacking order of moved and new children',()=>{
 const {store,c,a,b}=setup(),before=store.getSnapshot();
 const s=pluginSession(before,[],['document.read','document.write'],true,{pageId:'page'});
 const group=s.request('createNode',{type:'group',parentId:'page'}) as {id:string};
 const middle=s.request('createNode',{type:'rect',parentId:group.id}) as {id:string};
 s.request('compatMove',{id:a.id,parentId:group.id,index:0});
 s.request('compatMove',{id:b.id,parentId:group.id,index:2});
 s.finish(c);
 const after=store.getSnapshot();
 assert.deepEqual(after.nodes[group.id].children,[a.id,middle.id,b.id]);
 assert.deepEqual(after.pages[0].children,[group.id]);
 store.undo();assert.deepEqual(store.getSnapshot(),before);
 store.redo();assert.deepEqual(store.getSnapshot(),after);
});
test('plugin actions validate the entire result before publication even on fast editor stores',()=>{
 const setupDoc=setup(),store=new DocumentStore(setupDoc.store.getSnapshot(),{validateEdits:false});
 const c=new DesignerCommands(store),before=store.getSnapshot();
 const s=pluginSession(before,[],['document.read','document.write'],true,{pageId:'page'});
 s.request('compatCreate',{kind:'component',parentId:'page'});
 s.request('updateNodes',[{id:setupDoc.a.id,changes:{name:'修改'}},{id:setupDoc.b.id,changes:{opacity:2}}]);
 assert.throws(()=>s.finish(c));
 assert.equal(store.getSnapshot(),before);
});
test('plugin winding rules cannot rewrite geometry and layouts apply only to frames',()=>{
 const {store,c,a}=setup(),path=makeNode('path','page'),frame=makeNode('frame','page');
 c.addMany([path,frame]);
 const before=store.getSnapshot(),s=pluginSession(before,[],['document.write'],true);
 assert.throws(()=>s.request('updateNodes',[{id:a.id,changes:{fillRule:'evenodd'}}]));
 assert.throws(()=>s.request('updateNodes',[{id:path.id,changes:{path:path.path}}]));
 assert.throws(()=>s.request('updateNodes',[{id:a.id,changes:{layout:frame.layout}}]));
 s.request('updateNodes',[{id:path.id,changes:{fillRule:'evenodd'}},{id:frame.id,changes:{layout:{...frame.layout,mode:'vertical',gap:12}}}]);
 s.finish(c);
 assert.deepEqual(store.getSnapshot().nodes[path.id].path,{...path.path,fillRule:'evenodd'});
 assert.equal(store.getSnapshot().nodes[frame.id].layout?.gap,12);
 const changed=store.getSnapshot();
 store.undo();assert.deepEqual(store.getSnapshot(),before);
 store.redo();assert.deepEqual(store.getSnapshot(),changed);
});
test('a small number of instance operations cannot expand past the layer budget',()=>{
 const {store,c}=setup(),frame=makeNode('frame','page');
 c.add(frame);c.addMany(Array.from({length:10},()=>makeNode('rect',frame.id)));c.createComponent([frame.id]);
 const before=store.getSnapshot(),s=pluginSession(before,[],['document.read','document.write'],true,{pageId:'page'});
 for(let i=0;i<10;i++)s.request('compatCreate',{kind:'instance',parentId:'page',sourceId:frame.id});
 assert.throws(()=>s.finish(c),/最多新增/);
 assert.equal(store.getSnapshot(),before);
});

test('layer plugin data is transactional, private to the host namespace and not a general patch field',()=>{
 const {store,c,a}=setup(),before=store.getSnapshot();
 const namespace='a'.repeat(64),options={namespace,pageId:'page'};
 const start=()=>pluginSession(store.getSnapshot(),[a.id],['document.read','document.write','selection.read'],true,options);
 const s=start();
 assert.throws(()=>s.request('updateNodes',[{id:a.id,changes:{pluginData:{}}}]));
 s.request('compatDetails',{id:a.id,data:{index:'1'}});
 assert.equal(store.getSnapshot(),before);
 s.finish(c);
 const first=store.getSnapshot();
 assert.deepEqual(first.nodes[a.id].pluginData,{[namespace]:{index:'1'}});
 const another=start();
 assert.ok(!JSON.stringify(another.request('getDocument',null)).includes(namespace));
 assert.ok(!JSON.stringify(another.request('getSelection',null)).includes(namespace));
 assert.ok(!JSON.stringify(another.request('getNode',a.id)).includes(namespace));
 another.request('compatDetails',{id:a.id,data:{key:'x'.repeat(4097)}});
 assert.throws(()=>another.finish(c));assert.equal(store.getSnapshot(),first);
 const erase=start();
 erase.request('compatDetails',{id:a.id,data:{}});
 erase.finish(c);assert.deepEqual(store.getSnapshot(),before);
 store.undo();assert.deepEqual(store.getSnapshot(),first);
});
test('variant metadata must refer to the correct parent and duplicate states abort the entire edit',()=>{
 const {store,c}=setup(),pageId='page',namespace='b'.repeat(64);
 const doc=store.getSnapshot(),session=()=>pluginSession(doc,[],['document.read','document.write'],true,{pageId,namespace});
 for(const mismatch of [true,false]){
   const s=session(),parent=s.request('createNode',{type:'frame',parentId:pageId}) as {id:string};
   for(let i=0;i<2;i++){
     const main=s.request('compatCreate',{kind:'component',parentId:parent.id}) as {id:string};
     s.request('compatDetails',{id:main.id,variant:{setId:mismatch?'bad':parent.id,values:{state:'a'}}});
   }
   assert.throws(()=>s.finish(c),mismatch?/组件集/:/Duplicate component variant/);
   assert.equal(store.getSnapshot(),doc);
 }
});
test('rich plugin operations reject locked nodes, read-only writes, external SVG images and invalid networks',()=>{
 const {store,c,a}=setup(),path=makeNode('path','page');
 c.add(path);c.lock([a.id]);
 const before=store.getSnapshot(),options={namespace:'c'.repeat(64),pageId:'page'};
 const session=(write=true)=>pluginSession(before,[],['document.read','document.write'],write,options);
 assert.throws(()=>session(false).request('compatSvg','<svg/>'));
 assert.throws(()=>session(false).request('compatDetails',{id:a.id,data:{field:'test'}}));
 assert.throws(()=>session().request('compatSvg','<svg xmlns="http://www.w3.org/2000/svg"><image href="https://example.org/1.png"/></svg>'),/内嵌/);
 assert.throws(()=>session().request('compatSvg','<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>'),/脚本/);
 const s=session();
 s.request('compatDetails',{id:a.id,data:{foo:'bar'}});
 assert.throws(()=>s.finish(c),/锁定/);
 const invalid=session();
 invalid.request('compatDetails',{id:path.id,pen:{nodes:[{x:0,y:0},{x:1,y:1}],ctrlNodes:[],paths:[[0,99,-1,1]],regions:[]}});
 assert.throws(()=>invalid.finish(c),/矢量网络/);
 assert.equal(store.getSnapshot(),before);
});
