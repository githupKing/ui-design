import test from 'node:test';
import assert from 'node:assert/strict';
import jsQR from 'jsqr';
import {assertDocument,type DesignDocument} from '@design/document';
import {DesignerCommands,DocumentStore,makeNode} from '../src';
import {newId} from '../src/designer-commands';
import {officialTools} from '../src/official-tools';
import {chartGraphic,chartData,chartKinds,defaultChart,defaultQR,graphicCapacity,qrGraphic,swatchGraphic,type ChartKind} from '../src/tool-graphics';
import {colorPatches,contrast,generatePalette,paletteTargets,savePalette,schemes,type Scheme} from '../src/tool-colors';
import {defaultRenameOptions} from '../src/batch-editing';
import {auditLayers,fileRules,namePlan,scopedLayers} from '../src/tool-layers';
import {languages,translationPlan,translationTable,translationUpdates,type Language} from '../src/tool-translate';
import {exportRows,readRows} from '../src/tool-data';

function setup(){
  const pageId='page_main',frame=makeNode('frame',pageId,{width:360,height:640});
  const doc:DesignDocument={schemaVersion:3,pages:[{id:pageId,name:'首页',children:[frame.id]}],nodes:{[frame.id]:frame},styles:{}};
  function add(content:string){
    const n=makeNode('text',frame.id,{y:frame.children.length*34,width:240,height:34});
    n.text!.content=content;n.name='自定义 '+frame.children.length;n.textAutoName=false;
    frame.children.push(n.id);doc.nodes[n.id]=n;return n;
  }
  return {doc,frame,add,scope:{pageId,page:false,selection:[frame.id]}};
}
test('official builtins have unique names and ids, including all six P1 entries',()=>{
  assert.deepEqual(officialTools.slice(6).map(v=>v.id),['qr','rename','audit','translate','charts','palette']);
  assert.equal(new Set(officialTools.map(v=>v.name)).size,12);
  assert.equal(new Set(officialTools.map(v=>v.id)).size,12);
});
test('QR native paths preserve UTF-8 bytes, quiet zone and integer coordinates, checked with an independent decoder',()=>{
  for(const content of ['https://example.org/?q=1&lang=zh#test','界舟设计 ⛵\n"标题" & 100%','a'.repeat(512)]){
    const size=512,scene=qrGraphic({...defaultQR,content,level:'H',size});
    assertDocument(scene);
    const pixels=new Uint8ClampedArray(size*size*4).fill(255);
    for(const n of Object.values(scene.nodes))for(const c of n.path?.contours||[]){
      const [a,,b]=c.anchors;
      assert.ok(c.closed&&c.anchors.length===4);
      assert.ok([a.x,a.y,b.x,b.y,n.x,n.y].every(Number.isInteger));
      assert.ok(n.x+a.x>=4&&n.y+a.y>=4&&n.x+b.x<=size-4&&n.y+b.y<=size-4);
      for(let y=n.y+a.y;y<n.y+b.y;y++)for(let x=n.x+a.x;x<n.x+b.x;x++){
        const i=(y*size+x)*4;pixels.fill(0,i,i+3);
      }
    }
    assert.equal(jsQR(pixels,size,size)?.data,content);
  }
  for(const opts of [{content:''},{content:'你'.repeat(171)},{ink:'#eee'},{size:77.5},{size:64,content:'a'.repeat(500)}])
    assert.throws(()=>qrGraphic({...defaultQR,...opts}));
});
test('check total node and vector budgets before merging a generated scene',()=>{
  const {doc}=setup(),scene=qrGraphic(defaultQR);
  assert.equal(graphicCapacity(doc,scene),'');
  const n=makeNode('path','page_main');
  const contour=n.path!.contours[0];
  n.path!.contours=[{closed:false,anchors:Array(4000).fill(contour.anchors[0])}];
  for(let i=0;i<5;i++)doc.nodes['path_'+i]={...n,id:'path_'+i};
  assert.match(graphicCapacity(doc,scene),/矢量锚点/);
  for(let i=0;i<10000;i++)doc.nodes['rect_'+i]=doc.nodes[doc.pages[0].children[0]];
  assert.match(graphicCapacity(doc,scene),/图层/);
});
test('all generated graphics insert as one native frame with children and undo/redo together',()=>{
  const {doc,scope}=setup(),store=new DocumentStore(doc),commands=new DesignerCommands(store);
  const charts=Object.keys(chartKinds).map(kind=>chartGraphic({...defaultChart,kind:kind as ChartKind}));
  assert.equal(Object.values(charts[2].nodes).filter(n=>n.ellipseArc).length,6);
  assert.equal(Object.values(charts[3].nodes).filter(n=>n.ellipseArc?.innerRatio).length,6);
  assert.ok(Object.values(charts[1].nodes).some(n=>n.path?.contours[0].anchors.length===6));
  for(const scene of [...charts,swatchGraphic(generatePalette('#234','complement')),qrGraphic(defaultQR)]){
    assertDocument(scene);const before=store.getSnapshot();
    const ids=commands.pasteTransferred({document:scene,roots:scene.pages[0].children,dependencies:[]},{parentId:scope.pageId,center:{x:100,y:90}});
    const after=store.getSnapshot();assertDocument(after);
    assert.equal(ids.length,1);
    assert.equal(after.nodes[ids[0]].children.length,Object.keys(scene.nodes).length-1);
    store.undo();assert.deepEqual(store.getSnapshot(),before);
    store.redo();assert.deepEqual(store.getSnapshot(),after);
  }
});
test('charts accept signed values, quoted labels and spreadsheets, and reject malformed or invalid series',()=>{
  assert.deepEqual(chartData('分组\t数值\n甲\t-1\n乙\t2.5'),[{name:'甲',value:-1},{name:'乙',value:2.5}]);
  assert.equal(chartData('"a,b",10\nc,20')[0].name,'a,b');
  for(const data of ['A,0\nB,0','A,-5\nB,-5','A,-10\nB,10']){
    assertDocument(chartGraphic({...defaultChart,data,kind:'line'}));
    assertDocument(chartGraphic({...defaultChart,data,kind:'bar'}));
    assert.throws(()=>chartGraphic({...defaultChart,data,kind:'pie'}));
  }
  for(const data of ['a,0','a,\nb,1','a,NaN\nb,2','a,2,1\nb,3','a,2\n'.repeat(13)])assert.throws(()=>chartData(data));
});
test('renaming respects filtered layer order, protected children, conflicts and custom names',()=>{
  const {doc,frame,add,scope}=setup(),first=add('首页'),second=add('首页');
  add('首页').locked=true;add('首页').visible=false;
  assert.deepEqual(scopedLayers(doc,scope,false),[frame]);
  const options={...defaultRenameOptions,pattern:'按钮-{n}-{name}',padding:2};
  const plan=namePlan(doc,scope,true,'text','自定义',options);
  assert.equal(plan.skipped,1);assert.equal(plan.changed,2);
  assert.deepEqual(plan.rows.map(r=>r.name),['按钮-01-自定义 1','按钮-02-自定义 0']);
  const store=new DocumentStore(doc),commands=new DesignerCommands(store);
  assert.throws(()=>commands.renameMany(plan.ids,options,{}));
  commands.renameMany(plan.ids,options,Object.fromEntries(plan.rows.map(r=>[r.id,r.original])));
  assert.equal(store.getSnapshot().nodes[second.id].name,plan.rows[0].name);
  assert.equal(store.getSnapshot().nodes[first.id].text!.content,'首页');
  store.undo();assert.deepEqual(store.getSnapshot(),doc);
  frame.locked=true;assert.equal(namePlan(doc,scope,true,'all','',options).changed,0);
});
test('audit reads file rules, checks nested layout, text runs, paint and scope without mutations',()=>{
  const {doc,frame,scope,add}=setup(),text=add('首页');
  text.text!.runs=[{start:0,end:1,style:{color:'#000000FF',fontSize:10,fontFamily:'Test Font'}}];
  frame.layout={...frame.layout!,mode:'vertical',gap:7,padding:[4,8,10,8]};
  doc.styles.main={kind:'color',name:'品牌',value:'#FFFFFFFF'};
  const rules={...fileRules(doc),families:'Arial'},before=structuredClone(doc);
  assert.equal(rules.colors,'#FFFFFF');
  const result=auditLayers(doc,scope,rules);
  assert.equal(result.count,2);
  assert.deepEqual(new Set(result.issues.map(i=>i.kind)),new Set(['size','spacing','color','font']));
  assert.deepEqual(result.issues.filter(i=>i.kind==='spacing').map(r=>r.field),['子项间距','下内边距']);
  assert.throws(()=>auditLayers(doc,scope,{...rules,colors:'red'}));
  assert.deepEqual(doc,before);
  assert.equal(auditLayers(doc,{...scope,selection:[text.id]},{families:'',colors:'',step:0,minSize:0}).issues.length,0);
});
test('translations group duplicate text, preserve whitespace and custom names, skip protected text and undo once',()=>{
  const {doc,scope,add}=setup(),first=add(' 登录 '),second=add('登录'),unknown=add('非标准文案'),templated=add('欢迎 {name}');
  add('首页').locked=true;add('消息').text!.runs=[{start:0,end:1,style:{fontWeight:600}}];
  const {rows,skipped}=translationPlan(doc,scope,'zh','en','原文,译文\n登录,Sign in\n欢迎 {name},Hello {name}');
  assert.equal(skipped,2);assert.equal(rows[0].ids.length,2);
  assert.equal(rows[1].origin,'待翻译');
  assert.throws(()=>translationUpdates(doc,[{...rows[2],target:'Hello'}]),/占位符/);
  const store=new DocumentStore(doc),commands=new DesignerCommands(store);
  commands.patchMany(translationUpdates(doc,rows));
  const result=store.getSnapshot();assertDocument(result);
  assert.equal(result.nodes[first.id].text!.content,' Sign in ');
  assert.equal(result.nodes[second.id].text!.content,'Sign in');
  assert.equal(result.nodes[first.id].name,first.name);
  assert.equal(result.nodes[unknown.id].text!.content,unknown.text!.content);
  assert.equal(result.nodes[templated.id].text!.content,'Hello {name}');
  store.undo();assert.deepEqual(store.getSnapshot(),doc);
  for(const lang of Object.keys(languages).slice(1))assert.equal(translationPlan(doc,scope,'zh',lang as Language,'').rows[0].origin,'词典');
});
test('translating styled text retains its color and typography links',()=>{
  const {doc,add,scope}=setup(),n=add('首页');
  const {content,...typography}=n.text!;
  doc.styles.heading={name:'标题',kind:'text',value:{...typography,fontSize:31,lineHeight:42}};
  doc.styles.link={name:'链接',kind:'color',value:'#112233FF'};
  n.textStyleId='heading';n.colorStyleId='link';
  const {rows}=translationPlan(doc,scope,'zh','en','');
  const store=new DocumentStore(doc),commands=new DesignerCommands(store);
  commands.patchMany(translationUpdates(doc,rows));
  const changed=store.getSnapshot().nodes[n.id];
  assert.equal(changed.text!.content,'Home');
  assert.equal(changed.textStyleId,'heading');assert.equal(changed.colorStyleId,'link');
  assertDocument(store.getSnapshot());
});
test('translation tables round-trip quotes, newlines and blank cells, and protect spreadsheet exports',()=>{
  const raw=exportRows([['原文','译文'],['a,b','x\ny"z'],['登录','Sign in']]);
  assert.equal(translationTable(raw).get('a,b'),'x\ny"z');
  assert.equal(translationTable('原文\t译文\n登录\t').size,0);
  assert.throws(()=>translationTable('a,b\na,c'));
  assert.throws(()=>readRows('"a,1\n'));
  assert.ok(exportRows([['=1+2']]).includes("'=1+2"));
});
test('palette preserves base colors, bindings and gradients, saves distinct reusable styles and rejects conflicts',()=>{
  const {doc,frame,add}=setup(),t=add('配色');
  for(const scheme of Object.keys(schemes)){
    for(const c of ['#000000','#FFFFFF','#3265EA']){
      const palette=generatePalette(c,scheme as Scheme);
      assert.equal(new Set(palette).size,5);assert.ok(palette.includes(c));
    }
  }
  assert.equal(contrast('#fff','#000'),21);
  const colors=generatePalette('#3265ea','shades');
  const ids=[frame.id,t.id];
  assert.deepEqual(paletteTargets(doc,ids),[frame.id]);
  const store=new DocumentStore(doc),commands=new DesignerCommands(store);
  commands.patchMany(colorPatches(doc,[t.id],colors[1]));
  assert.equal(store.getSnapshot().nodes[t.id].text!.color,colors[1]+'FF');
  commands.commit(d=>savePalette(d,'主色',colors,newId));
  const saved=store.getSnapshot();
  assert.equal(Object.values(saved.styles).length,5);
  assert.throws(()=>commands.commit(d=>savePalette(d,'主色',colors,newId)));
  assert.deepEqual(store.getSnapshot(),saved);store.undo();assert.equal(Object.values(store.getSnapshot().styles).length,0);
  frame.paint.fills=[{type:'linear',visible:true,center:[0,0],radius:1,angle:0,stops:[{offset:0,color:'#000000FF'},{offset:1,color:'#FFFFFFFF'}]}];
  t.variableBindings={textColor:'variable'};
  assert.deepEqual(paletteTargets(doc,[t.id]),[]);
  assert.deepEqual(paletteTargets(doc,[frame.id]),[]);
});
