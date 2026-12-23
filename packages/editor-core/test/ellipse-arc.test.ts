import paper from 'paper/dist/paper-core';
import test from 'node:test';
import assert from 'node:assert/strict';
import {assertDocument,ellipseArcPath,defaultEllipseArc,ellipseArcContains,ellipsePoint,booleanOperand,strokeGeometry,shapePathData,diffScene,applyChanges,type EllipseArc} from '@design/document';
import {DocumentStore,DesignerCommands,makeNode,worldMatrix,transformPoint,invert,layersAtPoint} from '../src';
import {beginArcDrag,ellipseHandles} from '../src/ellipse-controls';
import {captureTransferredLayers} from '../src/transfer-layers';
import {booleanPath,outlineStrokes,paperPath} from '../src/boolean';
import {inspectNode,toCSS} from '../../inspector/src';
const arc=(patch:Partial<EllipseArc>={}):EllipseArc=>({...defaultEllipseArc(),sweep:120,...patch});
const setup=()=>{const store=new DocumentStore({schemaVersion:3,pages:[{id:'page',name:'Page',children:[]}],nodes:{},styles:{}});return {store,c:new DesignerCommands(store)};};
test('arc geometry keeps ellipse coordinates, makes pie edges, reverses sweep and retains ring holes',()=>{
 const sector=ellipseArcPath(200,100,arc({sweep:90}));assert.equal(sector.contours[0].closed,true);assert.equal(sector.contours[0].anchors.length,4);assert.deepEqual([sector.contours[0].anchors[0].x,sector.contours[0].anchors[0].y],[200,50]);assert.deepEqual([sector.contours[0].anchors.at(-1)!.x,sector.contours[0].anchors.at(-1)!.y],[100,50]);
 const negative=ellipseArcPath(200,100,arc({sweep:-90}));assert.ok(Math.abs(negative.contours[0].anchors[2].y)<1e-8);
 const ring=ellipseArcPath(200,100,arc({sweep:360,innerRatio:.5}));assert.equal(ring.contours.length,2);assert.ok(ring.contours.every(c=>c.closed&&c.anchors.length===8));assert.equal(ring.fillRule,'evenodd');assert.equal(ellipseArcPath(100,100,arc({sweep:0})).contours.length,0);
 const open=ellipseArcPath(200,100,arc({mode:'arc',innerRatio:.8}));assert.equal(open.contours.length,1);assert.equal(open.contours[0].closed,false);
 const project=new paper.Project(undefined!);try{for(const sweep of [90,-90,270,-270,360,-360]){const n=makeNode('ellipse','page',{width:200,height:100});n.ellipseArc=arc({sweep,innerRatio:.5});const p=paperPath(n);assert.ok(Math.abs(Math.abs((p as any).area)-Math.PI*100*50*.75*Math.abs(sweep)/360)<.2);p.remove();}}finally{project.remove();}
});
test('arc edits are atomic, undoable, resize-safe and persist through deltas and cross-file paste',()=>{
 const {store,c}=setup(),n=makeNode('ellipse','page',{x:50,y:90,width:200,height:140});c.add(n);const before=store.getSnapshot();c.setEllipseArc(n.id,arc({start:30,innerRatio:.4}));const saved=store.getSnapshot();assert.equal(saved.nodes[n.id].type,'ellipse');assert.equal(saved.nodes[n.id].path,undefined);assert.deepEqual(applyChanges(before,JSON.parse(JSON.stringify(diffScene(before,saved)))),saved);assertDocument(saved);
 store.undo();assert.deepEqual(store.getSnapshot(),before);store.redo();assert.deepEqual(store.getSnapshot(),saved);c.geometry([{id:n.id,x:50,y:90,width:400,height:280}]);assert.deepEqual(store.getSnapshot().nodes[n.id].ellipseArc,saved.nodes[n.id].ellipseArc);
 const dest=setup(),ids=dest.c.pasteTransferred(captureTransferredLayers(store.getSnapshot(),[n.id]),{parentId:'page'});assert.deepEqual(dest.store.getSnapshot().nodes[ids[0]].ellipseArc,saved.nodes[n.id].ellipseArc);assertDocument(JSON.parse(JSON.stringify(dest.store.getSnapshot())));
 const stable=store.getSnapshot();for(const bad of [{start:361},{sweep:361},{sweep:-361},{innerRatio:1.1},{mode:'bad'}]){assert.throws(()=>c.setEllipseArc(n.id,arc(bad as any)));assert.equal(store.getSnapshot(),stable);}c.toggle(n.id,'locked');assert.throws(()=>c.setEllipseArc(n.id,arc()),/解锁/);
 const invalid=structuredClone(saved);invalid.nodes[n.id].type='rect';assert.throws(()=>assertDocument(invalid));
});
test('component instances inherit arc edits and retain only their local arc overrides',()=>{
 const {store,c}=setup(),main=makeNode('frame','page'),n=makeNode('ellipse',main.id);c.add(main);c.add(n);c.createComponent([main.id]);c.setEllipseArc(n.id,arc());const first=c.insertInstance(main.id,'page'),second=c.insertInstance(main.id,'page'),a=store.getSnapshot().nodes[first].instance!.mapping[n.id],b=store.getSnapshot().nodes[second].instance!.mapping[n.id];
 c.setEllipseArc(a,arc({sweep:220}));c.setEllipseArc(n.id,arc({sweep:70,innerRatio:.4}));assert.equal(store.getSnapshot().nodes[a].ellipseArc?.sweep,220);assert.equal(store.getSnapshot().nodes[b].ellipseArc?.sweep,70);assert.ok(store.getSnapshot().nodes[first].instance!.overrides[n.id].includes('ellipseArc'));c.resetInstance(first);assert.deepEqual(store.getSnapshot().nodes[a].ellipseArc,store.getSnapshot().nodes[n.id].ellipseArc);assertDocument(store.getSnapshot());
});
test('canvas endpoints open full circles in either direction, wrap at zero and snap continuously',()=>{
 const n=makeNode('ellipse','page',{width:200,height:100}),p=(a:number)=>ellipsePoint(n.width,n.height,a);
 for(const [kind,direction,expected] of [['end',90,90],['end',-90,270],['start',90,270],['start',-90,90]] as const){const drag=beginArcDrag(n,kind,p(0));const v=drag(p(direction));assert.equal(v.sweep,expected);assert.equal(v.start,kind==='start'?(direction+360)%360:0);}
 n.ellipseArc=arc({start:350,sweep:30});const end=beginArcDrag(n,'end',p(20));assert.equal(end(p(37),true).sweep,45);assert.equal(end(p(37)).sweep,47);assert.equal(end(p(-150)).sweep,220);
 n.ellipseArc=arc({sweep:-360});assert.equal(beginArcDrag(n,'end',p(0))(p(-90)).sweep,-90);assert.equal(beginArcDrag(n,'end',p(0))(p(90)).sweep,-270);
 n.ellipseArc=arc({start:0,sweep:180});const inner=beginArcDrag(n,'inner',p(90));assert.equal(inner(ellipsePoint(200,100,90,.52)).innerRatio,.52);assert.equal(inner(ellipsePoint(200,100,90,.52),true).innerRatio,.5);assert.equal(inner(p(90)).innerRatio,1);
});
test('rotated and mirrored noncircular ellipse handles use local coordinates and holes stay unselectable',()=>{
 const {store,c}=setup(),n=makeNode('ellipse','page',{x:70,y:45,width:200,height:100});n.rotation=37;n.flipX=true;n.ellipseArc=arc({sweep:180,innerRatio:.5});c.add(n);const d=store.getSnapshot(),m=worldMatrix(d,n.id),h=ellipseHandles(n,2).find(h=>h.kind==='end')!,world=transformPoint(m,h.point),drag=beginArcDrag(n,'end',transformPoint(invert(m),world));
 assert.equal(drag(transformPoint(invert(m),transformPoint(m,ellipsePoint(200,100,230)))).sweep,230);
 for(const p of [{x:100,y:50},{x:100,y:20}])assert.deepEqual(layersAtPoint(d,'page',transformPoint(m,p),0),[]);assert.deepEqual(layersAtPoint(d,'page',transformPoint(m,{x:100,y:90}),0),[n.id]);assert.equal(ellipseArcContains(200,100,n.ellipseArc,{x:190,y:50}),true);
});
test('open arcs use stroke-only geometry, round caps, outline conversion and developer parameters',()=>{
 const {store,c}=setup(),n=makeNode('ellipse','page',{width:120,height:80});c.add(n);c.setEllipseArc(n.id,arc({mode:'arc',sweep:90}));const saved=store.getSnapshot(),v=saved.nodes[n.id],parts=strokeGeometry(v,v.paint.strokes![0]);assert.equal(parts.length,1);assert.doesNotMatch(parts[0].data,/Z/);assert.equal(v.paint.strokes![0].cap,'round');assert.ok(outlineStrokes(v).length);assert.equal(inspectNode(saved,n.id).ellipseArc?.mode,'arc');assert.match(toCSS(saved,n.id),/fill: none;/);assert.doesNotMatch(toCSS(saved,n.id),/border-radius: 50%/);
 c.ellipseToPath(n.id);const path=store.getSnapshot().nodes[n.id];assert.equal(path.ellipseArc,undefined);assert.equal(path.type,'path');assert.equal(path.path!.contours[0].closed,false);assert.deepEqual(path.paint.fills,[]);assertDocument(store.getSnapshot());store.undo();assert.deepEqual(store.getSnapshot(),saved);
});
test('boolean source retains editable arc parameters and rejects open or empty arcs',()=>{
 const {store,c}=setup(),n=makeNode('ellipse','page',{width:200,height:200}),rect=makeNode('rect','page',{x:0,y:0,width:200,height:200});n.ellipseArc=arc({sweep:360,innerRatio:.5});c.add(n);c.add(rect);assert.deepEqual(booleanOperand(n).ellipseArc,n.ellipseArc);const path=booleanPath(store.getSnapshot(),[n.id,rect.id],'intersect');assert.equal(path.contours.length,2);assert.match(shapePathData(n),/Z/);
 c.setEllipseArc(n.id,arc({mode:'arc'}));assert.throws(()=>booleanPath(store.getSnapshot(),[n.id,rect.id],'unite'),/closed/);c.setEllipseArc(n.id,arc({sweep:0}));assert.throws(()=>booleanPath(store.getSnapshot(),[n.id,rect.id],'unite'),/closed/);
});
