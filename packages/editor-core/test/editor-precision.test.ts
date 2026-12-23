import test from 'node:test';
import assert from 'node:assert/strict';
import {assertDocument,networkVertices,type DesignDocument,type VectorPath} from '@design/document';
import {DocumentStore,DesignerCommands,makeNode,resolveLayout,defaultLayoutItem} from '../src';
import {flowPosition,alignFlow,editInsets,autoLayoutControls,layoutControlValue} from '../src/auto-layout-controls';
import {variantAxes,instanceOverrides} from '../src/instance-controls';
import {alignVertices,boxVertices,curveVertices,deleteVertices,translateVertices} from '../src/vertex-selection';
import {toCSS} from '../../inspector/src';

const blank=():DesignDocument=>({schemaVersion:3,pages:[{id:'page',name:'首页',children:[]}],nodes:{},styles:{}});
function wrap(vertical=false){
 const doc=blank(),size=(w:number,h:number)=>vertical?{width:h,height:w}:{width:w,height:h};
 const f=makeNode('frame','page',size(120,170));
 doc.nodes[f.id]=f;doc.pages[0].children.push(f.id);
 f.layout={...f.layout!,padding:[10,10,10,10],gap:8,lineGap:14,align:'end',justify:'center',wrap:true,mode:vertical?'vertical':'horizontal'};
 for(const [i,h] of [12,24,18,9,32,26].entries()){
  const n=makeNode('rect',f.id,size(44,h));
  if(i===2)n.layoutItem={...defaultLayoutItem(),position:'absolute'};
  if(i===5)n.visible=false;
  doc.nodes[n.id]=n;f.children.push(n.id);
 }
 resolveLayout(doc);return {doc,f,kids:f.children.map(k=>doc.nodes[k])};
}
test('Nine physical positions are independent of flow direction, no mutation of padding on mode change',()=>{
 for(const vertical of [true,false]){
  const {f}=wrap(vertical);
  for(const x of ['start','center','end'] as const)for(const y of ['start','center','end'] as const){
   const layout=alignFlow(f.layout!,x,y);
   assert.deepEqual(flowPosition(layout),{x,y});
   assert.equal(layout.justify,vertical?y:x);assert.equal(layout.align,vertical?x:y);
  }
  const next=editInsets(f.layout!,[1,3],0);
  assert.deepEqual(next.padding,[10,0,10,0]);assert.deepEqual(f.layout!.padding,[10,10,10,10]);
  assert.deepEqual(editInsets(next,[0,1,2,3],3).padding,[3,3,3,3]);
 }
});
for(const vertical of [false,true])test('Wrapped '+(vertical?'columns':'rows')+' align as a group and resize inter-line space only',()=>{
 const {doc,f,kids}=wrap(vertical),axis=vertical?'x':'y';
 assert.equal(kids[1][axis],90);assert.equal(kids[4][axis],128);
 const controls=autoLayoutControls(doc,[f.id])!,lines=controls.controls.filter(h=>h.kind==='lineGap');
 assert.equal(lines.length,1);assert.equal(lines[0].axis,axis);assert.equal(lines[0].point[axis],121);
 const next=layoutControlValue(controls,lines[0],6,{shift:true});
 assert.equal(next.gap,8);assert.equal(next.lineGap,20);assert.equal(f.layout!.lineGap,14);
 assert.deepEqual(next.padding,[10,10,10,10]);
 assert.match(toCSS(doc,f.id),/align-content: flex-end;/);
 assert.ok(toCSS(doc,f.id).includes((vertical?'column':'row')+'-gap: 14px;'));
 f.layout={...next,align:'center'};resolveLayout(doc);
 assert.equal(kids[1][axis],47);assert.equal(kids[4][axis],91);
 f.layout.wrap=false;resolveLayout(doc);
 assert.equal(autoLayoutControls(doc,[f.id])!.controls.some(h=>h.kind==='lineGap'),false);
});
test('Switch one variant dimension without changing a second one or crossing sets',()=>{
 const choices=[['小','灰'],['大','灰'],['小','蓝'],['中','灰']].map(([size,tone],i)=>{
  const n=makeNode('frame','page');n.component=true;
  n.componentVariant={setId:i===3?'other':'button',values:{尺寸:size,颜色:tone}};
  return n;
 });
 const axes=variantAxes(choices[0],choices);
 assert.deepEqual(axes[0].choices,[{name:'小',id:choices[0].id},{name:'大',id:choices[1].id}]);
 assert.equal(axes[1].choices[1].id,choices[2].id);
 assert.equal(variantAxes(choices[1],choices)[1].choices[1].id,undefined);
});
test('One field reset on an auto-named instance text leaves opacity, other instances and history intact',()=>{
 const store=new DocumentStore(blank()),c=new DesignerCommands(store);
 const main=makeNode('frame','page'),text=makeNode('text',main.id);
 text.textAutoName=true;text.text!.content='关注';text.name='关注';
 c.add(main);c.add(text);c.createComponent([main.id]);
 const one=c.insertInstance(main.id,'page'),two=c.insertInstance(main.id,'page');
 const target=store.getSnapshot().nodes[one].children[0];
 c.patch([target],{text:{...text.text!,content:'订阅'},opacity:.4});
 const changed=store.getSnapshot();
 const list=instanceOverrides(changed,changed.nodes[one]);
 assert.deepEqual(list.map(f=>f.field).sort(),['opacity','text']);
 c.resetLayerOverrides(target,'text');
 const doc=store.getSnapshot();assertDocument(doc);
 assert.equal(doc.nodes[target].text!.content,'关注');assert.equal(doc.nodes[target].opacity,.4);
 assert.equal(doc.nodes[doc.nodes[two].children[0]].opacity,1);
 assert.deepEqual(instanceOverrides(doc,doc.nodes[one]).map(o=>o.field),['opacity']);
 store.undo();assert.equal(store.getSnapshot().nodes[target].text!.content,'订阅');
 store.redo();c.lock([one]);assert.throws(()=>c.resetLayerOverrides(target,'opacity'),/解锁/);
 assert.equal(store.getSnapshot().nodes[target].opacity,.4);
});

