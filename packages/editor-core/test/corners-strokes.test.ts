import test from 'node:test';
import assert from 'node:assert/strict';
import paper from 'paper';
import {assertDocument,pathData,cornerRadii,effectiveCorners,setCornerRadius,roundedRectPath,strokeGeometry,arrowGeometry,strokeVisualOutsets,diffScene,applyChanges,type DesignDocument,type Stroke} from '@design/document';
import {DocumentStore,DesignerCommands,makeNode} from '../src';
import {outlineStrokes,paperPath} from '../src/boolean';
import {captureTransferredLayers} from '../src/transfer-layers';
import {packNativeFile,unpackNativeFile} from '../src/native-file';
import {frameSVG,selectionSVG} from '../../renderer-konva/src/svg';
import {appearanceParameters} from '../../inspector/src/appearance';
import {toCSS} from '../../inspector/src';
const setup=()=>{const store=new DocumentStore({schemaVersion:3,pages:[{id:'page',name:'Page',children:[]}],nodes:{},styles:{}});return {store,c:new DesignerCommands(store)};};
const stroke=(extra:Partial<Stroke>={}):Stroke=>({width:4,color:'#112233FF',visible:true,...extra});
test('independent corners preserve authored values and normalize adjacent sums proportionally',()=>{
 const n=makeNode('rect','page',{width:100,height:60});n.paint.cornerRadii=[80,40,20,0];assert.deepEqual(effectiveCorners(n),[60,30,15,0]);assert.deepEqual(n.paint.cornerRadii,[80,40,20,0]);
 const independent=setCornerRadius(n.paint,12,2);assert.deepEqual(cornerRadii(independent),[80,40,12,0]);assert.deepEqual(cornerRadii(setCornerRadius(independent,15)),[15,15,15,15]);assert.equal(setCornerRadius(independent,15).cornerRadii,undefined);
 const project=new paper.Project(undefined!);try{const shape=paper.PathItem.create(roundedRectPath(n));assert.equal(shape.contains(new paper.Point(1,1)),false);assert.equal(shape.contains(new paper.Point(1,59)),true);assert.equal(shape.contains(new paper.Point(50,30)),true);}finally{project.remove();}
});
test('new paint values validate and malformed corners, dash arrays and enums are rejected',()=>{
 const {store,c}=setup(),n=makeNode('rect','page');n.paint.cornerRadii=[1,2,3,4];n.paint.strokes=[stroke({dash:[0,4,8,2],dashOffset:-3,cap:'round',join:'bevel',miterLimit:4})];c.add(n);assertDocument(store.getSnapshot());
 for(const change of [(p:any)=>p.cornerRadii=[1,2,3],(p:any)=>p.cornerRadii=[-1,0,0,0],(p:any)=>p.strokes[0].dash=[0,0],(p:any)=>p.strokes[0].dash=[-1,4],(p:any)=>p.strokes[0].dash=Array(17).fill(1),(p:any)=>p.strokes[0].cap='other',(p:any)=>p.strokes[0].join='other',(p:any)=>p.strokes[0].startArrow='javascript',(p:any)=>p.strokes[0].miterLimit=0]){const bad=structuredClone(store.getSnapshot());change(bad.nodes[n.id].paint);assert.throws(()=>assertDocument(bad));}
});
test('paint changes undo once and survive delta serialization and native file round trips',async()=>{
 const {store,c}=setup(),n=makeNode('rect','page');c.add(n);const before=store.getSnapshot(),paint={...n.paint,cornerRadii:[2,8,16,24] as [number,number,number,number],strokes:[stroke({dash:[8,4],cap:'square',join:'round',dashOffset:3})]};c.patch([n.id],{paint});const after=store.getSnapshot();store.undo();assert.deepEqual(store.getSnapshot(),before);store.redo();assert.deepEqual(store.getSnapshot(),after);
 assert.deepEqual(applyChanges(before,diffScene(before,after)),after);const blob=packNativeFile(after,'Corners and strokes',[]);assert.deepEqual(unpackNativeFile(new Uint8Array(await blob.arrayBuffer())).scene,after);
});
test('component source updates, instance overrides and cross-file copies preserve all paint fields',()=>{
 const {store,c}=setup(),frame=makeNode('frame','page'),n=makeNode('rect',frame.id);c.add(frame);c.add(n);c.createComponent([frame.id]);const instance=c.insertInstance(frame.id,'page'),mapped=()=>store.getSnapshot().nodes[instance].instance!.mapping[n.id];
 c.patch([n.id],{paint:{...n.paint,cornerRadii:[1,2,3,4],strokes:[stroke({dash:[6,3],join:'bevel'})]}});assert.deepEqual(store.getSnapshot().nodes[mapped()].paint,store.getSnapshot().nodes[n.id].paint);
 c.patch([mapped()],{paint:setCornerRadius(store.getSnapshot().nodes[mapped()].paint,22,1)});c.patch([n.id],{paint:setCornerRadius(n.paint,5)});assert.equal(store.getSnapshot().nodes[mapped()].paint.cornerRadii?.[1],22);
 const dest=setup(),copied=dest.c.pasteTransferred(captureTransferredLayers(store.getSnapshot(),[instance]),{parentId:'page'}),copy=dest.store.getSnapshot().nodes[copied[0]];assert.equal(dest.store.getSnapshot().nodes[copy.children[0]].paint.cornerRadii?.[1],22);assertDocument(dest.store.getSnapshot());
 c.resetInstance(instance);assert.equal(store.getSnapshot().nodes[mapped()].paint.cornerRadii,undefined);
});
test('uniform scaling scales corner values and physical dash lengths exactly once',()=>{
 const {store,c}=setup(),n=makeNode('rect','page');n.paint.cornerRadii=[2,4,6,8];n.paint.strokes=[stroke({dash:[8,4],dashOffset:-3,miterLimit:7})];c.add(n);c.scale([n.id],2);const p=store.getSnapshot().nodes[n.id].paint;assert.deepEqual(p.cornerRadii,[4,8,12,16]);assert.deepEqual(p.strokes![0].dash,[16,8]);assert.equal(p.strokes![0].dashOffset,-6);assert.equal(p.strokes![0].miterLimit,7);
});
test('arrows follow open cubic endpoint tangents and never decorate closed contours',()=>{
 const n=makeNode('path','page');n.path={fillRule:'nonzero',contours:[{closed:false,anchors:[{x:0,y:0,inX:0,inY:0,outX:0,outY:40},{x:100,y:80,inX:-40,inY:0,outX:0,outY:0}]}]};const s=stroke({startArrow:'triangle',endArrow:'open'}),parts=arrowGeometry(n,s);assert.equal(parts.length,2);assert.match(parts[0].data,/M 0 0 L 6 12 L -6 12/);assert.match(parts[1].data,/L 100 80/);n.path.contours[0].closed=true;assert.deepEqual(arrowGeometry(n,s),[]);
});
test('SVG and inspection include independent radii, dash, cap, join, offset and both arrows',()=>{
 const {store,c}=setup(),f=makeNode('frame','page',{width:400,height:300}),r=makeNode('rect',f.id),line=makeNode('line',f.id,{x:20,y:200,width:180});r.paint.cornerRadii=[4,8,12,16];line.paint.strokes=[stroke({dash:[8,4],dashOffset:2,cap:'round',join:'bevel',startArrow:'circle',endArrow:'triangle'})];c.add(f);c.add(r);c.add(line);const doc=store.getSnapshot(),svg=frameSVG(doc,f.id,{imageData:{},textLayout:()=>[]});for(const part of ['stroke-dasharray="8 4"','stroke-dashoffset="2"','stroke-linecap="round"','stroke-linejoin="bevel"'])assert.ok(svg.includes(part));assert.ok(svg.includes(roundedRectPath(r)));assert.ok(svg.includes(arrowGeometry(line,line.paint.strokes![0])[0].data));assert.match(toCSS(doc,r.id),/border-radius: 4px 8px 12px 16px/);assert.ok(appearanceParameters(line).some(p=>p.value==='circle'));assert.match(toCSS(doc,line.id),/stroke-dasharray: 8 4/);
});
test('export bounds retain arrowheads and acute miters instead of cutting them off',()=>{
 const n=makeNode('line','page',{width:100});const s=stroke({width:10,startArrow:'circle',endArrow:'square'}),o=strokeVisualOutsets(n,s);assert.ok(o[0]>=15&&o[2]>=15&&o[3]>=15&&o[1]>=15);
 const {store,c}=setup();n.paint.strokes=[s];c.add(n);assert.match(selectionSVG(store.getSnapshot(),{ids:[n.id]},{imageData:{},textLayout:()=>[]}),/viewBox="0 0 130 30"/);
 const p=makeNode('path','page',{width:100,height:10});p.path={fillRule:'nonzero',contours:[{closed:false,anchors:[{x:0,y:10,inX:0,inY:0,outX:0,outY:0},{x:50,y:0,inX:0,inY:0,outX:0,outY:0},{x:0,y:0,inX:0,inY:0,outX:0,outY:0}]}]};const m=strokeVisualOutsets(p,stroke({miterLimit:100}));assert.ok(m[1]>0||m[3]>2);
});
test('stroke outline preserves dashed gaps, round caps and arrow geometry',()=>{
 const n=makeNode('line','page',{width:100});n.paint.strokes=[stroke({width:4,dash:[10,10],cap:'round',endArrow:'triangle'})];const outlined=outlineStrokes(n)[0],project=new paper.Project(undefined!);try{const result=paper.PathItem.create(pathData(outlined.path));assert.equal(result.contains(new paper.Point(5,0)),true);assert.equal(result.contains(new paper.Point(15,0)),false);assert.equal(result.contains(new paper.Point(50,1.9)),true);assert.equal(result.contains(new paper.Point(92,3)),true);}finally{project.remove();}
});
test('round dotted strokes outline successfully and excessive dash density fails atomically',()=>{
 const n=makeNode('line','page',{width:40});n.paint.strokes=[stroke({dash:[0,10],cap:'round'})];assert.ok(outlineStrokes(n)[0].path.contours.length>=3);n.paint.strokes=[stroke({dash:[.001,.001]})];assert.throws(()=>outlineStrokes(n),/4096|过密/);
});
test('independent widths and oversized radii produce finite stroke geometry in every alignment',()=>{
 for(const align of ['inside','center','outside'] as const){const n=makeNode('rect','page',{width:60,height:40});n.paint.cornerRadii=[90,0,60,8];for(const sides of [[10,3,20,0],[100,100,100,100]] as [number,number,number,number][]){for(const dash of [[],[8,4]]){const parts=strokeGeometry(n,stroke({sides,align,dash,join:'round'}));assert.ok(parts.length);assert.ok(parts.every(p=>!/(NaN|Infinity)/.test(p.data+(p.clip||''))));}}}
});
