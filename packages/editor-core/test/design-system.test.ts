import test from 'node:test';
import assert from 'node:assert/strict';
import {assertDocument,resolveVariable,resolveNode,type DesignDocument} from '@design/document';
import {DocumentStore,DesignerCommands,makeNode} from '../src';
import {exportDesignTokens} from '../src/design-tokens';
import {captureTransferredLayers} from '../src/transfer-layers';
const setup=()=>{const store=new DocumentStore({schemaVersion:3,pages:[{id:'page',name:'Page',children:[]}],nodes:{},styles:{}});return {store,c:new DesignerCommands(store)};};
const file='e62c0101-1111-4111-8111-111111111111';
function source(){const s=setup();s.c.setVariableCollection('theme',{name:'Theme',modes:['light','dark'],mode:'light'});s.c.setVariable('base',{name:'Base',type:'color',collectionId:'theme',values:{light:'#FFFFFFFF',dark:'#000000FF'}});s.c.setVariable('brand',{name:'Brand',published:true,type:'color',values:{默认:{alias:'base'}}});s.c.commit(d=>d.styles.color={name:'Accent',kind:'color',value:'#FF0000FF',published:true});return s;}
test('published variables bring dependencies once and update stable bindings with undo',()=>{
 const s=source(),d=setup(),first=d.c.importDesignResources(s.store.getSnapshot(),file,1,'variables'),doc=d.store.getSnapshot(),brand=first.ids.find(id=>doc.variables!.items[id].name==='Brand')!,base=first.ids.find(id=>doc.variables!.items[id].name==='Base')!,r=makeNode('rect','page');d.c.add(r);d.c.bindVariable([r.id],'fill',brand);assert.equal(first.ids.length,2);assert.equal(doc.variables!.items[brand].library?.sourceId,'brand');assert.throws(()=>d.c.setVariable(brand,doc.variables!.items[brand]),/源变量/);
 s.c.setVariable('base',{...s.store.getSnapshot().variables!.items.base,values:{light:'#CCCCCCFF',dark:'#222222FF'}});const before=d.store.getSnapshot(),result=d.c.importDesignResources(s.store.getSnapshot(),file,2,'variables');assert.deepEqual(new Set(result.ids),new Set(first.ids));assert.equal(d.store.getSnapshot().nodes[r.id].paint.fill,'#CCCCCCFF');assert.equal(d.store.getSnapshot().variables!.items[base].library?.version,2);d.store.undo();assert.deepEqual(d.store.getSnapshot(),before);
});
test('component imports preserve variable aliases and linked styles across releases',()=>{
 const s=source(),f=makeNode('frame','page'),a=makeNode('rect',f.id),b=makeNode('rect',f.id);s.c.add(f);s.c.add(a);s.c.add(b);s.c.bindVariable([a.id],'fill','brand');s.c.commit(d=>d.nodes[b.id].colorStyleId='color');s.c.createComponent([f.id]);const d=setup(),[main]=d.c.importLibrary(s.store.getSnapshot(),file,1,'page'),instance=d.c.insertInstance(main,'page');let doc=d.store.getSnapshot();const [one,two]=doc.nodes[instance].children;assert.equal(doc.nodes[one].paint.fill,'#FFFFFFFF');assert.equal(resolveNode(doc,two).paint.fill,'#FF0000FF');assert.ok(doc.nodes[one].variableBindings?.fill);assert.ok(doc.nodes[two].colorStyleId);
 d.c.patch([one],{paint:{...doc.nodes[one].paint,fill:'#00FF00FF'}});s.c.setVariable('base',{...s.store.getSnapshot().variables!.items.base,values:{light:'#CCCCCCFF',dark:'#111111FF'}});s.c.editDesignStyle('color',{value:'#0000FFFF'});d.c.importLibrary(s.store.getSnapshot(),file,2,'page');doc=d.store.getSnapshot();assert.equal(doc.nodes[one].paint.fill,'#00FF00FF');assert.equal(resolveNode(doc,two).paint.fill,'#0000FFFF');assertDocument(doc);
});
test('style updates keep bound IDs; unpublishing detaches rather than deleting consumers',()=>{
 const s=source(),d=setup(),{ids:[id]}=d.c.importDesignResources(s.store.getSnapshot(),file,1,'styles'),r=makeNode('rect','page');d.c.add(r);d.c.commit(doc=>doc.nodes[r.id].colorStyleId=id);s.c.editDesignStyle('color',{value:'#0000FFFF'});d.c.importDesignResources(s.store.getSnapshot(),file,2,'styles');assert.equal(resolveNode(d.store.getSnapshot(),r.id).paint.fill,'#0000FFFF');s.c.publishResource('styles','color',false);const result=d.c.importDesignResources(s.store.getSnapshot(),file,3,'styles');assert.equal(result.detached,1);assert.equal(d.store.getSnapshot().styles[id].library,undefined);assert.equal(resolveNode(d.store.getSnapshot(),r.id).paint.fill,'#0000FFFF');
});
test('library mode removal and downgrade preserve all collection references',()=>{
 const s=source(),d=setup(),version1=s.store.getSnapshot();d.c.importDesignResources(version1,file,1,'variables');const target=d.store.getSnapshot(),cid=Object.entries(target.variables!.collections!).find(([,v])=>v.library?.sourceId==='theme')![0],r=makeNode('rect','page');d.c.add(r);d.c.containerVariableMode([r.id],cid,'dark');s.c.removeVariableMode('dark','theme');d.c.importDesignResources(s.store.getSnapshot(),file,2,'variables');assert.equal(d.store.getSnapshot().nodes[r.id].variableModes?.[cid],undefined);d.c.importDesignResources(version1,file,1,'variables');assert.equal(d.store.getSnapshot().variables!.collections![cid].modes.length,2);assertDocument(d.store.getSnapshot());
});
test('copying imported resources creates independent local definitions with no duplicated library provenance',()=>{
 const s=source(),d=setup(),{ids}=d.c.importDesignResources(s.store.getSnapshot(),file,1,'variables'),r=makeNode('rect','page');d.c.add(r);d.c.bindVariable([r.id],'fill',ids[0]);const e=setup();e.c.pasteTransferred(captureTransferredLayers(d.store.getSnapshot(),[r.id]),{parentId:'page'});const doc=e.store.getSnapshot();assert.ok(Object.values(doc.variables!.items).every(v=>!v.library&&!v.published));assert.ok(Object.values(doc.variables!.collections!).every(v=>!v.library));
});
test('CSS/SCSS token exports keep aliases and mode selectors, escape user strings and deduplicate names',()=>{
 const s=source();s.c.setVariable('text',{name:'Brand',type:'string',values:{默认:'"; } body {color:red} /*'}});const doc=s.store.getSnapshot(),css=exportDesignTokens(doc,'css'),scss=exportDesignTokens(doc,'scss'),json=JSON.parse(exportDesignTokens(doc,'json'));assert.match(css,/--Brand: var\(--Base\)/);assert.match(css,/--Brand-2:/);assert.match(css,/data-token-theme="dark"/);assert.ok(!css.includes('body {color:red}'));assert.match(scss,/\$Brand: var\(--Brand\)/);assert.equal(json.variables.brand.values.默认.alias,'base');
});