const point=(id:string,x:number,y:number)=>({x,y,inX:0,inY:0,outX:0,outY:0,vertexId:id});
const network=():VectorPath=>({fillRule:'nonzero',contours:[
 {closed:false,anchors:[point('a',0,0),point('b',12,20),point('c',40,0),point('d',60,10)]},
 {closed:false,anchors:[point('b',12,20),point('e',25,50)]}
]});
test('Marquee in scene coordinates selects unique junctions, even rotated and dragged backwards',()=>{
 const path=network();
 assert.deepEqual(boxVertices(path,[0,1,-1,0,100,50],{x:105,y:70},{x:75,y:45}),['a','b']);
 const ids=new Set(['b','c']),baseline=new Map([...networkVertices(path)].map(([id,a])=>[id,{x:a.x,y:a.y}]));
 path.contours[1].anchors[0].outY=7;
 translateVertices(path,ids,{x:55,y:5},baseline);translateVertices(path,ids,{x:1,y:2},baseline);
 for(const a of [path.contours[0].anchors[1],path.contours[1].anchors[0]])assert.deepEqual([a.x,a.y],[13,22]);
 assert.equal(path.contours[1].anchors[0].outY,7);assert.equal(networkVertices(path).get('c')!.x,41);
 assert.equal(networkVertices(path).get('d')!.y,10);
});
test('Align and distribute anchors do not separate branches or alter controls',()=>{
 const p=network();
 assert.equal(alignVertices(p,['a','b','c'],'distributeX'),true);
 assert.equal(p.contours[0].anchors[1].x,20);assert.equal(p.contours[1].anchors[0].x,20);
 assert.equal(alignVertices(p,['b','e'],'middle'),true);assert.equal(p.contours[0].anchors[1].y,35);
 assert.equal(alignVertices(p,['a','b'],'distributeY'),false);
});
test('Invalid junction smoothing and failed batch repair are atomic',()=>{
 const path=network(),copy=structuredClone(path);
 assert.throws(()=>curveVertices(path,['c','b'],true),/两条/);
 assert.throws(()=>deleteVertices(path,['c','b'],true),/两条/);
 assert.deepEqual(path,copy);
 curveVertices(path,['c'],true);
 const c=networkVertices(path).get('c')!;
 assert.ok(c.outX);assert.equal(c.inX,-c.outX);assert.equal(c.inY,-c.outY);
 curveVertices(path,['c'],false);assert.deepEqual(path,copy);
 const next=deleteVertices(path,['c'],true);
 assert.equal(networkVertices(next).size,4);assert.equal(networkVertices(path).size,5);
});
