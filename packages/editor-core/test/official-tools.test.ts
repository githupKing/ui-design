import test from 'node:test';
import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {assertDocument,type DesignDocument} from '@design/document';
import {DesignerCommands,DocumentStore,DraftRepository,makeNode} from '../src';
import {officialTools} from '../src/official-tools';
import {icons,iconSVG} from '../src/official-icons';
import {importSVG} from '../src/import/svg';
import {samplePlan,type SampleOptions} from '../src/sample-fill';
import {removeBackground} from '../src/color-key';
import {optimizeSVG} from '../src/optimize-svg';

function setup(){
  const doc:DesignDocument={schemaVersion:3,pages:[{id:'page_main',name:'Page',children:[]}],nodes:{},styles:{}};
  const store=new DocumentStore(doc),commands=new DesignerCommands(store);
  const box=makeNode('frame','page_main',{width:180,height:160});
  commands.add(box);
  const add=(name:string,y:number,states={})=>{
    const n=makeNode('text',box.id,{x:10,y,width:140,height:20});
    Object.assign(n,{name,textAutoName:false,...states});
    commands.add(n);return n.id;
  };
  return {store,commands,box,add};
}
const base:SampleOptions={kind:'auto',count:1,gap:12,columns:1,seed:0,custom:''};
test('official catalog retains the first six tools, and each icon imports as editable paths',()=>{
  assert.deepEqual(officialTools.slice(0,6).map(t=>t.id),['icons','images','samples','cutout','compress','svg']);
  assert.equal(new Set(icons.map(i=>i.name)).size,60);
  for(const item of icons){
    const {scene,warnings}=importSVG(iconSVG(item,36,'#123abc'));
    assertDocument(scene);assert.deepEqual(warnings,[],item.name);
    assert.equal(scene.nodes[scene.pages[0].children[0]].width,36);
    assert.ok(Object.values(scene.nodes).some(n=>n.path&&n.paint.stroke==='#123ABCFF'),item.name);
  }
  assert.throws(()=>iconSVG(icons[0],12,'red"><script>'));
});
test('sample cards preserve custom names, skip protected fields and undo copies in one step',()=>{
  const {store,commands,box,add}=setup();
  add('商品名称',5);add('价格',35);add('销量',65);add('城市',90,{locked:true});add('姓名',120,{visible:false});
  const before=store.getSnapshot(),ids=commands.fillSamples([box.id],{...base,count:3,columns:2});
  const doc=store.getSnapshot();assertDocument(doc);assert.equal(ids.length,3);
  const fields=(i:number)=>doc.nodes[ids[i]].children.map(id=>doc.nodes[id]);
  assert.deepEqual(fields(1).map(n=>n.name),['商品名称','价格','销量','城市','姓名']);
  assert.deepEqual(fields(0).slice(0,3).map(n=>n.text?.content),['手冲咖啡壶','¥39.90','已售 56 件']);
  assert.deepEqual(fields(1).slice(0,3).map(n=>n.text?.content),['轻量帆布包','¥76.90','已售 229 件']);
  assert.equal(fields(2)[3].text?.content,fields(0)[3].text?.content);
  assert.equal(fields(2)[4].text?.content,fields(0)[4].text?.content);
  assert.equal(doc.nodes[ids[1]].x,doc.nodes[ids[0]].x+192);
  assert.equal(doc.nodes[ids[2]].y,doc.nodes[ids[0]].y+172);
  store.undo();assert.deepEqual(store.getSnapshot(),before);store.redo();assert.deepEqual(store.getSnapshot(),doc);
});
test('fill order follows canvas, handles manual lists and excludes variable-bound text',()=>{
  const {store,box,add}=setup();
  const last=add('描述',65),first=add('副标题',5),second=add('标题',35);
  const doc=structuredClone(store.getSnapshot());
  doc.nodes[last].variableBindings={textContent:'binding'};
  const opts={...base,kind:'custom' as const,custom:'一\n 二\n'};
  const plan=samplePlan(doc,[box.id,first],opts);
  assert.equal(plan.skipped,1);assert.deepEqual(plan.rows,[[{id:first,content:'一'},{id:second,content:'二'}]]);
  assert.match(samplePlan(doc,[first],base).rows[0][0].content,/山野/);
  assert.throws(()=>samplePlan(doc,[first,last],{...opts,count:2}));
  assert.throws(()=>samplePlan(doc,[box.id],{...opts,count:101}));
  assert.throws(()=>samplePlan(doc,[last],base));assert.throws(()=>samplePlan(doc,[first],{...opts,custom:''}));
});
test('cutout respects row edges, disconnected regions, tolerance and alpha',()=>{
  const source=new Uint8ClampedArray([220,0,0,255, 0,0,0,255, 250,0,0,128, 250,0,0,255, 0,0,0,0, 252,0,0,255]);
  const copy=source.slice();
  // Both sampled colours belong to the background. The red below the left
  // seed is reachable vertically, and the duplicate right seed only counts once.
  const multiple=source.slice();
  assert.equal(removeBackground(multiple,3,2,0,0,1,true,[{x:2,y:0},{x:2,y:0}]).count,3);
  assert.deepEqual([...multiple.filter((_,i)=>i%4===3)],[0,255,0,0,0,255]);
  assert.equal(removeBackground(copy,3,2,2,0,2,true).count,2);
  assert.deepEqual([...copy.filter((_,i)=>i%4===3)],[255,255,0,255,0,0]);
  assert.equal(removeBackground(source,3,2,2,0,0,false).count,2);
  assert.throws(()=>removeBackground(source,3,2,1,1,0,true));
  assert.throws(()=>removeBackground(source,3,2,3,0,1));
});
test('copies of an instance keep independent sample text overrides while the master stays unchanged',()=>{
  const {store,box,commands,add}=setup();
  const label=add('姓名',10);commands.createComponent([box.id]);
  const instance=commands.insertInstance(box.id,'page_main');
  const before=store.getSnapshot(),ids=commands.fillSamples([instance],{...base,count:3});
  const after=store.getSnapshot();assertDocument(after);
  assert.equal(after.nodes[label].text?.content,before.nodes[label].text?.content);
  assert.deepEqual(ids.map(id=>after.nodes[after.nodes[id].children[0]].text?.content),['林舒','陈沐阳','许知夏']);
});
test('draft assets fall back to bytes on a WebKit Blob error, keep old records and surface quota failures',async()=>{
  const db=new DraftRepository(),put=IDBObjectStore.prototype.put;
  const blob=new Blob(['sample'],{type:'image/png'});
  try{
    await db.putAsset('mine','old',blob);
    IDBObjectStore.prototype.put=function(value,key){
      if(value instanceof Blob)throw new DOMException('Error preparing Blob/File data to be stored in object store','UnknownError');
      return put.call(this,value,key);
    };
    await db.putAsset('mine','new',blob);
    for(const id of ['old','new']){
      const loaded=await db.getAsset('mine',id);
      assert.equal(loaded?.type,blob.type);assert.equal(await loaded?.text(),'sample');
      assert.equal(await db.getAsset('other',id),undefined);
    }
    IDBObjectStore.prototype.put=()=>{throw new DOMException('quota reached','QuotaExceededError');};
    await assert.rejects(db.putAsset('mine','full',blob),{name:'QuotaExceededError'});
  }finally{IDBObjectStore.prototype.put=put;await db.close();}
});
test('optimized SVG shrinks source without disturbing text, references, packed paths or arc flags',()=>{
  const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">\n <!-- artwork --> <metadata>extra</metadata>\n'+
    '<defs><linearGradient id="stamp"><stop stop-color="#ffccbb"/></linearGradient></defs>'+
    '<text> A <tspan> </tspan> B </text><path stroke="url(#stamp)" d="M 2.208 3.990 L 7.0 6.4 Z"/>'+
    '<path d="M1 1a3 3 0 011 2"/></svg>';
  const out=optimizeSVG(svg);assert.ok(out.length<svg.length);
  for(const value of ['viewBox="0 0 100 100"','url(#stamp)','#fcb',' A <tspan> </tspan> B ','M2.208 3.99L7 6.4Z','M1 1a3 3 0 011 2'])assert.ok(out.includes(value),value);
  assert.ok(!out.includes('metadata')&&!out.includes('artwork'));
  assert.ok(optimizeSVG(svg,1).includes('M2.2 4L7 6.4Z'));
  assert.match(optimizeSVG('<svg><path d="M0 0 L1.00 2.00"/></svg>'),/xmlns=/);
  assert.equal(optimizeSVG(out),out);
});
test('optimizer rejects active, malformed, oversized and remote input',()=>{
  for(const source of ['<svg onload="foo"/>','<!DOCTYPE svg><svg/>','<svg><foreignObject/></svg>',
    '<svg><script/></svg>','<svg><image href="https://example.com/x"/></svg>',
    '<svg><rect style="fill:url(//example.com)"/></svg>','<svg><use href="javascript:foo"/></svg>',
    '<svg><animate/></svg>','<svg><g></svg>','<svg>'+(' '.repeat(2_000_001))+'</svg>'])assert.throws(()=>optimizeSVG(source));
});
