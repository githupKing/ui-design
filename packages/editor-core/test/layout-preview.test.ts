import test from 'node:test';
import assert from 'node:assert/strict';
import {DocumentStore,DesignerCommands,makeNode,layoutDragPreview,planLayoutDrag,worldMatrix,transformPoint} from '../src';

function setup(wrap=false){
 const store=new DocumentStore({schemaVersion:3,pages:[{id:'p',name:'Page',children:[]}],nodes:{},styles:{}}),commands=new DesignerCommands(store);
 const frame=makeNode('frame','p',{x:70,y:40,width:wrap?230:500,height:200});frame.layout={...frame.layout!,mode:'horizontal',padding:[10,10,10,10],gap:10,wrap};commands.add(frame);
 const ids=Array.from({length:4},(_,i)=>{const node=makeNode('rect',frame.id,{width:90,height:50});node.name=String(i);commands.add(node);return node.id;});
 return {store,commands,frame,ids};
}
test('transient preview does not modify the document and exactly matches the committed flow positions',()=>{
 for(const wrap of [false,true]){const {store,commands,frame,ids}=setup(wrap),doc=store.getSnapshot(),original=JSON.stringify(doc),updates=[{id:ids[0],x:wrap?130:440,y:wrap?85:10}];
  const plans=planLayoutDrag(doc,updates),preview=layoutDragPreview(doc,plans);
  assert.equal(JSON.stringify(doc),original);assert.equal(store.getSnapshot(),doc);
  assert.deepEqual(plans[0].children,[ids[1],ids[2],ids[3],ids[0]]);
  commands.geometry(updates);const committed=store.getSnapshot();
  for(const id of ids){const n=committed.nodes[id];assert.deepEqual(preview.geometry.get(id),{x:n.x,y:n.y,width:n.width,height:n.height});}
  assert.equal(plans[0].parentId,frame.id);store.undo();assert.equal(JSON.stringify(store.getSnapshot()),original);
 }
});
test('preview thresholds stay stable across repeated pointer positions and preserve multi-selection order',()=>{
 const {store,ids}=setup(true),doc=store.getSnapshot(),updates=[{id:ids[0],x:130,y:150},{id:ids[1],x:230,y:150}];
 const plan=planLayoutDrag(doc,updates);layoutDragPreview(doc,plan);
 assert.deepEqual(planLayoutDrag(doc,updates),plan);assert.deepEqual(plan[0].children,[ids[2],ids[3],ids[0],ids[1]]);
});
test('large subtrees fall back to insertion lines without copying or mutating unrelated nodes',()=>{
 const {store,ids}=setup(),doc=store.getSnapshot(),before=JSON.stringify(doc),plans=planLayoutDrag(doc,[{id:ids[0],x:450,y:10}]);
 const preview=layoutDragPreview(doc,plans,2);assert.equal(preview.geometry.size,0);assert.deepEqual(preview.lines.get(plans[0].parentId),plans[0].line);assert.equal(JSON.stringify(doc),before);
});
test('insertion marker follows vertical layout and the rotated parent coordinate system',()=>{
 const {store,commands,frame,ids}=setup();commands.patch([frame.id],{rotation:90,layout:{...frame.layout!,mode:'vertical'}});
 const doc=store.getSnapshot(),plans=planLayoutDrag(doc,[{id:ids[0],x:10,y:250}]),preview=layoutDragPreview(doc,plans),line=preview.lines.get(frame.id)!;
 assert.equal(line[0].y,line[1].y);const matrix=worldMatrix(doc,frame.id),a=transformPoint(matrix,line[0]),b=transformPoint(matrix,line[1]);assert.ok(Math.abs(a.x-b.x)<.00001);assert.notEqual(a.y,b.y);
});
test('preview budget is shared across parents and wrapped fallback marker stays in the destination row',()=>{
 const {store,commands,frame,ids}=setup(true),other=makeNode('frame','p',{width:500,height:200});other.layout={...frame.layout!,mode:'horizontal'};commands.add(other);
 const others=Array.from({length:3},()=>{const node=makeNode('rect',other.id,{width:80,height:50});commands.add(node);return node.id;});
 const doc=store.getSnapshot(),plans=planLayoutDrag(doc,[{id:ids[0],x:400,y:10},{id:others[0],x:400,y:10}]);
 assert.equal(plans[0].before,ids[2]);assert.equal(plans[0].line[0].y,doc.nodes[ids[2]].y);
 const preview=layoutDragPreview(doc,plans,6);assert.equal(preview.geometry.size,5);assert.deepEqual(preview.lines.get(other.id),plans[1].line);
});
