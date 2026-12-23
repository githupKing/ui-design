import test from 'node:test';
import assert from 'node:assert/strict';
import {assertDocument,effectiveGrids,type Constraints,type DesignDocument,type DesignNode} from '@design/document';
import {DocumentStore,DesignerCommands,makeNode as baseMakeNode,worldMatrix,transformPoint,defaultLayout,defaultLayoutItem} from '../src';
import {defaultGrid,guideMeasurements,distanceToSegment} from '../src/layout-aids';
import {captureTransferredLayers} from '../src/transfer-layers';
import {packNativeFile,unpackNativeFile} from '../src/native-file';
const makeNode=(type:DesignNode['type'],parent:string,patch:Partial<DesignNode>={})=>Object.assign(baseMakeNode(type,parent),patch);
const setup=()=>{const store=new DocumentStore({schemaVersion:3,pages:[{id:'page',name:'页面',children:[]}],nodes:{},styles:{}});return {store,c:new DesignerCommands(store)};};
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-7,`${a} ≠ ${b}`);
const columns=()=>({...defaultGrid('columns','columns'),margin:20,gutter:10});
const fileId='884206bd-7817-44eb-a12c-842b57f1e863';

test('Option guide distances are local design pixels, handle inside/outside, multi-selection and never mutate',()=>{
 const {c,store}=setup(),f=makeNode('frame','page',{x:200,y:100,width:390,height:390}),r=makeNode('rect',f.id,{x:60,y:80,width:100,height:50});c.add(f);c.add(r);const doc=store.getSnapshot();
 const measure=(axis:'x'|'y',position:number)=>guideMeasurements(doc,f.id,{id:'g',axis,position},[r.id]);
 assert.deepEqual(measure('x',20),[{from:{x:220,y:205},to:{x:260,y:205},distance:40}]);assert.deepEqual(measure('x',90).map(m=>m.distance),[30,70]);assert.equal(measure('y',160)[0].distance,30);assert.equal(measure('x',160)[0].distance,0);
 assert.deepEqual(guideMeasurements(doc,'page',{id:'g',axis:'x',position:20},[r.id]).map(m=>m.distance),[240]);assert.deepEqual(guideMeasurements(doc,f.id,{id:'g',axis:'x',position:20},[]),[]);assert.equal(store.getSnapshot(),doc);
 assert.deepEqual(guideMeasurements(doc,'page',{id:'g',axis:'x',position:0},[f.id,r.id]).map(m=>m.distance),[200]);near(distanceToSegment({x:2,y:20},{x:0,y:0},{x:0,y:30}),2);
});
test('guide measurement remains correct inside nested rotated and mirrored frames',()=>{
 const {c,store}=setup(),outer=makeNode('frame','page',{x:300,y:50,width:500,height:500,rotation:35,flipX:true}),f=makeNode('frame',outer.id,{x:50,y:40,width:300,height:200,rotation:-20,flipY:true}),r=makeNode('rect',f.id,{x:60,y:40,width:90,height:40});c.add(outer);c.add(f);c.add(r);const doc=store.getSnapshot(),m=worldMatrix(doc,f.id),[distance]=guideMeasurements(doc,f.id,{id:'g',axis:'x',position:20},[r.id]);near(distance.distance,40);const from=transformPoint(m,{x:20,y:60}),to=transformPoint(m,{x:60,y:60});near(distance.from.x,from.x);near(distance.from.y,from.y);near(distance.to.x,to.x);near(distance.to.y,to.y);
});
test('grid styles bind multiple frames, update locked placements, detach and delete without losing appearance, undo atomically',()=>{
 const {c,store}=setup(),a=makeNode('frame','page'),b=makeNode('frame','page');c.add(a);c.add(b);const grid=c.addGrid(a.id,'columns'),id=c.saveGridStyle(a.id,'桌面 / 四列');c.applyGridStyle(b.id,id);c.toggle(b.id,'locked');const before=store.getSnapshot();c.updateGridStyle(id,{value:[{...columns(),id:grid,margin:32}]});assert.equal(store.getSnapshot().nodes[b.id].layoutGrids![0].margin,32);store.undo();assert.deepEqual(store.getSnapshot(),before);store.redo();
 c.detachGridStyle(a.id);c.updateGridStyle(id,{value:[{...columns(),id:grid,margin:40}]});assert.equal(store.getSnapshot().nodes[a.id].layoutGrids![0].margin,32);assert.equal(store.getSnapshot().nodes[b.id].layoutGrids![0].margin,40);c.deleteGridStyle(id);assert.equal(store.getSnapshot().nodes[b.id].gridStyleId,undefined);assert.equal(store.getSnapshot().nodes[b.id].layoutGrids![0].margin,40);store.undo();assert.equal(store.getSnapshot().nodes[b.id].gridStyleId,id);
});
test('invalid grid styles and bindings are rejected atomically',()=>{
 const {c,store}=setup(),f=makeNode('frame','page'),r=makeNode('rect',f.id);c.add(f);c.add(r);assert.throws(()=>c.saveGridStyle(f.id,'empty'));const g=c.addGrid(f.id),id=c.saveGridStyle(f.id,'grid'),before=store.getSnapshot();
 for(const change of [()=>c.updateGridStyle(id,{value:[]}),()=>c.updateGridStyle(id,{name:'  '}),()=>c.updateGridStyle(id,{value:[defaultGrid(g),defaultGrid(g)]}),()=>c.applyGridStyle(r.id,id),()=>c.applyGridStyle(f.id,'missing')]){assert.throws(change);assert.equal(store.getSnapshot(),before);}
 const bad=structuredClone(before);bad.nodes[f.id].gridStyleId='missing';assert.throws(()=>assertDocument(bad),/Invalid grid style/);
});
test('global style updates do not become instance overrides; explicit instance grid edits detach only the instance',()=>{
 const {c,store}=setup(),f=makeNode('frame','page');c.add(f);const g=c.addGrid(f.id),style=c.saveGridStyle(f.id,'base');c.createComponent([f.id]);const instance=c.insertInstance(f.id,'page');c.updateGridStyle(style,{value:[{...defaultGrid(g),size:16}]});assert.equal(store.getSnapshot().nodes[instance].gridStyleId,style);assert.deepEqual(store.getSnapshot().nodes[instance].instance!.overrides,{});c.updateGrid(instance,g,{size:32});c.updateGridStyle(style,{value:[{...defaultGrid(g),size:24}]});assert.equal(store.getSnapshot().nodes[instance].gridStyleId,undefined);assert.equal(store.getSnapshot().nodes[instance].layoutGrids![0].size,32);assert.equal(store.getSnapshot().nodes[f.id].layoutGrids![0].size,24);
});
test('instance detach freezes grids; deleting an inherited style does not create an instance override',()=>{
 const {c,store}=setup(),f=makeNode('frame','page');c.add(f);const g=c.addGrid(f.id),style=c.saveGridStyle(f.id,'base');c.createComponent([f.id]);const a=c.insertInstance(f.id,'page'),b=c.insertInstance(f.id,'page');c.detachGridStyle(a);c.updateGridStyle(style,{value:[{...defaultGrid(g),size:32}]});assert.equal(store.getSnapshot().nodes[a].layoutGrids![0].size,8);assert.equal(store.getSnapshot().nodes[b].layoutGrids![0].size,32);c.resetInstance(a);assert.equal(store.getSnapshot().nodes[a].gridStyleId,style);c.deleteGridStyle(style);assert.deepEqual(store.getSnapshot().nodes[b].instance!.overrides,{});const next=c.saveGridStyle(f.id,'new');assert.equal(store.getSnapshot().nodes[b].gridStyleId,next);
});
test('scaling a bound frame detaches and scales its grid without changing shared styles',()=>{
 const {c,store}=setup(),f=makeNode('frame','page',{width:390,height:400});c.add(f);c.addGrid(f.id,'columns');const style=c.saveGridStyle(f.id,'scale');const before=store.getSnapshot();c.scale([f.id],2);const n=store.getSnapshot().nodes[f.id];assert.equal(n.gridStyleId,undefined);assert.equal(n.layoutGrids![0].margin,48);assert.equal((store.getSnapshot().styles[style] as any).value[0].margin,24);store.undo();assert.deepEqual(store.getSnapshot(),before);
});
test('published grid libraries require explicit pull, preserve stable IDs and retain withdrawn styles locally',()=>{
 const source=setup(),f=makeNode('frame','page');source.c.add(f);const g=source.c.addGrid(f.id),sourceId=source.c.saveGridStyle(f.id,'团队 / 8px');const target=setup(),other=makeNode('frame','page');target.c.add(other);assert.throws(()=>target.c.importGridLibrary(source.store.getSnapshot(),fileId,1),/尚未发布/);source.c.publishGridStyle(sourceId,true);
 const {ids:[id]}=target.c.importGridLibrary(source.store.getSnapshot(),fileId,2);target.c.applyGridStyle(other.id,id);source.c.updateGridStyle(sourceId,{value:[{...defaultGrid(g),size:12}]});assert.equal(effectiveGrids(target.store.getSnapshot(),target.store.getSnapshot().nodes[other.id])[0].size,8);assert.throws(()=>target.c.updateGridStyle(id,{name:'forbidden'}),/源文件/);
 assert.deepEqual(target.c.importGridLibrary(source.store.getSnapshot(),fileId,3).ids,[id]);assert.equal(target.store.getSnapshot().nodes[other.id].layoutGrids![0].size,12);source.c.publishGridStyle(sourceId,false);assert.equal(target.c.importGridLibrary(source.store.getSnapshot(),fileId,4).detached,1);const style=target.store.getSnapshot().styles[id];assert.equal(style.kind==='grid'&&style.library,undefined);assert.equal(target.store.getSnapshot().nodes[other.id].layoutGrids![0].size,12);target.store.undo();assert.equal(target.store.getSnapshot().styles[id].kind==='grid'&&(target.store.getSnapshot().styles[id] as any).library.version,3);
});
test('cross-file paste remaps grid styles into independent local styles and native archives preserve bindings',async()=>{
 const s=setup(),f=makeNode('frame','page');s.c.add(f);s.c.addGrid(f.id);const style=s.c.saveGridStyle(f.id,'published');s.c.publishGridStyle(style,true);const t=setup(),[id]=t.c.pasteTransferred(captureTransferredLayers(s.store.getSnapshot(),[f.id]),{parentId:'page',inPlace:true}),doc=t.store.getSnapshot(),local=doc.nodes[id].gridStyleId!;assert.notEqual(local,style);assert.equal((doc.styles[local] as any).published,undefined);assert.deepEqual(effectiveGrids(doc,doc.nodes[id]),effectiveGrids(s.store.getSnapshot(),s.store.getSnapshot().nodes[f.id]));
 const packed=packNativeFile(doc,'grid style',[]),unpacked=unpackNativeFile(new Uint8Array(await packed.arrayBuffer()));assert.deepEqual(unpacked.scene,doc);
});
test('all five constraints follow the closest stretch column and row, including hidden grids',()=>{
 const expected:Record<Constraints['horizontal'],[number,number]>={start:[140,50],end:[160,50],center:[150,50],stretch:[140,70],scale:[142.5,62.5]};
 for(const rule of Object.keys(expected) as Constraints['horizontal'][]){const {c,store}=setup(),f=makeNode('frame','page',{width:390,height:390,layoutGrids:[columns(),{...columns(),id:'rows',type:'rows',visible:false}]}),r=makeNode('rect',f.id,{x:120,y:120,width:50,height:50,constraints:{horizontal:rule,vertical:rule}});c.add(f);c.add(r);const before=store.getSnapshot();c.patch([f.id],{width:470,height:470});const n=store.getSnapshot().nodes[r.id];near(n.x,expected[rule][0]);near(n.width,expected[rule][1]);near(n.y,expected[rule][0]);near(n.height,expected[rule][1]);store.undo();assert.deepEqual(store.getSnapshot(),before);}
});
test('stretch across multiple columns preserves both grid-relative edges',()=>{
 const {c,store}=setup(),f=makeNode('frame','page',{width:390,layoutGrids:[columns()]}),r=makeNode('rect',f.id,{x:120,width:220,constraints:{horizontal:'stretch',vertical:'start'}});c.add(f);c.add(r);c.patch([f.id],{width:470});const n=store.getSnapshot().nodes[r.id];near(n.x,140);near(n.width,280);
});
test('fixed and automatic columns honor alignment; first matching grid takes precedence; tiny grids fall back',()=>{
 for(const [alignment,expected] of [['start',120],['center',160],['end',200]] as const){const {c,store}=setup(),f=makeNode('frame','page',{width:390,layoutGrids:[{...columns(),size:80,alignment},{...columns(),id:'second',count:2}]}),r=makeNode('rect',f.id,{x:120,width:50,constraints:{horizontal:'end',vertical:'start'}});c.add(f);c.add(r);c.patch([f.id],{width:470});near(store.getSnapshot().nodes[r.id].x,expected);}
 const {c,store}=setup(),f=makeNode('frame','page',{width:390,layoutGrids:[{...columns(),count:0,size:80,alignment:'start'}]}),r=makeNode('rect',f.id,{x:300,width:50,constraints:{horizontal:'end',vertical:'start'}});c.add(f);c.add(r);c.patch([f.id],{width:200});near(store.getSnapshot().nodes[r.id].x,30);c.patch([f.id],{width:10});near(store.getSnapshot().nodes[r.id].x,-160);
});
test('nested constraint resize and layout fill propagate to grandchildren without overwriting explicit axes',()=>{
 const {c,store}=setup(),outer=makeNode('frame','page',{width:390,height:300,layout:{...defaultLayout(),mode:'vertical',padding:[0,0,0,0],gap:0}}),inner=makeNode('frame',outer.id,{width:390,height:200,layoutItem:{...defaultLayoutItem(),widthMode:'fill'},layoutGrids:[columns()]}),r=makeNode('rect',inner.id,{x:120,width:50,constraints:{horizontal:'stretch',vertical:'start'}});c.add(outer);c.add(inner);c.add(r);c.patch([outer.id],{width:470});near(store.getSnapshot().nodes[inner.id].width,470);near(store.getSnapshot().nodes[r.id].x,140);near(store.getSnapshot().nodes[r.id].width,70);
 c.commit(doc=>{doc.nodes[outer.id].width=550;doc.nodes[r.id].x=33;});near(store.getSnapshot().nodes[r.id].x,33);near(store.getSnapshot().nodes[r.id].width,70);
});
test('grid style changes alone keep content stationary, next resize uses new grid, no-grid legacy constraints remain',()=>{
 const {c,store}=setup(),f=makeNode('frame','page',{width:390,layoutGrids:[columns()]}),r=makeNode('rect',f.id,{x:120,width:50,constraints:{horizontal:'end',vertical:'start'}});c.add(f);c.add(r);const style=c.saveGridStyle(f.id,'columns');c.updateGridStyle(style,{value:[{...columns(),margin:30}]});near(store.getSnapshot().nodes[r.id].x,120);c.patch([f.id],{width:470});near(store.getSnapshot().nodes[r.id].x,160);c.deleteGridStyle(style);c.removeGrid(f.id,'columns');c.patch([f.id],{width:510});near(store.getSnapshot().nodes[r.id].x,200);
});