test('published library keeps linked styles and themes across local edits, update and layer-only reset',()=>{
 const src=setup(),{store,c}=setup(),main=makeNode('frame','page'),bg=makeNode('rect',main.id),title=makeNode('text',main.id);
 src.c.setVariableCollection('theme',{name:'界面',modes:['日','夜'],mode:'日'});
 const token={name:'面板',type:'color' as const,collectionId:'theme',values:{日:'#FFFFFFFF',夜:'#111111FF'}};
 src.c.setVariable('bg',token);src.c.publishResource('variables','bg',true);
 src.c.add(main);src.c.add(bg);src.c.add(title);src.c.bindVariable([bg.id],'fill','bg');
 const style=src.c.saveDesignStyle(title.id,'标题','text');src.c.publishResource('styles',style,true);src.c.createComponent([main.id]);
 const [link]=c.importLibrary(src.store.getSnapshot(),file,1,'page'),a=c.insertInstance(link,'page'),b=c.insertInstance(link,'page');
 const get=(id:string)=>store.getSnapshot().nodes[id],[r,t]=get(a).children,[r2,t2]=get(b).children;
 const key=get(r).variableBindings!.fill!,theme=store.getSnapshot().variables!.items[key].collectionId!,textStyle=get(t).textStyleId;
 c.containerVariableMode([a],theme,'夜');
 c.patch([r],{paint:{...get(r).paint,radius:12}});c.patch([t],{text:{...get(t).text!,content:'本地文案'}});
 assert.equal(get(r).paint.radius,12);assert.equal(get(r).variableBindings!.fill,key);assert.equal(get(t).textStyleId,textStyle);
 src.c.setVariable('bg',{...token,values:{日:'#FFFFFFFF',夜:'#223344FF'}});
 const {content,runs,...typography}=title.text!;src.c.editDesignStyle(style,{value:{...typography,fontSize:38}});
 c.importLibrary(src.store.getSnapshot(),file,2,'page',[main.id]);
 assert.equal(get(r).paint.fill,'#223344FF');assert.equal(get(r).paint.radius,12);assert.equal(get(r2).paint.fill,'#FFFFFFFF');
 assert.equal(resolveNode(store.getSnapshot(),t).text!.fontSize,38);assert.equal(get(t).text!.content,'本地文案');assert.equal(get(t2).text!.content,title.text!.content);
 const before=store.getSnapshot();c.resetLayerOverrides(r);
 assert.equal(get(r).paint.radius,bg.paint.radius);assert.equal(get(r).paint.fill,'#223344FF');assert.equal(get(r).variableBindings!.fill,key);
 assert.deepEqual(get(t),before.nodes[t]);assert.deepEqual(get(b),before.nodes[b]);assert.deepEqual(get(r2),before.nodes[r2]);store.undo();assert.deepEqual(store.getSnapshot(),before);
});
